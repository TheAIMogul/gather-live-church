/**
 * Turns two streams of word fragments (the translation and the original) into caption lines.
 *
 * The translation stream decides when a line ends: a finished sentence followed by a short pause,
 * a longer silence, or a line that has grown too long for the big screen. The original text is
 * matched to it as closely as the two streams allow; they are not word-aligned.
 */
export interface SegmenterOutput {
  /** The line being spoken right now. Called at most every `throttleMs`. */
  live(translation: string, source: string): void;
  /** A finished line. */
  commit(translation: string, source: string): void;
}
export interface SegmenterOptions {
  /** Longest line the big screen shows before it is split. */
  maxChars: number;
  /** Silence after sentence-ending punctuation that ends the line. */
  sentencePauseMs: number;
  /** Silence that ends the line even without punctuation. */
  pauseMs: number;
  throttleMs: number;
  /** A finished sentence at least this long becomes its own line as soon as the next sentence begins. */
  minSentenceChars: number;
}
export const defaultSegmenterOptions: SegmenterOptions = { maxChars: 120, sentencePauseMs: 450, pauseMs: 1600, throttleMs: 120, minSentenceChars: 36 };

const SENTENCE_END = /[.!?…]["'”’»)]*$/;
const tidy = (text: string) => text.replace(/\s+/g, ' ').trim();

/** Where to cut a line that has grown past `max`: the last clause break, else the last space. */
export function splitPoint(text: string, max: number): number {
  const window = text.slice(0, max);
  const floor = Math.floor(max * 0.45);
  for (const pattern of [/[.!?…]["'”’»)]*\s/g, /[,;:]\s/g, /\s/g]) {
    let best = -1;
    for (const match of window.matchAll(pattern)) best = match.index + match[0].length;
    if (best > floor) return best;
  }
  return max;
}

/** Take the first `count` sentences from `text`. Returns everything if it holds fewer. */
export function takeSentences(text: string, count: number): [taken: string, rest: string] {
  let index = 0, found = 0;
  const pattern = /[.!?…]["'”’»)]*(\s+|$)/g;
  for (const match of text.matchAll(pattern)) {
    index = match.index + match[0].length;
    if (++found >= count) break;
  }
  return found >= count ? [text.slice(0, index), text.slice(index)] : [text, ''];
}

const MAX_SOURCE = 800;
/** A pause this long between two pieces means the second one starts a new word. */
const REJOIN_PAUSE_MS = 800;
const STARTS_WORD = /^[\p{L}\p{N}¿¡]/u;
/** Ends in a letter, digit or closing punctuation: not a space, hyphen, apostrophe or opening bracket. */
const ENDS_WORD = /[\p{L}\p{N}.,;:!?…)\]»”]$/u;
/** If the leftover original has grown far ahead of the translation, the two have drifted. Start clean. */
const keepBounded = (rest: string) => (rest.length > 240 ? '' : rest);

export class Segmenter {
  private out = '';
  private src = '';
  private lastOutAt = 0;
  private lastClock: number | undefined;
  private lastSrcAt = 0;
  private lastLiveAt = -Infinity;
  private lastLive = '';
  constructor(private readonly output: SegmenterOutput, private readonly options: SegmenterOptions = defaultSegmenterOptions) {}

  /** Milliseconds since the last translated word, or Infinity when nothing is waiting. */
  quietFor(now: number): number { return this.out.trim() ? now - this.lastOutAt : Infinity; }

  /**
   * `clock` is OpenAI's own timestamp for the piece (elapsed_ms), when it sends one. It measures the pause
   * in the speech itself, so it is not thrown off by the network delivering pieces late or in a bunch.
   */
  pushTranslation(delta: string, now: number, clock?: number): void {
    if (!delta) return;
    // OpenAI sometimes resumes after a pause without the space that belongs before the next word
    // ("have to" + "walk" arrives as "towalk"). Real word-pieces ("reun" + "imos") come within 0.6 seconds
    // of each other in every recording we have, so a letter that follows a letter after a longer pause is a new word.
    const pause = clock !== undefined && this.lastClock !== undefined ? clock - this.lastClock : now - this.lastOutAt;
    if (pause >= REJOIN_PAUSE_MS && STARTS_WORD.test(delta) && ENDS_WORD.test(this.out)) this.out += ' ';
    this.out += delta;
    this.lastOutAt = now;
    this.lastClock = clock;
    let split = false;
    // The speaker moved on to a new sentence without pausing: the finished part becomes its own line.
    const flowing = this.out.replace(/\s+/g, ' ').trimStart();
    const ended = [...flowing.matchAll(/[.!?…]["'”’»)]*\s+(?=\S)/g)].at(-1);
    if (ended && ended.index + ended[0].length >= this.options.minSentenceChars) {
      const cut = ended.index + ended[0].length;
      const head = flowing.slice(0, cut);
      const [source, rest] = takeSentences(this.src.trimStart(), Math.max(1, (head.match(/[.!?…]["'”’»)]*\s/g) || []).length));
      this.src = keepBounded(rest);
      this.out = flowing.slice(cut);
      this.emitCommit(head, source);
      split = true;
    }
    while (tidy(this.out).length > this.options.maxChars) {
      const text = this.out.replace(/\s+/g, ' ').trimStart();
      const cut = splitPoint(text, this.options.maxChars);
      const share = cut / text.length;
      const sourceCut = this.src.lastIndexOf(' ', Math.round(this.src.length * share));
      const source = sourceCut > 0 ? this.src.slice(0, sourceCut) : this.src;
      this.src = sourceCut > 0 ? this.src.slice(sourceCut) : '';
      this.out = text.slice(cut);
      this.emitCommit(text.slice(0, cut), source);
      split = true;
    }
    this.emitLive(now, split);
  }

  pushSource(delta: string, now: number): void {
    if (!delta) return;
    this.src = (this.src + delta).slice(-MAX_SOURCE);
    this.lastSrcAt = now;
    this.emitLive(now);
  }

  /** Call a few times a second so pauses can end a line. */
  tick(now: number): void {
    const text = tidy(this.out);
    if (!text) {
      // Original words with no translation on the way are leftovers from an earlier line. Drop them.
      if (this.src && now - this.lastSrcAt >= this.options.pauseMs * 2.5) this.src = '';
      return;
    }
    const quiet = now - this.lastOutAt;
    if (quiet >= this.options.pauseMs) { this.flush(); return; }
    if (quiet >= this.options.sentencePauseMs && SENTENCE_END.test(text)) {
      // The original usually runs ahead of the translation, so only hand over the sentences that match.
      const sentences = Math.max(1, (text.match(/[.!?…]["'”’»)]*(\s|$)/g) || []).length);
      const [source, rest] = takeSentences(this.src.trimStart(), sentences);
      this.src = keepBounded(rest);
      this.out = '';
      this.emitCommit(text, source);
      this.emitLive(now, true);
      return;
    }
    this.emitLive(now);
  }

  /** End the current line now, whatever state it is in. */
  flush(): void {
    const text = tidy(this.out), source = this.src;
    this.out = ''; this.src = ''; this.lastClock = undefined;
    if (text) this.emitCommit(text, source);
    this.lastLive = '';
  }

  /** Drop everything without showing it. */
  reset(): void { this.out = ''; this.src = ''; this.lastLive = ''; this.lastClock = undefined; }

  private emitCommit(translation: string, source: string): void {
    this.lastLive = '';
    this.output.commit(tidy(translation), tidy(source));
  }
  private emitLive(now: number, force = false): void {
    const translation = tidy(this.out);
    if (!translation && !force) return;
    const source = tidy(this.src).slice(0, 400);
    const key = translation + '\u0000' + source;
    if (key === this.lastLive || (!force && now - this.lastLiveAt < this.options.throttleMs)) return;
    this.lastLive = key; this.lastLiveAt = now;
    this.output.live(translation, source);
  }
}

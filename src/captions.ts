import type { Live, Segment } from '../shared/types';

export interface Paragraph { key: string; text: string }
const SENTENCE_END = /[.!?…]["'”’»)]*$/;

/**
 * Everything said lately, as paragraphs that never re-wrap.
 *
 * A new paragraph starts only after a finished sentence. A line that was cut for being long, or by a pause,
 * carries on in the same paragraph, so the words already on screen stay exactly where they are.
 * A paragraph's key is the line before it, which does not change when live words become a finished line.
 */
export function paragraphsOf(segments: Segment[], live: Live, keep = 8): Paragraph[] {
  const parts = segments.map(segment => ({ id: segment.id, text: segment.translation }));
  if (live.translation) parts.push({ id: 'live', text: live.translation });
  const paragraphs: Paragraph[] = [];
  parts.forEach((part, index) => {
    const before = parts[index - 1], open = paragraphs.at(-1);
    if (open && before && !SENTENCE_END.test(before.text)) open.text += ` ${part.text}`;
    else paragraphs.push({ key: `after-${before?.id || 'start'}`, text: part.text });
  });
  return paragraphs.slice(-keep);
}

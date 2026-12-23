import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { themeOf } from '../shared/theme';
import type { Language, RoomState, Verse } from '../shared/types';
import { paragraphsOf } from './captions';
import { RollUp } from './RollUp';
import { Monogram } from './ui';

const greeting = { es: 'Bienvenidos', en: 'Welcome' };
const starting: Record<Language, string> = { es: 'Los subtítulos en español comienzan con el servicio.', en: 'Captions in English begin with the service.' };
const listening: Record<Language, string> = { es: 'Escuchando. Los subtítulos comienzan con las primeras palabras.', en: 'Listening. Captions begin with the first words.' };

export function themeVars(color: string): CSSProperties {
  const theme = themeOf(color);
  return {
    '--bg': theme.bg, '--on': theme.ink, '--past': theme.past, '--glow': theme.accent,
    '--verse-bg': theme.verseBg, '--verse-ink': theme.verseInk, '--disc-a': theme.discs[0], '--disc-b': theme.discs[1], '--disc-both': theme.discs[2],
  } as CSSProperties;
}

/** Long enough to read it twice at an easy pace. */
const holdFor = (verse: Verse) => (verse.text ? Math.min(28_000, Math.max(11_000, verse.text.split(' ').length * 480)) : 8_000);
const LEAVE_MS = 420;

/** The verse to show right now, if one was quoted a moment ago. `pinned` keeps it up, for the preview in Church setup. */
export function useVerse(state: RoomState, clockOffset: number, pinned = false): { verse?: Verse; leaving: boolean } {
  const latest = state.segments.findLast(segment => segment.verse);
  const [shown, setShown] = useState<{ verse: Verse; leaving: boolean }>();
  useEffect(() => {
    if (!latest?.verse) { setShown(undefined); return; }
    // A verse from before this page was opened is not news.
    if (!pinned && Date.now() + clockOffset - latest.timestamp > 30_000) return;
    const verse = latest.verse;
    setShown({ verse, leaving: false });
    if (pinned) return;
    const leave = setTimeout(() => setShown({ verse, leaving: true }), holdFor(verse));
    const gone = setTimeout(() => setShown(undefined), holdFor(verse) + LEAVE_MS);
    return () => { clearTimeout(leave); clearTimeout(gone); };
  }, [latest?.id, latest?.verse?.label, pinned]);
  return { verse: shown?.verse, leaving: Boolean(shown?.leaving) };
}

export const isShowingCaptions = (state: RoomState) => (state.status === 'live' || state.status === 'paused') && Boolean(state.live.translation || state.segments.length);

/** Everything the congregation sees. The projector shows it full size; the console shows the very same thing in miniature. */
export function BigScreen({ state, clockOffset = 0, pinned = false }: { state: RoomState; clockOffset?: number; pinned?: boolean }) {
  const { verse, leaving } = useVerse(state, clockOffset, pinned);
  const { settings, targetLanguage: reads, sourceLanguage: speaks } = state;
  if (state.blank) return <div className="big is-blank" />;
  return <div className="big" style={{ ...themeVars(settings.color), '--scale': settings.textSize / 100 } as CSSProperties}>
    {isShowingCaptions(state) ? <div className="big-in captions">
      {verse
        ? <section className={`verse ${leaving ? 'leaving' : ''} ${verse.text ? size(verse.text) : 'label-only'}`} lang={reads}>
          <h2>{verse.label}</h2>{verse.text && <><p>{verse.text}</p><small>Reina-Valera 1909</small></>}
        </section>
        : <div className="church"><Monogram state={state} />{settings.churchName}</div>}
      <RollUp paragraphs={paragraphsOf(state.segments, state.live)} lang={reads} size={settings.textSize} />
      {settings.showOriginal && <p className="big-orig" lang={speaks}>{state.live.source || state.segments.at(-1)?.source || ''}</p>}
    </div> : <div className="big-in welcome">
      {settings.pictureVersion ? <div className="picture" style={{ backgroundImage: `url(/api/rooms/${state.slug}/picture?v=${settings.pictureVersion})` }} />
        : <svg className="discs" viewBox="0 0 100 100" aria-hidden="true"><circle cx="36" cy="50" r="34" /><circle cx="66" cy="50" r="34" />
          <clipPath id="meet"><circle cx="36" cy="50" r="34" /></clipPath><g clipPath="url(#meet)"><circle cx="66" cy="50" r="34" /></g></svg>}
      <div className="church"><Monogram state={state} />{settings.churchName}</div>
      <div className="hello">
        <h1><span lang={reads}>{greeting[reads]}</span><span lang={speaks}>{greeting[speaks]}</span></h1>
        <p><span lang={reads}>{(state.status === 'live' ? listening : starting)[reads]}</span></p>
      </div>
    </div>}
  </div>;
}
/** Longer passages step down in size so the captions keep their place underneath. */
const size = (text: string) => (text.length <= 110 ? 'short' : text.length <= 220 ? 'medium' : text.length <= 380 ? 'long' : text.length <= 600 ? 'longer' : 'longest');

/** Hides the mouse pointer once it has been still, so it is not sitting in the middle of a sentence on the wall. */
export function useIdlePointer(): boolean {
  const [idle, setIdle] = useState(true);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    const move = () => { setIdle(false); clearTimeout(timer.current); timer.current = setTimeout(() => setIdle(true), 2500); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerdown', move);
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerdown', move); clearTimeout(timer.current); };
  }, []);
  return idle;
}

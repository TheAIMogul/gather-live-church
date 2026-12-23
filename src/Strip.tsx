import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import type { RoomState } from '../shared/types';
import { isShowingCaptions, themeVars, useVerse } from './BigScreen';
import { paragraphsOf } from './captions';
import { useI18n } from './i18n';
import { RollUp } from './RollUp';
import { useRoom } from './room';

/** Captions along the bottom, for churches whose slides or lyrics share the one projector. */
function StripBand({ state, clockOffset }: { state: RoomState; clockOffset: number }) {
  const { verse } = useVerse(state, clockOffset);
  return <div className="strip" style={{ ...themeVars(state.settings.color), '--scale': state.settings.textSize / 100 } as CSSProperties}>
    {verse && <b className="strip-ref">{verse.label}</b>}
    <RollUp paragraphs={paragraphsOf(state.segments, state.live)} lang={state.targetLanguage} size={state.settings.textSize} />
  </div>;
}

/** /<church>/strip: see-through everywhere but the captions, for OBS and other software that layers a web page over video. */
export function StripPage({ slug }: { slug: string }) {
  const room = useRoom(slug, 'screen');
  const { t } = useI18n();
  const [hint, setHint] = useState(true);
  useEffect(() => {
    document.documentElement.classList.add('see-through');
    // Whoever is setting this up needs to know the empty page is right. The congregation never should.
    const timer = setTimeout(() => setHint(false), 8000);
    return () => { clearTimeout(timer); document.documentElement.classList.remove('see-through'); };
  }, []);
  const state = room.state, showing = state && !state.blank && isShowingCaptions(state);
  return <main className="strip-page" style={{ '--scale': (state?.settings.textSize || 100) / 100 } as CSSProperties}>
    {showing ? <StripBand state={state} clockOffset={room.clockOffset} /> : hint && (state || room.error === 'notfound') && <p className="strip-hint">{room.error === 'notfound' ? t('notFound') : t('stripHint')}</p>}
  </main>;
}

interface PictureInPicture { requestWindow(options: { width: number; height: number }): Promise<Window> }
const floating = () => (window as unknown as { documentPictureInPicture?: PictureInPicture }).documentPictureInPicture;
export const canFloat = () => Boolean(floating());

/** A small window that stays on top of PowerPoint, ProPresenter or anything else on this computer. Chrome and Edge only. */
export function useFloatingStrip(state: RoomState, clockOffset: number): { open: boolean; toggle: () => Promise<void>; portal: React.ReactNode } {
  const { t } = useI18n();
  const [target, setTarget] = useState<Window | null>(null);
  useEffect(() => () => target?.close(), [target]);
  const toggle = useCallback(async () => {
    if (target) { target.close(); return; }
    const opened = await floating()!.requestWindow({ width: Math.round(Math.min(1400, screen.availWidth * 0.75)), height: 190 });
    for (const sheet of document.querySelectorAll<HTMLElement>('style, link[rel=stylesheet]')) {
      const copy = sheet.cloneNode(true) as HTMLElement;
      if (sheet instanceof HTMLLinkElement) (copy as HTMLLinkElement).href = sheet.href;
      opened.document.head.appendChild(copy);
    }
    opened.document.title = state.settings.churchName;
    opened.document.body.className = 'float-body';
    opened.addEventListener('pagehide', () => setTarget(null));
    setTarget(opened);
  }, [target, state.settings.churchName]);
  const portal = target && createPortal(
    !state.blank && isShowingCaptions(state)
      ? <StripBand state={state} clockOffset={clockOffset} />
      : <div className="strip waiting" style={themeVars(state.settings.color)}>{state.blank ? '' : t('floatHelp')}</div>,
    target.document.body);
  return { open: Boolean(target), toggle, portal };
}

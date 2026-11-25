import { useLayoutEffect, useRef, useState } from 'react';
import { BookOpen, Expand } from 'lucide-react';
import { useRoom } from './room';
import { captionOf, Mark, Monogram, Qr, useWakeLock, Words } from './ui';
import { useI18n } from './i18n';

/** The projector or TV. One address per church, bookmarked once. */
export function Screen({ slug }: { slug: string }) {
  const room = useRoom(slug, 'screen');
  const { t } = useI18n();
  const outer = useRef<HTMLElement>(null), block = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState(Boolean(document.fullscreenElement));
  useWakeLock(true);
  const state = room.state;
  const caption = state ? captionOf(state) : undefined;
  const showCaptions = Boolean(state && (state.status === 'live' || state.status === 'paused') && caption?.current);

  // Safety net: if a line is too tall for this screen, shrink it. The size resets when a new line starts.
  const fit = useRef({ key: '', scale: 1 });
  useLayoutEffect(() => {
    const element = block.current, frame = outer.current;
    if (!element || !frame || !caption) return;
    if (fit.current.key !== caption.lineKey) fit.current = { key: caption.lineKey, scale: 1 };
    const apply = () => {
      let scale = fit.current.scale;
      frame.style.setProperty('--fit', String(scale));
      while (frame.scrollHeight > frame.clientHeight + 2 && scale > 0.45) { scale -= 0.05; frame.style.setProperty('--fit', String(scale)); }
      fit.current.scale = scale;
    };
    apply();
    const observer = new ResizeObserver(() => { fit.current.scale = 1; apply(); });
    observer.observe(frame);
    return () => observer.disconnect();
  }, [caption?.current, caption?.previous, caption?.lineKey, state?.settings.textSize, state?.settings.showOriginal, showCaptions]);

  if (room.error === 'notfound') return <main className="big on centered"><Mark /><h1>{t('notFound')}</h1><p>{t('checkLink')}</p></main>;
  if (!state) return <main className="big on" />;
  if (state.blank) return <main className="big on is-blank" />;

  const readAlong = `${location.origin}/${state.slug}`;
  const scripture = caption?.segment && caption.segment.kind !== 'speech' ? caption.segment : undefined;
  async function fullscreen() {
    try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); } catch { /* Not supported here. */ }
    setFull(Boolean(document.fullscreenElement));
  }
  return <main ref={outer} className="big on" style={{ '--scale': state.settings.textSize / 100 } as React.CSSProperties}>
    <div className="church"><Monogram state={state} size={34} />{state.settings.churchName}</div>
    {showCaptions && caption ? <>
      <div ref={block} className="big-block" lang={state.targetLanguage} aria-live="polite">
        {caption.previous && <p className="big-prev">{caption.previous}</p>}
        {scripture?.reference && <p className="big-ref"><BookOpen size={22} />{scripture.reference}</p>}
        <p className="big-now"><Words text={caption.current} fresh={caption.isLive} lineKey={caption.lineKey} /></p>
      </div>
      <div className="big-foot">
        <p className="big-orig" lang={state.sourceLanguage}>{state.settings.showOriginal ? caption.original : ''}</p>
        <div className="scan"><div>Read along<br />on your phone</div><Qr value={readAlong} /></div>
      </div>
    </> : <>
      <div className="big-mid">
        <div>
          <div className="welcome">Bienvenidos.<br /><span>Welcome.</span></div>
          <p className="welcome-sub">{state.status === 'live' ? <>Listening. Captions start with the first words.<br />Escuchando. Los subtítulos comienzan con las primeras palabras.</> : <>Captions in English and Español start with the service.<br />Los subtítulos en inglés y español comienzan con el servicio.</>}</p>
        </div>
        <div className="scan lg"><Qr value={readAlong} /><div>Read along on your phone<br />Sigue en tu teléfono</div></div>
      </div>
      <div className="church small">{location.host}/{state.slug}</div>
    </>}
    {!full && <button className="fullscreen" onClick={fullscreen}><Expand size={16} />{t('fullScreen')}</button>}
  </main>;
}

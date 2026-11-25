import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import QRCode from 'qrcode';
import { ChevronDown } from 'lucide-react';
import type { Language, RoomState, Segment } from '../shared/types';

export function Mark({ small = false }: { small?: boolean }) {
  return <span className={`mark ${small ? 'small' : ''}`}>
    <svg viewBox="0 0 30 22" aria-hidden="true"><circle cx="11" cy="11" r="10" fill="#141C17" /><circle cx="20" cy="11" r="9" fill="#0E7C4F" opacity=".92" /></svg>Gather
  </span>;
}

export function LanguageSelect({ value, onChange, label }: { value: Language; onChange: (language: Language) => void; label: string }) {
  return <span className="lang"><select aria-label={label} value={value} onChange={event => onChange(event.target.value as Language)}><option value="en">English</option><option value="es">Español</option></select><ChevronDown aria-hidden="true" /></span>;
}

export const Dot = ({ on = true }: { on?: boolean }) => <i className={`dot ${on ? '' : 'off'}`} aria-hidden="true" />;

const shape = [7, 12, 18, 10, 20, 14, 22, 9, 16, 21, 11, 17, 8, 13];
export function Meter({ level, bars = 14 }: { level: number; bars?: number }) {
  const lit = Math.round(Math.min(1, level * 1.6) * bars);
  return <span className="meter" role="img" aria-label={`Microphone level ${Math.round(level * 100)} percent`}>
    {shape.slice(0, bars).map((height, index) => <i key={index} className={index < lit ? 'a' : ''} style={{ height }} />)}
  </span>;
}

export function Qr({ value, className = '' }: { value: string; className?: string }) {
  const [svg, setSvg] = useState('');
  useEffect(() => {
    let current = true;
    QRCode.toString(value, { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: '#141C17', light: '#0000' } })
      .then(markup => { if (current) setSvg(markup); }).catch(() => {});
    return () => { current = false; };
  }, [value]);
  return <span className={`qr ${className}`} role="img" aria-label="QR code" dangerouslySetInnerHTML={{ __html: svg }} />;
}

/**
 * Caption text where the newest words are lighter for a moment, so the eye can see what just arrived.
 * `lineKey` changes when a new line starts.
 */
export function Words({ text, fresh, lineKey }: { text: string; fresh: boolean; lineKey: string }) {
  const [settled, setSettled] = useState(fresh ? 0 : text.length);
  const line = useRef(0);
  useEffect(() => { line.current++; setSettled(0); }, [lineKey]);
  useEffect(() => {
    if (!fresh) { setSettled(text.length); return; }
    // Each batch of words settles 450ms after it arrived, even while more keep coming.
    const mine = line.current, length = text.length;
    setTimeout(() => { if (line.current === mine) setSettled(current => Math.max(current, length)); }, 450);
  }, [text, fresh]);
  useEffect(() => () => { line.current++; }, []);
  const cut = fresh ? Math.min(settled, text.length) : text.length;
  // Never split a word between the two shades.
  const boundary = cut >= text.length ? text.length : Math.max(0, text.lastIndexOf(' ', cut) + 1);
  return <>{text.slice(0, boundary)}{boundary < text.length && <em>{text.slice(boundary)}</em>}</>;
}

export interface Caption {
  /** The line to show large. */
  current: string;
  previous: string;
  original: string;
  isLive: boolean;
  /** Changes when a new line starts. */
  lineKey: string;
  segment?: Segment;
}
/** What every screen shows: the line being spoken if there is one, otherwise the last finished line. */
export function captionOf(state: RoomState): Caption {
  const last = state.segments.at(-1), prior = state.segments.at(-2);
  if (state.live.translation) {
    return { current: state.live.translation, previous: last?.translation || '', original: state.live.source, isLive: true, lineKey: `after-${last?.id || 'start'}` };
  }
  // A line that just finished keeps its key, so the words do not flash when it settles.
  return { current: last?.translation || '', previous: prior?.translation || '', original: last?.source || '', isLive: false, lineKey: `after-${prior?.id || 'start'}`, segment: last };
}

export function Monogram({ state, size }: { state: RoomState; size: number }) {
  const { churchName, logoVersion } = state.settings;
  if (logoVersion) return <img className="church-logo" src={`/api/rooms/${state.slug}/logo?v=${logoVersion}`} alt="" style={{ height: size }} />;
  const letters = churchName.split(/\s+/).filter(Boolean).slice(0, 2).map(word => word[0]?.toUpperCase()).join('');
  return <i className="monogram" style={{ width: size, height: size, fontSize: size * 0.41 }}>{letters}</i>;
}

/** The big screen in miniature, so the person running the service can see what the room sees. */
export function ScreenPreview({ state }: { state: RoomState }) {
  const caption = useMemo(() => captionOf(state), [state]);
  const showing = (state.status === 'live' || state.status === 'paused') && Boolean(caption.current);
  return <div className={`tv ${state.blank ? 'is-blank' : ''}`}>
    {!state.blank && <>
      <div className="tv-top"><Monogram state={state} size={15} />{state.settings.churchName}</div>
      {showing
        ? <div>{caption.previous && <div className="tv-prev">{caption.previous}</div>}<div className="tv-cap"><Words text={caption.current} fresh={caption.isLive} lineKey={caption.lineKey} /></div></div>
        : <div className="tv-big">Bienvenidos.<br /><span>Welcome.</span></div>}
      {showing ? <div /> : <Qr className="tv-qr" value={`${location.origin}/${state.slug}`} />}
    </>}
  </div>;
}

export function Checks({ children }: { children: ReactNode }) { return <ul className="checks">{children}</ul>; }
export function Check({ label, children, dim = false }: { label: string; children: ReactNode; dim?: boolean }) {
  return <li className={dim ? 'wait-row' : ''}><span>{label}</span><span>{children}</span></li>;
}

export function Notice({ children, onClose }: { children: ReactNode; onClose?: () => void }) {
  return <div className="notice" role="alert"><span>{children}</span>{onClose && <button onClick={onClose} aria-label="Dismiss">×</button>}</div>;
}

/** Keeps a screen from sleeping while this component is mounted. */
export function useWakeLock(enabled: boolean): void {
  useEffect(() => {
    if (!enabled || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null, cancelled = false;
    const request = async () => {
      if (cancelled || document.visibilityState !== 'visible') return;
      try { lock = await navigator.wakeLock.request('screen'); } catch { /* Not allowed right now. */ }
    };
    void request();
    document.addEventListener('visibilitychange', request);
    return () => { cancelled = true; document.removeEventListener('visibilitychange', request); void lock?.release().catch(() => {}); };
  }, [enabled]);
}

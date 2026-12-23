import { useEffect, useState, type ReactNode } from 'react';
import QRCode from 'qrcode';
import { ChevronDown } from 'lucide-react';
import type { Language, RoomState } from '../shared/types';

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

/** The church's logo, or its initials until there is one. Sized by the stylesheet, so it scales with the screen it is on. */
export function Monogram({ state }: { state: RoomState }) {
  const { churchName, logoVersion } = state.settings;
  if (logoVersion) return <img className="church-logo" src={`/api/rooms/${state.slug}/logo?v=${logoVersion}`} alt="" />;
  return <i className="monogram">{churchName.split(/\s+/).filter(Boolean).slice(0, 2).map(word => word[0]?.toUpperCase()).join('')}</i>;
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

import { useEffect, useState } from 'react';
import { BookOpen } from 'lucide-react';
import { useRoom } from './room';
import { Dot, Mark, Words } from './ui';
import { languageName, useI18n } from './i18n';
import type { Language } from '../shared/types';

const sizes = [0.85, 1, 1.25, 1.5];
function saved<T>(key: string, fallback: T, valid: (value: unknown) => boolean): T {
  try { const value = JSON.parse(localStorage.getItem(key) || 'null'); return valid(value) ? value : fallback; } catch { return fallback; }
}

/** Captions on anyone's own phone, in either language, at their own text size. */
export function ReadAlong({ slug }: { slug: string }) {
  const room = useRoom(slug, 'reader');
  const { t, ui } = useI18n();
  const [language, setLanguage] = useState<Language>(() => saved<Language>('gather-read-language', ui, value => value === 'en' || value === 'es'));
  const [size, setSize] = useState(() => saved('gather-read-size', 1, value => typeof value === 'number' && value >= 0 && value < sizes.length));
  useEffect(() => { try { localStorage.setItem('gather-read-language', JSON.stringify(language)); localStorage.setItem('gather-read-size', JSON.stringify(size)); } catch { /* Private mode. */ } }, [language, size]);
  const state = room.state;
  useEffect(() => { if (state) document.title = state.settings.churchName; }, [state?.settings.churchName]);

  if (room.error === 'notfound') return <main className="ph centered"><Mark /><h1>{t('notFound')}</h1><p>{t('checkLink')}</p></main>;
  if (!state) return <main className="ph" />;
  // The translation is in the target language and the original in the source language. Pick whichever the reader asked for.
  const translated = language === state.targetLanguage;
  const pick = (translation: string, source: string) => (translated ? translation : source || translation);
  const live = state.status === 'live';
  const liveText = pick(state.live.translation, state.live.source);
  const lastId = state.segments.at(-1)?.id || 'start';
  return <main className="ph read" style={{ '--read': sizes[size] } as React.CSSProperties}>
    <div className="ph-bar"><strong>{state.settings.churchName}</strong><div className={`live-pill ${live ? '' : 'lost'}`}><Dot on={live} />{live ? t('live') : state.status === 'paused' ? t('paused') : t('notLive')}</div></div>
    <div className="tools">
      <div className="seg" role="group" aria-label="Language">{(['en', 'es'] as const).map(code => <button key={code} className={language === code ? 'on' : ''} aria-pressed={language === code} onClick={() => setLanguage(code)}>{languageName(code)}</button>)}</div>
      <div className="size"><button aria-label="Smaller text" disabled={size === 0} onClick={() => setSize(size - 1)}>A</button><button aria-label="Larger text" disabled={size === sizes.length - 1} onClick={() => setSize(size + 1)}>A</button></div>
    </div>
    {/* column-reverse keeps the newest line in view without any scrolling code */}
    <div className="script"><div lang={language}>
      {!state.segments.length && !liveText && <p className="empty">{t('readNotLive')}</p>}
      {state.segments.map((segment, index) => {
        const newest = index === state.segments.length - 1 && !liveText;
        return <div key={segment.id}>
          {segment.reference && segment.kind !== 'speech' && <p className="ref"><BookOpen size={16} />{segment.reference}</p>}
          <p className={newest ? 'cur' : index >= state.segments.length - 3 ? 'near' : ''}>{pick(segment.translation, segment.source)}</p>
        </div>;
      })}
      {liveText && <p className="cur"><Words text={liveText} fresh lineKey={`after-${lastId}`} /></p>}
    </div></div>
    <div className="ph-end">{t('captionsBy')}</div>
  </main>;
}

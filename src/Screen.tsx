import { useEffect, useState } from 'react';
import { Expand } from 'lucide-react';
import { BigScreen, useIdlePointer } from './BigScreen';
import { isPhone } from './device';
import { useI18n } from './i18n';
import { useRoom } from './room';
import { Mark, useWakeLock } from './ui';

/** What the whole room watches: the projector or TV. One address per church, bookmarked once. */
export function Screen({ slug }: { slug: string }) {
  // Somebody opening the link on a phone sees the same thing, but should not turn the projector's light green.
  const room = useRoom(slug, isPhone() ? 'viewer' : 'screen');
  const { t } = useI18n();
  const [full, setFull] = useState(Boolean(document.fullscreenElement));
  const idle = useIdlePointer();
  useWakeLock(true);
  useEffect(() => {
    const change = () => setFull(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', change); return () => document.removeEventListener('fullscreenchange', change);
  }, []);
  useEffect(() => { if (room.state) document.title = room.state.settings.churchName; }, [room.state?.settings.churchName]);

  if (room.error === 'notfound') return <main className="wall lost"><Mark /><h1>{t('notFound')}</h1><p>{t('checkLink')}</p></main>;
  if (!room.state) return <main className="wall" />;
  return <main className={`wall ${idle ? 'idle' : ''}`}>
    <BigScreen state={room.state} clockOffset={room.clockOffset} />
    {!full && document.fullscreenEnabled && <button className="fullscreen" onClick={() => void document.documentElement.requestFullscreen().catch(() => {})}><Expand size={16} />{t('fullScreen')}</button>}
  </main>;
}

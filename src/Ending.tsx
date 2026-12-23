import { useEffect, useState } from 'react';
import type { RoomState } from '../shared/types';
import { useI18n } from './i18n';
import type { RoomHandle } from './room';
import { Notice } from './ui';

/** Shown to the people running the service when nobody seems to be running it any more. */
export function EndingNotice({ room, state }: { room: RoomHandle; state: RoomState }) {
  const { t } = useI18n();
  const [, tick] = useState(0);
  useEffect(() => { if (!state.ending) return; const timer = setInterval(() => tick(value => value + 1), 10_000); return () => clearInterval(timer); }, [Boolean(state.ending)]);
  if (!state.ending) return null;
  const minutes = String(Math.max(1, Math.ceil((state.ending.at - Date.now() - room.clockOffset) / 60_000)));
  return <Notice>{t(state.ending.why === 'quiet' ? 'endingQuiet' : 'endingLong', { minutes })} <button className="link strong" onClick={() => void room.control('keep').catch(() => {})}>{t('endNo')}</button></Notice>;
}

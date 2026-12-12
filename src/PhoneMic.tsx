import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeftRight, Mic, MicOff } from 'lucide-react';
import { messageOf, patch, post, roomPath } from './api';
import { useRoom, useServiceClock, type RoomHandle } from './room';
import { useMic, type MicHandle } from './microphone';
import { captionOf, Dot, LanguageSelect, Mark, Notice, Words } from './ui';
import { languageName, useI18n } from './i18n';
import { otherLanguage, type Language, type RoomState } from '../shared/types';

/** A phone paired as the microphone by scanning the code on the computer. */
export function PhoneMic({ slug }: { slug: string }) {
  const room = useRoom(slug, 'mic');
  const { t } = useI18n();
  const [pairError, setPairError] = useState('');
  const redeemed = useRef(false);
  const state = room.state;

  // The code rides in the part of the link after #, which browsers never send to servers or logs.
  useEffect(() => {
    if (!state || state.role !== 'viewer' || redeemed.current) return;
    const code = location.hash.slice(1);
    if (!code) return;
    redeemed.current = true;
    post(roomPath(slug, '/redeem'), { code }).then(() => { history.replaceState({}, '', location.pathname); room.reconnect(); }).catch(error => setPairError(messageOf(error)));
  }, [state?.role, slug]);

  if (room.error === 'notfound') return <main className="ph centered"><Mark /><h1>{t('notFound')}</h1><p>{t('checkLink')}</p></main>;
  if (!state) return <main className="ph" />;
  if (state.role === 'viewer') return <main className="ph centered"><Mark /><h1>{t('microphone')}</h1><p>{pairError || (location.hash.length > 1 ? t('connecting') : t('needCode'))}</p></main>;
  return <MicScreen room={room} state={state} />;
}

/** The microphone screen, shared by a paired phone and by the person running the service on a phone. */
export function MicScreen({ room, state, editable = false, corner }: { room: RoomHandle; state: RoomState; editable?: boolean; corner?: React.ReactNode }) {
  const { t } = useI18n();
  const mic = useMic({ slug: state.slug, deviceId: '', placement: state.settings.micPlacement }, room.send);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const wanted = useWanted(state.slug);
  const clock = useServiceClock(room);

  useMicFollowsService(room, state, mic, wanted);

  async function start() {
    setBusy(true); setError('');
    try {
      await mic.prepare();
      wanted.current = true;
      if (state.status !== 'live') await room.control(state.status === 'paused' ? 'resume' : 'start');
      await mic.start();
    } catch (problem) { setError(messageOf(problem)); }
    finally { setBusy(false); }
  }
  const setSource = (language: Language) => { if (language !== state.sourceLanguage) patch(roomPath(state.slug, '/settings'), { sourceLanguage: language }).catch(problem => setError(messageOf(problem))); };
  async function end() { wanted.current = false; mic.stop(); try { await room.control('stop'); } catch (problem) { setError(messageOf(problem)); } }

  const caption = captionOf(state);
  const on = mic.state !== 'off';
  const source = languageName(state.sourceLanguage), target = languageName(state.targetLanguage);

  if (!on) return <main className="ph">
    <div className="ph-bar"><Mark small />{corner || <span>{state.settings.churchName}</span>}</div>
    {editable ? <>
      <h1 className="ph-say"><span>{t('speaking')}</span><LanguageSelect label={t('speaking')} value={state.sourceLanguage} onChange={setSource} /><span>{t('roomReads')}</span><LanguageSelect label={t('roomReads')} value={state.targetLanguage} onChange={language => setSource(otherLanguage(language))} /></h1>
      <button className="swap" onClick={() => setSource(state.targetLanguage)}><ArrowLeftRight size={18} />{t('swap')}</button>
    </> : <h1 className="ph-say"><span>{t('speaking')}</span><b className="lang still">{source}</b><span>{t('roomReads')}</span><b className="lang still">{target}</b></h1>}
    {room.replaced && <Notice onClose={room.clearReplaced}>{t('replaced')}</Notice>}
    {state.status === 'paused' && <p className="ph-note">{t('pausedPhone')}</p>}
    {error && <Notice onClose={() => setError('')}>{error}</Notice>}
    <div className="ph-foot">
      <button className="go" onClick={start} disabled={busy}><Mic size={26} />{busy ? t('starting') : state.status === 'paused' ? t('resume') : t('startPreaching')}</button>
      <p>{t('screenStaysOn')}</p>
    </div>
  </main>;

  const lost = mic.state === 'reconnecting' || mic.state === 'connecting' || !room.connected;
  const title = mic.state === 'connecting' ? t('connecting') : lost ? t('reconnecting') : mic.muted ? t('muted') : t('youreLive');
  const body = mic.state === 'connecting' ? '' : lost ? t('reconnectBody') : mic.muted ? t('mutedBody') : t('liveBody');
  const ring = Math.round(Math.min(1, mic.level * 1.8) * 100) / 100;
  return <main className="ph">
    <div className="ph-bar"><Mark small /><div className={`live-pill ${lost ? 'lost' : ''}`}><Dot on={!lost} />{lost ? t('reconnecting') : <>{t('live')} <span>{clock}</span></>}</div></div>
    <div className="ph-center">
      <div className={`ring ${lost || mic.muted ? 'lost' : ''}`} style={{ '--level': ring } as React.CSSProperties}><b>{mic.muted ? <MicOff size={44} /> : <Mic size={44} />}</b></div>
      <h1>{title}</h1>
      {body && <p>{body}</p>}
      {lost && mic.problem && <p className="since">{mic.problem}</p>}
    </div>
    <div className="ph-cap">
      <small><Dot on={!lost && !mic.muted} />{lost ? t('holdingLast') : t('onBigScreenIn', { lang: target })}</small>
      <p lang={state.targetLanguage}>{caption.current ? <Words text={caption.current} fresh={caption.isLive} lineKey={caption.lineKey} /> : <em>{t('listening')}</em>}</p>
    </div>
    <div className="ph-actions">
      <button className="btn solid" onClick={mic.toggleMute}>{mic.muted ? <Mic size={20} /> : <MicOff size={20} />}{mic.muted ? t('unmute') : t('mute')}</button>
      <button className="btn" onClick={end}>{t('end')}</button>
    </div>
  </main>;
}

/**
 * Remembers, for this tab, that this device is the microphone for a church.
 * A reloaded or restored tab keeps its session storage, so the microphone can restart without a tap.
 */
export function useWanted(slug: string): { current: boolean } {
  return useMemo(() => ({
    get current() { try { return sessionStorage.getItem('gather-mic-on') === slug; } catch { return false; } },
    set current(on: boolean) {
      try { if (on) sessionStorage.setItem('gather-mic-on', slug); else if (sessionStorage.getItem('gather-mic-on') === slug) sessionStorage.removeItem('gather-mic-on'); } catch { /* Private mode. */ }
    },
  }), [slug]);
}

/**
 * Keeps this device's microphone in step with the service:
 * paused holds it, live brings it back, ended releases it, a language swap retargets it,
 * and another device taking over stands it down.
 */
export function useMicFollowsService(room: RoomHandle, state: RoomState, mic: MicHandle, wanted: { current: boolean }): void {
  const target = useRef(state.targetLanguage);
  useEffect(() => {
    if (state.status === 'live') {
      // Also runs after a reload or a discarded tab: if this device was the microphone, it picks straight back up.
      if (wanted.current) { if (mic.state === 'off') void mic.start().catch(() => { wanted.current = false; }); }
      else mic.stop();
    }
    else if (state.status === 'paused') mic.hold();
    else { wanted.current = false; mic.stop(); }
  }, [state.status]);
  useEffect(() => {
    if (target.current === state.targetLanguage) return;
    target.current = state.targetLanguage;
    mic.retarget();
  }, [state.targetLanguage]);
  useEffect(() => { if (room.replaced) { wanted.current = false; mic.stop(); } }, [room.replaced]);
}

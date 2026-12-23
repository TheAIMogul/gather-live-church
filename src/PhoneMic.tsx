import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeftRight, Mic, MicOff } from 'lucide-react';
import { messageOf, patch, post, roomPath } from './api';
import { useRoom, useServiceClock, type RoomHandle } from './room';
import { useMic, type MicHandle } from './microphone';
import { useMicPreview } from './preview';
import { paragraphsOf } from './captions';
import { openPlacement, read, write } from './device';
import { EndingNotice } from './Ending';
import { RollUp } from './RollUp';
import { Dot, LanguageSelect, Mark, Meter, Notice } from './ui';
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
  // The phone itself, or a cable from the sound board plugged into it. Remembered on this phone.
  const [cable, setCable] = useState(() => (read('gather-phone-input') || (state.settings.micPlacement === 'board' ? 'cable' : 'phone')) === 'cable'), [deviceId, setDevice] = useState(() => read('gather-phone-device'));
  const mic = useMic({ slug: state.slug, deviceId: cable ? deviceId : '', placement: cable ? 'board' : openPlacement(state.settings) }, room.send);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const preview = useMicPreview(cable && !busy && mic.state === 'off', deviceId, true);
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

  const chooseInput = (next: boolean) => { write('gather-phone-input', next ? 'cable' : 'phone'); setCable(next); if (next) preview.ask(); };
  const chooseDevice = (id: string) => { write('gather-phone-device', id); setDevice(id); };

  const paragraphs = paragraphsOf(state.segments, state.live, 3);
  const on = mic.state !== 'off';
  const source = languageName(state.sourceLanguage), target = languageName(state.targetLanguage);

  if (!on) return <main className="ph">
    <div className="ph-bar"><Mark small />{corner || <span>{state.settings.churchName}</span>}</div>
    {editable ? <>
      <h1 className="ph-say"><span>{t('speaking')}</span><LanguageSelect label={t('speaking')} value={state.sourceLanguage} onChange={setSource} /><span>{t('roomReads')}</span><LanguageSelect label={t('roomReads')} value={state.targetLanguage} onChange={language => setSource(otherLanguage(language))} /></h1>
      <button className="swap" onClick={() => setSource(state.targetLanguage)}><ArrowLeftRight size={18} />{t('swap')}</button>
    </> : <h1 className="ph-say"><span>{t('speaking')}</span><b className="lang still">{source}</b><span>{t('roomReads')}</span><b className="lang still">{target}</b></h1>}
    <div className="ph-input">
      <span>{t('listensTo')}</span>
      <div className="seg wide">{([[false, t('phoneMic')], [true, t('aCable')]] as const).map(([value, label]) => <button key={label} className={cable === value ? 'on' : ''} aria-pressed={cable === value} onClick={() => chooseInput(value)}>{label}</button>)}</div>
      {cable && <p className="ph-level"><Meter level={preview.level} />{preview.permission === 'denied' ? t('micBlocked') : preview.tooLoud ? t('tooLoud') : preview.level > 0.04 ? t('hearingYou') : t('waitingSound')}</p>}
      {cable && preview.inputs.length > 1 && <select aria-label={t('whichInput')} value={preview.inputs.some(input => input.id === deviceId) ? deviceId : ''} onChange={event => chooseDevice(event.target.value)}>{!preview.inputs.some(input => input.id === deviceId) && <option value="">{t('whichInput')}</option>}{preview.inputs.map(input => <option key={input.id} value={input.id}>{input.label}</option>)}</select>}
    </div>
    {room.replaced && <Notice onClose={room.clearReplaced}>{t('replaced')}</Notice>}
    {state.endedBy && <Notice>{t(state.endedBy === 'quiet' ? 'endedQuiet' : 'endedLong')}</Notice>}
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
    <EndingNotice room={room} state={state} />
    <div className="ph-center">
      <div className={`ring ${lost || mic.muted ? 'lost' : ''}`} style={{ '--level': ring } as React.CSSProperties}><b>{mic.muted ? <MicOff size={44} /> : <Mic size={44} />}</b></div>
      <h1>{title}</h1>
      {body && <p>{body}</p>}
      {lost && mic.problem && <p className="since">{mic.problem}</p>}
    </div>
    <div className="ph-cap">
      <small><Dot on={!lost && !mic.muted} />{lost ? t('holdingLast') : t('onBigScreenIn', { lang: target })}</small>
      {paragraphs.length ? <RollUp paragraphs={paragraphs} lang={state.targetLanguage} /> : <p>{t('listening')}</p>}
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

import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeftRight, Check, EyeOff, Eye, Laptop, Mic, Pause, Play, Smartphone } from 'lucide-react';
import { api, messageOf, patch, post, roomPath, type Config } from './api';
import { useRoom, useServiceClock, type RoomHandle } from './room';
import { useMic, type MicHandle } from './microphone';
import { MicScreen, useMicFollowsService, useWanted } from './PhoneMic';
import { playSample } from './sample';
import { captionOf, Check as Row, Checks, Dot, LanguageSelect, Mark, Meter, Notice, Qr, ScreenPreview, Words } from './ui';
import { languageName, useI18n } from './i18n';
import { otherLanguage, slugify, slugPattern, type Language, type MicPlacement, type MicState, type RoomState } from '../shared/types';

const isPhone = () => /iPhone|iPad|Android/i.test(navigator.userAgent) || window.innerWidth < 700;
function read(key: string): string { try { return localStorage.getItem(key) || ''; } catch { return ''; } }
function write(key: string, value: string): void { try { if (value) localStorage.setItem(key, value); else localStorage.removeItem(key); } catch { /* Private mode. */ } }

/** The person running the service. Remembers the church on this device, so next Sunday opens straight to Start. */
export function Operator() {
  const [slug, setSlug] = useState(() => read('gather-church'));
  const choose = useCallback((next: string) => { write('gather-church', next); setSlug(next); }, []);
  if (!slug) return <Onboarding onReady={choose} />;
  return <Church key={slug} slug={slug} leave={() => choose('')} />;
}

function Church({ slug, leave }: { slug: string; leave: () => void }) {
  const room = useRoom(slug, 'operator');
  useEffect(() => { if (room.error === 'notfound') leave(); }, [room.error]);
  if (!room.state) return <div className="screen" />;
  if (room.state.role !== 'operator') return <Claim slug={slug} churchName={room.state.settings.churchName} onDone={room.reconnect} leave={leave} />;
  return <Console room={room} state={room.state} leave={leave} />;
}

// ---------- first visit ----------
function Shell({ children }: { children: React.ReactNode }) {
  const { ui, setUi } = useI18n();
  return <div className="screen door">
    <header className="bar"><Mark /><div className="bar-right"><button className="link" onClick={() => setUi(otherLanguage(ui))}>{languageName(otherLanguage(ui))}</button></div></header>
    <main className="door-main">{children}</main>
  </div>;
}

function PinInput({ value, onChange, label }: { value: string; onChange: (value: string) => void; label: string }) {
  return <label className="field"><span>{label}</span><input className="pin" inputMode="numeric" autoComplete="off" pattern="[0-9]*" maxLength={6} placeholder="••••••" value={value} onChange={event => onChange(event.target.value.replace(/\D/g, '').slice(0, 6))} /></label>;
}

function Onboarding({ onReady }: { onReady: (slug: string) => void }) {
  const { t } = useI18n();
  const [mode, setMode] = useState<'create' | 'join'>('create');
  const [name, setName] = useState(''), [slug, setSlug] = useState(''), [edited, setEdited] = useState(false), [pin, setPin] = useState(''), [code, setCode] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [config, setConfig] = useState<Config>({ openaiConfigured: true, setupCodeRequired: false });
  useEffect(() => { api<Config>('/api/config').then(setConfig).catch(() => {}); }, []);
  const link = edited ? slug : slugify(name);
  const valid = slugPattern.test(link) && pin.length === 6 && (mode === 'join' || name.trim().length > 1);
  async function submit(event: React.FormEvent) {
    event.preventDefault(); if (!valid || busy) return;
    setBusy(true); setError('');
    try {
      if (mode === 'create') await post('/api/churches', { name: name.trim(), slug: link, pin, setupCode: code });
      else await post(roomPath(link, '/claim'), { pin });
      onReady(link);
    } catch (problem) { setError(messageOf(problem)); }
    finally { setBusy(false); }
  }
  return <Shell>
    <form className="door-form" onSubmit={submit}>
      <h1>{mode === 'create' ? t('setupTitle') : t('joinTitle')}</h1>
      <p className="door-sub">{mode === 'create' ? t('setupSub') : t('joinSub')}</p>
      {mode === 'create' && <label className="field"><span>{t('churchName')}</span><input autoFocus maxLength={70} value={name} onChange={event => setName(event.target.value)} placeholder="Grace Community" /></label>}
      <label className="field"><span>{mode === 'create' ? t('yourLink') : t('linkName')}</span>
        <span className="link-input"><i>{location.host}/</i><input maxLength={32} value={link} autoCapitalize="none" autoCorrect="off" spellCheck={false} onChange={event => { setEdited(true); setSlug(event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '')); }} placeholder="grace" /></span>
      </label>
      <PinInput value={pin} onChange={setPin} label={t('pin')} />
      {mode === 'create' && <p className="hint">{t('pinHelp')}</p>}
      {mode === 'create' && config.setupCodeRequired && <label className="field"><span>{t('setupCode')}</span><input value={code} onChange={event => setCode(event.target.value)} autoComplete="off" /></label>}
      {error && <Notice onClose={() => setError('')}>{error}</Notice>}
      <button className="go" disabled={!valid || busy}>{busy ? t('creating') : mode === 'create' ? t('createChurch') : t('continue')}</button>
      <button type="button" className="link center" onClick={() => { setMode(mode === 'create' ? 'join' : 'create'); setError(''); }}>{mode === 'create' ? t('haveOne') : t('newOne')}</button>
    </form>
  </Shell>;
}

function Claim({ slug, churchName, onDone, leave }: { slug: string; churchName: string; onDone: () => void; leave: () => void }) {
  const { t } = useI18n();
  const [pin, setPin] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function submit(event: React.FormEvent) {
    event.preventDefault(); if (pin.length !== 6 || busy) return;
    setBusy(true); setError('');
    try { await post(roomPath(slug, '/claim'), { pin }); onDone(); } catch (problem) { setError(messageOf(problem)); setBusy(false); }
  }
  return <Shell>
    <form className="door-form" onSubmit={submit}>
      <h1>{t('claimTitle', { church: churchName })}</h1>
      <PinInput value={pin} onChange={setPin} label={t('pin')} />
      {error && <Notice onClose={() => setError('')}>{error}</Notice>}
      <button className="go" disabled={pin.length !== 6 || busy}>{t('continue')}</button>
      <button type="button" className="link center" onClick={leave}>{t('differentChurch')}</button>
    </form>
  </Shell>;
}

// ---------- the console ----------
type MicMode = 'computer' | 'phone';

function Console({ room, state, leave }: { room: RoomHandle; state: RoomState; leave: () => void }) {
  const [path, setPath] = useState(location.pathname);
  const navigate = useCallback((to: string) => { history.pushState({}, '', to); setPath(to); }, []);
  useEffect(() => { const back = () => setPath(location.pathname); window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  useEffect(() => { document.title = `${state.settings.churchName} · Gather`; }, [state.settings.churchName]);
  // A phone that runs the service is its own microphone: same simple screen as a paired phone.
  const [phone] = useState(isPhone);
  // Setup is for before the service. While live, this device may be the microphone, so the console stays up.
  const busy = state.status === 'live' || state.status === 'paused';
  if (path === '/setup' && !busy) return <Setup room={room} state={state} back={() => navigate('/')} leave={leave} />;
  if (phone) return <PhoneConsole room={room} state={state} openSetup={() => navigate('/setup')} />;
  return <Desk room={room} state={state} openSetup={() => navigate('/setup')} />;
}

function PhoneConsole({ room, state, openSetup }: { room: RoomHandle; state: RoomState; openSetup: () => void }) {
  const { t } = useI18n();
  return <MicScreen room={room} state={state} editable corner={<button className="link" onClick={openSetup}>{t('churchSetup')}</button>} />;
}

function Desk({ room, state, openSetup }: { room: RoomHandle; state: RoomState; openSetup: () => void }) {
  const [micMode, setMode] = useState<MicMode>(() => (read('gather-mic-mode') === 'phone' ? 'phone' : 'computer'));
  const [deviceId, setDevice] = useState(() => read('gather-mic-device'));
  const setMicMode = (mode: MicMode) => { write('gather-mic-mode', mode); setMode(mode); };
  const setDeviceId = (id: string) => { write('gather-mic-device', id); setDevice(id); };
  const mic = useMic({ slug: state.slug, deviceId, placement: state.settings.micPlacement }, room.send);
  const wanted = useWanted(state.slug);
  useMicFollowsService(room, state, mic, wanted);
  const [error, setError] = useState('');

  // The sample sermon lives here so it keeps playing while the view changes from Start to Live.
  const stopSample = useRef<(() => void) | null>(null);
  const [sample, setSample] = useState(false);
  useEffect(() => { if (state.status !== 'live' && stopSample.current) { stopSample.current(); stopSample.current = null; setSample(false); } }, [state.status]);
  useEffect(() => () => stopSample.current?.(), []);
  useEffect(() => {
    if (read('gather-sample') !== state.slug) return;
    write('gather-sample', '');
    room.control('start').then(() => { stopSample.current = playSample(room.send, state.sourceLanguage); setSample(true); }).catch(problem => setError(messageOf(problem)));
  }, []);

  const live = state.status === 'live' || state.status === 'paused';
  const props = { room, state, mic, micMode, wanted, error, setError };
  return live
    ? <LiveView {...props} sample={sample} />
    : <StartView {...props} setMicMode={setMicMode} deviceId={deviceId} setDeviceId={setDeviceId} openSetup={openSetup} />;
}

interface ViewProps {
  room: RoomHandle; state: RoomState; mic: MicHandle; micMode: MicMode;
  wanted: { current: boolean }; error: string; setError: (message: string) => void;
}

/** Listens to the chosen microphone before the service, so the level can be checked without starting anything. */
function useMicPreview(enabled: boolean, deviceId: string) {
  const [level, setLevel] = useState(0);
  const [permission, setPermission] = useState<'unknown' | 'granted' | 'denied'>('unknown');
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [asked, setAsked] = useState(0);
  useEffect(() => {
    let alive = true;
    navigator.permissions?.query({ name: 'microphone' as PermissionName }).then(status => { if (alive && status.state !== 'prompt') setPermission(status.state); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  useEffect(() => {
    if (!enabled || (permission !== 'granted' && !asked)) return;
    let stream: MediaStream | undefined, context: AudioContext | undefined, timer: ReturnType<typeof setInterval>, alive = true;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: deviceId ? { deviceId: { ideal: deviceId } } : true });
        if (!alive) { stream.getTracks().forEach(track => track.stop()); return; }
        setPermission('granted');
        setDevices((await navigator.mediaDevices.enumerateDevices()).filter(device => device.kind === 'audioinput' && device.deviceId));
        context = new AudioContext();
        const analyser = context.createAnalyser(); analyser.fftSize = 512;
        context.createMediaStreamSource(stream).connect(analyser);
        const data = new Uint8Array(analyser.fftSize);
        timer = setInterval(() => {
          analyser.getByteTimeDomainData(data);
          let sum = 0; for (const value of data) sum += ((value - 128) / 128) ** 2;
          setLevel(Math.min(1, Math.sqrt(sum / data.length) * 5));
        }, 100);
      } catch (problem) { if (alive && (problem as DOMException)?.name === 'NotAllowedError') setPermission('denied'); }
    })();
    return () => { alive = false; clearInterval(timer); stream?.getTracks().forEach(track => track.stop()); void context?.close().catch(() => {}); setLevel(0); };
  }, [enabled, deviceId, permission === 'granted', asked]);
  return { level, permission, devices, ask: () => setAsked(value => value + 1) };
}

function TopRight({ state, openSetup }: { state: RoomState; openSetup?: () => void }) {
  const { t, ui, setUi } = useI18n();
  return <div className="bar-right"><b>{state.settings.churchName}</b>{openSetup && <button className="link" onClick={openSetup}>{t('churchSetup')}</button>}<button className="link" onClick={() => setUi(otherLanguage(ui))}>{languageName(otherLanguage(ui))}</button></div>;
}

function StartView({ room, state, mic, micMode, setMicMode, deviceId, setDeviceId, wanted, error, setError, openSetup }: ViewProps & { setMicMode: (mode: MicMode) => void; deviceId: string; setDeviceId: (id: string) => void; openSetup: () => void }) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const preview = useMicPreview(micMode === 'computer' && !busy, deviceId);
  const [pair, setPair] = useState<{ code: string } | null>(null);
  const [openai, setOpenai] = useState<boolean | null>(null);
  const [copied, setCopied] = useState(false);
  const presence = state.presence;
  const readLink = `${location.host}/${state.slug}`;

  useEffect(() => { api<{ openai: boolean }>('/api/check').then(result => setOpenai(result.openai)).catch(() => setOpenai(false)); }, []);
  // A fresh pairing code whenever the phone option is showing. Codes last ten minutes.
  useEffect(() => {
    if (micMode !== 'phone') { setPair(null); return; }
    let alive = true;
    const fetchCode = () => post<{ code: string }>(roomPath(state.slug, '/pair')).then(next => { if (alive) setPair(next); }).catch(problem => { if (alive) setError(messageOf(problem)); });
    void fetchCode();
    const timer = setInterval(fetchCode, 8 * 60_000);
    return () => { alive = false; clearInterval(timer); };
  }, [micMode, state.slug, presence?.phones]);

  const setSource = (language: Language) => { if (language !== state.sourceLanguage) patch(roomPath(state.slug, '/settings'), { sourceLanguage: language }).catch(problem => setError(messageOf(problem))); };
  const start = useCallback(async () => {
    if (busy) return;
    setBusy(true); setError('');
    try { await mic.prepare(); wanted.current = true; await room.control('start'); await mic.start(); }
    catch (problem) { wanted.current = false; setError(messageOf(problem)); setBusy(false); }
  }, [busy, mic, room]);
  useEffect(() => {
    if (micMode !== 'computer') return;
    const key = (event: KeyboardEvent) => { if (event.code === 'Space' && !(event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement || event.target instanceof HTMLButtonElement)) { event.preventDefault(); void start(); } };
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key);
  }, [micMode, start]);

  const deviceLabel = preview.devices.find(device => device.deviceId === deviceId)?.label || preview.devices[0]?.label || t('defaultMic');
  const tidy = (label: string) => label.replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, '');
  return <div className="screen">
    <header className="bar"><Mark /><TopRight state={state} openSetup={openSetup} /></header>
    <main className="start">
      <div>
        <h1 className="say">{t('speaking')} <LanguageSelect label={t('speaking')} value={state.sourceLanguage} onChange={setSource} /><br />{t('roomReads')} <LanguageSelect label={t('roomReads')} value={state.targetLanguage} onChange={language => setSource(otherLanguage(language))} /></h1>
        <button className="swap" onClick={() => setSource(state.targetLanguage)}><ArrowLeftRight size={19} />{t('swap')}</button>
        <div className="mic-choice" role="radiogroup" aria-label={t('microphone')}>
          <button className={`opt ${micMode === 'computer' ? 'on' : ''}`} role="radio" aria-checked={micMode === 'computer'} onClick={() => setMicMode('computer')}>
            <span className="ico"><Laptop size={24} /></span><span><strong>{t('thisComputer')}</strong><small>{tidy(deviceLabel)}</small></span>{micMode === 'computer' && <span className="tick"><Check size={16} strokeWidth={3} /></span>}
          </button>
          <button className={`opt ${micMode === 'phone' ? 'on' : ''}`} role="radio" aria-checked={micMode === 'phone'} onClick={() => setMicMode('phone')}>
            <span className="ico"><Smartphone size={24} /></span><span><strong>{t('myPhone')}</strong><small>{t('setOnPulpit')}</small></span>{micMode === 'phone' && <span className="tick"><Check size={16} strokeWidth={3} /></span>}
          </button>
        </div>
        {micMode === 'computer' && preview.devices.length > 1 && <label className="device"><span>{t('chooseMic')}</span><select value={deviceId} onChange={event => setDeviceId(event.target.value)}><option value="">{tidy(preview.devices[0].label) || t('defaultMic')}</option>{preview.devices.slice(1).map(device => <option key={device.deviceId} value={device.deviceId}>{tidy(device.label)}</option>)}</select></label>}
        {error && <Notice onClose={() => setError('')}>{error}</Notice>}
        {micMode === 'computer' ? <>
          <button className="go" onClick={start} disabled={busy}><Mic size={28} />{busy ? t('starting') : t('startPreaching')}</button>
          <p className="go-note"><span>{t('startNote')}</span><span>{t('orPress')} <kbd>{t('space')}</kbd></span></p>
        </> : <div className="pair">
          {pair ? <Qr value={`${location.origin}/${state.slug}/mic#${pair.code}`} /> : <span className="qr" />}
          <div><h2>{t('scanTitle')}</h2><p>{t('scanBody')}</p><p className="wait"><i className="pulse" />{presence?.phones ? t('phoneReady') : t('waitingPhone')}</p></div>
        </div>}
      </div>
      <aside className="ready">
        <ScreenPreview state={state} />
        <p className="tv-label"><Dot on={Boolean(presence?.screens)} />{presence?.screens ? t('screenShowing') : t('screenWillShow')}</p>
        <Checks>
          {micMode === 'computer'
            ? <Row label={t('microphone')}>{preview.permission === 'granted' ? <><Meter level={preview.level} />{preview.level > 0.04 ? t('hearingYou') : t('saySomething')}</> : <button className="link" onClick={preview.ask}>{t('allowMic')}</button>}</Row>
            : <Row label={t('microphone')} dim={!presence?.phones}>{presence?.phones ? t('phoneConnected') : t('waitingForPhone')}<Dot on={Boolean(presence?.phones)} /></Row>}
          <Row label={t('bigScreen')}>{presence?.screens ? <>{t('connected')}<Dot /></> : <a className="link" href={`/${state.slug}/screen`} target="_blank" rel="noreferrer">{t('openIt')}</a>}</Row>
          <Row label={t('translation')} dim={openai === false}>{openai === null ? t('checking') : openai ? t('ready') : t('unreachable')}<Dot on={Boolean(openai)} /></Row>
          <Row label={t('readAlongLink')}><button className="link plain" onClick={() => { void navigator.clipboard?.writeText(`${location.origin}/${state.slug}`).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1600); }); }}>{copied ? t('copied') : readLink}</button></Row>
        </Checks>
      </aside>
    </main>
  </div>;
}

/** True once `value` has stayed true for `ms`. Stops a warning from flashing during a normal start. */
function useSettled(value: boolean, ms: number): boolean {
  const [settled, setSettled] = useState(false);
  useEffect(() => { if (!value) { setSettled(false); return; } const timer = setTimeout(() => setSettled(true), ms); return () => clearTimeout(timer); }, [value, ms]);
  return settled && value;
}

function micWord(state: MicState, t: ReturnType<typeof useI18n>['t']): string {
  return state === 'live' ? t('good') : state === 'muted' ? t('muted') : state === 'reconnecting' ? t('reconnecting') : state === 'connecting' ? t('connecting') : t('off');
}

function LiveView({ room, state, mic, micMode, wanted, error, setError, sample }: ViewProps & { sample: boolean }) {
  const { t } = useI18n();
  const clock = useServiceClock(room);
  const [ending, setEnding] = useState(false), [busy, setBusy] = useState(false);
  const caption = captionOf(state);
  const presence = state.presence;
  const paused = state.status === 'paused';
  // The microphone is whichever device is actually sending: this computer, or a phone that took over.
  const here = mic.state !== 'off';
  const remote = presence?.mic;
  const micState: MicState = sample ? 'off' : here ? mic.state : remote?.state || 'off';
  const micLevel = micState !== 'live' ? 0 : here ? mic.level : remote?.level || 0;
  const micName = here ? mic.name || t('thisComputer') : remote?.name || t('microphone');
  const silent = useSettled(!sample && !paused && micState === 'off' && !room.replaced, 3000);
  const target = languageName(state.targetLanguage);

  const act = async (action: () => Promise<void>) => { setBusy(true); try { await action(); } catch (problem) { setError(messageOf(problem)); } finally { setBusy(false); } };
  const togglePause = () => act(async () => { if (paused) { wanted.current = micMode === 'computer' && !sample; await room.control('resume'); } else await room.control('pause'); });
  const end = () => act(async () => { wanted.current = false; mic.stop(); await room.control('stop'); });
  const turnOn = () => act(async () => { await mic.prepare(); wanted.current = true; await mic.start(); });
  const swap = () => patch(roomPath(state.slug, '/settings'), { sourceLanguage: state.targetLanguage }).catch(problem => setError(messageOf(problem)));

  return <div className="screen">
    <header className="bar">
      <Mark />
      <div className={`live-pill ${paused ? 'lost' : ''}`}><Dot on={!paused} />{paused ? t('paused') : <>{t('live')} <span>{clock}</span></>}</div>
      <div className="bar-right"><b>{state.settings.churchName}</b>
        {ending ? <span className="confirm">{t('endConfirm')} <button className="link strong" onClick={end}>{t('endYes')}</button><button className="link" onClick={() => setEnding(false)}>{t('endNo')}</button></span>
          : <button className="link" onClick={() => setEnding(true)}>{t('endService')}</button>}
      </div>
    </header>
    <div className="livegrid">
      <div className="stage">
        <p className="stage-label"><Dot on={!paused && !state.blank} />{state.blank ? t('screenHidden') : paused ? t('pausedBody') : t('onScreenNow', { lang: target })}</p>
        {sample && <Notice>{t('sampleBanner')}</Notice>}
        {room.replaced && <Notice onClose={room.clearReplaced}>{t('replaced')}</Notice>}
        {silent && <Notice>{t('micOff')} <button className="link strong" onClick={turnOn}>{t('turnOn')}</button></Notice>}
        {here && mic.state === 'reconnecting' && mic.problem && <Notice>{mic.problem}</Notice>}
        {error && <Notice onClose={() => setError('')}>{error}</Notice>}
        <div className="stage-text">
          {caption.current ? <>
            {caption.previous && <p className="prev" lang={state.targetLanguage}>{caption.previous}</p>}
            <p className="now" lang={state.targetLanguage}><Words text={caption.current} fresh={caption.isLive} lineKey={caption.lineKey} /></p>
            {caption.original && <p className="orig" lang={state.sourceLanguage}>{caption.original}</p>}
          </> : <p className="prev">{t('waitingWords')}</p>}
        </div>
        <div className="dock">
          <div className="src"><Meter level={micLevel} />{sample ? t('sampleShort') : micName}{!sample && micState !== 'live' && <em>{micWord(micState, t)}</em>}</div>
          <button className="btn quiet" onClick={swap}><ArrowLeftRight size={20} />{t('swap')}</button>
          <button className="btn" disabled={busy} onClick={() => act(() => room.control(state.blank ? 'unblank' : 'blank'))}>{state.blank ? <Eye size={20} /> : <EyeOff size={20} />}{state.blank ? t('showScreen') : t('hideScreen')}</button>
          <button className="btn solid" disabled={busy} onClick={togglePause}>{paused ? <Play size={20} /> : <Pause size={20} />}{paused ? t('resume') : t('pause')}</button>
        </div>
      </div>
      <aside className="rail">
        <h3><span>{t('bigScreen')}</span>{presence?.screens ? <span>{t('connected')}<Dot /></span> : <a className="link" href={`/${state.slug}/screen`} target="_blank" rel="noreferrer">{t('openIt')}</a>}</h3>
        <ScreenPreview state={state} />
        <Checks>
          <Row label={t('microphone')} dim={micState !== 'live'}>{sample ? t('off') : micWord(micState, t)}<Dot on={micState === 'live'} /></Row>
          <Row label={t('connection')} dim={!room.connected}>{room.connected ? t('good') : t('reconnecting')}<Dot on={room.connected} /></Row>
        </Checks>
        <div className="follow"><Qr value={`${location.origin}/${state.slug}`} /><div><strong>{presence?.readers || 0}</strong><span>{presence?.readers === 1 ? t('phoneReading') : t('phonesReading')}</span></div></div>
      </aside>
    </div>
  </div>;
}

// ---------- church setup, visited once ----------
function Setup({ room, state, back, leave }: { room: RoomHandle; state: RoomState; back: () => void; leave: () => void }) {
  const { t, ui, setUi } = useI18n();
  const [name, setName] = useState(state.settings.churchName), [size, setSize] = useState(state.settings.textSize), [pin, setPin] = useState('');
  const [saved, setSaved] = useState(''), [error, setError] = useState(''), [copied, setCopied] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const save = async (body: Record<string, unknown>, key: string) => {
    setError('');
    try { await patch(roomPath(state.slug, '/settings'), body); setSaved(key); setTimeout(() => setSaved(current => (current === key ? '' : current)), 1600); }
    catch (problem) { setError(messageOf(problem)); }
  };
  async function upload(event: React.ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0]; event.target.value = '';
    if (!selected) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(selected.type) || selected.size > 5 * 1024 * 1024) { setError(t('logoTooBig')); return; }
    try {
      const bitmap = await createImageBitmap(selected);
      const scale = Math.min(1, 400 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas'); canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
      canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height); bitmap.close();
      await save({ logo: canvas.toDataURL('image/png') }, 'logo');
    } catch { setError(t('logoTooBig')); }
  }
  const copy = (text: string, key: string) => { void navigator.clipboard?.writeText(text).then(() => { setCopied(key); setTimeout(() => setCopied(''), 1600); }); };
  const tag = (key: string) => saved === key && <em className="saved">{t('saved')}</em>;
  const placements: Array<[MicPlacement, string]> = [['room', t('micRoom')], ['close', t('micClose')], ['board', t('micBoard')]];
  const links: Array<[string, string, string]> = [['room', t('forRoom'), `${location.origin}/${state.slug}`], ['screen', t('forScreen'), `${location.origin}/${state.slug}/screen`]];
  const busyService = state.status === 'live' || state.status === 'paused';
  return <div className="screen setup">
    <header className="bar"><Mark /><div className="bar-right"><button className="btn solid small" onClick={back}>{t('done')}</button></div></header>
    <main className="setup-main">
      <h1>{t('churchSetup')}</h1>
      {error && <Notice onClose={() => setError('')}>{error}</Notice>}
      <div className="rows">
        <div className="row"><label htmlFor="church-name">{t('churchName')}</label><div><input id="church-name" maxLength={70} value={name} onChange={event => setName(event.target.value)} onBlur={() => { if (name.trim() && name.trim() !== state.settings.churchName) void save({ churchName: name.trim() }, 'name'); }} />{tag('name')}</div></div>
        <div className="row"><span>{t('logo')}</span><div className="logo-row">
          {state.settings.logoVersion ? <img src={`/api/rooms/${state.slug}/logo?v=${state.settings.logoVersion}`} alt="" /> : <span className="muted">{t('noLogo')}</span>}
          <button className="btn small" onClick={() => file.current?.click()}>{t('upload')}</button>
          {state.settings.logoVersion > 0 && <button className="link" onClick={() => save({ logo: null }, 'logo')}>{t('remove')}</button>}
          <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={upload} />{tag('logo')}
        </div></div>
        <div className="row"><label htmlFor="text-size">{t('textSize')}</label><div><input id="text-size" type="range" min={70} max={140} step={5} value={size} onChange={event => setSize(Number(event.target.value))} onPointerUp={() => save({ textSize: size }, 'size')} onKeyUp={() => save({ textSize: size }, 'size')} /><b className="value">{size}%</b>{tag('size')}</div></div>
        <div className="row"><span>{t('showOriginal')}</span><div><button role="switch" aria-checked={state.settings.showOriginal} className={`switch ${state.settings.showOriginal ? 'on' : ''}`} onClick={() => save({ showOriginal: !state.settings.showOriginal }, 'original')}><i /></button>{tag('original')}</div></div>
        <div className="row top"><span>{t('micWhere')}</span><div className="choices" role="radiogroup">{placements.map(([value, label]) => <button key={value} role="radio" aria-checked={state.settings.micPlacement === value} className={state.settings.micPlacement === value ? 'on' : ''} onClick={() => save({ micPlacement: value }, 'mic')}><i />{label}</button>)}{tag('mic')}</div></div>
        <div className="row"><span>{t('gatherLanguage')}</span><div className="seg">{(['en', 'es'] as const).map(code => <button key={code} className={ui === code ? 'on' : ''} aria-pressed={ui === code} onClick={() => setUi(code)}>{languageName(code)}</button>)}</div></div>
        <div className="row"><label htmlFor="new-pin">{t('newPin')}</label><div><input id="new-pin" className="pin" inputMode="numeric" maxLength={6} placeholder="••••••" value={pin} onChange={event => setPin(event.target.value.replace(/\D/g, '').slice(0, 6))} /><button className="btn small" disabled={pin.length !== 6} onClick={() => save({ pin }, 'pin').then(() => setPin(''))}>{t('changePin')}</button>{tag('pin')}</div></div>
        <div className="row top"><span>{t('links')}</span><div className="links">{links.map(([key, label, url]) => <button key={key} onClick={() => copy(url, key)}><small>{label}</small><span>{url.replace(/^https?:\/\//, '')}</span><em>{copied === key ? t('copied') : t('copy')}</em></button>)}</div></div>
        <div className="row top"><span>{t('sample')}</span><div className="sample"><p>{t('sampleHelp')}</p><button className="btn small" disabled={busyService} onClick={() => { write('gather-sample', state.slug); back(); }}><Play size={16} />{t('sample')}</button></div></div>
      </div>
      <button className="link" onClick={leave}>{t('differentChurch')}</button>
    </main>
  </div>;
}

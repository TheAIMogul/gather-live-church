import { useCallback, useEffect, useRef, useState } from 'react';
import { AppWindow, ArrowLeftRight, Cable, Check, EyeOff, Eye, Laptop, Mic, Pause, Play, Plus, Smartphone, X } from 'lucide-react';
import { api, messageOf, patch, post, roomPath, type Config } from './api';
import { useRoom, useServiceClock, type RoomHandle } from './room';
import { useMic, type MicHandle } from './microphone';
import { MicScreen, useMicFollowsService, useWanted } from './PhoneMic';
import { BigScreen } from './BigScreen';
import { isPhone as isPhoneAgent, openPlacement, read, write } from './device';
import { EndingNotice } from './Ending';
import { useMicPreview } from './preview';
import { lines, playSample } from './sample';
import { canFloat, useFloatingStrip } from './Strip';
import { Check as Row, Checks, Dot, LanguageSelect, Mark, Meter, Notice, Qr } from './ui';
import { languageName, useI18n } from './i18n';
import { themeNames, themeOf, themes } from '../shared/theme';
import { MAX_WORDS } from '../shared/words';
import { otherLanguage, slugify, slugPattern, type Correction, type Language, type MicPlacement, type MicState, type RoomState, type Segment } from '../shared/types';

const isPhone = () => isPhoneAgent() || window.innerWidth < 700;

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
/** This computer's own microphone, a cable from the sound board into this computer, or a paired phone. */
type MicMode = 'computer' | 'board' | 'phone';

function Console({ room, state, leave }: { room: RoomHandle; state: RoomState; leave: () => void }) {
  const [path, setPath] = useState(location.pathname);
  const navigate = useCallback((to: string) => { history.pushState({}, '', to); setPath(to); }, []);
  useEffect(() => { const back = () => setPath(location.pathname); window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  useEffect(() => { document.title = `${state.settings.churchName} · Gather`; }, [state.settings.churchName]);
  // A phone that runs the service is its own microphone: same simple screen as a paired phone.
  const [phone] = useState(isPhone);
  // Setup is for before the service. While live, this device may be the microphone, so the console stays up.
  const busy = state.status === 'live' || state.status === 'paused';
  if (path === '/setup' && !busy) return <Setup state={state} back={() => navigate('/')} leave={leave} />;
  if (phone) return <PhoneConsole room={room} state={state} openSetup={() => navigate('/setup')} />;
  return <Desk room={room} state={state} openSetup={() => navigate('/setup')} />;
}

function PhoneConsole({ room, state, openSetup }: { room: RoomHandle; state: RoomState; openSetup: () => void }) {
  const { t } = useI18n();
  return <MicScreen room={room} state={state} editable corner={<button className="link" onClick={openSetup}>{t('churchSetup')}</button>} />;
}

function Desk({ room, state, openSetup }: { room: RoomHandle; state: RoomState; openSetup: () => void }) {
  const [micMode, setMode] = useState<MicMode>(() => {
    const saved = read('gather-mic-mode');
    return saved === 'phone' || saved === 'board' || saved === 'computer' ? saved : state.settings.micPlacement === 'board' ? 'board' : 'computer';
  });
  // The cable and the open microphone each remember their own input.
  const deviceKey = micMode === 'board' ? 'gather-line-device' : 'gather-mic-device';
  const [devices, setDevices] = useState<Record<string, string>>(() => ({ 'gather-mic-device': read('gather-mic-device'), 'gather-line-device': read('gather-line-device') }));
  const deviceId = devices[deviceKey];
  const setMicMode = (mode: MicMode) => { write('gather-mic-mode', mode); setMode(mode); };
  const setDeviceId = (id: string) => { write(deviceKey, id); setDevices(current => ({ ...current, [deviceKey]: id })); };
  const mic = useMic({ slug: state.slug, deviceId, placement: micMode === 'board' ? 'board' : openPlacement(state.settings) }, room.send);
  const wanted = useWanted(state.slug);
  useMicFollowsService(room, state, mic, wanted);
  const [error, setError] = useState('');
  // Lives here so the strip stays up while the view changes from Start to Live.
  const strip = useFloatingStrip(state, room.clockOffset);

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
  const float = () => { strip.toggle().catch(problem => setError(messageOf(problem))); };
  const props = { room, state, mic, micMode, wanted, error, setError, link: <ScreenLink state={state} floating={strip.open} onFloat={float} /> };
  return <>
    {live
      ? <LiveView {...props} sample={sample} />
      : <StartView {...props} setMicMode={setMicMode} deviceId={deviceId} setDeviceId={setDeviceId} openSetup={openSetup} />}
    {strip.portal}
  </>;
}

interface ViewProps {
  room: RoomHandle; state: RoomState; mic: MicHandle; micMode: MicMode;
  wanted: { current: boolean }; error: string; setError: (message: string) => void; link: React.ReactNode;
}

/** The one address the congregation's screen needs, and the way to put captions over slides on this computer. */
function ScreenLink({ state, floating, onFloat }: { state: RoomState; floating: boolean; onFloat: () => void }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  const url = `${location.origin}/${state.slug}`;
  const copy = () => { void navigator.clipboard?.writeText(url).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1600); }); };
  return <div className="screen-link">
    <p>{t('screenLink')}</p>
    <strong>{location.host}/<wbr />{state.slug}</strong>
    <div><a className="btn small solid" href={url} target="_blank" rel="noreferrer">{t('openScreen')}</a><button className="btn small" onClick={copy}>{copied ? t('copied') : t('copyLink')}</button></div>
    {canFloat() && <button className="float-link" aria-pressed={floating} onClick={onFloat}><AppWindow size={20} /><span><b>{floating ? t('floatClose') : t('floatOpen')}</b><small>{t('floatNote')}</small></span></button>}
  </div>;
}

function TopRight({ state, openSetup }: { state: RoomState; openSetup?: () => void }) {
  const { t, ui, setUi } = useI18n();
  return <div className="bar-right"><b>{state.settings.churchName}</b>{openSetup && <button className="link" onClick={openSetup}>{t('churchSetup')}</button>}<button className="link" onClick={() => setUi(otherLanguage(ui))}>{languageName(otherLanguage(ui))}</button></div>;
}

function StartView({ room, state, mic, micMode, setMicMode, deviceId, setDeviceId, wanted, error, setError, openSetup, link }: ViewProps & { setMicMode: (mode: MicMode) => void; deviceId: string; setDeviceId: (id: string) => void; openSetup: () => void }) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const board = micMode === 'board', here = micMode !== 'phone';
  const preview = useMicPreview(here && !busy, deviceId, board);
  const [pair, setPair] = useState<{ code: string } | null>(null);
  const [openai, setOpenai] = useState<boolean | null>(null);
  const presence = state.presence;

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

  const chosen = preview.inputs.find(input => input.id === deviceId);
  const external = preview.inputs.find(input => !input.builtIn && input.id !== 'default');
  // A cable that is plugged in is almost always the one input that is not built in. Pick it, and say so in the list.
  useEffect(() => { if (board && !chosen && external) setDeviceId(external.id); }, [board, chosen?.id, external?.id]);

  const setSource = (language: Language) => { if (language !== state.sourceLanguage) patch(roomPath(state.slug, '/settings'), { sourceLanguage: language }).catch(problem => setError(messageOf(problem))); };
  const start = useCallback(async () => {
    if (busy) return;
    setBusy(true); setError('');
    try { await mic.prepare(); wanted.current = true; await room.control('start'); await mic.start(); }
    catch (problem) { wanted.current = false; setError(messageOf(problem)); setBusy(false); }
  }, [busy, mic, room]);
  useEffect(() => {
    if (!here) return;
    const key = (event: KeyboardEvent) => { if (event.code === 'Space' && !(event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement || event.target instanceof HTMLButtonElement || event.target instanceof HTMLAnchorElement)) { event.preventDefault(); void start(); } };
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key);
  }, [here, start]);

  const options: Array<[MicMode, React.ReactNode, string, string]> = [
    ['computer', <Laptop size={24} />, t('thisComputer'), t('openMicNote')],
    ['board', <Cable size={24} />, t('soundBoard'), t('soundBoardNote')],
    ['phone', <Smartphone size={24} />, t('myPhone'), t('setOnPulpit')],
  ];
  const showPicker = here && preview.permission === 'granted' && (board ? preview.inputs.length > 0 : preview.inputs.length > 1);
  const hearing = preview.tooLoud && board ? t('tooLoud') : preview.level > 0.04 ? t('hearingYou') : board ? t('waitingSound') : t('saySomething');
  return <div className="screen">
    <header className="bar"><Mark /><TopRight state={state} openSetup={openSetup} /></header>
    <main className="start">
      <div>
        <h1 className="say">{t('speaking')} <LanguageSelect label={t('speaking')} value={state.sourceLanguage} onChange={setSource} /><br />{t('roomReads')} <LanguageSelect label={t('roomReads')} value={state.targetLanguage} onChange={language => setSource(otherLanguage(language))} /></h1>
        <button className="swap" onClick={() => setSource(state.targetLanguage)}><ArrowLeftRight size={19} />{t('swap')}</button>
        <div className="mic-choice" role="radiogroup" aria-label={t('microphone')}>
          {options.map(([mode, icon, title, note]) => <button key={mode} className={`opt ${micMode === mode ? 'on' : ''}`} role="radio" aria-checked={micMode === mode} onClick={() => setMicMode(mode)}>
            <span className="ico">{icon}</span>{micMode === mode && <span className="tick"><Check size={16} strokeWidth={3} /></span>}<strong>{title}</strong><small>{note}</small>
          </button>)}
        </div>
        {showPicker && <label className="device"><span>{board ? t('whichInput') : t('chooseMic')}</span><select value={chosen ? deviceId : ''} onChange={event => setDeviceId(event.target.value)}>{(!chosen || !board) && <option value="">{board ? t('chooseInput') : t('defaultMic')}</option>}{preview.inputs.filter(input => input.id !== 'default').map(input => <option key={input.id} value={input.id}>{input.label}</option>)}</select></label>}
        {board && preview.permission === 'granted' && !external && <p className="hint">{t('noCable')}</p>}
        {state.endedBy && <Notice>{t(state.endedBy === 'quiet' ? 'endedQuiet' : 'endedLong')}</Notice>}
        {error && <Notice onClose={() => setError('')}>{error}</Notice>}
        {here ? <>
          <button className="go" onClick={start} disabled={busy}><Mic size={28} />{busy ? t('starting') : t('startPreaching')}</button>
          <p className="go-note"><span>{t('startNote')}</span><span>{t('orPress')} <kbd>{t('space')}</kbd></span></p>
        </> : <div className="pair">
          {pair ? <Qr value={`${location.origin}/${state.slug}/mic#${pair.code}`} /> : <span className="qr" />}
          <div><h2>{t('scanTitle')}</h2><p>{t('scanBody')}</p><p className="wait"><i className="pulse" />{presence?.phones ? t('phoneReady') : t('waitingPhone')}</p></div>
        </div>}
      </div>
      <aside className="ready">
        <div className="tv"><BigScreen state={state} clockOffset={room.clockOffset} /></div>
        {link}
        <Checks>
          {here
            ? <Row label={board ? t('soundIn') : t('microphone')}>{preview.permission === 'granted' ? <><Meter level={preview.level} />{hearing}</> : preview.permission === 'denied' ? t('micBlocked') : <button className="link strong" onClick={preview.ask}>{t('allowMic')}</button>}</Row>
            : <Row label={t('microphone')} dim={!presence?.phones}>{presence?.phones ? t('phoneConnected') : t('waitingForPhone')}<Dot on={Boolean(presence?.phones)} /></Row>}
          <Row label={t('bigScreen')} dim={!presence?.screens}>{presence?.screens ? t('connected') : t('notOpen')}<Dot on={Boolean(presence?.screens)} /></Row>
          <Row label={t('translation')} dim={openai === false}>{openai === null ? t('checking') : openai ? t('ready') : t('unreachable')}<Dot on={Boolean(openai)} /></Row>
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

function LiveView({ room, state, mic, micMode, wanted, error, setError, sample, link }: ViewProps & { sample: boolean }) {
  const { t } = useI18n();
  const clock = useServiceClock(room);
  const [ending, setEnding] = useState(false), [busy, setBusy] = useState(false);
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
  const togglePause = () => act(async () => { if (paused) { wanted.current = micMode !== 'phone' && !sample; await room.control('resume'); } else await room.control('pause'); });
  const end = () => act(async () => { wanted.current = false; mic.stop(); await room.control('stop'); });
  const turnOn = () => act(async () => { await mic.prepare(); wanted.current = true; await mic.start(); });
  const swap = () => patch(roomPath(state.slug, '/settings'), { sourceLanguage: state.targetLanguage }).catch(problem => setError(messageOf(problem)));

  return <div className="screen on-air">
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
        <EndingNotice room={room} state={state} />
        {sample && <Notice>{t('sampleBanner')}</Notice>}
        {room.replaced && <Notice onClose={room.clearReplaced}>{t('replaced')}</Notice>}
        {silent && <Notice>{t('micOff')} <button className="link strong" onClick={turnOn}>{t('turnOn')}</button></Notice>}
        {here && mic.state === 'reconnecting' && mic.problem && <Notice>{mic.problem}</Notice>}
        {error && <Notice onClose={() => setError('')}>{error}</Notice>}
        <div className="stage-tv"><div className="tv"><BigScreen state={state} clockOffset={room.clockOffset} /></div></div>
        <div className="dock">
          <div className="src"><Meter level={micLevel} /><span>{sample ? t('sampleShort') : micName}</span>{!sample && micState !== 'live' && <em>{micWord(micState, t)}</em>}</div>
          <button className="btn quiet" onClick={swap}><ArrowLeftRight size={20} />{t('swap')}</button>
          <button className="btn" disabled={busy} onClick={() => act(() => room.control(state.blank ? 'unblank' : 'blank'))}>{state.blank ? <Eye size={20} /> : <EyeOff size={20} />}{state.blank ? t('showScreen') : t('hideScreen')}</button>
          <button className="btn solid" disabled={busy} onClick={togglePause}>{paused ? <Play size={20} /> : <Pause size={20} />}{paused ? t('resume') : t('pause')}</button>
        </div>
      </div>
      <aside className="rail">
        <Checks>
          <Row label={t('microphone')} dim={micState !== 'live'}>{sample ? t('off') : micWord(micState, t)}<Dot on={micState === 'live'} /></Row>
          <Row label={t('bigScreen')} dim={!presence?.screens}>{presence?.screens ? t('connected') : t('notOpen')}<Dot on={Boolean(presence?.screens)} /></Row>
          <Row label={t('connection')} dim={!room.connected}>{room.connected ? t('good') : t('reconnecting')}<Dot on={room.connected} /></Row>
        </Checks>
        {link}
      </aside>
    </div>
  </div>;
}

// ---------- church setup, visited once ----------
type PreviewView = 'welcome' | 'captions' | 'verse';
const demoVerse = 'Aunque ande en valle de sombra de muerte, no temeré mal alguno; porque tú estarás conmigo: tu vara y tu cayado me infundirán aliento.';
/** The real big screen, fed with sample lines, so a color or size can be judged before Sunday. */
function demoState(state: RoomState, view: PreviewView, settings: Partial<RoomState['settings']>): RoomState {
  const reads = state.targetLanguage;
  const segments: Segment[] = view === 'welcome' ? [] : lines.slice(0, 4).map((line, index) => ({
    id: `demo-${index}`, source: line[state.sourceLanguage], translation: line[reads], kind: 'speech', reference: null, timestamp: Date.now(),
    ...(view === 'verse' && line.reference ? { verse: reads === 'es' ? { label: 'Salmos 23:4', text: demoVerse } : { label: 'Psalm 23:4' } } : {}),
  }));
  return { ...state, settings: { ...state.settings, ...settings }, blank: false, status: view === 'welcome' ? 'idle' : 'live', live: { translation: '', source: '' }, segments };
}

/** Shrinks a picture until it is small enough to load quickly on the projector. */
async function shrink(file: File, longest: number, type: 'image/png' | 'image/jpeg', limit: number): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  try {
    for (let side = longest; side >= 200; side *= 0.8) {
      const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
      canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const url = canvas.toDataURL(type, 0.84);
      if (url.length <= limit) return url;
    }
  } finally { bitmap.close(); }
  throw new Error('too big');
}

function Upload({ onPick, onError, children }: { onPick: (file: File) => void; onError: () => void; children: React.ReactNode }) {
  const input = useRef<HTMLInputElement>(null);
  return <><button className="btn small" onClick={() => input.current?.click()}>{children}</button><input ref={input} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={event => {
    const file = event.target.files?.[0]; event.target.value = '';
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 20 * 1024 * 1024) onError(); else onPick(file);
  }} /></>;
}

function Switch({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  return <button role="switch" aria-label={label} aria-checked={on} className={`switch ${on ? 'on' : ''}`} onClick={() => onChange(!on)}><i /></button>;
}

/** Names the translator gets wrong, and what to show instead. Saved when both halves of a line are filled in. */
function WordList({ words, onSave }: { words: Correction[]; onSave: (words: Correction[]) => void }) {
  const { t } = useI18n();
  const [rows, setRows] = useState<Correction[]>(words.length ? words : [{ heard: '', shown: '' }]);
  const commit = (next: Correction[]) => {
    const full = next.map(row => ({ heard: row.heard.trim(), shown: row.shown.trim() })).filter(row => row.heard && row.shown);
    if (JSON.stringify(full) !== JSON.stringify(words)) onSave(full);
  };
  const change = (index: number, part: Partial<Correction>) => setRows(current => current.map((row, at) => (at === index ? { ...row, ...part } : row)));
  const remove = (index: number) => { const next = rows.filter((_, at) => at !== index); setRows(next.length ? next : [{ heard: '', shown: '' }]); commit(next); };
  return <div className="words">
    <p>{t('wordsHelp')}</p>
    <div className="word-head"><span>{t('wordHeard')}</span><span>{t('wordShown')}</span></div>
    {rows.map((row, index) => <div className="word-row" key={index}>
      <input aria-label={t('wordHeard')} maxLength={60} placeholder="Pastor Mica" value={row.heard} onChange={event => change(index, { heard: event.target.value })} onBlur={() => commit(rows)} />
      <input aria-label={t('wordShown')} maxLength={60} placeholder="Pastor Micah" value={row.shown} onChange={event => change(index, { shown: event.target.value })} onBlur={() => commit(rows)} />
      <button aria-label={t('remove')} onClick={() => remove(index)}><X size={18} /></button>
    </div>)}
    {rows.length < MAX_WORDS && <button className="link add" onClick={() => setRows([...rows, { heard: '', shown: '' }])}><Plus size={18} />{t('wordAdd')}</button>}
  </div>;
}

function Setup({ state, back, leave }: { state: RoomState; back: () => void; leave: () => void }) {
  const { t, ui, setUi } = useI18n();
  const { settings } = state;
  const [name, setName] = useState(settings.churchName), [size, setSize] = useState(settings.textSize), [color, setColor] = useState(settings.color), [pin, setPin] = useState('');
  const [saved, setSaved] = useState(''), [error, setError] = useState(''), [copied, setCopied] = useState('');
  const [view, setView] = useState<PreviewView>('welcome');
  const save = async (body: Record<string, unknown>, key: string) => {
    setError('');
    try { await patch(roomPath(state.slug, '/settings'), body); setSaved(key); setTimeout(() => setSaved(current => (current === key ? '' : current)), 1600); }
    catch (problem) { setError(messageOf(problem)); }
  };
  // The color picker reports every shade the pointer crosses, so wait until it settles.
  const settle = useRef<ReturnType<typeof setTimeout>>(undefined);
  const chooseColor = (next: string, wait = 0) => { setColor(next); clearTimeout(settle.current); settle.current = setTimeout(() => void save({ color: next }, 'color'), wait); };
  const upload = (key: 'logo' | 'picture') => async (file: File) => {
    try { await save({ [key]: key === 'logo' ? await shrink(file, 400, 'image/png', 700_000) : await shrink(file, 1920, 'image/jpeg', 1_500_000) }, key); if (key === 'picture') setView('welcome'); }
    catch { setError(t('imageTooBig')); }
  };
  const copy = (text: string, key: string) => { void navigator.clipboard?.writeText(text).then(() => { setCopied(key); setTimeout(() => setCopied(''), 1600); }); };
  const tag = (key: string) => saved === key && <em className="saved" role="status">{t('saved')}</em>;
  const placements: Array<[MicPlacement, string]> = [['room', t('micRoom')], ['close', t('micClose')]];
  const links: Array<[string, string, string]> = [['screen', t('forScreen'), `${location.origin}/${state.slug}`], ['strip', t('forStrip'), `${location.origin}/${state.slug}/strip`]];
  const views: Array<[PreviewView, string]> = [['welcome', t('viewWelcome')], ['captions', t('viewCaptions')], ['verse', t('viewVerse')]];
  const custom = !(color in themes);
  return <div className="screen setup">
    <header className="bar"><Mark /><div className="bar-right"><button className="btn solid small" onClick={back}>{t('done')}</button></div></header>
    <main className="setup-main">
      <h1>{t('churchSetup')}</h1>
      <aside className="setup-preview">
        <div className="tv"><BigScreen pinned state={demoState(state, view, { textSize: size, color, churchName: name.trim() || settings.churchName })} /></div>
        <div className="seg wide" role="group" aria-label={t('bigScreen')}>{views.map(([key, label]) => <button key={key} className={view === key ? 'on' : ''} aria-pressed={view === key} onClick={() => setView(key)}>{label}</button>)}</div>
      </aside>
      <div className="setup-form">
        {error && <Notice onClose={() => setError('')}>{error}</Notice>}
        <section>
          <h2>{t('bigScreen')}</h2>
          <div className="row"><label htmlFor="church-name">{t('churchName')}</label><div><input id="church-name" maxLength={70} value={name} onChange={event => setName(event.target.value)} onBlur={() => { if (name.trim() && name.trim() !== settings.churchName) void save({ churchName: name.trim() }, 'name'); }} />{tag('name')}</div></div>
          <div className="row"><span>{t('logo')}</span><div className="logo-row">
            {settings.logoVersion > 0 && <img src={`/api/rooms/${state.slug}/logo?v=${settings.logoVersion}`} alt="" />}
            <Upload onPick={upload('logo')} onError={() => setError(t('imageTooBig'))}>{settings.logoVersion ? t('change') : t('upload')}</Upload>
            {settings.logoVersion > 0 && <button className="link" onClick={() => save({ logo: null }, 'logo')}>{t('remove')}</button>}{tag('logo')}
          </div></div>
          <div className="row top"><span>{t('color')}</span><div className="colors" role="radiogroup" aria-label={t('color')}>
            {themeNames.map(key => <button key={key} role="radio" aria-checked={color === key} aria-label={t(`color_${key}`)} title={t(`color_${key}`)} className={color === key ? 'on' : ''} style={{ background: themes[key].bg }} onClick={() => chooseColor(key)}><i style={{ background: themes[key].accent }} /></button>)}
            <label className={`own ${custom ? 'on' : ''}`} style={custom ? { background: themeOf(color).bg } : undefined}><input type="color" aria-label={t('ownColor')} value={custom ? color : themes[color as keyof typeof themes].bg} onChange={event => chooseColor(event.target.value, 500)} />{!custom && <Plus size={18} />}</label>
            <p>{t('colorHelp')}</p>{tag('color')}
          </div></div>
          <div className="row"><span>{t('picture')}</span><div className="logo-row">
            {settings.pictureVersion > 0 && <img src={`/api/rooms/${state.slug}/picture?v=${settings.pictureVersion}`} alt="" />}
            <Upload onPick={upload('picture')} onError={() => setError(t('imageTooBig'))}>{settings.pictureVersion ? t('change') : t('upload')}</Upload>
            {settings.pictureVersion > 0 && <button className="link" onClick={() => save({ picture: null }, 'picture')}>{t('remove')}</button>}{tag('picture')}
          </div></div>
          <div className="row"><label htmlFor="text-size">{t('textSize')}</label><div><input id="text-size" type="range" min={70} max={140} step={5} value={size} onChange={event => { setSize(Number(event.target.value)); setView('captions'); }} onPointerUp={() => save({ textSize: size }, 'size')} onKeyUp={() => save({ textSize: size }, 'size')} /><b className="value">{size}%</b>{tag('size')}</div></div>
          <div className="row"><span>{t('showVerses')}<small>{t('showVersesHelp')}</small></span><div><Switch label={t('showVerses')} on={settings.showVerses} onChange={on => { if (on) setView('verse'); void save({ showVerses: on }, 'verses'); }} />{tag('verses')}</div></div>
          <div className="row"><span>{t('showOriginal')}<small>{t('showOriginalHelp')}</small></span><div><Switch label={t('showOriginal')} on={settings.showOriginal} onChange={on => { if (on) setView('captions'); void save({ showOriginal: on }, 'original'); }} />{tag('original')}</div></div>
        </section>
        <section>
          <h2>{t('wordsTitle')}</h2>
          <WordList words={settings.words} onSave={words => save({ words }, 'words')} />{tag('words')}
        </section>
        <section>
          <h2>{t('runningIt')}</h2>
          <div className="row top"><span>{t('micWhere')}<small>{t('micWhereHelp')}</small></span><div className="choices" role="radiogroup" aria-label={t('micWhere')}>{placements.map(([value, label]) => { const on = openPlacement(settings) === value; return <button key={value} role="radio" aria-checked={on} className={on ? 'on' : ''} onClick={() => save({ micPlacement: value }, 'mic')}><i />{label}</button>; })}{tag('mic')}</div></div>
          <div className="row top"><span>{t('links')}</span><div className="links">{links.map(([key, label, url]) => <button key={key} onClick={() => copy(url, key)}><small>{label}</small><span>{location.host}/<wbr />{url.slice(location.origin.length + 1)}</span><em>{copied === key ? t('copied') : t('copy')}</em></button>)}</div></div>
          <div className="row top"><span>{t('sample')}</span><div className="sample"><p>{t('sampleHelp')}</p><button className="btn small" onClick={() => { write('gather-sample', state.slug); back(); }}><Play size={16} />{t('sample')}</button></div></div>
          <div className="row"><span>{t('gatherLanguage')}</span><div className="seg">{(['en', 'es'] as const).map(code => <button key={code} className={ui === code ? 'on' : ''} aria-pressed={ui === code} onClick={() => setUi(code)}>{languageName(code)}</button>)}</div></div>
          <div className="row"><label htmlFor="new-pin">{t('newPin')}</label><div><input id="new-pin" className="pin" inputMode="numeric" maxLength={6} placeholder="••••••" value={pin} onChange={event => setPin(event.target.value.replace(/\D/g, '').slice(0, 6))} /><button className="btn small" disabled={pin.length !== 6} onClick={() => save({ pin }, 'pin').then(() => setPin(''))}>{t('changePin')}</button>{tag('pin')}</div></div>
        </section>
        <button className="link" onClick={leave}>{t('differentChurch')}</button>
      </div>
    </main>
  </div>;
}

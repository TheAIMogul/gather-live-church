import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, messageOf, post, roomPath } from './api';
import { Segmenter } from './segmenter';
import type { ClientMessage, MicPlacement, MicState } from '../shared/types';

interface RealtimeSession { value: string; callUrl: string; }
interface Connection { pc: RTCPeerConnection; channel: RTCDataChannel; closed: boolean; }
export interface MicConfig { slug: string; deviceId: string; placement: MicPlacement; }
export interface MicCallbacks {
  onLive(translation: string, source: string): void;
  onCommit(id: string, translation: string, source: string): void;
  onChange(): void;
}

/** OpenAI's docs do not state how long one translation session may run, so we hand over to a fresh one on a timer. */
const ROLLOVER_MS = 25 * 60_000;
/** For rehearsals: add ?rollover=20 to the address to hand over every 20 seconds and watch it happen. */
function rolloverMs(): number {
  const seconds = Number(new URLSearchParams(location.search).get('rollover'));
  return seconds >= 10 ? seconds * 1000 : ROLLOVER_MS;
}
const isPhone = () => /iPhone|iPad|Android/i.test(navigator.userAgent);

/**
 * Keeps one microphone streaming to OpenAI for a whole service.
 * It never gives up on its own: a dropped connection, a sleeping phone or an unplugged
 * microphone all lead to "reconnecting", then back to "live", without anyone pressing a button.
 */
export class MicEngine {
  state: MicState = 'off';
  level = 0;
  muted = false;
  name = '';
  problem = '';
  private wanted = false;
  private starting = false;
  /** Bumped by hold() and stop(), so work that was waiting on a permission prompt can tell it was cancelled. */
  private epoch = 0;
  private releases = 0;
  private stream?: MediaStream;
  /** Which input, opened which way, the current stream is. */
  private opened = '';
  private audio?: AudioContext;
  private active?: Connection;
  private generation = 0;
  private attempt = 0;
  private timers: { retry?: ReturnType<typeof setTimeout>; rollover?: ReturnType<typeof setTimeout>; tick?: ReturnType<typeof setInterval>; meter?: ReturnType<typeof setInterval> } = {};
  private wakeLock: WakeLockSentinel | null = null;
  private readonly segmenter: Segmenter;

  constructor(public config: MicConfig, private readonly callbacks: MicCallbacks) {
    this.segmenter = new Segmenter({
      live: (translation, source) => callbacks.onLive(translation, source),
      commit: (translation, source) => callbacks.onCommit(crypto.randomUUID(), translation, source),
    });
  }

  /** Ask for the microphone. Call this from a tap, before the service is started, so a refusal changes nothing. */
  async prepare(): Promise<void> {
    const opening = `${this.config.placement === 'board'}:${this.config.deviceId}`;
    if (opening === this.opened && this.stream?.getAudioTracks().some(track => track.readyState === 'live')) return;
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser cannot use a microphone here. Open Gather in Safari or Chrome over https.');
    const processed = this.config.placement !== 'board';
    const audio = (deviceId?: string): MediaTrackConstraints => ({
      deviceId: deviceId ? { exact: deviceId } : undefined,
      echoCancellation: processed, noiseSuppression: processed, autoGainControl: processed, channelCount: 1,
    });
    let stream: MediaStream;
    const releases = this.releases;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: audio(this.config.deviceId) }); }
    catch (error) {
      // The remembered microphone may be unplugged. Fall back to whatever the device offers.
      if (!this.config.deviceId || (error as DOMException)?.name === 'NotAllowedError') throw this.friendly(error);
      try { stream = await navigator.mediaDevices.getUserMedia({ audio: audio() }); } catch (second) { throw this.friendly(second); }
    }
    if (releases !== this.releases) {
      // The service was ended while the browser was asking for the microphone. Let go of it again.
      stream.getTracks().forEach(track => track.stop());
      throw new Error('The microphone was turned off.');
    }
    this.releaseStream(false);
    this.stream = stream; this.opened = opening;
    const track = stream.getAudioTracks()[0];
    this.name = isPhone() ? 'Phone' : (track?.label || 'Microphone').replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, '');
    track.onended = () => { if (this.stream === stream) void this.recoverMicrophone(); };
    track.enabled = !this.muted;
    try {
      const context = new AudioContext();
      this.audio = context;
      void context.resume().catch(() => {});
      const analyser = context.createAnalyser(); analyser.fftSize = 512;
      context.createMediaStreamSource(stream).connect(analyser);
      const data = new Uint8Array(analyser.fftSize);
      clearInterval(this.timers.meter);
      this.timers.meter = setInterval(() => {
        analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (const value of data) sum += ((value - 128) / 128) ** 2;
        const next = this.muted ? 0 : Math.min(1, Math.sqrt(sum / data.length) * 5);
        if (Math.abs(next - this.level) > 0.02) { this.level = next; this.callbacks.onChange(); }
      }, 100);
    } catch { /* The meter is a nicety. Audio still reaches OpenAI without it. */ }
    this.callbacks.onChange();
  }

  async start(): Promise<void> {
    if (this.wanted || this.starting) return;
    this.starting = true;
    const epoch = this.epoch;
    try { await this.prepare(); } finally { this.starting = false; }
    // Paused or ended while the permission prompt was up: stay off.
    if (epoch !== this.epoch) return;
    this.wanted = true;
    this.problem = '';
    this.setState('connecting');
    document.addEventListener('visibilitychange', this.onVisible);
    window.addEventListener('online', this.onOnline);
    clearInterval(this.timers.tick);
    this.timers.tick = setInterval(() => this.segmenter.tick(performance.now()), 100);
    void this.keepAwake();
    void this.connect('start');
  }

  /** Stop sending audio but keep the microphone open, so resuming needs no new permission. */
  hold(): void {
    this.epoch++;
    if (!this.wanted) return;
    this.wanted = false; this.generation++;
    clearTimeout(this.timers.retry); clearTimeout(this.timers.rollover); clearInterval(this.timers.tick);
    this.segmenter.flush();
    if (this.active) this.close(this.active);
    this.active = undefined;
    document.removeEventListener('visibilitychange', this.onVisible);
    window.removeEventListener('online', this.onOnline);
    void this.wakeLock?.release().catch(() => {}); this.wakeLock = null;
    this.setState('off');
  }

  stop(): void {
    this.hold();
    this.releaseStream();
    this.muted = false; this.level = 0;
    this.callbacks.onChange();
  }

  toggleMute(): void {
    this.muted = !this.muted;
    this.stream?.getAudioTracks().forEach(track => { track.enabled = !this.muted; });
    if (this.muted) this.segmenter.flush();
    if (this.state === 'live' || this.state === 'muted') this.setState(this.muted ? 'muted' : 'live'); else this.callbacks.onChange();
  }

  /** The service language changed. Open a session for the new one right away. */
  retarget(): void {
    if (!this.wanted) return;
    this.segmenter.reset();
    if (this.active) this.close(this.active);
    this.active = undefined;
    this.setState('connecting');
    void this.connect('language');
  }

  // ---------- connection ----------
  private async connect(reason: string): Promise<void> {
    const generation = ++this.generation;
    clearTimeout(this.timers.retry);
    const previous = this.active && !this.active.closed ? this.active : undefined;
    try {
      const session = await api<RealtimeSession>(roomPath(this.config.slug, '/realtime'), { method: 'POST', body: JSON.stringify({ board: this.config.placement === 'board' }), signal: AbortSignal.timeout(10_000) });
      if (generation !== this.generation || !this.wanted) return;
      const next = await this.open(session);
      if (generation !== this.generation || !this.wanted) { this.close(next); return; }
      if (previous && !previous.closed) {
        // Planned hand-over: wait for a breath between sentences so no words are cut in half.
        await this.waitForQuiet();
        if (generation !== this.generation || !this.wanted) { this.close(next); return; }
        if (next.closed) {
          // The new session died while we waited. Keep the one that works and try again in a minute.
          if (!previous.closed) { this.timers.rollover = setTimeout(() => void this.connect('rollover'), 60_000); this.report('rollover_failed', 'new session closed early'); return; }
          throw new Error('The audio connection closed.');
        }
        this.segmenter.flush();
        this.close(previous);
      }
      clearTimeout(this.timers.retry);
      this.active = next;
      this.attempt = 0; this.problem = '';
      this.setState(this.muted ? 'muted' : 'live');
      clearTimeout(this.timers.rollover);
      this.timers.rollover = setTimeout(() => void this.connect('rollover'), rolloverMs());
      this.report('audio_connected', reason);
    } catch (error) {
      if (generation !== this.generation || !this.wanted) return;
      this.problem = messageOf(error);
      if (previous && !previous.closed) {
        // The old session still works. Try the hand-over again in a minute.
        this.timers.rollover = setTimeout(() => void this.connect('rollover'), 60_000);
        this.report('rollover_failed', this.problem);
        return;
      }
      this.retry(`${reason}: ${this.problem}`);
    }
  }

  private async open(session: RealtimeSession): Promise<Connection> {
    const stream = this.stream;
    if (!stream) throw new Error('The microphone is not available.');
    const pc = new RTCPeerConnection();
    const channel = pc.createDataChannel('oai-events');
    const connection: Connection = { pc, channel, closed: false };
    try {
      for (const track of stream.getAudioTracks()) pc.addTrack(track, stream);
      channel.onmessage = event => this.onEvent(connection, event.data);
      const opened = new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('The audio connection took too long.')), 15_000);
        channel.onopen = () => { clearTimeout(timer); resolve(); };
        channel.onerror = () => { clearTimeout(timer); reject(new Error('The audio connection failed.')); };
      });
      opened.catch(() => {});
      await pc.setLocalDescription(await pc.createOffer());
      const answer = await fetch(session.callUrl, {
        method: 'POST', headers: { Authorization: `Bearer ${session.value}`, 'Content-Type': 'application/sdp' },
        body: pc.localDescription?.sdp, signal: AbortSignal.timeout(15_000),
      });
      if (!answer.ok) throw new Error(`The translation service did not accept the audio (${answer.status}).`);
      await pc.setRemoteDescription({ type: 'answer', sdp: await answer.text() });
      await opened;
    } catch (error) { this.close(connection); throw error; }
    channel.onclose = () => this.lost(connection, 'channel closed');
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') this.lost(connection, pc.connectionState);
      // "disconnected" is often a wobble that heals in a second or two. Only act if it lasts.
      else if (pc.connectionState === 'disconnected') setTimeout(() => { if (pc.connectionState === 'disconnected') this.lost(connection, 'disconnected'); }, 4000);
    };
    return connection;
  }

  private onEvent(connection: Connection, raw: unknown): void {
    if (connection !== this.active || this.muted || typeof raw !== 'string') return;
    let event: { type?: string; delta?: unknown; elapsed_ms?: unknown; error?: { message?: string } };
    try { event = JSON.parse(raw); } catch { return; }
    if (event.type === 'session.output_transcript.delta' && typeof event.delta === 'string') this.segmenter.pushTranslation(event.delta, performance.now(), typeof event.elapsed_ms === 'number' ? event.elapsed_ms : undefined);
    else if (event.type === 'session.input_transcript.delta' && typeof event.delta === 'string') this.segmenter.pushSource(event.delta, performance.now());
    else if (event.type === 'error') this.report('audio_error', event.error?.message || 'unknown');
  }

  private lost(connection: Connection, why: string): void {
    if (connection.closed) return;
    this.close(connection);
    if (connection !== this.active) return;
    this.active = undefined;
    this.segmenter.flush();
    if (this.wanted) this.retry(why);
  }

  private retry(why: string): void {
    this.setState('reconnecting');
    const delay = Math.min(8000, 500 * 2 ** this.attempt++);
    this.report('audio_lost', `${why}; retry ${this.attempt} in ${delay}ms`);
    clearTimeout(this.timers.retry);
    this.timers.retry = setTimeout(() => void this.connect('retry'), delay);
  }

  private close(connection: Connection): void {
    connection.closed = true;
    connection.channel.onclose = null; connection.channel.onmessage = null;
    connection.pc.onconnectionstatechange = null;
    try { connection.pc.close(); } catch { /* Already closed. */ }
  }

  private async waitForQuiet(): Promise<void> {
    const deadline = performance.now() + 15_000;
    while (performance.now() < deadline && this.segmenter.quietFor(performance.now()) < 700) await new Promise(resolve => setTimeout(resolve, 100));
  }

  // ---------- staying alive ----------
  private readonly onVisible = (): void => {
    if (document.visibilityState !== 'visible' || !this.wanted) return;
    void this.keepAwake();
    void this.audio?.resume().catch(() => {});
    const healthy = this.active && ['connected', 'connecting'].includes(this.active.pc.connectionState);
    if (!healthy) { if (this.active) this.close(this.active); this.active = undefined; this.attempt = 0; this.setState('reconnecting'); void this.connect('page returned'); }
  };
  private readonly onOnline = (): void => {
    if (this.wanted && !this.active) { this.attempt = 0; void this.connect('back online'); }
  };
  private async keepAwake(): Promise<void> {
    try {
      if (!('wakeLock' in navigator) || this.wakeLock) return;
      const lock = await navigator.wakeLock.request('screen');
      this.wakeLock = lock;
      lock.addEventListener('release', () => { if (this.wakeLock === lock) this.wakeLock = null; });
    } catch { /* Low battery mode or an old browser. The page still works while it is in front. */ }
  }
  private async recoverMicrophone(): Promise<void> {
    this.report('microphone_ended', this.name);
    if (!this.wanted) { this.releaseStream(); this.callbacks.onChange(); return; }
    if (this.active) this.close(this.active);
    this.active = undefined;
    this.setState('reconnecting');
    this.problem = 'The microphone was unplugged. Looking for another one.';
    while (this.wanted) {
      try { this.stream = undefined; await this.prepare(); void this.connect('microphone returned'); return; }
      catch { await new Promise(resolve => setTimeout(resolve, 2000)); }
    }
  }
  private releaseStream(count = true): void {
    if (count) this.releases++;
    clearInterval(this.timers.meter);
    this.stream?.getTracks().forEach(track => { track.onended = null; track.stop(); });
    this.stream = undefined;
    void this.audio?.close().catch(() => {}); this.audio = undefined;
    this.level = 0;
  }

  private friendly(error: unknown): Error {
    const name = (error as DOMException)?.name;
    if (name === 'NotAllowedError') return new Error('Microphone access is blocked. Allow the microphone for this site, then try again.');
    if (name === 'NotFoundError' || name === 'OverconstrainedError') return new Error('No microphone was found on this device.');
    return new Error('The microphone could not be opened. Close other apps that use it and try again.');
  }
  private setState(state: MicState): void { if (this.state !== state) { this.state = state; } this.callbacks.onChange(); }
  private report(event: string, detail: string): void { void post(roomPath(this.config.slug, '/log'), { event, detail }).catch(() => {}); }
}

export interface MicHandle {
  state: MicState; level: number; muted: boolean; name: string; problem: string;
  prepare(): Promise<void>; start(): Promise<void>; hold(): void; stop(): void; toggleMute(): void; retarget(): void;
}

/** Runs the microphone on this device and keeps the room told about its health. */
export function useMic(config: MicConfig, send: (message: ClientMessage) => boolean): MicHandle {
  const [, render] = useState(0);
  const sendRef = useRef(send); sendRef.current = send;
  const clientId = useMemo(() => crypto.randomUUID(), []);
  const engine = useMemo(() => new MicEngine({ ...config }, {
    onLive: (translation, source) => { sendRef.current({ type: 'live', clientId, translation, source }); },
    onCommit: (id, translation, source) => { sendRef.current({ type: 'commit', clientId, id, translation, source }); },
    onChange: () => render(value => value + 1),
  }), [config.slug, clientId]);
  engine.config.deviceId = config.deviceId; engine.config.placement = config.placement;

  const active = engine.state !== 'off';
  const beat = useCallback(() => { sendRef.current({ type: 'mic', clientId, state: engine.state, name: engine.name, level: Math.round(engine.level * 100) / 100 }); }, [engine, clientId]);
  // Tell the room at once when the state changes, then every two seconds so it knows this microphone is alive.
  useEffect(() => { beat(); }, [engine.state, beat]);
  useEffect(() => { if (!active) return; const id = setInterval(beat, 2000); return () => clearInterval(id); }, [active, beat]);
  useEffect(() => () => engine.stop(), [engine]);

  return {
    state: engine.state, level: engine.level, muted: engine.muted, name: engine.name, problem: engine.problem,
    prepare: useCallback(() => engine.prepare(), [engine]), start: useCallback(() => engine.start(), [engine]),
    hold: useCallback(() => engine.hold(), [engine]), stop: useCallback(() => engine.stop(), [engine]),
    toggleMute: useCallback(() => engine.toggleMute(), [engine]), retarget: useCallback(() => engine.retarget(), [engine]),
  };
}

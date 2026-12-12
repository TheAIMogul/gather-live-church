import { DurableObject } from 'cloudflare:workers';
import type { Env } from './index';
import {
  defaultSettings, otherLanguage,
  type ClientMessage, type Language, type Live, type MicState, type Presence, type Role,
  type RoomState, type Segment, type ServerMessage, type Settings, type Status,
} from '../shared/types';
import { classifyPhrase, createRealtimeSession } from './openai';

type SocketKind = 'operator' | 'mic' | 'screen' | 'reader';
interface Attachment { role: Role; kind: SocketKind; micClient?: string }
interface Stored {
  v: 3;
  slug: string;
  status: Status;
  sourceLanguage: Language;
  targetLanguage: Language;
  settings: Settings;
  blank: boolean;
  startedAt?: number;
  /** Hashes of the browser sessions allowed to run this church. */
  owners: string[];
  pinHash: string;
  /** Browser session hash to expiry time, for phones paired as the microphone. */
  micGrants: Record<string, number>;
  pair?: { code: string; until: number };
  /** Wrong PIN attempts in the last 15 minutes, with the network address they came from. */
  pinTries: Array<{ at: number; ip: string }>;
  /** Caption text is cleared this long after the last caption. */
  expiresAt: number;
}

const RETENTION = 24 * 3600_000;
const MAX_SEGMENTS = 100;
const SNAPSHOT_SEGMENTS = 40;
/** Readers and screens. People running the service and the microphone are always let in on top of this. */
const MAX_VIEWERS = 2000;
const COMMIT_GRACE = 3000;
const MIC_SILENT_AFTER = 9_000;
const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
class HttpError extends Error { constructor(message: string, readonly status = 400) { super(message); } }
const clip = (value: unknown, max: number) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '');

export async function readJson(request: Request, max = 4096): Promise<Record<string, unknown>> {
  if (Number(request.headers.get('Content-Length')) > max) throw new HttpError('Request is too large.', 413);
  const reader = request.body?.getReader();
  if (!reader) return {};
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const next = await reader.read();
    if (next.done) break;
    size += next.value.byteLength;
    if (size > max) { await reader.cancel(); throw new HttpError('Request is too large.', 413); }
    chunks.push(next.value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  let result: unknown;
  try { result = JSON.parse(new TextDecoder().decode(bytes) || '{}'); } catch { throw new HttpError('Invalid JSON.'); }
  if (!result || typeof result !== 'object' || Array.isArray(result)) throw new HttpError('Expected a JSON object.');
  return result as Record<string, unknown>;
}

async function sha256(value: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}
const validPin = (pin: unknown): pin is string => typeof pin === 'string' && /^\d{6}$/.test(pin);
function pairCode(): string {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  return Array.from(crypto.getRandomValues(new Uint8Array(10)), byte => alphabet[byte % alphabet.length]).join('');
}

export class Room extends DurableObject<Env> {
  private room: Stored | undefined;
  private segments: Segment[] = [];
  private live: Live = { translation: '', source: '' };
  private mic: Presence['mic'] = { state: 'off', name: '', level: 0 };
  private micClient: string | undefined;
  private micSeenAt = 0;
  private mintTimes: number[] = [];
  /** A line that was mid-sentence when Pause or End was pressed may still arrive for a moment. */
  private acceptCommitsUntil = 0;
  /** Attempts to create a church, by network address. Only used by the one limiter instance. */
  private createTries: Array<{ at: number; ip: string }> = [];
  private classifying = 0;
  private classifyChain: Promise<void> = Promise.resolve();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Keep-alive pings are answered without waking this object, so thousands of readers cost nothing while idle.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', '{"type":"pong"}'));
    ctx.blockConcurrencyWhile(async () => {
      const stored = await ctx.storage.get<Stored>('room');
      // Rooms from before permanent church links have a different shape and are not reachable any more.
      if (stored && stored.v !== 3) { await ctx.storage.deleteAll(); return; }
      this.room = stored;
      this.segments = (await ctx.storage.get<Segment[]>('segments')) || [];
    });
  }

  private log(event: string, detail: Record<string, unknown> = {}): void {
    console.log(JSON.stringify({ event, church: this.room?.slug, ...detail }));
  }

  // ---------- who is asking ----------
  private role(request: Request): Role {
    const session = request.headers.get('X-Gather-Owner');
    if (!this.room || !session) return 'viewer';
    if (this.room.owners.includes(session)) return 'operator';
    return (this.room.micGrants[session] || 0) > Date.now() ? 'microphone' : 'viewer';
  }

  // ---------- what each screen is told ----------
  private presence(exclude?: WebSocket): Presence {
    let screens = 0, readers = 0, phones = 0;
    for (const socket of this.ctx.getWebSockets()) {
      if (socket === exclude) continue;
      const kind = (socket.deserializeAttachment() as Attachment | null)?.kind;
      if (kind === 'screen') screens++; else if (kind === 'reader') readers++; else if (kind === 'mic') phones++;
    }
    return { screens, readers, phones, mic: this.mic };
  }
  private snapshot(role: Role): RoomState {
    const room = this.room!;
    return {
      slug: room.slug, status: room.status, sourceLanguage: room.sourceLanguage, targetLanguage: room.targetLanguage,
      settings: room.settings, blank: room.blank, startedAt: room.startedAt, now: Date.now(),
      role, segments: this.segments.slice(-SNAPSHOT_SEGMENTS), live: this.live,
      ...(role === 'viewer' ? {} : { presence: this.presence() }),
    };
  }
  private send(socket: WebSocket, message: ServerMessage | string): void {
    try { socket.send(typeof message === 'string' ? message : JSON.stringify(message)); } catch { /* The socket is closing. */ }
  }
  /** Small messages for everyone: only the new words travel. */
  private sendAll(message: ServerMessage): void {
    const text = JSON.stringify(message);
    for (const socket of this.ctx.getWebSockets()) this.send(socket, text);
  }
  private sendStaff(message: ServerMessage): void {
    const text = JSON.stringify(message);
    for (const socket of this.ctx.getWebSockets()) {
      if ((socket.deserializeAttachment() as Attachment | null)?.role !== 'viewer') this.send(socket, text);
    }
  }
  /** Full state, for the rare changes that affect the whole room (start, pause, settings). */
  private broadcastState(): void {
    const cache = new Map<Role, string>();
    for (const socket of this.ctx.getWebSockets()) {
      const role = (socket.deserializeAttachment() as Attachment | null)?.role || 'viewer';
      if (!cache.has(role)) cache.set(role, JSON.stringify({ type: 'state', state: this.snapshot(role) } satisfies ServerMessage));
      this.send(socket, cache.get(role)!);
    }
  }

  private async save(): Promise<void> {
    if (!this.room) return;
    await this.ctx.storage.put('room', this.room);
    await this.ctx.storage.setAlarm(this.room.status === 'live' ? Math.min(this.room.expiresAt, Date.now() + 10_000) : this.room.expiresAt);
  }

  async fetch(request: Request): Promise<Response> {
    try { return await this.route(request); }
    catch (error) {
      const status = error instanceof HttpError ? error.status : (error as { status?: number }).status;
      const safeStatus = typeof status === 'number' && status >= 400 && status <= 599 ? status : 500;
      const known = error instanceof HttpError || error?.constructor?.name === 'OpenAIError';
      if (!known || safeStatus >= 500) this.log('request_failed', { path: new URL(request.url).pathname, status: safeStatus, message: (error as Error)?.message });
      return json({ error: known ? (error as Error).message : 'The service could not complete this request. Please try again.' }, safeStatus);
    }
  }

  private async route(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const [, , , slug, action = ''] = url.pathname.split('/');
    const session = request.headers.get('X-Gather-Owner');
    const hasSession = Boolean(session && /^[a-f0-9]{64}$/.test(session));

    const ip = request.headers.get('X-Gather-Ip') || 'unknown';
    if (action === 'limit' && request.method === 'POST') {
      // One shared instance counts attempts to create a church: 5 an hour per network, 40 an hour overall.
      const now = Date.now();
      this.createTries = this.createTries.filter(entry => entry.at > now - 3600_000);
      if (this.createTries.length >= 40 || this.createTries.filter(entry => entry.ip === ip).length >= 5) throw new HttpError('Too many new churches from this network. Try again in an hour.', 429);
      this.createTries.push({ at: now, ip });
      return json({ ok: true });
    }
    if (action === 'create' && request.method === 'POST') {
      if (!hasSession) throw new HttpError('Reload the page and try again.', 401);
      if (this.room) throw new HttpError('That link name is already taken. Try another.', 409);
      const body = await readJson(request);
      const churchName = clip(body.name, 70);
      if (!churchName) throw new HttpError('Enter your church name.');
      if (!validPin(body.pin)) throw new HttpError('Choose a 6-digit PIN.');
      const created: Stored = {
        v: 3, slug, status: 'idle', sourceLanguage: 'en', targetLanguage: 'es',
        settings: { ...defaultSettings, churchName }, blank: false,
        owners: [session!], pinHash: await sha256(`${slug}:${body.pin}`), micGrants: {}, pinTries: [],
        expiresAt: Date.now() + RETENTION,
      };
      // Two people may ask for the same link name at the same moment. The first one wins.
      if (this.room) throw new HttpError('That link name is already taken. Try another.', 409);
      this.room = created;
      await this.save();
      this.log('church_created');
      return json(this.snapshot('operator'), 201);
    }
    if (!this.room) throw new HttpError('We could not find that church link.', 404);
    const room = this.room;
    const role = this.role(request);

    if (request.method === 'GET' && !action) return json(this.snapshot(role));

    if (action === 'ws' && request.method === 'GET') {
      if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') throw new HttpError('WebSocket upgrade required.', 426);
      if (role === 'viewer' && this.ctx.getWebSockets().length >= MAX_VIEWERS) throw new HttpError('This service is full right now.', 429);
      const asked = url.searchParams.get('as');
      const kind: SocketKind = role === 'operator' ? 'operator' : role === 'microphone' ? 'mic' : asked === 'screen' ? 'screen' : 'reader';
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      this.ctx.acceptWebSocket(server);
      server.serializeAttachment({ role, kind } satisfies Attachment);
      this.send(server, { type: 'state', state: this.snapshot(role) });
      this.sendStaff({ type: 'presence', presence: this.presence() });
      return new Response(null, { status: 101, webSocket: client });
    }

    if (action === 'logo' && request.method === 'GET') {
      const logo = await this.ctx.storage.get<string>('logo');
      const match = logo?.match(/^data:(image\/(?:png|jpeg|webp));base64,(.+)$/);
      if (!match) throw new HttpError('No logo.', 404);
      const bytes = Uint8Array.from(atob(match[2]), character => character.charCodeAt(0));
      return new Response(bytes, { headers: { 'Content-Type': match[1], 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' } });
    }

    if (action === 'claim' && request.method === 'POST') {
      if (!hasSession) throw new HttpError('Reload the page and try again.', 401);
      const body = await readJson(request);
      // Wrong guesses are counted per network, so one person guessing cannot lock out the whole church.
      // The overall cap keeps a guesser with many addresses to a pace that would take months.
      room.pinTries = (room.pinTries || []).filter(entry => entry.at > Date.now() - 15 * 60_000);
      if (room.pinTries.filter(entry => entry.ip === ip).length >= 8 || room.pinTries.length >= 60) throw new HttpError('Too many wrong PINs. Wait 15 minutes and try again.', 429);
      if (!validPin(body.pin) || await sha256(`${slug}:${body.pin}`) !== room.pinHash) {
        room.pinTries.push({ at: Date.now(), ip });
        await this.save();
        this.log('pin_rejected');
        throw new HttpError('That PIN does not match.', 403);
      }
      // The device that created the church always keeps its place; the eleven most recent others stay.
      if (!room.owners.includes(session!)) room.owners = [room.owners[0], ...[...room.owners.slice(1), session!].slice(-11)];
      room.pinTries = room.pinTries.filter(entry => entry.ip !== ip);
      await this.save();
      this.log('device_claimed');
      return json(this.snapshot('operator'));
    }

    if (action === 'redeem' && request.method === 'POST') {
      if (!hasSession) throw new HttpError('Reload the page and try again.', 401);
      const body = await readJson(request);
      if (role !== 'viewer') return json(this.snapshot(role));
      if (!room.pair || room.pair.until < Date.now() || typeof body.code !== 'string' || body.code.toUpperCase() !== room.pair.code) {
        throw new HttpError('This microphone code has expired. Scan the code on the computer again.', 403);
      }
      const now = Date.now();
      room.micGrants = Object.fromEntries(Object.entries(room.micGrants).filter(([, until]) => until > now).slice(-5));
      room.micGrants[session!] = now + 12 * 3600_000;
      room.pair = undefined;
      await this.save();
      this.log('phone_paired');
      return json(this.snapshot('microphone'));
    }

    if (role === 'viewer') throw new HttpError('Enter your church PIN on this device first.', 403);

    if (action === 'control' && request.method === 'POST') {
      const body = await readJson(request);
      const act = String(body.action);
      if (role !== 'operator' && !['start', 'pause', 'resume', 'stop'].includes(act)) throw new HttpError('Only the person running the service can do that.', 403);
      switch (act) {
        case 'start': case 'resume':
          if (act === 'start' && (room.status === 'idle' || room.status === 'ended')) {
            this.segments = []; await this.ctx.storage.put('segments', this.segments);
            room.startedAt = Date.now(); room.blank = false;
          }
          room.status = 'live'; room.expiresAt = Date.now() + RETENTION; this.micSeenAt = Date.now();
          break;
        case 'pause': room.status = 'paused'; this.live = { translation: '', source: '' }; this.acceptCommitsUntil = Date.now() + COMMIT_GRACE; break;
        case 'stop':
          room.status = 'ended'; this.acceptCommitsUntil = Date.now() + COMMIT_GRACE; this.live = { translation: '', source: '' };
          this.mic = { state: 'off', name: '', level: 0 }; this.micClient = undefined;
          break;
        case 'blank': room.blank = true; break;
        case 'unblank': room.blank = false; break;
        default: throw new HttpError('Unknown action.');
      }
      await this.save();
      this.log(`service_${act}`, { by: role });
      this.broadcastState();
      return json(this.snapshot(role));
    }

    if (action === 'realtime' && request.method === 'POST') {
      if (room.status !== 'live') throw new HttpError('The service is not live.', 409);
      this.mintTimes = this.mintTimes.filter(time => time > Date.now() - 10 * 60_000);
      if (this.mintTimes.length >= 40) throw new HttpError('Too many reconnects. Waiting a moment.', 429);
      this.mintTimes.push(Date.now());
      const session = await createRealtimeSession(this.env, { targetLanguage: room.targetLanguage, placement: room.settings.micPlacement, safetyIdentifier: slug });
      this.log('audio_session_started', { target: room.targetLanguage, placement: room.settings.micPlacement, recent: this.mintTimes.length });
      return json({ ...session, targetLanguage: room.targetLanguage });
    }

    if (action === 'log' && request.method === 'POST') {
      const body = await readJson(request, 2048);
      this.log(`client_${clip(body.event, 40)}`, { detail: clip(body.detail, 300), by: role });
      return json({ ok: true });
    }

    if (role !== 'operator') throw new HttpError('Only the person running the service can do that.', 403);

    if (action === 'pair' && request.method === 'POST') {
      room.pair = { code: pairCode(), until: Date.now() + 10 * 60_000 };
      await this.save();
      return json(room.pair);
    }

    if (action === 'settings' && request.method === 'PATCH') {
      const body = await readJson(request, 720_000);
      const next: Settings = { ...room.settings };
      if ('churchName' in body) { const name = clip(body.churchName, 70); if (!name) throw new HttpError('Enter your church name.'); next.churchName = name; }
      if ('textSize' in body) {
        if (typeof body.textSize !== 'number' || !(body.textSize >= 70 && body.textSize <= 140)) throw new HttpError('Choose a text size between 70 and 140.');
        next.textSize = Math.round(body.textSize);
      }
      if ('showOriginal' in body) { if (typeof body.showOriginal !== 'boolean') throw new HttpError('showOriginal must be true or false.'); next.showOriginal = body.showOriginal; }
      if ('micPlacement' in body) {
        if (!['close', 'room', 'board'].includes(String(body.micPlacement))) throw new HttpError('Choose where the microphone is.');
        next.micPlacement = body.micPlacement as Settings['micPlacement'];
      }
      if ('logo' in body) {
        if (body.logo === null) { await this.ctx.storage.delete('logo'); next.logoVersion = 0; }
        else if (typeof body.logo === 'string' && body.logo.length <= 700_000 && /^data:image\/(png|jpeg|webp);base64,[a-zA-Z0-9+/=]+$/.test(body.logo)) {
          await this.ctx.storage.put('logo', body.logo); next.logoVersion = Date.now();
        } else throw new HttpError('Upload a PNG, JPEG or WebP logo under 500 KB.');
      }
      if ('sourceLanguage' in body) {
        if (body.sourceLanguage !== 'en' && body.sourceLanguage !== 'es') throw new HttpError('Choose English or Spanish.');
        if (body.sourceLanguage !== room.sourceLanguage) {
          // Swapping never pauses the service. The microphone opens a fresh audio session for the new language by itself.
          room.sourceLanguage = body.sourceLanguage; room.targetLanguage = otherLanguage(body.sourceLanguage);
          this.live = { translation: '', source: '' };
          this.log('languages_swapped', { source: room.sourceLanguage });
        }
      }
      let revoked = false;
      if ('pin' in body) {
        if (!validPin(body.pin)) throw new HttpError('Choose a 6-digit PIN.');
        // A new PIN signs every other device out: old volunteers' laptops and any paired phone.
        room.pinHash = await sha256(`${slug}:${body.pin}`);
        room.owners = [session!]; room.micGrants = {}; room.pair = undefined; room.pinTries = [];
        revoked = true;
        this.log('pin_changed');
      }
      room.settings = next;
      await this.save();
      this.broadcastState();
      if (revoked) {
        // Their open connections still carry the old permission, so close them. This device reconnects by itself.
        for (const socket of this.ctx.getWebSockets()) {
          if ((socket.deserializeAttachment() as Attachment | null)?.role !== 'viewer') try { socket.close(4001, 'PIN changed'); } catch { /* Already closed. */ }
        }
      }
      return json(this.snapshot(role));
    }
    throw new HttpError('Not found.', 404);
  }

  // ---------- live words ----------
  async webSocketMessage(socket: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    if (raw === 'ping') { this.send(socket, '{"type":"pong"}'); return; }
    if (typeof raw !== 'string' || raw.length > 4000 || !this.room) return;
    const attachment = socket.deserializeAttachment() as Attachment | null;
    if (!attachment || attachment.role === 'viewer') return;
    let message: ClientMessage;
    try { message = JSON.parse(raw); } catch { return; }
    if (!message || typeof message !== 'object') return;
    const room = this.room;

    if (message.type === 'mic') {
      const clientId = clip(message.clientId, 64);
      const state: MicState = ['off', 'connecting', 'live', 'muted', 'reconnecting'].includes(message.state) ? message.state : 'off';
      if (!clientId) return;
      if (state === 'off') {
        if (clientId !== this.micClient) return;
        this.micClient = undefined;
      } else {
        if (this.micClient && this.micClient !== clientId) {
          // The newest microphone wins. Tell the old one to stand down instead of blocking the new one.
          for (const other of this.ctx.getWebSockets()) {
            if ((other.deserializeAttachment() as Attachment | null)?.micClient === this.micClient) this.send(other, { type: 'replaced' });
          }
          this.log('microphone_replaced');
        }
        if (attachment.micClient !== clientId) socket.serializeAttachment({ ...attachment, micClient: clientId } satisfies Attachment);
        this.micClient = clientId;
      }
      if (this.mic.state !== state) this.log('microphone_state', { state, name: clip(message.name, 80) });
      this.micSeenAt = Date.now();
      this.mic = { state, name: clip(message.name, 80), level: Math.max(0, Math.min(1, Number(message.level) || 0)) };
      this.sendStaff({ type: 'presence', presence: this.presence() });
      return;
    }

    if (message.type !== 'live' && message.type !== 'commit') return;
    // Only the current microphone writes captions. A second device that missed being told to stand down is ignored.
    if (!message.sample && this.micClient && message.clientId !== this.micClient) return;
    if (message.sample && attachment.role !== 'operator') return;
    if (room.status !== 'live' && !(message.type === 'commit' && Date.now() < this.acceptCommitsUntil)) return;
    if (message.type === 'live') {
      this.live = { translation: clip(message.translation, 600), source: clip(message.source, 600) };
      this.sendAll({ type: 'live', live: this.live });
      return;
    }
    if (message.type === 'commit') {
      const id = clip(message.id, 64), translation = clip(message.translation, 800);
      if (!id || !translation || this.segments.some(segment => segment.id === id)) return;
      const segment: Segment = { id, source: clip(message.source, 800), translation, kind: 'speech', reference: null, timestamp: Date.now() };
      this.segments = [...this.segments, segment].slice(-MAX_SEGMENTS);
      this.live = { translation: '', source: '' };
      this.sendAll({ type: 'segment', segment });
      room.expiresAt = Date.now() + RETENTION;
      await this.ctx.storage.put('segments', this.segments);
      if (!message.sample) this.queueClassify(segment);
    }
  }

  /** Scripture labels arrive a moment later and never hold the words back. */
  private queueClassify(segment: Segment): void {
    if (segment.translation.length < 28 || this.classifying >= 3) return;
    this.classifying++;
    const context = this.segments.slice(-6, -1).map(previous => previous.translation);
    const work = this.classifyChain.then(async () => {
      try {
        const result = await classifyPhrase(this.env, { source: segment.source, translation: segment.translation, context });
        if (result.kind === 'speech') return;
        const target = this.segments.find(candidate => candidate.id === segment.id);
        if (!target) return;
        target.kind = result.kind; target.reference = result.reference;
        await this.ctx.storage.put('segments', this.segments);
        this.sendAll({ type: 'tag', id: target.id, kind: target.kind, reference: target.reference });
      } catch (error) { this.log('scripture_label_failed', { message: (error as Error)?.message }); }
      finally { this.classifying--; }
    });
    this.classifyChain = work;
    this.ctx.waitUntil(work);
  }

  async webSocketClose(socket: WebSocket, code: number, reason: string): Promise<void> {
    const attachment = socket.deserializeAttachment() as Attachment | null;
    try { socket.close(code, reason); } catch { /* Already closed. */ }
    if (!this.room) return;
    // The same microphone may already be back on a fresh connection; an old one closing late changes nothing.
    const stillHere = attachment?.micClient && this.ctx.getWebSockets().some(other => other !== socket && (other.deserializeAttachment() as Attachment | null)?.micClient === attachment.micClient);
    if (attachment?.micClient && !stillHere && attachment.micClient === this.micClient && this.room.status === 'live' && this.mic.state !== 'off') {
      this.mic = { ...this.mic, state: 'reconnecting', level: 0 };
      this.log('microphone_state', { state: 'reconnecting', why: 'socket_closed' });
    }
    this.sendStaff({ type: 'presence', presence: this.presence(socket) });
  }
  async webSocketError(socket: WebSocket): Promise<void> { await this.webSocketClose(socket, 1011, 'Connection interrupted'); }

  async alarm(): Promise<void> {
    if (!this.room) { await this.ctx.storage.deleteAll(); return; }
    const room = this.room, now = Date.now();
    if (room.expiresAt <= now) {
      // A day after the last caption, the words are removed. The church, its link and its settings stay.
      this.segments = []; this.live = { translation: '', source: '' };
      await this.ctx.storage.put('segments', this.segments);
      if (room.status !== 'idle') { room.status = 'ended'; this.broadcastState(); }
      room.expiresAt = now + 365 * 24 * 3600_000;
    }
    if (room.status === 'live' && this.mic.state === 'live' && this.micSeenAt && now - this.micSeenAt > MIC_SILENT_AFTER) {
      // The service stays live. Screens hold the last line while the microphone finds its way back.
      this.mic = { ...this.mic, state: 'reconnecting', level: 0 };
      this.log('microphone_state', { state: 'reconnecting', why: 'no_heartbeat' });
      this.sendStaff({ type: 'presence', presence: this.presence() });
    }
    await this.save();
  }
}

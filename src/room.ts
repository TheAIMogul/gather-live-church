import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError, post, roomPath } from './api';
import type { ClientMessage, RoomState, ServerMessage } from '../shared/types';

export type RoomError = '' | 'notfound' | 'offline';
export interface RoomHandle {
  state: RoomState | null;
  connected: boolean;
  error: RoomError;
  /** True when another device took over as the microphone. */
  replaced: boolean;
  clearReplaced(): void;
  /** Send to the room. Finished caption lines are kept and re-sent if the connection is down. */
  send(message: ClientMessage): boolean;
  control(action: string): Promise<void>;
  /** Reconnect so the server sees this device's new permissions (after a PIN or pairing code). */
  reconnect(): void;
  /** Milliseconds to add to this device's clock to match the server's. */
  clockOffset: number;
}

function reduce(state: RoomState | null, message: ServerMessage): RoomState | null {
  if (message.type === 'state') return message.state;
  if (!state) return state;
  switch (message.type) {
    case 'live': return { ...state, live: message.live };
    case 'segment':
      if (state.segments.some(segment => segment.id === message.segment.id)) return { ...state, live: { translation: '', source: '' } };
      return { ...state, segments: [...state.segments, message.segment].slice(-100), live: { translation: '', source: '' } };
    case 'tag': return { ...state, segments: state.segments.map(segment => segment.id === message.id ? { ...segment, kind: message.kind, reference: message.reference, verse: message.verse } : segment) };
    case 'presence': return { ...state, presence: message.presence };
    default: return state;
  }
}

export function useRoom(slug: string | undefined, as: 'operator' | 'mic' | 'screen' | 'viewer'): RoomHandle {
  const [state, setState] = useState<RoomState | null>(null);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<RoomError>('');
  const [replaced, setReplaced] = useState(false);
  const [epoch, setEpoch] = useState(0);
  const socket = useRef<WebSocket | null>(null);
  /** Finished lines from the last minute. Re-sent after every reconnect; the server ignores ones it already has. */
  const recent = useRef<Array<{ at: number; message: ClientMessage }>>([]);
  const offset = useRef(0);

  useEffect(() => {
    if (!slug) return;
    let closed = false, attempt = 0, timer: ReturnType<typeof setTimeout> | undefined, ping: ReturnType<typeof setInterval> | undefined;
    const apply = (message: ServerMessage) => {
      if (message.type === 'state') offset.current = message.state.now - Date.now();
      if (message.type === 'replaced') { setReplaced(true); return; }
      setState(current => reduce(current, message));
    };
    const connect = () => {
      if (closed) return;
      const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}${roomPath(slug, '/ws')}?as=${as}`);
      socket.current = ws;
      let heard = Date.now(), gone = false;
      const dropped = () => {
        if (gone) return;
        gone = true; clearInterval(ping);
        // A connection we replaced can say goodbye after the new one is up. That is not a drop.
        if (closed) return;
        setConnected(false);
        if (socket.current === ws) socket.current = null;
        timer = setTimeout(connect, Math.min(500 * 2 ** attempt++, 8000));
      };
      ws.onopen = () => {
        attempt = 0; heard = Date.now(); setConnected(true); setError('');
        const cutoff = Date.now() - 60_000;
        recent.current = recent.current.filter(entry => entry.at > cutoff);
        for (const entry of recent.current) ws.send(JSON.stringify(entry.message));
        ping = setInterval(() => {
          // A connection can die without saying so (a Wi-Fi roam, a router timeout). If the server has been
          // silent through two pings, treat it as gone and reconnect instead of writing into the void.
          if (Date.now() - heard > 25_000) { ws.onclose = null; try { ws.close(); } catch { /* Already gone. */ } dropped(); return; }
          if (ws.readyState === WebSocket.OPEN) ws.send('ping');
        }, 10_000);
      };
      ws.onmessage = event => { heard = Date.now(); try { apply(JSON.parse(event.data)); } catch { /* Ignore anything that is not ours. */ } };
      ws.onclose = dropped;
      ws.onerror = () => { try { ws.close(); } catch { /* Already gone. */ } };
    };
    // Read the room once first: it tells us right away if the link is wrong, and paints before the socket opens.
    api<RoomState>(roomPath(slug)).then(first => {
      if (closed) return;
      offset.current = first.now - Date.now();
      setState(first); connect();
    }).catch(problem => {
      if (closed) return;
      if (problem instanceof ApiError && problem.status === 404) { setError('notfound'); return; }
      setError('offline'); connect();
    });
    const wake = () => { if (document.visibilityState === 'visible' && !socket.current && !closed) { clearTimeout(timer); attempt = 0; connect(); } };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', wake);
    return () => {
      closed = true; clearTimeout(timer); clearInterval(ping);
      document.removeEventListener('visibilitychange', wake); window.removeEventListener('online', wake);
      socket.current?.close(); socket.current = null; setConnected(false);
    };
  }, [slug, as, epoch]);

  const send = useCallback((message: ClientMessage) => {
    const ws = socket.current;
    if (message.type === 'commit') recent.current = [...recent.current, { at: Date.now(), message }].slice(-30);
    if (ws && ws.readyState === WebSocket.OPEN) { ws.send(JSON.stringify(message)); return true; }
    return false;
  }, []);
  const control = useCallback(async (action: string) => {
    if (!slug) return;
    setState(await post<RoomState>(roomPath(slug, '/control'), { action }));
  }, [slug]);
  const reconnect = useCallback(() => setEpoch(value => value + 1), []);
  const clearReplaced = useCallback(() => setReplaced(false), []);
  return { state, connected, error, replaced, clearReplaced, send, control, reconnect, clockOffset: offset.current };
}

/** mm:ss since the service started, using the server's clock. */
export function useServiceClock(room: RoomHandle): string {
  const [, tick] = useState(0);
  useEffect(() => { const id = setInterval(() => tick(value => value + 1), 1000); return () => clearInterval(id); }, []);
  const started = room.state?.startedAt;
  const seconds = started ? Math.max(0, Math.floor((Date.now() + room.clockOffset - started) / 1000)) : 0;
  const hours = Math.floor(seconds / 3600), minutes = Math.floor((seconds % 3600) / 60);
  return `${hours ? hours + ':' : ''}${minutes.toString().padStart(hours ? 2 : 1, '0')}:${(seconds % 60).toString().padStart(2, '0')}`;
}

import type { Room } from './room';
import { readJson } from './room';
import { checkOpenAI } from './openai';
import { reservedSlugs, slugPattern } from '../shared/types';
export { Room } from './room';

export interface Env {
  ROOM: DurableObjectNamespace<Room>;
  ASSETS: Fetcher;
  OPENAI_API_KEY?: string;
  OPENAI_TEXT_MODEL?: string;
  OPENAI_REALTIME_MODEL?: string;
  OPENAI_TRANSCRIPTION_MODEL?: string;
  /** Optional. When set, creating a new church requires this code, so strangers cannot use your OpenAI account. */
  SETUP_CODE?: string;
  /** Optional. Minutes without a word before a forgotten service is warned about, and minutes before a very long one is asked about. */
  QUIET_MINUTES?: string;
  LONG_MINUTES?: string;
  DEV_MODE?: string;
}

const cookieName = 'gather_browser';
export const json = (value: unknown, status = 200, headers: Record<string, string> = {}) => Response.json(value, {
  status, headers: { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', ...headers },
});
function browserSession(request: Request): string | undefined {
  const value = request.headers.get('Cookie')?.split(';').map(part => part.trim()).find(part => part.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
  return value && /^[a-f0-9]{64}$/.test(value) ? value : undefined;
}
function newSession(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, '0')).join('');
}
async function sessionHash(value: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}
function cookie(value: string, request: Request): string {
  return `${cookieName}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${365 * 24 * 3600}${new URL(request.url).protocol === 'https:' ? '; Secure' : ''}`;
}
/** Compares two secrets without leaking, through timing, how much of a guess was right. */
async function sameSecret(guess: string, secret: string): Promise<boolean> {
  const [a, b] = await Promise.all([sessionHash(guess), sessionHash(secret)]);
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}
const validSlug = (slug: string) => slugPattern.test(slug) && !reservedSlugs.includes(slug);

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) {
      const response = await env.ASSETS.fetch(request);
      const headers = new Headers(response.headers);
      headers.set('Referrer-Policy', 'no-referrer');
      headers.set('X-Content-Type-Options', 'nosniff');
      headers.set('Permissions-Policy', 'microphone=(self), camera=(), screen-wake-lock=(self)');
      return new Response(response.body, { status: response.status, headers });
    }
    const origin = request.headers.get('Origin');
    if ((origin && origin !== url.origin) || request.headers.get('Sec-Fetch-Site') === 'cross-site') return json({ error: 'Cross-origin requests are not allowed.' }, 403);

    // Every browser gets a private session cookie. A church remembers which sessions may run it.
    const existing = browserSession(request);
    const session = existing || newSession();
    const withSession = (response: Response): Response => {
      if (existing || response.status === 101) return response;
      const headers = new Headers(response.headers);
      headers.append('Set-Cookie', cookie(session, request));
      return new Response(response.body, { status: response.status, headers });
    };
    const forward = async (slug: string, path: string, init?: RequestInit): Promise<Response> => {
      const headers = new Headers(init?.headers || request.headers);
      headers.set('X-Gather-Owner', await sessionHash(session));
      headers.set('X-Gather-Ip', request.headers.get('CF-Connecting-IP') || 'local');
      const target = new Request(`https://internal/api/rooms/${slug}${path}${url.search}`, init ? { ...init, headers } : new Request(request, { headers }));
      return env.ROOM.get(env.ROOM.idFromName(slug)).fetch(target);
    };

    if (url.pathname === '/api/config' && request.method === 'GET') {
      return withSession(json({ openaiConfigured: Boolean(env.OPENAI_API_KEY), setupCodeRequired: Boolean(env.SETUP_CODE) }));
    }
    if (url.pathname === '/api/check' && request.method === 'GET') {
      return withSession(json({ openai: await checkOpenAI(env) }));
    }
    if (url.pathname === '/api/churches' && request.method === 'POST') {
      let body: Record<string, unknown>;
      try { body = await readJson(request); } catch { return json({ error: 'Invalid request.' }, 400); }
      const slug = String(body.slug || '').toLowerCase();
      if (!validSlug(slug)) return json({ error: 'Use 3 to 32 letters, numbers or dashes for the link name.' }, 400);
      // Attempts are counted before the code is checked, so the code cannot be guessed at speed.
      if (env.DEV_MODE !== 'true') {
        const allowed = await forward('limits--', '/limit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
        if (!allowed.ok) return allowed;
      }
      if (env.SETUP_CODE && !(await sameSecret(String(body.setupCode || ''), env.SETUP_CODE))) return json({ error: 'That setup code does not match.' }, 403);
      return withSession(await forward(slug, '/create', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: body.name, pin: body.pin }) }));
    }
    const match = url.pathname.match(/^\/api\/rooms\/([a-z0-9-]{3,32})(\/(?:ws|logo|picture|claim|redeem|control|realtime|log|pair|settings))?$/);
    if (!match || !validSlug(match[1])) return json({ error: 'Not found.' }, 404);
    return withSession(await forward(match[1], match[2] || ''));
  },
} satisfies ExportedHandler<Env>;

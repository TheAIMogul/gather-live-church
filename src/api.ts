export interface Config { openaiConfigured: boolean; setupCodeRequired: boolean; }
export class ApiError extends Error { constructor(public status: number, message: string) { super(message); } }

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    // A half-dead connection can leave a request hanging for minutes. Nothing here should wait longer than this.
    response = await fetch(path, { credentials: 'same-origin', signal: AbortSignal.timeout(20_000), ...options, headers: { 'Content-Type': 'application/json', ...options.headers } });
  } catch {
    throw new ApiError(0, 'No connection. Check the internet and try again.');
  }
  const body = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok) throw new ApiError(response.status, String(body.error || 'Something went wrong. Please try again.'));
  return body as T;
}
export const post = <T,>(path: string, body: unknown = {}) => api<T>(path, { method: 'POST', body: JSON.stringify(body) });
export const patch = <T,>(path: string, body: unknown) => api<T>(path, { method: 'PATCH', body: JSON.stringify(body) });
export const roomPath = (slug: string, endpoint = '') => `/api/rooms/${encodeURIComponent(slug)}${endpoint}`;
export const messageOf = (error: unknown) => (error instanceof Error ? error.message : 'Please try again.');

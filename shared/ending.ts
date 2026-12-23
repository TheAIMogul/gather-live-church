import type { Ending } from './types';

/**
 * A service nobody ended should end itself, or talk after church ends up on the big screen.
 * Silence alone cannot catch that, because talk is not silence, so a very long service is asked about too.
 */
export interface Limits { quietMs: number; quietGraceMs: number; longMs: number; longGraceMs: number }
const MINUTE = 60_000;
export const defaultLimits: Limits = { quietMs: 30 * MINUTE, quietGraceMs: 10 * MINUTE, longMs: 240 * MINUTE, longGraceMs: 15 * MINUTE };
/** How much longer "Keep going" buys once a service has been called long. */
export const KEEP_GOING_MS = 120 * MINUTE;

/** Overrides from the Worker's settings, for a church that needs other times and for tests. */
export function limitsFrom(env: { QUIET_MINUTES?: string; LONG_MINUTES?: string }): Limits {
  const quiet = Number(env.QUIET_MINUTES), long = Number(env.LONG_MINUTES);
  return {
    quietMs: quiet > 0 ? quiet * MINUTE : defaultLimits.quietMs, quietGraceMs: quiet > 0 ? quiet * MINUTE / 2 : defaultLimits.quietGraceMs,
    longMs: long > 0 ? long * MINUTE : defaultLimits.longMs, longGraceMs: long > 0 ? Math.min(long * MINUTE / 2, defaultLimits.longGraceMs) : defaultLimits.longGraceMs,
  };
}

/** Undefined while all is well; otherwise when the service will end, and why. */
export function endingOf(now: number, service: { lastWordsAt: number; askAt: number }, limits: Limits): Ending | undefined {
  const due: Ending[] = [];
  if (now >= service.lastWordsAt + limits.quietMs) due.push({ at: service.lastWordsAt + limits.quietMs + limits.quietGraceMs, why: 'quiet' });
  if (now >= service.askAt) due.push({ at: service.askAt + limits.longGraceMs, why: 'long' });
  return due.sort((a, b) => a.at - b.at)[0];
}

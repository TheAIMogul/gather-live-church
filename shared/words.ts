import type { Correction } from './types';

export const MAX_WORDS = 60;
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Swaps names and church words the translator gets wrong. Whole words only, whatever the capitals. */
export function correct(text: string, words: Correction[]): string {
  let result = text;
  for (const { heard, shown } of words) {
    if (heard) result = result.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escape(heard)}(?![\\p{L}\\p{N}])`, 'giu'), () => shown);
  }
  return result;
}

/** Keeps only complete, sensibly short pairs. */
export function cleanWords(value: unknown): Correction[] | undefined {
  if (!Array.isArray(value) || value.length > MAX_WORDS) return undefined;
  const tidy = (part: unknown) => (typeof part === 'string' ? part.replace(/\s+/g, ' ').trim().slice(0, 60) : '');
  return value.map(pair => ({ heard: tidy(pair?.heard), shown: tidy(pair?.shown) })).filter(pair => pair.heard && pair.shown);
}

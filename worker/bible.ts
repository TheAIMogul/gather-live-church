import type { Reference } from '../shared/scripture';

interface Book { name: string; chapters: string[][] }

const KEEP = 4;
const cache = new Map<number, Book>();

async function readBook(assets: Fetcher, number: number): Promise<Book | undefined> {
  const kept = cache.get(number);
  if (kept) return kept;
  try {
    const response = await assets.fetch(`https://assets.local/bible/rv1909/${number}.json`);
    // A missing file comes back as the app's own page with status 200, so the type has to be checked too.
    if (!response.ok || !response.headers.get('content-type')?.includes('json')) return undefined;
    const book = await response.json<Book>();
    if (!Array.isArray(book?.chapters)) return undefined;
    if (cache.size >= KEEP) cache.delete(cache.keys().next().value!);
    cache.set(number, book);
    return book;
  } catch {
    return undefined;
  }
}

/** The verse text, or undefined. Reads the static files through the ASSETS binding. */
export async function verseText(assets: Fetcher, reference: Reference): Promise<string | undefined> {
  const chapter = (await readBook(assets, reference.book))?.chapters[reference.chapter - 1];
  const verses = chapter?.slice(reference.from - 1, reference.to) ?? [];
  // Part of a passage would read as if it were the whole of it.
  if (!verses.length || verses.length !== reference.to - reference.from + 1 || verses.some((verse) => !verse)) return undefined;
  return verses.join(' ');
}

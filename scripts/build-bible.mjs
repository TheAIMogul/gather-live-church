// Turns the public-domain Reina-Valera 1909 (eBible.org "vpl" text, one verse per line) into the files the big screen reads.
// Usage: node scripts/build-bible.mjs <path-to-spaRV1909_vpl.txt>
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { books } from '../shared/scripture.ts';

const source = process.argv[2];
if (!source) throw new Error('Usage: node scripts/build-bible.mjs <path-to-vpl.txt>');
const out = new URL('../public/bible/rv1909/', import.meta.url);

// The 1909 edition numbers a few chapters differently from today's Bibles (its Jonah 2:1 is everyone else's 1:17).
// The source file leaves the missing verses blank and piles the extra ones onto the last verse. A pastor says today's
// numbers, so these verses are cut where today's Bibles cut them, and each book is then numbered again from the top.
const splits = {
  'NUM 13:33': ['También vimos'], 'NUM 30:16': ['Estas son las ordenanzas'], '1SA 24:22': ['Entonces David juró'],
  '2SA 20:25': ['é Ira Jaireo'], '1KI 22:53': ['Porque sirvió'], '2CH 33:10': ['por lo cual Jehová'], 'JOB 35:15': ['por eso Job'],
  'JOB 39:30': ['Ella habita', 'Desde allí', 'Sus pollos', 'A más de eso', '¿Es sabiduría', 'Y respondió Job', 'He aquí que', 'Una vez hablé'],
  'HOS 12:14': ['Enojado ha'], 'JON 2:10': ['Y mandó Jehová'], 'ACT 19:40': ['Y habiendo dicho'], '2CO 13:12': ['Todos los santos'],
};
const joins = new Set(['1KI 22:44']);

// Slips in the source file that would look wrong on a screen.
const typos = {
  'JDG 2:1': ['Y El ángel', 'Y el ángel'], '2CH 7:14': ['ni nombre', 'mi nombre'], 'HEB 12:2': ['en al autor', 'en el autor'], 'JOB 32:2': ['Bucita,,', 'Bucita,'],
  'JOS 21:45': ['todas la buenas', 'todas las buenas'], 'JOS 23:14': ['todas la buenas', 'todas las buenas'], '1CH 22:19': ['lo santos', 'los santos'],
  'EZE 42:3': ['en al atrio', 'en el atrio'], 'ACT 19:34': ['un voz', 'una voz'],
};

const lines = (await readFile(source, 'utf8')).replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean).map((line) => {
  const [, code, chapter, verse, text] = /^(\w{3}) (\d+):(\d+) ?(.*)$/.exec(line);
  // Square brackets mark words the translators supplied. The words stay, the brackets go.
  return { code, chapter: Number(chapter), verse: Number(verse), text: text.replace(/[[\]]/g, '').trim() };
});

// How often each word is written with and without a capital in the middle of a sentence, to tell names from other words.
// Accents are ignored: "ACHAB" opens a chapter, "Achâb" is how he is spelled everywhere else.
const bare = (word) => word.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
const capital = new Map(), lower = new Map();
for (const { text } of lines) {
  for (const [word] of text.matchAll(/(?<=[\p{L},] [¿¡(]*)\p{L}+/gu)) {
    if (/^\p{Lu}{2}/u.test(word)) continue;
    const counts = /^\p{Lu}/u.test(word) ? capital : lower, key = bare(word);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
}
const isName = (word) => (capital.get(bare(word)) ?? 0) > (lower.get(bare(word)) ?? 0);

// Each chapter opens in capitals: "EN el principio", "Y JEHOVÁ dijo", "A TI, oh Jehová".
const opening = /(?<=^|[.?!:] )[¿¡(]*(?:[YAEÁ] )*\p{Lu}{2,}(?!\p{L})(?:[^\p{L}]+(?:\p{Lu}{2,}|[AÁ])(?!\p{L}))*/u;
const settle = (words) => {
  let first = true;
  return words.replace(/\p{L}+/gu, (word) => {
    const small = word.toLowerCase(), big = first || isName(small);
    first = false;
    return big ? small[0].toUpperCase() + small.slice(1) : small;
  });
};

const lettersOfPaul = new Set('ROM 1CO 2CO GAL EPH PHI COL 1TH 2TH 1TI 2TI TIT PHM HEB'.split(' '));
const headings = [], unsplit = [], letters = [];
function clean({ code, chapter, verse, text }, isLastOfBook) {
  const id = `${code} ${chapter}:${verse}`;
  if (typos[id]) {
    if (!text.includes(typos[id][0])) throw new Error(`Typo not found in ${id}`);
    text = text.replace(...typos[id]);
  }
  // Psalm 119 names a Hebrew letter in front of every eighth verse.
  if (code === 'PSA' && chapter === 119 && verse % 8 === 1) {
    text = text.replace(/^\p{Lu}{2,}\.? /u, () => { letters.push(verse); return ''; });
  }
  // The letters of Paul and Hebrews end with a printer's note ("Escrita de Roma con Epafrodito").
  if (isLastOfBook && lettersOfPaul.has(code)) text = text.replace(/(Amén\.) .*$/, '$1');
  if (verse !== 1 && id !== 'LUK 1:5') return text;
  const match = opening.exec(text);
  if (!match) { if (code === 'PSA') unsplit.push(chapter); return text; }
  let before = text.slice(0, match.index);
  // "Aleluya." belongs to the psalm itself. Everything else in front of a psalm is a heading.
  if (code === 'PSA' && before && before !== 'Aleluya. ') { headings.push([chapter, before.trim()]); before = ''; }
  return before + settle(match[0]) + text.slice(match.index + match[0].length);
}

const codes = [...new Set(lines.map((line) => line.code))];
if (codes.length !== 66) throw new Error(`Expected 66 books, found ${codes.length}`);
await mkdir(out, { recursive: true });
let bytes = 0, total = 0;
for (const [index, code] of codes.entries()) {
  const own = lines.filter((line) => line.code === code);
  const lastText = own.findLast((line) => line.text);
  const verses = [];
  for (const line of own) {
    if (!line.text) continue;
    const id = `${code} ${line.chapter}:${line.verse}`;
    let rest = clean(line, line === lastText);
    if (joins.has(id)) { verses.push(`${verses.pop()} ${rest}`); continue; }
    for (const start of splits[id] ?? []) {
      const at = rest.indexOf(start);
      if (at < 1) throw new Error(`Cannot split ${id} at "${start}"`);
      verses.push(rest.slice(0, at).trim());
      rest = rest[at].toUpperCase() + rest.slice(at + 1);
    }
    verses.push(rest);
  }
  const [, name, , said] = books[index];
  const counts = said.split(' ').map(Number);
  if (verses.length !== own.length || verses.length !== counts.reduce((sum, count) => sum + count, 0)) throw new Error(`${name}: ${verses.length} verses do not fill its chapters`);
  let at = 0;
  const json = JSON.stringify({ name, chapters: counts.map((count) => verses.slice(at, at += count)) });
  await writeFile(new URL(`${index + 1}.json`, out), json);
  bytes += Buffer.byteLength(json);
  total += verses.length;
}
console.log(`66 books, ${total} verses, ${(bytes / 1e6).toFixed(2)} MB`);
console.log(`Psalm headings removed: ${headings.length}. Hebrew letters in Psalm 119: ${letters.length}. Psalms without a clear opening: ${unsplit.join(', ') || 'none'}`);
if (process.argv.includes('--headings')) for (const [psalm, heading] of headings) console.log(psalm, heading);

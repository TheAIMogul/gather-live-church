/** Bible references: finding one in what was said, naming it, and checking that a caption really is that verse. */
export interface Reference { book: number; chapter: number; from: number; to: number }

const MAX_RANGE = 3;

/**
 * Every book in order: English name, Spanish name, how it is said (lowercase, no accents), verses in each chapter.
 * scripts/build-bible.mjs checks the names and counts against the text it writes.
 */
export const books: Array<[en: string, es: string, said: string, verses: string]> = [
  ['Genesis', 'Génesis', 'genesis', '31 25 24 26 32 22 24 22 29 32 32 20 18 24 21 16 27 33 38 18 34 24 20 67 34 35 46 22 35 43 55 32 20 31 29 43 36 30 23 23 57 38 34 34 28 34 31 22 33 26'],
  ['Exodus', 'Éxodo', 'exodus|exodo', '22 25 22 31 23 30 25 32 35 29 10 51 22 31 27 36 16 27 25 26 36 31 33 18 40 37 21 43 46 38 18 35 23 35 35 38 29 31 43 38'],
  ['Leviticus', 'Levítico', 'leviticus|levitico', '17 16 17 35 19 30 38 36 24 20 47 8 59 57 33 34 16 30 37 27 24 33 44 23 55 46 34'],
  ['Numbers', 'Números', 'numbers|numeros', '54 34 51 49 31 27 89 26 23 36 35 16 33 45 41 50 13 32 22 29 35 41 30 25 18 65 23 31 40 16 54 42 56 29 34 13'],
  ['Deuteronomy', 'Deuteronomio', 'deuteronomy|deuteronomio', '46 37 29 49 33 25 26 20 29 22 32 32 18 29 23 22 20 22 21 20 23 30 25 22 19 19 26 68 29 20 30 52 29 12'],
  ['Joshua', 'Josué', 'joshua|josue', '18 24 17 24 15 27 26 35 27 43 23 24 33 15 63 10 18 28 51 9 45 34 16 33'],
  ['Judges', 'Jueces', 'judges|jueces', '36 23 31 24 31 40 25 35 57 18 40 15 25 20 20 31 13 31 30 48 25'],
  ['Ruth', 'Rut', 'ruth?', '22 23 18 22'],
  ['1 Samuel', '1 Samuel', 'samuel', '28 36 21 22 12 21 17 22 27 27 15 25 23 52 35 23 58 30 24 42 15 23 29 22 44 25 12 25 11 31 13'],
  ['2 Samuel', '2 Samuel', 'samuel', '27 32 39 12 25 23 29 18 13 19 27 31 39 33 37 23 29 33 43 26 22 51 39 25'],
  ['1 Kings', '1 Reyes', 'kings|reyes', '53 46 28 34 18 38 51 66 28 29 43 33 34 31 34 34 24 46 21 43 29 53'],
  ['2 Kings', '2 Reyes', 'kings|reyes', '18 25 27 44 27 33 20 29 37 36 21 21 25 29 38 20 41 37 37 21 26 20 37 20 30'],
  ['1 Chronicles', '1 Crónicas', 'chronicles|cronicas', '54 55 24 43 26 81 40 40 44 14 47 40 14 17 29 43 27 17 19 8 30 19 32 31 31 32 34 21 30'],
  ['2 Chronicles', '2 Crónicas', 'chronicles|cronicas', '17 18 17 22 14 42 22 18 31 19 23 16 22 15 19 14 19 34 11 37 20 12 21 27 28 23 9 27 36 27 21 33 25 33 27 23'],
  ['Ezra', 'Esdras', 'ezra|esdras', '11 70 13 24 17 22 28 36 15 44'],
  ['Nehemiah', 'Nehemías', 'nehemiah|nehemias', '11 20 32 23 19 19 73 18 38 39 36 47 31'],
  ['Esther', 'Ester', 'esth?er', '22 23 15 17 14 14 10 17 32 3'],
  ['Job', 'Job', 'job', '22 13 26 21 27 30 21 22 35 22 20 25 28 22 35 22 16 21 29 29 34 30 17 25 6 14 23 28 25 31 40 22 33 37 16 33 24 41 30 24 34 17'],
  ['Psalm', 'Salmos', 'psalms?|salmos?', '6 12 8 8 12 10 17 9 20 18 7 8 6 7 5 11 15 50 14 9 13 31 6 10 22 12 14 9 11 12 24 11 22 22 28 12 40 22 13 17 13 11 5 26 17 11 9 14 20 23 19 9 6 7 23 13 11 11 17 12 8 12 11 10 13 20 7 35 36 5 24 20 28 23 10 12 20 72 13 19 16 8 18 12 13 17 7 18 52 17 16 15 5 23 11 13 12 9 9 5 8 28 22 35 45 48 43 13 31 7 10 10 9 8 18 19 2 29 176 7 8 9 4 8 5 6 5 6 8 8 3 18 3 3 21 26 9 8 24 13 10 7 12 15 21 10 20 14 9 6'],
  ['Proverbs', 'Proverbios', 'proverbs?|proverbios?', '33 22 35 27 23 35 27 36 18 32 31 28 25 35 33 33 28 24 29 30 31 29 35 34 28 28 27 28 27 33 31'],
  ['Ecclesiastes', 'Eclesiastés', 'ecclesiastes|eclesiastes', '18 26 22 16 20 12 29 17 18 20 10 14'],
  ['Song of Solomon', 'Cantares', 'song of solomon|song of songs|cantares', '17 17 11 16 16 13 13 14'],
  ['Isaiah', 'Isaías', 'isaiah|isaias', '31 22 26 6 30 13 25 22 21 34 16 6 22 32 9 14 14 7 25 6 17 25 18 23 12 21 13 29 24 33 9 20 24 17 10 22 38 22 8 31 29 25 28 28 25 13 15 22 26 11 23 15 12 17 13 12 21 14 21 22 11 12 19 12 25 24'],
  ['Jeremiah', 'Jeremías', 'jeremiah|jeremias', '19 37 25 31 31 30 34 22 26 25 23 17 27 22 21 21 27 23 15 18 14 30 40 10 38 24 22 17 32 24 40 44 26 22 19 32 21 28 18 16 18 22 13 30 5 28 7 47 39 46 64 34'],
  ['Lamentations', 'Lamentaciones', 'lamentations|lamentaciones', '22 22 66 22 22'],
  ['Ezekiel', 'Ezequiel', 'ezekiel|ezequiel', '28 10 27 17 17 14 27 18 11 22 25 28 23 23 8 63 24 32 14 49 32 31 49 27 17 21 36 26 21 26 18 32 33 31 15 38 28 23 29 49 26 20 27 31 25 24 23 35'],
  ['Daniel', 'Daniel', 'daniel', '21 49 30 37 31 28 28 27 27 21 45 13'],
  ['Hosea', 'Oseas', 'hosea|oseas', '11 23 5 19 15 11 16 14 17 15 12 14 16 9'],
  ['Joel', 'Joel', 'joel', '20 32 21'],
  ['Amos', 'Amós', 'amos', '15 16 15 13 27 14 17 14 15'],
  ['Obadiah', 'Abdías', 'obadiah|abdias', '21'],
  ['Jonah', 'Jonás', 'jonah|jonas', '17 10 10 11'],
  ['Micah', 'Miqueas', 'micah|miqueas', '16 13 12 13 15 16 20'],
  ['Nahum', 'Nahúm', 'nahum', '15 13 19'],
  ['Habakkuk', 'Habacuc', 'habakkuk|habacuc', '17 20 19'],
  ['Zephaniah', 'Sofonías', 'zephaniah|sofonias', '18 15 20'],
  ['Haggai', 'Hageo', 'haggai|hageo', '15 23'],
  ['Zechariah', 'Zacarías', 'zechariah|zacarias', '21 13 10 14 11 15 14 23 17 12 17 14 9 21'],
  ['Malachi', 'Malaquías', 'malachi|malaquias', '14 17 18 6'],
  ['Matthew', 'Mateo', 'matthew|mateo', '25 23 17 25 48 34 29 34 38 42 30 50 58 36 39 28 27 35 30 34 46 46 39 51 46 75 66 20'],
  ['Mark', 'Marcos', 'mark|marcos', '45 28 35 41 43 56 37 38 50 52 33 44 37 72 47 20'],
  ['Luke', 'Lucas', 'luke|lucas', '80 52 38 44 39 49 50 56 62 42 54 59 35 35 32 31 37 43 48 47 38 71 56 53'],
  ['John', 'Juan', 'john|juan', '51 25 36 54 47 71 53 59 41 42 57 50 38 31 27 33 26 40 42 31 25'],
  ['Acts', 'Hechos', 'acts(?: of the apostles)?|hechos(?: de los apostoles)?', '26 47 26 37 42 15 60 40 43 48 30 25 52 28 41 40 34 28 41 38 40 30 35 27 27 32 44 31'],
  ['Romans', 'Romanos', 'romans|romanos', '32 29 31 25 21 23 25 39 33 21 36 21 14 23 33 27'],
  ['1 Corinthians', '1 Corintios', 'corinthians|corintios', '31 16 23 21 13 20 40 13 27 33 34 31 13 40 58 24'],
  ['2 Corinthians', '2 Corintios', 'corinthians|corintios', '24 17 18 18 21 18 16 24 15 18 33 21 14'],
  ['Galatians', 'Gálatas', 'galatians|galatas', '24 21 29 31 26 18'],
  ['Ephesians', 'Efesios', 'ephesians|efesios', '23 22 21 32 33 24'],
  ['Philippians', 'Filipenses', 'philippians|filipenses', '30 30 21 23'],
  ['Colossians', 'Colosenses', 'colossians|colosenses', '29 23 25 18'],
  ['1 Thessalonians', '1 Tesalonicenses', 'thessalonians|tesalonicenses', '10 20 13 18 28'],
  ['2 Thessalonians', '2 Tesalonicenses', 'thessalonians|tesalonicenses', '12 17 18'],
  ['1 Timothy', '1 Timoteo', 'timothy|timoteo', '20 15 16 16 25 21'],
  ['2 Timothy', '2 Timoteo', 'timothy|timoteo', '18 26 17 22'],
  ['Titus', 'Tito', 'titus|tito', '16 15 15'],
  ['Philemon', 'Filemón', 'philemon|filemon', '25'],
  ['Hebrews', 'Hebreos', 'hebrews|hebreos', '14 18 19 16 14 20 28 13 28 39 40 29 25'],
  ['James', 'Santiago', 'james|santiago', '27 26 18 17 20'],
  ['1 Peter', '1 Pedro', 'peter|pedro', '25 25 22 19 14'],
  ['2 Peter', '2 Pedro', 'peter|pedro', '21 22 18'],
  ['1 John', '1 Juan', 'john|juan', '10 29 24 21 21'],
  ['2 John', '2 Juan', 'john|juan', '13'],
  ['3 John', '3 Juan', 'john|juan', '14'],
  ['Jude', 'Judas', 'jude|judas', '25'],
  ['Revelation', 'Apocalipsis', 'revelations?|apocalipsis', '20 29 22 11 14 17 17 13 21 11 19 17 18 20 8 21 18 24 21 15 27 21'],
];
const verseCounts = books.map(([, , , verses]) => verses.split(' ').map(Number));

const plain = (text: string): string => text.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();

// "1", "1st", "1ª", "First", "Primera", "II": the number in front of Corinthians, Peter and the like.
const ORDINALS = ['', '1(?:\\.?[a-z]{1,3})?|first|primer[ao]?|i', '2(?:\\.?[a-z]{1,3})?|second|segund[ao]|ii', '3(?:\\.?[a-z]{1,3})?|third|tercer[ao]?|iii'];
// "Primera [carta de Pablo a los] Corintios".
const LINK = '(?:\\s+(?:letter|epistle|book|carta|epistola|libro|of|to|the|de|del|a|los|las|saint|san|apostle|apostol|paul|pablo))*\\s+';
const bookPatterns = books.map(([name, , said]) => {
  const number = Number(name[0]);
  return new RegExp(number ? `\\b(?:${ORDINALS[number]})${LINK}(?:${said})\\b` : `\\b(?:${said})\\b`, 'g');
});

// A number or a letter just before "John" means one of his letters, not his gospel. If it was not understood, say nothing.
const maybeLetter = /\b(?:[123](?:\.?[a-z]{1,3})?|i{1,3}|one|two|three|uno|dos|tres|first|second|third|primer[ao]?|segund[ao]|tercer[ao]?)\W*$|\b(?:letters?|epistles?|cartas?|epistolas?)\b[^.?!]{0,40}$/;
// "Finish the job 10:15" is work, not the book of Job. The same goes for "the numbers" and "his mark".
const ordinaryWord = /\b(?:an?|the|this|that|my|your|his|her|our|their)\s+$/;
const NUMBERS = 4, JOB = 18, MARK = 41, JOHN = 43;

// Numbers said as words ("capítulo tres, versículo dieciséis"). Only read right after a book name.
const small = [
  'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen',
  'uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciseis diecisiete dieciocho diecinueve veinte veintiuno veintidos veintitres veinticuatro veinticinco veintiseis veintisiete veintiocho veintinueve',
].map((words) => words.split(' '));
const tens = ['twenty thirty forty fifty sixty seventy eighty ninety', 'veinte treinta cuarenta cincuenta sesenta setenta ochenta noventa'].map((words) => words.split(' '));
const wordValue = new Map<string, number>([
  ...small.flatMap((words) => words.map((word, index): [string, number] => [word, index + 1])),
  ...tens.flatMap((words) => words.map((word, index): [string, number] => [word, index * 10 + 20])),
  ['hundred', 100], ['cien', 100], ['ciento', 100],
]);
const upTo99 = `(?:(?:${tens.flat().join('|')})(?:(?:\\s+y\\s+|[\\s-]+)(?:${small.flatMap((words) => words.slice(0, 9)).join('|')}))?|${small.flat().join('|')})`;
const numberWords = new RegExp(`\\b(?:(?:(?:one\\s+|a\\s+)?hundred|ciento?|cien)(?:\\s+(?:and\\s+)?${upTo99})?|${upTo99})\\b`, 'g');
const digits = (text: string): string => text.replace(numberWords, (words) =>
  String(words.replace(/^one\s+(?=hundred)/, '').split(/[\s-]+/).reduce((sum, word) => sum + (wordValue.get(word) ?? 0), 0)));

// What must follow the book name: "3:16", "3.16", "chapter 3 verse 16", "3, versículos 16 al 17".
// A verse never starts with 0, so "10:05" stays a clock time.
const chapterAndVerse = new RegExp('^(?:,?\\s*(?:chapter|capitulo)\\s+|\\s+)(\\d{1,3})'
  + '(?:[:.]|,?\\s+(?:(?:and|in|at|from|the|starting|beginning|with|y|en|el|los|del|desde)\\s+)*(?:verses?|versiculos?|versos?)\\s+)'
  + '([1-9]\\d{0,2})(?!\\d|[:.]\\d)'
  + '(?:\\s*(-|–|—|\\bto\\b|\\bthrough\\b|\\bal?\\b|\\bhasta(?: el)?\\b|\\band\\b|\\by\\b)\\s*(\\d{1,3})(?!\\d|[:.]\\d))?');
const notAVerse = /^\s*(?:%|[ap]\.?\s?m\b|o'?clock|percent|por ciento|million|millon|hours|horas|tomorrow|tonight|de la (?:manana|tarde|noche))/;

/** Finds one explicit reference in running text, in English or Spanish. */
export function findReference(text: string): Reference | undefined {
  const said = plain(text);
  let first: { at: number; reference: Reference } | undefined;
  bookPatterns.forEach((pattern, index) => {
    const book = index + 1;
    for (const match of said.matchAll(pattern)) {
      if (first && match.index >= first.at) break;
      const before = said.slice(0, match.index);
      if (book === JOHN && maybeLetter.test(before)) continue;
      if ([NUMBERS, JOB, MARK].includes(book) && ordinaryWord.test(before)) continue;
      const after = digits(said.slice(match.index + match[0].length, match.index + match[0].length + 120));
      const found = chapterAndVerse.exec(after);
      if (!found || notAVerse.test(after.slice(found[0].length))) continue;
      const chapter = Number(found[1]), from = Number(found[2]), end = Number(found[4] ?? 0);
      const last = verseCounts[index][chapter - 1] ?? 0;
      if (from > last) continue;
      // "16 and 17" is a pair of verses. "16 and 40 people" is not.
      const isRange = end > from && end <= last && (!/^(?:and|y)$/.test(found[3]) || end === from + 1);
      first = { at: match.index, reference: { book, chapter, from, to: isRange ? Math.min(end, from + MAX_RANGE - 1) : from } };
      break;
    }
  });
  return first?.reference;
}

/** "Salmos 23:1", "Juan 3:16-17", "1 Corintios 13:4" / "Psalm 23:1" */
export function referenceLabel({ book, chapter, from, to }: Reference, language: 'en' | 'es'): string {
  return `${books[book - 1][language === 'en' ? 0 : 1]} ${chapter}:${from}${to > from ? `-${to}` : ''}`;
}

/** Words too common to prove anything. */
const commonWords = new Set(('a al algo ante aqui asi aun aunque bien cada como con contra cual cuales cuando de del desde donde e el ella ellas ello ellos empero en entonces entre era '
  + 'eran eres es esa esas ese eso esos esta estan estar estas este esto estos estoy fue fueron ha habia han has hasta hay he la las le les lo los mas me mi mis mismo muy ni no nos '
  + 'nosotros o os otra otro para pero por porque pues que quien se sea ser si sin sino sobre son soy su sus tal tambien te ti tu tus u un una uno unos vosotros y ya yo').split(' '));
/** The same idea under its 1909 word and today's. */
const sameWord: Record<string, string> = {
  jehova: 'senor', caridad: 'amor', salud: 'salvacion', siglo: 'mundo', crio: 'creo', hurtar: 'robar', amparo: 'refugio', auxilio: 'ayuda', socorro: 'ayuda',
  lumbrera: 'luz', lumbre: 'luz', solicitud: 'ansiedad', gentiles: 'naciones', gentes: 'naciones', fiate: 'confia', estribes: 'apoyes', prudencia: 'entendimiento',
};
const words = (text: string): string[] => (plain(text).match(/[a-z]+/g) ?? []).map((word) => sameWord[word] ?? word);

/** "faltará" and "falta", "temeré" and "temo": the same start is close enough. Very short words must be equal. */
function alike(a: string, b: string): boolean {
  const shorter = Math.min(a.length, b.length);
  if (a === b || shorter < 4 || commonWords.has(a) || commonWords.has(b)) return a === b;
  const start = Math.max(3, Math.ceil(shorter * 0.6));
  return a.slice(0, start) === b.slice(0, start);
}

const COMMON_WEIGHT = 0.3, SKIP_COST = 0.1;

/**
 * 0 to 1: how much of what was spoken is really in this verse. A caption is a fresh translation, so it never has the exact words of 1909.
 * The words must come in the verse's order and close together. A sermon about John 3:16 uses the same words, but scattered.
 */
export function matchScore(spoken: string, verse: string): number {
  const said = words(spoken), written = words(verse);
  const content = (list: string[]) => [...new Set(list.filter((word) => !commonWords.has(word)))];
  const shared = content(said).filter((word) => written.some((other) => alike(word, other)));
  // Two shared words prove nothing: "Dios es amor" would match half the New Testament.
  if (!shared.length || shared.length < Math.min(3, content(written).length)) return 0;
  const weight = (word: string) => (commonWords.has(word) ? COMMON_WEIGHT : 1);
  // best[j]: the best match so far that has reached word j of the verse. Starting or stopping anywhere in the verse is free.
  let best = new Array<number>(written.length + 1).fill(0);
  for (const word of said) {
    const next = [0];
    for (let j = 1; j <= written.length; j++) {
      next[j] = Math.max(best[j], next[j - 1] - SKIP_COST, alike(word, written[j - 1]) ? best[j - 1] + weight(word) : 0);
    }
    best = next;
  }
  return Math.max(...best) / said.reduce((sum, word) => sum + weight(word), 0);
}

/** Most real quotations score above this; some loose ones do not. The closest sermon sentence tried reached 0.55. A missed verse is better than a wrong one. */
export const QUOTE_THRESHOLD = 0.6;

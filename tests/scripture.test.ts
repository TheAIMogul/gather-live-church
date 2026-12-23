import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { books, findReference, matchScore, QUOTE_THRESHOLD, referenceLabel } from '../shared/scripture';
import { verseText } from '../worker/bible';

const folder = new URL('../public/bible/rv1909/', import.meta.url);
const bible = books.map((_, index): { name: string; chapters: string[][] } => JSON.parse(readFileSync(new URL(`${index + 1}.json`, folder), 'utf8')));
const verse = (label: string, offset = 0) => {
  const { book, chapter, from } = findReference(label)!;
  return bible[book - 1].chapters[chapter - 1][from - 1 + offset] ?? '';
};
const label = (text: string) => { const found = findReference(text); return found && referenceLabel(found, 'en'); };

describe('finding a reference', () => {
  it.each([
    ['John 3:16', 'John 3:16'], ['Juan 3:16', 'John 3:16'], ['JUAN 3:16', 'John 3:16'],
    ['Psalm 23:1', 'Psalm 23:1'], ['Psalms 23:1-3', 'Psalm 23:1-3'], ['Salmo 23:1', 'Psalm 23:1'], ['Salmos 23.1', 'Psalm 23:1'],
    ['1 Corinthians 13:4', '1 Corinthians 13:4'], ['First Corinthians 13:4', '1 Corinthians 13:4'], ['Primera de Corintios 13:4', '1 Corinthians 13:4'],
    ['1ª Corintios 13:4', '1 Corinthians 13:4'], ['Primera a los Corintios 13, versículo 4', '1 Corinthians 13:4'],
    ['John chapter 3 verse 16', 'John 3:16'], ['John chapter 3, verses 16 and 17', 'John 3:16-17'],
    ['Juan capítulo 3 versículo 16', 'John 3:16'], ['Juan capitulo 3 versiculo 16', 'John 3:16'], ['Juan 3, versículos 16 al 17', 'John 3:16-17'],
    ['Juan capítulo tres, versículo dieciséis', 'John 3:16'], ['John chapter three verse sixteen', 'John 3:16'],
    ['Salmo ciento diecinueve, versículo ciento cinco', 'Psalm 119:105'],
    ['Open your Bibles to the gospel of John, chapter 3, verse 16, and read with me.', 'John 3:16'],
    ['Vamos al libro de Isaías 40:31. Dice así', 'Isaiah 40:31'],
    ['Hechos de los Apóstoles 2:38', 'Acts 2:38'], ['Second Timothy 1:7', '2 Timothy 1:7'],
    ['1 John 4:8', '1 John 4:8'], ['Primera de Juan 4:8', '1 John 4:8'], ['the first letter of John 4:8', '1 John 4:8'],
  ])('%s', (text, expected) => expect(label(text)).toBe(expected));

  it.each([
    'The service is at 10:30', 'El culto es a las 10:30, Juan', 'Mark 10:30 am', 'Mark 10:05', 'finish the job 10:15',
    'turn to John 3', 'Salmo 23', 'Acts 2', 'Job 1', 'Romans 8 is my favourite chapter',
    'John has 3 kids', 'Mark 5 things', 'Juan tiene 3 hijos y 16 nietos', 'Marcos 3.5 millones',
    'John 3:37', 'John 22:1', 'Psalm 151:1', 'Salmo 23:7', '1 John 9:1',
    // Which letter, or which John, is not clear.
    'Corinthians 13:4', 'Number one, John 3:16', 'in his first letter, John 4:8',
  ])('ignores "%s"', (text) => expect(findReference(text)).toBeUndefined());

  it('shows at most three verses, and only real ones', () => {
    expect(label('Psalm 23:1-6')).toBe('Psalm 23:1-3');
    expect(label('John 3:16 and 40 people')).toBe('John 3:16');
    expect(label('Psalm 23:5-9')).toBe('Psalm 23:5');
    expect(label('John 3:16 and 4:5')).toBe('John 3:16');
  });

  it('names the reference in both languages', () => {
    const reference = findReference('Salmo 23:1')!;
    expect([referenceLabel(reference, 'es'), referenceLabel(reference, 'en')]).toEqual(['Salmos 23:1', 'Psalm 23:1']);
    expect(referenceLabel({ book: 43, chapter: 3, from: 16, to: 17 }, 'es')).toBe('Juan 3:16-17');
    expect(referenceLabel({ book: 46, chapter: 13, from: 4, to: 4 }, 'es')).toBe('1 Corintios 13:4');
  });
});

// Captions as a translator would write them today, some with only half the verse.
const quotations = [
  ['Salmo 23:1', 'El Señor es mi pastor, nada me falta.'],
  ['Salmo 23:4', 'Aunque camine por el valle de sombra de muerte, no temeré mal alguno, porque tú estás conmigo.'],
  ['Salmo 27:1', 'El Señor es mi luz y mi salvación, ¿a quién temeré?'],
  ['Salmo 46:1', 'Dios es nuestro refugio y fortaleza, nuestra pronta ayuda en las tribulaciones.'],
  ['Salmo 119:105', 'Lámpara es a mis pies tu palabra, y luz para mi camino.'],
  ['Génesis 1:1', 'En el principio creó Dios los cielos y la tierra.'],
  ['Proverbios 3:5', 'Confía en el Señor con todo tu corazón y no te apoyes en tu propio entendimiento.'],
  ['Isaías 40:31', 'Pero los que esperan en el Señor renovarán sus fuerzas; levantarán alas como las águilas;'],
  ['Isaías 40:31', 'correrán y no se cansarán, caminarán y no se fatigarán.'],
  ['Isaías 41:10', 'No temas, porque yo estoy contigo; no desmayes, porque yo soy tu Dios.'],
  ['Josué 1:9', 'Esfuérzate y sé valiente; no temas ni desmayes, porque el Señor tu Dios estará contigo dondequiera que vayas.'],
  ['Mateo 5:14', 'Ustedes son la luz del mundo. Una ciudad asentada sobre un monte no se puede esconder.'],
  ['Mateo 6:33', 'Pero busquen primero el reino de Dios y su justicia, y todas estas cosas les serán añadidas.'],
  ['Juan 3:16', 'Porque de tal manera amó Dios al mundo que dio a su Hijo único'],
  ['Juan 3:16', 'para que todo el que cree en él no perezca, sino que tenga vida eterna.'],
  ['Juan 3:17', 'Porque Dios no envió a su Hijo al mundo para condenar al mundo, sino para que el mundo sea salvo por medio de él.'],
  ['Juan 14:6', 'Jesús le dijo: Yo soy el camino, la verdad y la vida; nadie viene al Padre sino por mí.'],
  ['Romanos 3:23', 'Por cuanto todos pecaron y están privados de la gloria de Dios.'],
  ['Romanos 6:23', 'Porque la paga del pecado es muerte, pero el regalo de Dios es vida eterna en Cristo Jesús nuestro Señor.'],
  ['Filipenses 4:13', 'Todo lo puedo en Cristo que me fortalece.'],
  ['1 Juan 1:9', 'Si confesamos nuestros pecados, él es fiel y justo para perdonar nuestros pecados y limpiarnos de toda maldad.'],
];

const sermon = [
  'Dios es amor.', 'Dios es bueno, y su amor nunca falla.', 'Jesús te ama, y él murió en la cruz por ti.',
  'La vida eterna es un regalo para todo el que cree.', 'Porque Dios nos ha dado todo lo que necesitamos para esta vida.',
  'Todos hemos pecado, y todos necesitamos la gracia de Dios.', 'El amor de Dios en Cristo Jesús nuestro Señor es para todo el mundo.',
  'El pastor me dijo que nada me iba a faltar si seguía trabajando.', 'La verdad es que la vida es un camino largo, y nadie lo recorre solo.',
  'Los cielos y la tierra fueron hechos por Dios, y él los sostiene.', 'Busquen a Dios primero en su casa, en su trabajo y en su familia.',
  'Quizás estás en un valle hoy, y sientes que la muerte está cerca.', 'Cristo es la luz, y la iglesia tiene que brillar en esta ciudad.',
  'Mi abuela siempre decía que todo lo podía con la ayuda de Cristo.', 'Después del servicio habrá comida en el salón, y todos están invitados.',
];

describe('checking a quotation', () => {
  it.each(quotations)('recognises %s in "%s"', (reference, spoken) => {
    expect(matchScore(spoken, verse(reference))).toBeGreaterThanOrEqual(QUOTE_THRESHOLD);
  });

  it.each(sermon)('does not take "%s" for a verse', (spoken) => {
    const highest = Math.max(...quotations.map(([reference]) => matchScore(spoken, verse(reference))));
    expect(highest).toBeLessThan(QUOTE_THRESHOLD - 0.1);
  });

  it('stays under the limit for a sentence that says almost the same thing', () => {
    // The closest call found: 0.55.
    expect(matchScore('Dios envió a su Hijo para salvarnos.', verse('Juan 3:17'))).toBeLessThan(QUOTE_THRESHOLD);
  });

  it('tells a verse from the ones beside it', () => {
    const wrong = quotations.flatMap(([reference, spoken]) => [-1, 1].filter((offset) => matchScore(spoken, verse(reference, offset)) >= QUOTE_THRESHOLD).map((offset) => [reference, offset]));
    // John 3:15 ends with the same words as John 3:16.
    expect(wrong).toEqual([['Juan 3:16', -1]]);
  });

  it('never matches silence', () => {
    expect(matchScore('', verse('Juan 3:16'))).toBe(0);
    expect(matchScore('Jesús', '')).toBe(0);
  });
});

describe('the Reina-Valera 1909 files', () => {
  it('has every book, chapter and verse', () => {
    expect(readdirSync(folder).filter((file) => file.endsWith('.json'))).toHaveLength(66);
    expect(bible.map((book) => book.name)).toEqual(books.map(([, name]) => name));
    expect(bible.map((book) => book.chapters.map((chapter) => chapter.length).join(' '))).toEqual(books.map(([, , , counts]) => counts));
    const all = bible.flatMap((book) => book.chapters.flat());
    expect(all).toHaveLength(31102);
    expect(all.filter((text) => !text || /[[\]]| {2}|^\s|\s$/.test(text))).toEqual([]);
  });

  it('reads as it should on the screen', () => {
    expect(verse('Salmo 23:1')).toBe('Jehová es mi pastor; nada me faltará.');
    expect(verse('Génesis 1:1')).toBe('En el principio crió Dios los cielos y la tierra.');
    expect(verse('Juan 3:16')).toBe('Porque de tal manera amó Dios al mundo, que ha dado á su Hijo unigénito, para que todo aquel que en él cree, no se pierda, mas tenga vida eterna.');
    expect(verse('Salmo 119:105')).toBe('Lámpara es á mis pies tu palabra, y lumbrera á mi camino.');
    expect(verse('Éxodo 3:14')).toContain('YO SOY EL QUE SOY');
    expect(verse('Filipenses 4:23')).toMatch(/Amén\.$/);
  });

  it('uses the verse numbers of today, not of 1909', () => {
    expect(verse('Jonás 1:17')).toMatch(/^Mas Jehová había prevenido un gran pez/);
    expect(verse('Jonás 2:1')).toMatch(/^Y oró Jonás/);
    expect(verse('Números 13:33')).toMatch(/^También vimos allí gigantes/);
    expect(verse('1 Samuel 24:1')).toMatch(/^Y como Saúl volvió/);
    expect(verse('1 Reyes 22:44')).toMatch(/^Y Josaphat hizo paz/);
    expect(verse('2 Crónicas 33:12')).toMatch(/^Mas luego que fué puesto en angustias/);
    expect(verse('Job 38:41')).toMatch(/^¿Quién preparó al cuervo/);
    expect(verse('Job 40:15')).toMatch(/^He aquí ahora behemoth/);
    expect(verse('Oseas 12:6')).toMatch(/^Tú pues, conviértete á tu Dios/);
    expect(verse('2 Corintios 13:14')).toMatch(/^La gracia del Señor Jesucristo/);
  });

  it('has no headings in the Psalms and no capitals left from the opening word', () => {
    const headings = bible[18].chapters.flat().filter((text) => /^(?:Al Músico|Salmo|Masquil|Michtam|Cántico|Canción|Oración|Sigaión)(?!\p{L})/u.test(text));
    expect(headings).toEqual([]);
    const shouting = bible.flatMap((book) => book.chapters.map((chapter) => chapter[0])).filter((text) => /^[^\p{L}]*(?:\p{L} )?\p{Lu}{2}/u.test(text));
    expect(shouting).toEqual([]);
  });
});

describe('reading a verse in the Worker', () => {
  const assets = (type = 'application/json') => {
    const asked: string[] = [];
    const fetch = async (url: string) => {
      asked.push(url);
      const file = url.replace('https://assets.local/bible/rv1909/', '');
      return new Response(type.includes('json') ? readFileSync(new URL(file, folder), 'utf8') : '<!doctype html>', { headers: { 'content-type': type } });
    };
    return { asked, binding: { fetch } as unknown as Fetcher };
  };

  it('treats the app page that stands in for a missing file as no verse', async () => {
    expect(await verseText(assets('text/html').binding, { book: 1, chapter: 1, from: 1, to: 1 })).toBeUndefined();
  });

  it('joins a range, reads each book once and never invents a verse', async () => {
    const { asked, binding } = assets();
    expect(await verseText(binding, { book: 19, chapter: 23, from: 1, to: 2 })).toBe('Jehová es mi pastor; nada me faltará. En lugares de delicados pastos me hará yacer: junto á aguas de reposo me pastoreará.');
    expect(await verseText(binding, { book: 19, chapter: 23, from: 6, to: 7 })).toBeUndefined();
    expect(await verseText(binding, { book: 19, chapter: 151, from: 1, to: 1 })).toBeUndefined();
    expect(asked).toEqual(['https://assets.local/bible/rv1909/19.json']);
    for (const book of [1, 2, 3, 4, 19]) await verseText(binding, { book, chapter: 1, from: 1, to: 1 });
    // Four books are kept, so the fifth pushed the Psalms out.
    expect(asked.filter((url) => url.endsWith('/19.json'))).toHaveLength(2);
  });
});

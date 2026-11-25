import { describe, expect, it } from 'vitest';
import { Segmenter, splitPoint, takeSentences } from '../src/segmenter';

function harness(options = { maxChars: 60, sentencePauseMs: 400, pauseMs: 1500, throttleMs: 100, minSentenceChars: 30 }) {
  const live: Array<[string, string]> = [], commits: Array<[string, string]> = [];
  const segmenter = new Segmenter({ live: (t, s) => live.push([t, s]), commit: (t, s) => commits.push([t, s]) }, options);
  return { segmenter, live, commits };
}

describe('caption segmenter', () => {
  it('shows words as they arrive, before the sentence is finished', () => {
    const { segmenter, live, commits } = harness();
    segmenter.pushTranslation('No tenemos', 0);
    segmenter.pushTranslation(' que caminar', 150);
    expect(live.map(([text]) => text)).toEqual(['No tenemos', 'No tenemos que caminar']);
    expect(commits).toEqual([]);
  });

  it('ends a line after a finished sentence and a short pause', () => {
    const { segmenter, commits } = harness();
    segmenter.pushSource('We do not walk alone. God walks', 0);
    segmenter.pushTranslation('No caminamos solos.', 100);
    segmenter.tick(300);
    expect(commits).toEqual([]);
    segmenter.tick(520);
    expect(commits).toEqual([['No caminamos solos.', 'We do not walk alone.']]);
    // The part of the original that ran ahead stays for the next line.
    segmenter.pushTranslation(' Dios camina', 600);
    segmenter.tick(2200);
    expect(commits[1]).toEqual(['Dios camina', 'God walks']);
  });

  it('does not end a line mid-sentence on a short pause', () => {
    const { segmenter, commits } = harness();
    segmenter.pushTranslation('Hoy quiero hablarles', 0);
    segmenter.tick(900);
    expect(commits).toEqual([]);
    segmenter.tick(1600);
    expect(commits).toEqual([['Hoy quiero hablarles', '']]);
  });

  it('splits a line that grows too long for the screen at a clause break', () => {
    const { segmenter, commits, live } = harness();
    segmenter.pushSource('one two three four five six seven eight nine ten', 0);
    segmenter.pushTranslation('Porque de tal manera amó Dios al mundo, que ha dado a su Hijo unigénito', 10);
    expect(commits).toHaveLength(1);
    expect(commits[0][0]).toBe('Porque de tal manera amó Dios al mundo,');
    expect(commits[0][0].length).toBeLessThanOrEqual(60);
    expect(live.at(-1)![0]).toBe('que ha dado a su Hijo unigénito');
  });

  it('never loses or repeats translated words across lines', () => {
    const { segmenter, commits } = harness();
    const words = 'En el principio creó Dios los cielos y la tierra. Y la tierra estaba desordenada y vacía, y las tinieblas estaban sobre la faz del abismo.'.split(' ');
    words.forEach((word, index) => segmenter.pushTranslation((index ? ' ' : '') + word, index * 80));
    segmenter.flush();
    expect(commits.map(([text]) => text).join(' ')).toBe(words.join(' '));
  });

  it('starts a new line when the speaker begins the next sentence without pausing', () => {
    const { segmenter, commits, live } = harness();
    segmenter.pushSource('The Lord is my shepherd, I lack nothing. He makes me', 0);
    'El Señor es mi pastor, nada me falta. En verdes'.split(' ').forEach((word, index) => segmenter.pushTranslation((index ? ' ' : '') + word, index * 60));
    expect(commits).toEqual([['El Señor es mi pastor, nada me falta.', 'The Lord is my shepherd, I lack nothing.']]);
    segmenter.tick(9 * 60 + 150);
    expect(live.at(-1)).toEqual(['En verdes', 'He makes me']);
  });

  it('keeps very short sentences together', () => {
    const { segmenter, commits } = harness();
    'Amén. Gracias. Dios'.split(' ').forEach((word, index) => segmenter.pushTranslation((index ? ' ' : '') + word, index * 60));
    expect(commits).toEqual([]);
  });

  it('flush ends the current line and reset drops it', () => {
    const first = harness();
    first.segmenter.pushTranslation('Gracias', 0);
    first.segmenter.flush();
    expect(first.commits).toEqual([['Gracias', '']]);
    const second = harness();
    second.segmenter.pushTranslation('Gracias', 0);
    second.segmenter.reset();
    second.segmenter.flush();
    expect(second.commits).toEqual([]);
  });

  it('never lets the original-language buffer drift or grow without bound', () => {
    const { segmenter, live, commits } = harness();
    // Original words arrive but no translation ever follows: they are leftovers and get dropped.
    segmenter.pushSource('An aside nobody translated.', 0);
    segmenter.tick(4000);
    segmenter.pushTranslation('Gracias', 4100);
    segmenter.tick(6000);
    expect(commits).toEqual([['Gracias', '']]);
    // A flood of original text is capped, so one message can never be too large to send.
    const flood = harness();
    flood.segmenter.pushTranslation('Hola', 0);
    for (let i = 0; i < 200; i++) flood.segmenter.pushSource(' palabra larguísima', 150 + i);
    flood.segmenter.tick(400);
    expect(flood.live.at(-1)![1].length).toBeLessThanOrEqual(400);
    void live;
  });

  it('puts back the space OpenAI drops when it resumes after a pause', () => {
    // Real pieces and timings recorded from OpenAI on 2026-11-25: "I felt" then, a second later, "the" with no space.
    const { segmenter, commits } = harness({ maxChars: 120, sentencePauseMs: 450, pauseMs: 1600, throttleMs: 120, minSentenceChars: 36 });
    const pieces: Array<[string, number]> = [['I', 0], [' felt', 405], ['the', 1400], [' Lord', 1610], [' is', 2056], [' my', 2197], [' shepherd', 2439]];
    for (const [piece, at] of pieces) segmenter.pushTranslation(piece, at);
    segmenter.flush();
    expect(commits).toEqual([['I felt the Lord is my shepherd', '']]);
  });

  it('keeps real word-pieces together', () => {
    // Also recorded: "reun" + "imos", "comp" + "as" + "ión", and "compart" + "imos" a full 0.6 seconds apart.
    const { segmenter, commits } = harness({ maxChars: 120, sentencePauseMs: 450, pauseMs: 1600, throttleMs: 120, minSentenceChars: 36 });
    const pieces: Array<[string, number]> = [['Nos', 0], [' reun', 200], ['imos', 400], [' y', 600], [' compart', 800], ['imos', 1400], [' comp', 1600], ['as', 1600], ['ión', 1800], [' don', 2000], ['’t', 2900]];
    for (const [piece, at] of pieces) segmenter.pushTranslation(piece, at);
    segmenter.flush();
    expect(commits).toEqual([['Nos reunimos y compartimos compasión don’t', '']]);
  });

  it('measures the pause on OpenAI\'s clock when it is given, not on arrival time', () => {
    const late = harness({ maxChars: 120, sentencePauseMs: 450, pauseMs: 1600, throttleMs: 120, minSentenceChars: 36 });
    // The network delivered "imos" a second late, but OpenAI's clock says it followed "reun" at once.
    late.segmenter.pushTranslation(' reun', 0, 5000);
    late.segmenter.pushTranslation('imos', 1000, 5200);
    late.segmenter.flush();
    expect(late.commits).toEqual([['reunimos', '']]);
    const bunched = harness({ maxChars: 120, sentencePauseMs: 450, pauseMs: 1600, throttleMs: 120, minSentenceChars: 36 });
    // Two pieces arrived together, but OpenAI's clock says 1.4 seconds of speech passed between them.
    bunched.segmenter.pushTranslation(' us', 0, 7800);
    bunched.segmenter.pushTranslation('The', 5, 9200);
    bunched.segmenter.flush();
    expect(bunched.commits).toEqual([['us The', '']]);
  });

  it('reports how long the speaker has been quiet', () => {
    const { segmenter } = harness();
    expect(segmenter.quietFor(1000)).toBe(Infinity);
    segmenter.pushTranslation('Amén', 1000);
    expect(segmenter.quietFor(1700)).toBe(700);
  });
});

describe('helpers', () => {
  it('prefers a sentence end, then a comma, then a space', () => {
    expect(splitPoint('Uno dos tres. Cuatro cinco seis siete', 30)).toBe(14);
    expect(splitPoint('Uno dos tres cuatro, cinco seis siete ocho', 30)).toBe(21);
    expect(splitPoint('Uno dos tres cuatro cinco seis siete ocho', 30)).toBe(26);
    expect(splitPoint('Supercalifragilisticoespialidoso', 10)).toBe(10);
  });
  it('takes whole sentences from the original', () => {
    expect(takeSentences('One. Two. Three', 1)).toEqual(['One. ', 'Two. Three']);
    expect(takeSentences('No end yet', 1)).toEqual(['No end yet', '']);
  });
});

import type { ClientMessage, Language } from '../shared/types';

/** A short sample sermon, used to check the big screen before a service. No microphone or translation is involved. */
export const lines: Array<{ en: string; es: string; reference?: string }> = [
  { en: 'Good morning, family. It is good to see you this morning.', es: 'Buenos días, familia. Qué alegría verlos esta mañana.' },
  { en: 'Today I want to talk with you about hope.', es: 'Hoy quiero hablarles de la esperanza.' },
  { en: 'Even though I walk through the darkest valley, I will fear no evil, for you are with me.', es: 'Aunque ande en valle de sombra de muerte, no temeré mal alguno, porque tú estarás conmigo.', reference: 'Salmos 23:4' },
  { en: 'We do not have to walk alone, because God walks with us.', es: 'No tenemos que caminar solos, porque Dios camina con nosotros.' },
  { en: 'So this week, look for one person who needs to hear that.', es: 'Así que esta semana, busque a una persona que necesite escuchar eso.' },
];

/** Plays the sample through the same path real captions take. Returns a function that stops it. */
export function playSample(send: (message: ClientMessage) => boolean, source: Language): () => void {
  let line = 0, word = 0, stopped = false, timer: ReturnType<typeof setTimeout>;
  const target: Language = source === 'en' ? 'es' : 'en';
  const step = () => {
    if (stopped) return;
    const current = lines[line % lines.length];
    const words = current[target].split(' ');
    word++;
    if (word <= words.length) {
      send({ type: 'live', translation: words.slice(0, word).join(' '), source: current[source], sample: true });
      timer = setTimeout(step, 260);
    } else {
      send({ type: 'commit', id: crypto.randomUUID(), translation: current[target], source: current[source], sample: true, reference: current.reference || '' });
      line++; word = 0;
      timer = setTimeout(step, 1400);
    }
  };
  timer = setTimeout(step, 600);
  return () => { stopped = true; clearTimeout(timer); };
}

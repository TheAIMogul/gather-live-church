import { Operator } from './Operator';
import { Screen } from './Screen';
import { ReadAlong } from './ReadAlong';
import { PhoneMic } from './PhoneMic';
import { I18nProvider } from './i18n';
import { reservedSlugs, slugPattern } from '../shared/types';

/**
 * Four addresses, and they never change:
 *   /              the person running the service
 *   /grace         anyone in the room, reading along
 *   /grace/screen  the projector or TV
 *   /grace/mic     a phone paired as the microphone
 */
function route() {
  const [first = '', second = ''] = location.pathname.split('/').filter(Boolean).map(part => part.toLowerCase());
  if (!first || reservedSlugs.includes(first) || !slugPattern.test(first)) return <Operator />;
  if (second === 'screen') return <Screen slug={first} />;
  if (second === 'mic') return <PhoneMic slug={first} />;
  return <ReadAlong slug={first} />;
}

export default function App() {
  return <I18nProvider>{route()}</I18nProvider>;
}

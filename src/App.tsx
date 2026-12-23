import { Operator } from './Operator';
import { Screen } from './Screen';
import { StripPage } from './Strip';
import { PhoneMic } from './PhoneMic';
import { I18nProvider } from './i18n';
import { reservedSlugs, slugPattern } from '../shared/types';

/**
 * Four addresses, and they never change:
 *   /              the person running the service
 *   /grace         the screen the congregation watches (/grace/screen is the same thing)
 *   /grace/strip   captions along the bottom, for software that layers a web page over slides
 *   /grace/mic     a phone paired as the microphone
 */
function route() {
  const [first = '', second = ''] = location.pathname.split('/').filter(Boolean).map(part => part.toLowerCase());
  if (!first || reservedSlugs.includes(first) || !slugPattern.test(first)) return <Operator />;
  if (second === 'mic') return <PhoneMic slug={first} />;
  if (second === 'strip') return <StripPage slug={first} />;
  return <Screen slug={first} />;
}

export default function App() {
  return <I18nProvider>{route()}</I18nProvider>;
}

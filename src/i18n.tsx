import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import type { Language } from '../shared/types';

const en = {
  live: 'Live', paused: 'Paused', reconnecting: 'Reconnecting', connecting: 'Connecting', notLive: 'Not live',
  speaking: "I'm speaking", roomReads: 'The room reads', swap: 'Swap languages',
  thisComputer: 'This computer', thisPhone: 'This phone', myPhone: 'My phone', setOnPulpit: 'Set it on the pulpit',
  defaultMic: 'Built-in microphone', chooseMic: 'Choose microphone',
  startPreaching: 'Start preaching', starting: 'Starting',
  startNote: 'Captions reach the big screen the moment you speak.', orPress: 'or press', space: 'Space',
  scanTitle: "Scan this with your phone's camera",
  scanBody: 'Tap Start on the phone and set it near the pulpit. This screen goes live on its own.',
  waitingPhone: 'Waiting for your phone', phoneReady: 'Phone connected. Tap Start on the phone.',
  microphone: 'Microphone', hearingYou: 'Hearing you', saySomething: 'Say something', allowMic: 'Allow microphone',
  waitingForPhone: 'Waiting for phone', phoneConnected: 'Phone ready',
  bigScreen: 'Big screen', connected: 'Connected', notOpen: 'Not open yet', openIt: 'Open the big screen',
  translation: 'Translation', ready: 'Ready', unreachable: 'Not reachable', checking: 'Checking',
  readAlongLink: 'Read-along link', copy: 'Copy', copied: 'Copied',
  screenShowing: 'The big screen is showing this now', screenWillShow: 'What the big screen will show',
  onScreenNow: 'On the big screen now, in {lang}', screenHidden: 'The big screen is hidden',
  waitingWords: 'Listening. Your words appear here as you speak.',
  pausedBody: 'Paused. The big screen is holding the last line.',
  pause: 'Pause', resume: 'Resume', hideScreen: 'Hide screen', showScreen: 'Show screen',
  endService: 'End service', endConfirm: 'End the service?', endYes: 'End it', endNo: 'Keep going',
  good: 'Good', off: 'Off', muted: 'Muted', connection: 'Connection', phonesReading: 'phones reading along', phoneReading: 'phone reading along',
  mute: 'Mute', unmute: 'Unmute', end: 'End',
  youreLive: "You're live", liveBody: 'Set the phone near the pulpit. The screen stays on by itself.',
  reconnectBody: 'Keep preaching. Captions pick back up on their own in a moment.',
  mutedBody: 'Nothing is being captioned.', pausedPhone: 'The service is paused.',
  holdingLast: 'The big screen is holding the last line', onBigScreenIn: 'On the big screen, in {lang}',
  replaced: 'Another device is now the microphone.',
  sampleBanner: 'A sample sermon is playing. No microphone is on.',
  micOff: 'No microphone is on.', turnOn: "Use this computer's microphone",
  phoneIsMic: 'The phone is the microphone.',
  needCode: 'To use this phone as the microphone, scan the code shown on the computer.',
  screenStaysOn: "The screen stays on while you're live.",
  readNotLive: 'Captions appear here when the service starts.',
  captionsBy: 'Live captions by Gather', notFound: 'We could not find that church.', checkLink: 'Check the link and try again.',
  setupTitle: 'Set up your church', setupSub: 'Once. After this, Sunday is one button.',
  churchName: 'Church name', yourLink: 'Your link', pin: '6-digit PIN',
  pinHelp: 'Anyone with this PIN can run the service from their own device.',
  setupCode: 'Setup code', createChurch: 'Create my church', creating: 'Creating',
  haveOne: 'My church is already set up', newOne: 'Set up a new church',
  joinTitle: "Run your church's service", joinSub: 'Enter your church link and PIN.', linkName: 'Link name', continue: 'Continue',
  claimTitle: 'Enter the PIN for {church}', differentChurch: 'Use a different church',
  churchSetup: 'Church setup', done: 'Done', logo: 'Logo', upload: 'Upload', remove: 'Remove', noLogo: 'No logo yet',
  textSize: 'Big-screen text size', showOriginal: 'Show the original language under the captions',
  micWhere: 'Where is the microphone?', micClose: 'In hand, on a lapel or a headset', micRoom: 'On the pulpit or a few feet away', micBoard: 'A feed from the sound board',
  gatherLanguage: "Gather's language", newPin: 'New PIN', changePin: 'Change PIN',
  sample: 'Play a sample sermon', sampleShort: 'Sample sermon',
  sampleHelp: 'Shows sample captions on the big screen so you can check it before the service. No microphone or translation is used.',
  links: 'Your links', forRoom: 'For the room to read along', forScreen: 'For the projector computer', saved: 'Saved',
  fullScreen: 'Full screen', listening: 'Listening',
  logoTooBig: 'Choose a PNG, JPG or WebP image under 5 MB.',
};
const es: typeof en = {
  live: 'En vivo', paused: 'En pausa', reconnecting: 'Reconectando', connecting: 'Conectando', notLive: 'Sin transmitir',
  speaking: 'Hablo en', roomReads: 'La sala lee en', swap: 'Intercambiar idiomas',
  thisComputer: 'Esta computadora', thisPhone: 'Este teléfono', myPhone: 'Mi teléfono', setOnPulpit: 'Póngalo en el púlpito',
  defaultMic: 'Micrófono integrado', chooseMic: 'Elegir micrófono',
  startPreaching: 'Comenzar a predicar', starting: 'Comenzando',
  startNote: 'Los subtítulos llegan a la pantalla grande en cuanto usted habla.', orPress: 'o presione', space: 'Espacio',
  scanTitle: 'Escanee esto con la cámara de su teléfono',
  scanBody: 'Toque Comenzar en el teléfono y póngalo cerca del púlpito. Esta pantalla se activa sola.',
  waitingPhone: 'Esperando su teléfono', phoneReady: 'Teléfono conectado. Toque Comenzar en el teléfono.',
  microphone: 'Micrófono', hearingYou: 'Le escuchamos', saySomething: 'Diga algo', allowMic: 'Permitir micrófono',
  waitingForPhone: 'Esperando teléfono', phoneConnected: 'Teléfono listo',
  bigScreen: 'Pantalla grande', connected: 'Conectada', notOpen: 'Aún no abierta', openIt: 'Abrir la pantalla grande',
  translation: 'Traducción', ready: 'Lista', unreachable: 'Sin conexión', checking: 'Comprobando',
  readAlongLink: 'Enlace para leer', copy: 'Copiar', copied: 'Copiado',
  screenShowing: 'La pantalla grande muestra esto ahora', screenWillShow: 'Lo que mostrará la pantalla grande',
  onScreenNow: 'En la pantalla grande ahora, en {lang}', screenHidden: 'La pantalla grande está oculta',
  waitingWords: 'Escuchando. Sus palabras aparecen aquí mientras habla.',
  pausedBody: 'En pausa. La pantalla grande mantiene la última línea.',
  pause: 'Pausar', resume: 'Reanudar', hideScreen: 'Ocultar pantalla', showScreen: 'Mostrar pantalla',
  endService: 'Terminar servicio', endConfirm: '¿Terminar el servicio?', endYes: 'Terminar', endNo: 'Continuar',
  good: 'Bien', off: 'Apagado', muted: 'En silencio', connection: 'Conexión', phonesReading: 'teléfonos leyendo', phoneReading: 'teléfono leyendo',
  mute: 'Silenciar', unmute: 'Activar', end: 'Terminar',
  youreLive: 'Está en vivo', liveBody: 'Ponga el teléfono cerca del púlpito. La pantalla se mantiene encendida sola.',
  reconnectBody: 'Siga predicando. Los subtítulos se reanudan solos en un momento.',
  mutedBody: 'No se está subtitulando nada.', pausedPhone: 'El servicio está en pausa.',
  holdingLast: 'La pantalla grande mantiene la última línea', onBigScreenIn: 'En la pantalla grande, en {lang}',
  replaced: 'Otro dispositivo es ahora el micrófono.',
  sampleBanner: 'Se está reproduciendo un sermón de muestra. No hay micrófono activo.',
  micOff: 'No hay ningún micrófono activo.', turnOn: 'Usar el micrófono de esta computadora',
  phoneIsMic: 'El teléfono es el micrófono.',
  needCode: 'Para usar este teléfono como micrófono, escanee el código que aparece en la computadora.',
  screenStaysOn: 'La pantalla se mantiene encendida mientras está en vivo.',
  readNotLive: 'Los subtítulos aparecen aquí cuando comienza el servicio.',
  captionsBy: 'Subtítulos en vivo de Gather', notFound: 'No encontramos esa iglesia.', checkLink: 'Revise el enlace e intente de nuevo.',
  setupTitle: 'Configure su iglesia', setupSub: 'Una sola vez. Después, el domingo es un solo botón.',
  churchName: 'Nombre de la iglesia', yourLink: 'Su enlace', pin: 'PIN de 6 dígitos',
  pinHelp: 'Cualquier persona con este PIN puede dirigir el servicio desde su propio dispositivo.',
  setupCode: 'Código de configuración', createChurch: 'Crear mi iglesia', creating: 'Creando',
  haveOne: 'Mi iglesia ya está configurada', newOne: 'Configurar una iglesia nueva',
  joinTitle: 'Dirija el servicio de su iglesia', joinSub: 'Escriba el enlace de su iglesia y el PIN.', linkName: 'Nombre del enlace', continue: 'Continuar',
  claimTitle: 'Escriba el PIN de {church}', differentChurch: 'Usar otra iglesia',
  churchSetup: 'Configuración', done: 'Listo', logo: 'Logotipo', upload: 'Subir', remove: 'Quitar', noLogo: 'Sin logotipo',
  textSize: 'Tamaño del texto en la pantalla grande', showOriginal: 'Mostrar el idioma original debajo de los subtítulos',
  micWhere: '¿Dónde está el micrófono?', micClose: 'En la mano, en la solapa o de diadema', micRoom: 'En el púlpito o a unos pasos', micBoard: 'Una señal de la consola de sonido',
  gatherLanguage: 'Idioma de Gather', newPin: 'PIN nuevo', changePin: 'Cambiar PIN',
  sample: 'Reproducir un sermón de muestra', sampleShort: 'Sermón de muestra',
  sampleHelp: 'Muestra subtítulos de ejemplo en la pantalla grande para revisarla antes del servicio. No se usa micrófono ni traducción.',
  links: 'Sus enlaces', forRoom: 'Para que la sala lea', forScreen: 'Para la computadora del proyector', saved: 'Guardado',
  fullScreen: 'Pantalla completa', listening: 'Escuchando',
  logoTooBig: 'Elija una imagen PNG, JPG o WebP de menos de 5 MB.',
};

export type Key = keyof typeof en;
export const languageName = (language: Language) => (language === 'es' ? 'Español' : 'English');
const dictionaries = { en, es };
type Translate = (key: Key, values?: Record<string, string>) => string;
const I18n = createContext<{ ui: Language; setUi(language: Language): void; t: Translate }>({ ui: 'en', setUi: () => {}, t: key => en[key] });

function initialLanguage(): Language {
  try { const saved = localStorage.getItem('gather-ui'); if (saved === 'en' || saved === 'es') return saved; } catch { /* Private mode. */ }
  return navigator.language?.toLowerCase().startsWith('es') ? 'es' : 'en';
}
export function I18nProvider({ children }: { children: ReactNode }) {
  const [ui, set] = useState<Language>(initialLanguage);
  const setUi = useCallback((language: Language) => { set(language); try { localStorage.setItem('gather-ui', language); } catch { /* Private mode. */ } document.documentElement.lang = language; }, []);
  const value = useMemo(() => {
    const t: Translate = (key, values) => (dictionaries[ui][key] || en[key]).replace(/\{(\w+)\}/g, (_, name) => values?.[name] ?? '');
    return { ui, setUi, t };
  }, [ui, setUi]);
  return <I18n.Provider value={value}>{children}</I18n.Provider>;
}
export const useI18n = () => useContext(I18n);

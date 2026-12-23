export type Language = 'en' | 'es';
export type Status = 'idle' | 'live' | 'paused' | 'ended';
export type Role = 'operator' | 'microphone' | 'viewer';
/** close = handheld, lapel or headset. room = phone or laptop a few feet away. board = line feed from a sound board. */
export type MicPlacement = 'close' | 'room' | 'board';
export type MicState = 'off' | 'connecting' | 'live' | 'muted' | 'reconnecting';

export interface Settings {
  churchName: string;
  /** 0 means no logo. Any other value is a cache-busting version for /api/rooms/:slug/logo. */
  logoVersion: number;
  /** Percent of the default big-screen caption size, 70 to 140. */
  textSize: number;
  showOriginal: boolean;
  /** How far the open microphone is. A cable from the sound board is chosen on the device it is plugged into. */
  micPlacement: MicPlacement;
  /** The church's color: a name from shared/theme.ts, or one of their own such as "#5b1230". */
  color: string;
  /** The welcome picture. 0 means none; any other value is a cache-busting version for /api/rooms/:slug/picture. */
  pictureVersion: number;
  /** Show Bible verses on the big screen when they are quoted or announced. */
  showVerses: boolean;
  /** Names and church words the translator gets wrong, and what to show instead. */
  words: Correction[];
}
export interface Correction { heard: string; shown: string }

/** A verse for the big screen. `text` is only there when the room reads Spanish: the Reina-Valera 1909 is the one Bible we carry. */
export interface Verse { label: string; text?: string }

export interface Segment {
  id: string;
  source: string;
  translation: string;
  kind: 'speech' | 'scripture' | 'paraphrase';
  reference: string | null;
  verse?: Verse;
  timestamp: number;
}

/** The line being spoken right now. Replaced whole on every update, never appended. */
export interface Live { translation: string; source: string; }

export interface Presence {
  screens: number;
  /** Phones paired as a microphone and connected right now. */
  phones: number;
  mic: { state: MicState; name: string; level: number };
}

export interface RoomMeta {
  slug: string;
  status: Status;
  sourceLanguage: Language;
  targetLanguage: Language;
  settings: Settings;
  blank: boolean;
  startedAt?: number;
  /** Server clock when this message was built, so clients can show an accurate timer. */
  now: number;
}

export interface Ending { at: number; why: 'quiet' | 'long' }

export interface RoomState extends RoomMeta {
  role: Role;
  segments: Segment[];
  live: Live;
  /** Only sent to the operator and the microphone device. */
  presence?: Presence;
  /** The service is about to end by itself, unless someone speaks or presses Keep going. Staff only. */
  ending?: Ending;
  /** Why the last service ended, when nobody pressed End. Staff only. */
  endedBy?: Ending['why'];
}

export type ServerMessage =
  | { type: 'state'; state: RoomState }
  | { type: 'meta'; meta: RoomMeta }
  | { type: 'live'; live: Live }
  | { type: 'segment'; segment: Segment }
  | { type: 'tag'; id: string; kind: Segment['kind']; reference: string | null; verse?: Verse }
  | { type: 'presence'; presence: Presence }
  | { type: 'replaced' }
  | { type: 'pong' };

export type ClientMessage =
  | { type: 'ping' }
  | { type: 'live'; clientId?: string; translation: string; source: string; sample?: boolean }
  /** `reference` is only read from the sample sermon, which never asks a model what it is quoting. */
  | { type: 'commit'; clientId?: string; id: string; translation: string; source: string; sample?: boolean; reference?: string }
  | { type: 'mic'; clientId: string; state: MicState; name: string; level: number };

export const defaultSettings: Settings = {
  churchName: '', logoVersion: 0, textSize: 100, showOriginal: false, micPlacement: 'room',
  color: 'night', pictureVersion: 0, showVerses: true, words: [],
};

export const reservedSlugs = ['api', 'assets', 'setup', 'settings', 'display', 'mic', 'screen', 'strip', 'bible', 'admin', 'www', 'gather'];
export const slugPattern = /^[a-z0-9](?:[a-z0-9-]{1,30}[a-z0-9])$/;
export function slugify(name: string): string {
  return name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32).replace(/-+$/, '');
}
export const otherLanguage = (language: Language): Language => (language === 'en' ? 'es' : 'en');

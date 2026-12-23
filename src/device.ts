import type { MicPlacement, Settings } from '../shared/types';

export const isPhone = () => /iPhone|iPad|Android/i.test(navigator.userAgent);
export function read(key: string): string { try { return localStorage.getItem(key) || ''; } catch { return ''; } }
export function write(key: string, value: string): void { try { if (value) localStorage.setItem(key, value); else localStorage.removeItem(key); } catch { /* Private mode. */ } }

/** How an open microphone is set up. A cable is chosen on the device it is plugged into, not here. */
export const openPlacement = (settings: Settings): MicPlacement => (settings.micPlacement === 'close' ? 'close' : 'room');

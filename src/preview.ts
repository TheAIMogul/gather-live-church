import { useEffect, useState } from 'react';

const tidy = (label: string) => label.replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, '').replace(/^Default - /, '');
const BUILT_IN = /built-?in|macbook|imac|internal|integrad|array|iphone microphone|ipad microphone|webcam|camera/i;
export interface Input { id: string; label: string; builtIn: boolean }
export interface Preview {
  level: number;
  /** The signal is hitting the ceiling, which a sound-board feed does when its send is turned up too far. */
  tooLoud: boolean;
  permission: 'unknown' | 'granted' | 'denied';
  inputs: Input[];
  ask(): void;
}

/** Listens to the chosen input before the service, so the level can be checked without starting anything. */
export function useMicPreview(enabled: boolean, deviceId: string, cable: boolean): Preview {
  const [level, setLevel] = useState(0), [tooLoud, setTooLoud] = useState(false);
  const [permission, setPermission] = useState<Preview['permission']>('unknown');
  const [inputs, setInputs] = useState<Input[]>([]);
  const [asked, setAsked] = useState(0), [plugged, setPlugged] = useState(0);
  useEffect(() => {
    let alive = true;
    navigator.permissions?.query({ name: 'microphone' as PermissionName }).then(status => { if (alive && status.state !== 'prompt') setPermission(status.state); }).catch(() => {});
    // Plugging in a cable or an interface shows up here without reloading the page.
    const changed = () => setPlugged(value => value + 1);
    navigator.mediaDevices?.addEventListener?.('devicechange', changed);
    return () => { alive = false; navigator.mediaDevices?.removeEventListener?.('devicechange', changed); };
  }, []);
  useEffect(() => {
    if (!enabled || (permission !== 'granted' && !asked)) return;
    let stream: MediaStream | undefined, context: AudioContext | undefined, timer: ReturnType<typeof setInterval>, alive = true, loudUntil = 0;
    (async () => {
      try {
        // Hear a cable exactly as the service will: with none of the browser's clean-up for open microphones.
        const constraints: MediaTrackConstraints = { deviceId: deviceId ? { ideal: deviceId } : undefined, echoCancellation: !cable, noiseSuppression: !cable, autoGainControl: !cable };
        stream = await navigator.mediaDevices.getUserMedia({ audio: constraints });
        if (!alive) { stream.getTracks().forEach(track => track.stop()); return; }
        setPermission('granted');
        const found = (await navigator.mediaDevices.enumerateDevices()).filter(device => device.kind === 'audioinput' && device.deviceId && device.deviceId !== 'communications');
        setInputs(found.map(device => ({ id: device.deviceId, label: tidy(device.label), builtIn: BUILT_IN.test(device.label) })));
        context = new AudioContext();
        const analyser = context.createAnalyser(); analyser.fftSize = 2048;
        context.createMediaStreamSource(stream).connect(analyser);
        const data = new Float32Array(analyser.fftSize);
        timer = setInterval(() => {
          analyser.getFloatTimeDomainData(data);
          let sum = 0, clipped = 0;
          for (const value of data) { sum += value ** 2; if (Math.abs(value) > 0.985) clipped++; }
          if (clipped > 3) loudUntil = Date.now() + 2500;
          setTooLoud(Date.now() < loudUntil);
          setLevel(Math.min(1, Math.sqrt(sum / data.length) * 5));
        }, 100);
      } catch (problem) { if (alive && (problem as DOMException)?.name === 'NotAllowedError') setPermission('denied'); }
    })();
    return () => { alive = false; clearInterval(timer); stream?.getTracks().forEach(track => track.stop()); void context?.close().catch(() => {}); setLevel(0); setTooLoud(false); };
  }, [enabled, deviceId, cable, permission === 'granted', asked, plugged]);
  return { level, tooLoud, permission, inputs, ask: () => setAsked(value => value + 1) };
}

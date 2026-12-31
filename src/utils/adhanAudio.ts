import { deleteBinaryFile, getBinaryFile, saveBinaryFile } from './storage';

export const CUSTOM_ADHAN_KEY = 'bitburger_moschee_custom_adhan_mp3';

let activeAudioEl: HTMLAudioElement | null = null;
let activeObjectUrl: string | null = null;
let activeAudioCtx: AudioContext | null = null;
let stopTimer: number | null = null;
let playingListeners = new Set<(playing: boolean) => void>();
let currentlyPlaying = false;

function setPlaying(value: boolean) {
  if (currentlyPlaying === value) return;
  currentlyPlaying = value;
  playingListeners.forEach((cb) => cb(value));
}

export function isAdhanPlaying(): boolean {
  return currentlyPlaying;
}

export function subscribeAdhanPlaying(cb: (playing: boolean) => void): () => void {
  playingListeners.add(cb);
  cb(currentlyPlaying);
  return () => {
    playingListeners.delete(cb);
  };
}

export function stopAdhanAudio(): void {
  if (stopTimer !== null) {
    window.clearTimeout(stopTimer);
    stopTimer = null;
  }
  if (activeAudioEl) {
    try {
      activeAudioEl.pause();
      activeAudioEl.currentTime = 0;
    } catch {
      // ignore
    }
    activeAudioEl = null;
  }
  if (activeObjectUrl) {
    URL.revokeObjectURL(activeObjectUrl);
    activeObjectUrl = null;
  }
  if (activeAudioCtx) {
    try {
      void activeAudioCtx.close();
    } catch {
      // ignore
    }
    activeAudioCtx = null;
  }
  setPlaying(false);
}

export async function saveCustomAdhanFile(file: File): Promise<string> {
  await saveBinaryFile(CUSTOM_ADHAN_KEY, file);
  try {
    window.localStorage.setItem(`${CUSTOM_ADHAN_KEY}_name`, file.name);
  } catch {
    // ignore
  }
  return file.name;
}

export function getCustomAdhanFileName(): string | null {
  try {
    return window.localStorage.getItem(`${CUSTOM_ADHAN_KEY}_name`);
  } catch {
    return null;
  }
}

export async function removeCustomAdhanFile(): Promise<void> {
  await deleteBinaryFile(CUSTOM_ADHAN_KEY);
  try {
    window.localStorage.removeItem(`${CUSTOM_ADHAN_KEY}_name`);
  } catch {
    // ignore
  }
}

function getAudioContext(): AudioContext | null {
  try {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    return new Ctx();
  } catch {
    return null;
  }
}

/**
 * Short gentle reminder chime (used 5/10/15 min before prayer).
 */
export function playPreReminderChime(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const notes = [440, 554.37, 659.25]; // serene warm triad (A4 - C#5 - E5)
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.22);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.22);
      gain.gain.exponentialRampToValueAtTime(0.11, now + idx * 0.22 + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.22 + 1.15);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.22);
      osc.stop(now + idx * 0.22 + 1.2);
    });
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 2200);
  } catch {
    void ctx.close().catch(() => {});
  }
}

export const DEFAULT_ADHAN_URL = '/audio/adhan.mp3?v=saad';
export const DEFAULT_FAJR_ADHAN_URL = '/audio/adhan-fajr.mp3';

/**
 * Plays the user's saved custom MP3 Adhan, or the built-in authentic Adhan
 * (Saad Al-Ghamdi for Dhuhr/Asr/Maghrib/Isha & preview; Mishary Rashid al-Afasy for Fajr).
 * Falls back to a calm Web Audio chime only if audio playback fails offline.
 */
export async function playAdhanAudio(prayerKey?: string): Promise<boolean> {
  stopAdhanAudio();

  // 1. Prefer user-uploaded custom Adhan MP3 if present in IndexedDB
  try {
    const blob = await getBinaryFile(CUSTOM_ADHAN_KEY);
    if (blob) {
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audio.preload = 'auto';
      activeObjectUrl = url;
      activeAudioEl = audio;
      audio.addEventListener('ended', () => stopAdhanAudio());
      audio.addEventListener('error', () => stopAdhanAudio());
      setPlaying(true);
      await audio.play();
      return true;
    }
  } catch {
    stopAdhanAudio();
  }

  // 2. Built-in real human-voiced Public Domain Adhan MP3 (served locally from /audio/)
  try {
    const src = prayerKey === 'fajr' ? DEFAULT_FAJR_ADHAN_URL : DEFAULT_ADHAN_URL;
    const audio = new Audio(src);
    audio.preload = 'auto';
    activeAudioEl = audio;
    audio.addEventListener('ended', () => stopAdhanAudio());
    audio.addEventListener('error', () => stopAdhanAudio());
    setPlaying(true);
    await audio.play();
    return true;
  } catch {
    stopAdhanAudio();
  }

  // 3. Last-resort fallback: reverent harmonic chime sequence (~14s) via Web Audio API
  const ctx = getAudioContext();
  if (!ctx) return false;
  activeAudioCtx = ctx;
  setPlaying(true);

  try {
    const start = ctx.currentTime + 0.05;
    // Gentle Maqam-inspired melodic contour (D4, F#4, G4, A4, Bb4, A4, G4, F#4, D4)
    const sequence: Array<{ freq: number; offset: number; dur: number }> = [
      { freq: 293.66, offset: 0.0, dur: 1.8 },
      { freq: 369.99, offset: 1.4, dur: 1.6 },
      { freq: 392.0, offset: 2.7, dur: 1.6 },
      { freq: 440.0, offset: 4.0, dur: 2.4 },
      { freq: 466.16, offset: 6.1, dur: 1.5 },
      { freq: 440.0, offset: 7.3, dur: 1.9 },
      { freq: 392.0, offset: 8.9, dur: 1.5 },
      { freq: 369.99, offset: 10.1, dur: 1.6 },
      { freq: 293.66, offset: 11.4, dur: 2.6 },
    ];

    for (const note of sequence) {
      const oscMain = ctx.createOscillator();
      const oscHarm = ctx.createOscillator();
      const gain = ctx.createGain();
      const harmGain = ctx.createGain();

      oscMain.type = 'sine';
      oscMain.frequency.setValueAtTime(note.freq, start + note.offset);
      oscHarm.type = 'triangle';
      oscHarm.frequency.setValueAtTime(note.freq * 2, start + note.offset);

      gain.gain.setValueAtTime(0.0001, start + note.offset);
      gain.gain.exponentialRampToValueAtTime(0.14, start + note.offset + 0.18);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + note.offset + note.dur);

      harmGain.gain.setValueAtTime(0.03, start + note.offset);

      oscMain.connect(gain);
      oscHarm.connect(harmGain);
      harmGain.connect(gain);
      gain.connect(ctx.destination);

      oscMain.start(start + note.offset);
      oscHarm.start(start + note.offset);
      oscMain.stop(start + note.offset + note.dur + 0.05);
      oscHarm.stop(start + note.offset + note.dur + 0.05);
    }

    stopTimer = window.setTimeout(() => {
      stopAdhanAudio();
    }, 14500);
    return true;
  } catch {
    stopAdhanAudio();
    return false;
  }
}

import { deleteBinaryFile, getBinaryFile, saveBinaryFile } from './storage';
import { playNativeRawAudio, stopNativeAlarmService, stopNativeRawAudio } from './nativeAdhan';

export const CUSTOM_ADHAN_KEY = 'bitburger_moschee_custom_adhan_mp3';

export type AdhanVoiceId = 'saad' | 'makkah' | 'madinah' | 'alaqsa' | 'damascus' | 'egypt' | 'turkey';

export interface AdhanVoiceOption {
  id: AdhanVoiceId;
  url: string;
  androidChannelId: string;
  androidSound: string;
}

export const ADHAN_VOICES: AdhanVoiceOption[] = [
  {
    id: 'saad',
    url: '/audio/adhan.mp3?v=saad',
    androidChannelId: 'adhan_standard',
    androidSound: 'adhan.mp3',
  },
  {
    id: 'makkah',
    url: '/audio/adhan_makkah.mp3',
    androidChannelId: 'adhan_makkah',
    androidSound: 'adhan_makkah.mp3',
  },
  {
    id: 'madinah',
    url: '/audio/adhan_madinah.mp3',
    androidChannelId: 'adhan_madinah',
    androidSound: 'adhan_madinah.mp3',
  },
  {
    id: 'alaqsa',
    url: '/audio/adhan_alaqsa.mp3',
    androidChannelId: 'adhan_alaqsa',
    androidSound: 'adhan_alaqsa.mp3',
  },
  {
    id: 'damascus',
    url: '/audio/adhan_damascus.mp3',
    androidChannelId: 'adhan_damascus',
    androidSound: 'adhan_damascus.mp3',
  },
  {
    id: 'egypt',
    url: '/audio/adhan_egypt.mp3',
    androidChannelId: 'adhan_egypt',
    androidSound: 'adhan_egypt.mp3',
  },
  {
    id: 'turkey',
    url: '/audio/adhan_turkey.mp3',
    androidChannelId: 'adhan_turkey',
    androidSound: 'adhan_turkey.mp3',
  },
];

export const DEFAULT_ADHAN_VOICE: AdhanVoiceId = 'saad';

export function isValidAdhanVoice(value: unknown): value is AdhanVoiceId {
  return ADHAN_VOICES.some((v) => v.id === value);
}

export function getAdhanVoiceOption(id?: AdhanVoiceId | string): AdhanVoiceOption {
  return ADHAN_VOICES.find((v) => v.id === id) ?? ADHAN_VOICES[0];
}

let activeAudioEl: HTMLAudioElement | null = null;
let activeObjectUrl: string | null = null;
let activeAudioCtx: AudioContext | null = null;
let stopTimer: number | null = null;
let playingListeners = new Set<(playing: boolean) => void>();
let voiceListeners = new Set<(voiceId: AdhanVoiceId | null) => void>();
let currentlyPlaying = false;
let currentlyPlayingVoiceId: AdhanVoiceId | null = null;
let nativeEndedBound = false;

function ensureNativeEndedListener(): void {
  if (nativeEndedBound || typeof window === 'undefined') return;
  nativeEndedBound = true;
  window.addEventListener('bm-native-audio-ended', () => {
    setPlaying(false, null);
  });
}

function setPlaying(value: boolean, voiceId: AdhanVoiceId | null = null) {
  const nextVoice = value ? voiceId : null;
  if (currentlyPlaying !== value) {
    currentlyPlaying = value;
    playingListeners.forEach((cb) => cb(value));
  }
  if (currentlyPlayingVoiceId !== nextVoice) {
    currentlyPlayingVoiceId = nextVoice;
    voiceListeners.forEach((cb) => cb(nextVoice));
  }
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

export function subscribeAdhanVoice(cb: (voiceId: AdhanVoiceId | null) => void): () => void {
  voiceListeners.add(cb);
  cb(currentlyPlayingVoiceId);
  return () => {
    voiceListeners.delete(cb);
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
  stopNativeRawAudio();
  stopNativeAlarmService();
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

export function getPreReminderRawName(
  lang: 'de' | 'en' | 'ar',
  prayerKey: string,
  leadMinutes: 5 | 10 | 15
): string {
  const safeLang = lang === 'en' || lang === 'ar' ? lang : 'de';
  const safePrayer =
    prayerKey === 'dhuhr' || prayerKey === 'asr' || prayerKey === 'maghrib' || prayerKey === 'isha'
      ? prayerKey
      : 'fajr';
  const safeMins = leadMinutes === 10 || leadMinutes === 15 ? leadMinutes : 5;
  return `pre_${safeLang}_${safePrayer}_${safeMins}`;
}

/**
 * Plays the real spoken trilingual voice reminder MP3 ("Fajr is in 15 minutes." / DE / AR).
 * Falls back to the gentle chime only if MP3 playback fails offline.
 */
export async function playPreReminderVoice(
  lang: 'de' | 'en' | 'ar',
  prayerKey: string,
  leadMinutes: 5 | 10 | 15
): Promise<boolean> {
  stopAdhanAudio();
  const name = getPreReminderRawName(lang, prayerKey, leadMinutes);

  ensureNativeEndedListener();
  if (playNativeRawAudio(name)) {
    setPlaying(true, null);
    return true;
  }

  try {
    const audio = new Audio(`/audio/pre/${name}.mp3?v=male`);
    audio.preload = 'auto';
    activeAudioEl = audio;
    audio.addEventListener('ended', () => stopAdhanAudio());
    audio.addEventListener('error', () => stopAdhanAudio());
    setPlaying(true, null);
    await audio.play();
    return true;
  } catch {
    stopAdhanAudio();
    playPreReminderChime();
    return false;
  }
}

export const DEFAULT_ADHAN_URL = '/audio/adhan.mp3?v=saad';
export const DEFAULT_FAJR_ADHAN_URL = '/audio/adhan-fajr.mp3';

/**
 * Plays the user's saved custom MP3 Adhan (unless ignoreCustom is true), or the selected built-in authentic Adhan
 * (default Saad Al-Ghamdi for Dhuhr/Asr/Maghrib/Isha & Mishary Rashid al-Afasy for Fajr; plus Mekka, Medina, Al-Aqsa, Egypt, Turkey).
 * Falls back to a calm Web Audio chime only if audio playback fails offline.
 */
export async function playAdhanAudio(
  prayerKey?: string,
  voiceId?: AdhanVoiceId,
  ignoreCustom?: boolean
): Promise<boolean> {
  stopAdhanAudio();

  const chosenVoice = getAdhanVoiceOption(voiceId);

  // 1. Prefer user-uploaded custom Adhan MP3 if present in IndexedDB (unless previewing a built-in voice)
  if (!ignoreCustom) {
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
        setPlaying(true, null);
        await audio.play();
        return true;
      }
    } catch {
      stopAdhanAudio();
    }
  }

  // 2. Built-in real human-voiced Adhan MP3 (native res/raw inside Android APK for 100% offline playback)
  const isFajrDefault = prayerKey === 'fajr' && chosenVoice.id === 'saad';
  const rawName = isFajrDefault
    ? 'adhan_fajr'
    : chosenVoice.androidSound.replace(/\.mp3$/i, '');
  ensureNativeEndedListener();
  if (playNativeRawAudio(rawName)) {
    setPlaying(true, chosenVoice.id);
    return true;
  }

  try {
    const src = isFajrDefault ? DEFAULT_FAJR_ADHAN_URL : chosenVoice.url;
    const audio = new Audio(src);
    audio.preload = 'auto';
    activeAudioEl = audio;
    audio.addEventListener('ended', () => stopAdhanAudio());
    audio.addEventListener('error', () => stopAdhanAudio());
    setPlaying(true, chosenVoice.id);
    await audio.play();
    return true;
  } catch {
    stopAdhanAudio();
  }

  // 3. Last-resort fallback: reverent harmonic chime sequence (~14s) via Web Audio API
  const ctx = getAudioContext();
  if (!ctx) return false;
  activeAudioCtx = ctx;
  setPlaying(true, null);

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

import { CalculationMethod, Coordinates, Madhab, PrayerTimes } from 'adhan';
import {
  berlinLocalTimeToDate,
  getOfficialTimesForDate,
} from '../data/prayerTimes2027';
import { UI_TEXT } from '../i18n/translations';
import { Lang } from '../types';
import { AdhanVoiceId, getAdhanVoiceOption, getPreReminderRawName } from './adhanAudio';

type PrayerKey = 'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha';

interface NativeScheduleSettings {
  enabled: boolean;
  leadMinutes: 0 | 5 | 10 | 15;
  preReminderMode?: 'voice' | 'text' | 'off';
  notifyAtExact: boolean;
  playSound: boolean;
  adhanVoice?: AdhanVoiceId;
  prayers: Record<PrayerKey, boolean>;
}

interface CapacitorLocalNotification {
  id: number;
  title: string;
  body: string;
  channelId: string;
  sound?: string;
  schedule: {
    at: Date;
    allowWhileIdle: boolean;
  };
  smallIcon?: string;
  extra?: Record<string, string>;
}

interface CapacitorLocalNotificationsPlugin {
  requestPermissions: () => Promise<{ display: string }>;
  checkPermissions: () => Promise<{ display: string }>;
  getPending: () => Promise<{ notifications: Array<{ id: number }> }>;
  cancel: (options: { notifications: Array<{ id: number }> }) => Promise<void>;
  schedule: (options: { notifications: CapacitorLocalNotification[] }) => Promise<void>;
}

interface BitburgerNativeBridge {
  saveBase64ToDownloads?: (base64Data: string, mimeType: string, fileName: string) => boolean;
  saveBundledAssetToDownloads?: (assetPath: string, fileName: string) => boolean;
  playRawAudio?: (rawName: string) => boolean;
  stopRawAudio?: () => void;
  isOffline?: () => boolean;
}

interface CapacitorWindow extends Window {
  BitburgerNative?: BitburgerNativeBridge;
  Capacitor?: {
    isNativePlatform?: () => boolean;
    getPlatform?: () => string;
    Plugins?: {
      LocalNotifications?: CapacitorLocalNotificationsPlugin;
    };
  };
}

const BITBURG_COORDS = new Coordinates(49.9675, 6.526);
const PRAYER_KEYS: PrayerKey[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
const DAYS_AHEAD = 10;

function getNativeBridge(): BitburgerNativeBridge | null {
  if (typeof window === 'undefined') return null;
  return (window as CapacitorWindow).BitburgerNative ?? null;
}

function getPlugin(): CapacitorLocalNotificationsPlugin | null {
  if (typeof window === 'undefined') return null;
  const cap = (window as CapacitorWindow).Capacitor;
  if (!cap?.isNativePlatform?.()) return null;
  if (cap.getPlatform?.() !== 'android') return null;
  return cap.Plugins?.LocalNotifications ?? null;
}

export function isNativeAndroidApp(): boolean {
  return getPlugin() !== null || getNativeBridge() !== null;
}

export function hasNativeDownloadBridge(): boolean {
  const b = getNativeBridge();
  return Boolean(b?.saveBase64ToDownloads || b?.saveBundledAssetToDownloads);
}

export function isNativeAndroidOffline(): boolean {
  try {
    const b = getNativeBridge();
    if (b?.isOffline) return Boolean(b.isOffline());
  } catch {
    // ignore
  }
  return typeof navigator !== 'undefined' ? !navigator.onLine : false;
}

export function saveBase64ToAndroidDownloads(
  base64Data: string,
  mimeType: string,
  fileName: string
): boolean {
  try {
    const b = getNativeBridge();
    if (!b?.saveBase64ToDownloads) return false;
    return Boolean(b.saveBase64ToDownloads(base64Data, mimeType, fileName));
  } catch {
    return false;
  }
}

export function saveBundledAssetToAndroidDownloads(
  assetPath: string,
  fileName: string
): boolean {
  try {
    const b = getNativeBridge();
    if (!b?.saveBundledAssetToDownloads) return false;
    return Boolean(b.saveBundledAssetToDownloads(assetPath, fileName));
  } catch {
    return false;
  }
}

export function playNativeRawAudio(rawName: string): boolean {
  try {
    const b = getNativeBridge();
    if (!b?.playRawAudio) return false;
    return Boolean(b.playRawAudio(rawName));
  } catch {
    return false;
  }
}

export function stopNativeRawAudio(): void {
  try {
    const b = getNativeBridge();
    b?.stopRawAudio?.();
  } catch {
    // ignore
  }
}

export async function requestNativeNotificationPermission(): Promise<boolean> {
  const plugin = getPlugin();
  if (!plugin) return false;
  try {
    const status = await plugin.requestPermissions();
    return status.display === 'granted';
  } catch {
    return false;
  }
}

export async function checkNativeNotificationPermission(): Promise<NotificationPermission> {
  const plugin = getPlugin();
  if (!plugin) return 'denied';
  try {
    const status = await plugin.checkPermissions();
    if (status.display === 'granted') return 'granted';
    if (status.display === 'denied') return 'denied';
    return 'default';
  } catch {
    return 'denied';
  }
}

function formatBerlinDateKey(date: Date): string {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Berlin',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // fallback
  }
  return date.toISOString().slice(0, 10);
}

function getPrayerDatesForDay(date: Date): Record<PrayerKey, Date> {
  const dateKey = formatBerlinDateKey(date);
  const official = getOfficialTimesForDate(dateKey);
  if (official) {
    return {
      fajr: berlinLocalTimeToDate(dateKey, official[0]),
      dhuhr: berlinLocalTimeToDate(dateKey, official[2]),
      asr: berlinLocalTimeToDate(dateKey, official[3]),
      maghrib: berlinLocalTimeToDate(dateKey, official[4]),
      isha: berlinLocalTimeToDate(dateKey, official[5]),
    };
  }
  const params = CalculationMethod.MuslimWorldLeague();
  params.madhab = Madhab.Shafi;
  const pt = new PrayerTimes(BITBURG_COORDS, date, params);
  return {
    fajr: pt.fajr,
    dhuhr: pt.dhuhr,
    asr: pt.asr,
    maghrib: pt.maghrib,
    isha: pt.isha,
  };
}

/**
 * Schedules real native Android exact alarms (with custom Saad Al-Ghamdi / Fajr Adhan
 * NotificationChannels) for the next 10 days so Adhan plays even when the app is closed.
 */
export async function syncNativeAndroidPrayerAlarms(
  settings: NativeScheduleSettings,
  lang: Lang
): Promise<boolean> {
  const plugin = getPlugin();
  if (!plugin) return false;

  try {
    const pending = await plugin.getPending();
    if (pending.notifications.length > 0) {
      await plugin.cancel({
        notifications: pending.notifications.map((n) => ({ id: n.id })),
      });
    }

    if (!settings.enabled) return true;

    const perms = await plugin.checkPermissions();
    if (perms.display !== 'granted') return false;

    const t = UI_TEXT[lang];
    const now = Date.now() + 5000;
    const notifications: CapacitorLocalNotification[] = [];
    let nextId = 1001;

    for (let dayOffset = 0; dayOffset < DAYS_AHEAD; dayOffset++) {
      const targetDay = new Date(Date.now() + dayOffset * 24 * 60 * 60 * 1000);
      const prayerDates = getPrayerDatesForDay(targetDay);

      for (const key of PRAYER_KEYS) {
        if (!settings.prayers[key]) continue;
        const prayerAt = prayerDates[key];
        const prayerLabel = t.prayerNames[key];

        const preMode = settings.preReminderMode ?? (settings.leadMinutes === 0 ? 'off' : settings.playSound ? 'voice' : 'text');
        if (preMode !== 'off' && settings.leadMinutes !== 0) {
          const preAt = new Date(prayerAt.getTime() - settings.leadMinutes * 60 * 1000);
          if (preAt.getTime() > now) {
            const voiceRawName = getPreReminderRawName(lang, key, settings.leadMinutes);
            notifications.push({
              id: nextId++,
              title: t.alertPreTitle.replace('{prayer}', prayerLabel),
              body: t.alertPreBody
                .replace('{prayer}', prayerLabel)
                .replace('{mins}', String(settings.leadMinutes)),
              channelId: preMode === 'voice' ? voiceRawName : 'adhan_silent',
              sound: preMode === 'voice' ? `${voiceRawName}.mp3` : undefined,
              schedule: { at: preAt, allowWhileIdle: true },
              extra: {
                kind: 'pre',
                prayerKey: key,
                preMode,
                leadMinutes: String(settings.leadMinutes),
              },
            });
          }
        }

        if (settings.notifyAtExact && prayerAt.getTime() > now) {
          const isFajr = key === 'fajr';
          const chosenVoice = getAdhanVoiceOption(settings.adhanVoice);
          const useSpecialFajr = isFajr && chosenVoice.id === 'saad';
          notifications.push({
            id: nextId++,
            title: t.alertExactTitle.replace('{prayer}', prayerLabel),
            body: t.alertExactBody.replace('{prayer}', prayerLabel),
            channelId: settings.playSound
              ? useSpecialFajr
                ? 'adhan_fajr'
                : chosenVoice.androidChannelId
              : 'adhan_silent',
            sound: settings.playSound
              ? useSpecialFajr
                ? 'adhan_fajr.mp3'
                : chosenVoice.androidSound
              : undefined,
            schedule: { at: prayerAt, allowWhileIdle: true },
            extra: { kind: 'exact', prayerKey: key, adhanVoice: chosenVoice.id },
          });
        }
      }
    }

    if (notifications.length > 0) {
      await plugin.schedule({ notifications });
    }
    return true;
  } catch {
    return false;
  }
}

import { CalculationMethod, Coordinates, Madhab, PrayerTimes } from 'adhan';
import {
  berlinLocalTimeToDate,
  getOfficialTimesForDate,
} from '../data/prayerTimes2027';
import { UI_TEXT } from '../i18n/translations';
import { Lang } from '../types';
import { AdhanVoiceId, getAdhanVoiceOption, getPreReminderRawName } from './adhanAudio';

type PrayerKey = 'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha';

export interface NativeScheduleSettings {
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
  channelId?: string;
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
  listChannels?: () => Promise<{ channels: Array<{ id: string }> }>;
  getPending: () => Promise<{ notifications: Array<{ id: number }> }>;
  cancel: (options: { notifications: Array<{ id: number }> }) => Promise<void>;
  schedule: (options: { notifications: CapacitorLocalNotification[] }) => Promise<void>;
}

const TEST_ALARM_NOTIFICATION_ID = 9999;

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

async function getExistingChannelSet(
  plugin: CapacitorLocalNotificationsPlugin
): Promise<Set<string> | null> {
  if (!plugin.listChannels) return null;
  try {
    const res = await plugin.listChannels();
    if (!res?.channels || res.channels.length === 0) return null;
    return new Set(res.channels.map((ch) => ch.id));
  } catch {
    return null;
  }
}

function resolveChannelAndSound(
  channels: Set<string> | null,
  preferredChannelId: string,
  preferredSound: string | undefined,
  fallbacks: Array<{ channelId?: string; sound?: string }>
): { channelId?: string; sound?: string; usedFallback: boolean } {
  if (!channels || channels.has(preferredChannelId)) {
    return {
      channelId: preferredChannelId,
      sound: preferredSound,
      usedFallback: false,
    };
  }
  for (const fb of fallbacks) {
    if (!fb.channelId || channels.has(fb.channelId)) {
      return {
        channelId: fb.channelId,
        sound: fb.sound,
        usedFallback: true,
      };
    }
  }
  return { channelId: undefined, sound: undefined, usedFallback: true };
}

/**
 * Schedules real native Android exact alarms (with custom Saad Al-Ghamdi / Fajr Adhan
 * NotificationChannels) for the next 10 days so Adhan plays even when the app is closed.
 * Automatically falls back to an existing channel on older APKs so Android never drops
 * notifications silently.
 */
export async function syncNativeAndroidPrayerAlarms(
  settings: NativeScheduleSettings,
  lang: Lang
): Promise<boolean> {
  const plugin = getPlugin();
  if (!plugin) return false;

  try {
    const pending = await plugin.getPending();
    const toCancel = pending.notifications.filter((n) => n.id !== TEST_ALARM_NOTIFICATION_ID);
    if (toCancel.length > 0) {
      await plugin.cancel({
        notifications: toCancel.map((n) => ({ id: n.id })),
      });
    }

    if (!settings.enabled) return true;

    const perms = await plugin.checkPermissions();
    if (perms.display !== 'granted') return false;

    const existingChannels = await getExistingChannelSet(plugin);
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
            const preResolved =
              preMode === 'voice'
                ? resolveChannelAndSound(existingChannels, voiceRawName, `${voiceRawName}.mp3`, [
                    { channelId: 'adhan_pre', sound: undefined },
                    { channelId: 'adhan_standard', sound: 'adhan.mp3' },
                    { channelId: undefined, sound: undefined },
                  ])
                : resolveChannelAndSound(existingChannels, 'adhan_silent', undefined, [
                    { channelId: undefined, sound: undefined },
                  ]);
            notifications.push({
              id: nextId++,
              title: t.alertPreTitle.replace('{prayer}', prayerLabel),
              body: t.alertPreBody
                .replace('{prayer}', prayerLabel)
                .replace('{mins}', String(settings.leadMinutes)),
              channelId: preResolved.channelId,
              sound: preResolved.sound,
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
          const targetChannel = settings.playSound
            ? useSpecialFajr
              ? 'adhan_fajr'
              : chosenVoice.androidChannelId
            : 'adhan_silent';
          const targetSound = settings.playSound
            ? useSpecialFajr
              ? 'adhan_fajr.mp3'
              : chosenVoice.androidSound
            : undefined;
          const exactResolved = settings.playSound
            ? resolveChannelAndSound(existingChannels, targetChannel, targetSound, [
                { channelId: 'adhan_standard', sound: 'adhan.mp3' },
                { channelId: 'adhan_pre', sound: undefined },
                { channelId: undefined, sound: undefined },
              ])
            : resolveChannelAndSound(existingChannels, 'adhan_silent', undefined, [
                { channelId: undefined, sound: undefined },
              ]);
          notifications.push({
            id: nextId++,
            title: t.alertExactTitle.replace('{prayer}', prayerLabel),
            body: t.alertExactBody.replace('{prayer}', prayerLabel),
            channelId: exactResolved.channelId,
            sound: exactResolved.sound,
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

export interface NativeTestAlarmResult {
  status: 'scheduled' | 'denied' | 'unavailable';
  usedFallbackChannel: boolean;
  fireAt: Date;
}

/**
 * Schedules a one-off native Android exact test alarm (id 9999) in `delaySeconds`
 * so users can verify notifications and Adhan playback with the app closed and screen locked.
 */
export async function scheduleNativeTestAdhanAlarm(
  delaySeconds: number,
  settings: NativeScheduleSettings,
  lang: Lang
): Promise<NativeTestAlarmResult> {
  const fireAt = new Date(Date.now() + delaySeconds * 1000);
  const plugin = getPlugin();
  if (!plugin) {
    return { status: 'unavailable', usedFallbackChannel: false, fireAt };
  }

  try {
    let perms = await plugin.checkPermissions();
    if (perms.display !== 'granted') {
      perms = await plugin.requestPermissions();
    }
    if (perms.display !== 'granted') {
      return { status: 'denied', usedFallbackChannel: false, fireAt };
    }

    try {
      await plugin.cancel({ notifications: [{ id: TEST_ALARM_NOTIFICATION_ID }] });
    } catch {
      // ignore if not currently pending
    }

    const existingChannels = await getExistingChannelSet(plugin);
    const chosenVoice = getAdhanVoiceOption(settings.adhanVoice);
    const resolved = settings.playSound
      ? resolveChannelAndSound(existingChannels, chosenVoice.androidChannelId, chosenVoice.androidSound, [
          { channelId: 'adhan_standard', sound: 'adhan.mp3' },
          { channelId: 'adhan_pre', sound: undefined },
          { channelId: undefined, sound: undefined },
        ])
      : resolveChannelAndSound(existingChannels, 'adhan_silent', undefined, [
          { channelId: undefined, sound: undefined },
        ]);

    const t = UI_TEXT[lang];
    await plugin.schedule({
      notifications: [
        {
          id: TEST_ALARM_NOTIFICATION_ID,
          title: t.alertTestIn1MinTitle,
          body: t.alertTestIn1MinBody,
          channelId: resolved.channelId,
          sound: resolved.sound,
          schedule: { at: fireAt, allowWhileIdle: true },
          extra: { kind: 'test', adhanVoice: chosenVoice.id },
        },
      ],
    });

    return {
      status: 'scheduled',
      usedFallbackChannel: resolved.usedFallback,
      fireAt,
    };
  } catch {
    return { status: 'unavailable', usedFallbackChannel: false, fireAt };
  }
}

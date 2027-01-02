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
const PRAYER_ALARM_START_ID = 1001;
const PRAYER_ALARM_END_ID = 1200;

interface BitburgerNativeBridge {
  getBridgeVersion?: () => number;
  getDiagnosticsJson?: () => string;
  requestNotificationPermission?: () => boolean;
  openNotificationSettings?: () => boolean;
  openExactAlarmSettings?: () => boolean;
  openBatterySettings?: () => boolean;
  openSoundSettings?: () => boolean;
  scheduleAlarm?: (
    id: number,
    triggerAtMillis: number,
    title: string,
    body: string,
    channelId: string,
    rawName: string
  ) => boolean;
  cancelAlarm?: (id: number) => void;
  cancelAlarmRange?: (startId: number, endId: number) => void;
  stopAlarmSound?: () => void;
  showTestNotificationNow?: (
    title: string,
    body: string,
    channelId: string,
    rawName: string
  ) => boolean;
  saveBase64ToDownloads?: (base64Data: string, mimeType: string, fileName: string) => boolean;
  saveBundledAssetToDownloads?: (assetPath: string, fileName: string) => boolean;
  playRawAudio?: (rawName: string) => boolean;
  stopRawAudio?: () => void;
  isOffline?: () => boolean;
}

export interface NativeAlarmDiagnostics {
  mode: 'native-alarm' | 'capacitor' | 'web';
  bridgeVersion: number;
  sdkInt: number | null;
  notificationsEnabled: boolean | null;
  exactAlarmAllowed: boolean | null;
  batteryUnrestricted: boolean | null;
  alarmVolume: number | null;
  alarmMaxVolume: number | null;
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

export function hasNativeAlarmBridge(): boolean {
  return typeof getNativeBridge()?.scheduleAlarm === 'function';
}

export function stopNativeAlarmService(): void {
  try {
    getNativeBridge()?.stopAlarmSound?.();
  } catch {
    // ignore
  }
}

export function getNativeAlarmDiagnostics(): NativeAlarmDiagnostics {
  const b = getNativeBridge();
  if (b?.scheduleAlarm && b.getDiagnosticsJson) {
    try {
      const parsed = JSON.parse(b.getDiagnosticsJson()) as Partial<{
        bridgeVersion: number;
        sdkInt: number;
        notificationsEnabled: boolean;
        exactAlarmAllowed: boolean;
        batteryUnrestricted: boolean;
        alarmVolume: number;
        alarmMaxVolume: number;
      }>;
      return {
        mode: 'native-alarm',
        bridgeVersion: typeof parsed.bridgeVersion === 'number' ? parsed.bridgeVersion : 2,
        sdkInt: typeof parsed.sdkInt === 'number' ? parsed.sdkInt : null,
        notificationsEnabled:
          typeof parsed.notificationsEnabled === 'boolean' ? parsed.notificationsEnabled : null,
        exactAlarmAllowed:
          typeof parsed.exactAlarmAllowed === 'boolean' ? parsed.exactAlarmAllowed : null,
        batteryUnrestricted:
          typeof parsed.batteryUnrestricted === 'boolean' ? parsed.batteryUnrestricted : null,
        alarmVolume: typeof parsed.alarmVolume === 'number' ? parsed.alarmVolume : null,
        alarmMaxVolume: typeof parsed.alarmMaxVolume === 'number' ? parsed.alarmMaxVolume : null,
      };
    } catch {
      return {
        mode: 'native-alarm',
        bridgeVersion: b.getBridgeVersion?.() ?? 2,
        sdkInt: null,
        notificationsEnabled: null,
        exactAlarmAllowed: null,
        batteryUnrestricted: null,
        alarmVolume: null,
        alarmMaxVolume: null,
      };
    }
  }
  if (getPlugin()) {
    return {
      mode: 'capacitor',
      bridgeVersion: b?.getBridgeVersion?.() ?? 1,
      sdkInt: null,
      notificationsEnabled: null,
      exactAlarmAllowed: null,
      batteryUnrestricted: null,
      alarmVolume: null,
      alarmMaxVolume: null,
    };
  }
  return {
    mode: 'web',
    bridgeVersion: 0,
    sdkInt: null,
    notificationsEnabled: null,
    exactAlarmAllowed: null,
    batteryUnrestricted: null,
    alarmVolume: null,
    alarmMaxVolume: null,
  };
}

export function openAndroidPermissionSetting(
  kind: 'notifications' | 'exact' | 'battery' | 'sound'
): boolean {
  try {
    const b = getNativeBridge();
    if (!b) return false;
    if (kind === 'notifications') return Boolean(b.openNotificationSettings?.());
    if (kind === 'exact') return Boolean(b.openExactAlarmSettings?.());
    if (kind === 'sound') return Boolean(b.openSoundSettings?.());
    return Boolean(b.openBatterySettings?.());
  } catch {
    return false;
  }
}

export function showInstantNativeNotification(
  title: string,
  body: string,
  channelId: string,
  rawName: string
): boolean {
  try {
    const b = getNativeBridge();
    if (!b?.showTestNotificationNow) return false;
    return Boolean(b.showTestNotificationNow(title, body, channelId, rawName));
  } catch {
    return false;
  }
}

export async function requestNativeNotificationPermission(): Promise<boolean> {
  const b = getNativeBridge();
  if (b?.requestNotificationPermission) {
    try {
      const currentlyEnabled = Boolean(b.requestNotificationPermission());
      const plugin = getPlugin();
      if (plugin) {
        const status = await plugin.requestPermissions();
        return status.display === 'granted' || currentlyEnabled;
      }
      return currentlyEnabled;
    } catch {
      // fall through
    }
  }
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
  const b = getNativeBridge();
  if (b?.getDiagnosticsJson) {
    const diag = getNativeAlarmDiagnostics();
    if (diag.notificationsEnabled === true) return 'granted';
    if (diag.notificationsEnabled === false) return 'denied';
  }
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
 * Schedules real native Android exact alarms for the next 10 days so Adhan plays even when
 * the app is closed or the screen is locked.
 * 1) Prefers direct BitburgerNative.scheduleAlarm (AlarmManager.setAlarmClock -> AdhanAlarmReceiver)
 * 2) Falls back to Capacitor LocalNotifications with channel existence check on older APKs
 */
export async function syncNativeAndroidPrayerAlarms(
  settings: NativeScheduleSettings,
  lang: Lang
): Promise<boolean> {
  const bridge = getNativeBridge();
  if (bridge?.scheduleAlarm) {
    try {
      bridge.cancelAlarmRange?.(PRAYER_ALARM_START_ID, PRAYER_ALARM_END_ID);
      if (!settings.enabled) return true;

      const t = UI_TEXT[lang];
      const now = Date.now() + 5000;
      let nextId = PRAYER_ALARM_START_ID;
      let scheduledAny = false;

      for (let dayOffset = 0; dayOffset < DAYS_AHEAD; dayOffset++) {
        const targetDay = new Date(Date.now() + dayOffset * 24 * 60 * 60 * 1000);
        const prayerDates = getPrayerDatesForDay(targetDay);

        for (const key of PRAYER_KEYS) {
          if (!settings.prayers[key]) continue;
          const prayerAt = prayerDates[key];
          const prayerLabel = t.prayerNames[key];

          const preMode =
            settings.preReminderMode ??
            (settings.leadMinutes === 0 ? 'off' : settings.playSound ? 'voice' : 'text');
          if (preMode !== 'off' && settings.leadMinutes !== 0) {
            const preAt = new Date(prayerAt.getTime() - settings.leadMinutes * 60 * 1000);
            if (preAt.getTime() > now && nextId <= PRAYER_ALARM_END_ID) {
              const voiceRawName = getPreReminderRawName(lang, key, settings.leadMinutes);
              const ok = bridge.scheduleAlarm(
                nextId++,
                preAt.getTime(),
                t.alertPreTitle.replace('{prayer}', prayerLabel),
                t.alertPreBody
                  .replace('{prayer}', prayerLabel)
                  .replace('{mins}', String(settings.leadMinutes)),
                preMode === 'voice' ? voiceRawName : 'adhan_silent',
                preMode === 'voice' ? voiceRawName : ''
              );
              if (ok) scheduledAny = true;
            }
          }

          if (settings.notifyAtExact && prayerAt.getTime() > now && nextId <= PRAYER_ALARM_END_ID) {
            const isFajr = key === 'fajr';
            const chosenVoice = getAdhanVoiceOption(settings.adhanVoice);
            const useSpecialFajr = isFajr && chosenVoice.id === 'saad';
            const rawName = useSpecialFajr
              ? 'adhan_fajr'
              : chosenVoice.androidSound.replace(/\.mp3$/i, '');
            const channelId = settings.playSound
              ? useSpecialFajr
                ? 'adhan_fajr'
                : chosenVoice.androidChannelId
              : 'adhan_silent';
            const ok = bridge.scheduleAlarm(
              nextId++,
              prayerAt.getTime(),
              t.alertExactTitle.replace('{prayer}', prayerLabel),
              t.alertExactBody.replace('{prayer}', prayerLabel),
              channelId,
              settings.playSound ? rawName : ''
            );
            if (ok) scheduledAny = true;
          }
        }
      }

      return scheduledAny || getNativeAlarmDiagnostics().notificationsEnabled !== false;
    } catch {
      return false;
    }
  }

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
    let nextId = PRAYER_ALARM_START_ID;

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
  mode: 'native-alarm' | 'capacitor' | 'web';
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
  const t = UI_TEXT[lang];
  const chosenVoice = getAdhanVoiceOption(settings.adhanVoice);
  const rawName = chosenVoice.androidSound.replace(/\.mp3$/i, '');

  // 1. Prefer direct native AlarmManager.setAlarmClock bridge (never depends on Capacitor JS injection)
  const bridge = getNativeBridge();
  if (bridge?.scheduleAlarm) {
    const diag = getNativeAlarmDiagnostics();
    if (diag.notificationsEnabled === false) {
      bridge.requestNotificationPermission?.();
      return {
        status: 'denied',
        mode: 'native-alarm',
        usedFallbackChannel: false,
        fireAt,
      };
    }

    bridge.cancelAlarm?.(TEST_ALARM_NOTIFICATION_ID);
    const ok = bridge.scheduleAlarm(
      TEST_ALARM_NOTIFICATION_ID,
      fireAt.getTime(),
      t.alertTestIn1MinTitle,
      t.alertTestIn1MinBody,
      settings.playSound ? chosenVoice.androidChannelId : 'adhan_silent',
      settings.playSound ? rawName : ''
    );
    if (ok) {
      return {
        status: 'scheduled',
        mode: 'native-alarm',
        usedFallbackChannel: false,
        fireAt,
      };
    }
    return {
      status: 'unavailable',
      mode: 'native-alarm',
      usedFallbackChannel: false,
      fireAt,
    };
  }

  // 2. Legacy Capacitor LocalNotifications fallback (for older APKs without BitburgerNative.scheduleAlarm)
  const plugin = getPlugin();
  if (!plugin) {
    return { status: 'unavailable', mode: 'web', usedFallbackChannel: false, fireAt };
  }

  try {
    let perms = await plugin.checkPermissions();
    if (perms.display !== 'granted') {
      perms = await plugin.requestPermissions();
    }
    if (perms.display !== 'granted') {
      return { status: 'denied', mode: 'capacitor', usedFallbackChannel: false, fireAt };
    }

    try {
      await plugin.cancel({ notifications: [{ id: TEST_ALARM_NOTIFICATION_ID }] });
    } catch {
      // ignore if not currently pending
    }

    const existingChannels = await getExistingChannelSet(plugin);
    const resolved = settings.playSound
      ? resolveChannelAndSound(existingChannels, chosenVoice.androidChannelId, chosenVoice.androidSound, [
          { channelId: 'adhan_standard', sound: 'adhan.mp3' },
          { channelId: 'adhan_pre', sound: undefined },
          { channelId: undefined, sound: undefined },
        ])
      : resolveChannelAndSound(existingChannels, 'adhan_silent', undefined, [
          { channelId: undefined, sound: undefined },
        ]);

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
      mode: 'capacitor',
      usedFallbackChannel: resolved.usedFallback,
      fireAt,
    };
  } catch {
    return { status: 'unavailable', mode: 'capacitor', usedFallbackChannel: false, fireAt };
  }
}

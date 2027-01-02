import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CalculationMethod, Coordinates, Madhab, PrayerTimes } from 'adhan';
import {
  berlinLocalTimeToDate,
  getOfficialTimesForDate,
} from '../data/prayerTimes2027';
import { UI_TEXT } from '../i18n/translations';
import { Lang } from '../types';
import {
  AdhanVoiceId,
  DEFAULT_ADHAN_VOICE,
  getCustomAdhanFileName,
  isValidAdhanVoice,
  playAdhanAudio,
  playPreReminderVoice,
  removeCustomAdhanFile,
  saveCustomAdhanFile,
  stopAdhanAudio,
  subscribeAdhanPlaying,
  subscribeAdhanVoice,
} from '../utils/adhanAudio';
import {
  apiGetVapidPublicKey,
  apiRemovePushSubscription,
  apiSavePushSubscription,
  apiSendTestPush,
} from '../utils/api';
import {
  checkNativeNotificationPermission,
  getNativeAlarmDiagnostics,
  isNativeAndroidApp,
  NativeAlarmDiagnostics,
  openAndroidPermissionSetting,
  requestNativeNotificationPermission,
  scheduleNativeTestAdhanAlarm,
  showInstantNativeNotification,
  syncNativeAndroidPrayerAlarms,
} from '../utils/nativeAdhan';
import { getAdhanVoiceOption } from '../utils/adhanAudio';

export type PrayerKey = 'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha';

export const PRAYER_KEYS: PrayerKey[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];

export type PreReminderMode = 'voice' | 'text' | 'off';

export interface PrayerAlertSettings {
  consentDecided: boolean;
  enabled: boolean;
  leadMinutes: 0 | 5 | 10 | 15;
  preReminderMode: PreReminderMode;
  notifyAtExact: boolean;
  playSound: boolean;
  adhanVoice: AdhanVoiceId;
  prayers: Record<PrayerKey, boolean>;
}

const STORAGE_KEY = 'bitburger_moschee_prayer_alerts_v1';
const FIRED_KEY = 'bitburger_moschee_prayer_alerts_fired_v1';
const BITBURG_COORDS = new Coordinates(49.9675, 6.526);

const DEFAULT_SETTINGS: PrayerAlertSettings = {
  consentDecided: false,
  enabled: false,
  leadMinutes: 5,
  preReminderMode: 'voice',
  notifyAtExact: true,
  playSound: false,
  adhanVoice: DEFAULT_ADHAN_VOICE,
  prayers: {
    fajr: true,
    dhuhr: true,
    asr: true,
    maghrib: true,
    isha: true,
  },
};

function urlBase64ToUint8Array(base64Url: string): Uint8Array<ArrayBuffer> {
  const padded = base64Url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const raw = atob(padded + '='.repeat(padLen));
  const buf = new ArrayBuffer(raw.length);
  const out = new Uint8Array(buf);
  for (let i = 0; i < raw.length; i++) {
    out[i] = raw.charCodeAt(i);
  }
  return out;
}

function loadSettings(): PrayerAlertSettings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<PrayerAlertSettings>;
    const lead = parsed.leadMinutes;
    const validLead: 0 | 5 | 10 | 15 =
      lead === 0 || lead === 5 || lead === 10 || lead === 15 ? lead : 5;
    const rawMode = parsed.preReminderMode;
    const preReminderMode: PreReminderMode =
      rawMode === 'voice' || rawMode === 'text' || rawMode === 'off'
        ? rawMode
        : validLead === 0
          ? 'off'
          : parsed.playSound
            ? 'voice'
            : 'text';
    return {
      consentDecided: Boolean(parsed.consentDecided || parsed.enabled),
      enabled: Boolean(parsed.enabled),
      leadMinutes: preReminderMode === 'off' ? 0 : validLead === 0 ? 5 : validLead,
      preReminderMode,
      notifyAtExact: parsed.notifyAtExact !== false,
      playSound: Boolean(parsed.playSound),
      adhanVoice: isValidAdhanVoice(parsed.adhanVoice)
        ? parsed.adhanVoice
        : DEFAULT_ADHAN_VOICE,
      prayers: { ...DEFAULT_SETTINGS.prayers, ...(parsed.prayers ?? {}) },
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function saveSettings(settings: PrayerAlertSettings): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
}

function loadFiredMap(): Record<string, boolean> {
  try {
    const raw = window.localStorage.getItem(FIRED_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, boolean>;
  } catch {
    return {};
  }
}

function markFired(key: string): void {
  const todayPrefix = formatBerlinDateKey(new Date());
  const prev = loadFiredMap();
  const pruned: Record<string, boolean> = {};
  Object.keys(prev).forEach((k) => {
    if (k.startsWith(todayPrefix)) pruned[k] = true;
  });
  pruned[key] = true;
  try {
    window.localStorage.setItem(FIRED_KEY, JSON.stringify(pruned));
  } catch {
    // ignore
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
    // fallback below
  }
  return date.toISOString().slice(0, 10);
}

function formatBerlinHHMM(date: Date): string {
  try {
    return new Intl.DateTimeFormat('de-DE', {
      timeZone: 'Europe/Berlin',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date);
  } catch {
    return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  }
}

function computeBitburgPrayerTimes(date: Date): { times: Record<PrayerKey, Date>; isOfficial: boolean } {
  const dateKey = formatBerlinDateKey(date);
  const official = getOfficialTimesForDate(dateKey);
  if (official) {
    return {
      isOfficial: true,
      times: {
        fajr: berlinLocalTimeToDate(dateKey, official[0]),
        dhuhr: berlinLocalTimeToDate(dateKey, official[2]),
        asr: berlinLocalTimeToDate(dateKey, official[3]),
        maghrib: berlinLocalTimeToDate(dateKey, official[4]),
        isha: berlinLocalTimeToDate(dateKey, official[5]),
      },
    };
  }
  const params = CalculationMethod.MuslimWorldLeague();
  params.madhab = Madhab.Shafi;
  const pt = new PrayerTimes(BITBURG_COORDS, date, params);
  return {
    isOfficial: false,
    times: {
      fajr: pt.fajr,
      dhuhr: pt.dhuhr,
      asr: pt.asr,
      maghrib: pt.maghrib,
      isha: pt.isha,
    },
  };
}

async function showBrowserNotification(title: string, body: string, tag: string): Promise<void> {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration('/');
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, {
          body,
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
          tag,
          renotify: true,
        } as NotificationOptions);
        return;
      }
    }
    new Notification(title, {
      body,
      icon: '/pwa-192x192.png',
      tag,
    });
  } catch {
    // ignore notification API errors in restricted iframes
  }
}

async function getReadyServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    const existing = await navigator.serviceWorker.getRegistration('/');
    if (existing) return existing;
    if (import.meta.env.PROD) {
      return await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    }
    return null;
  } catch {
    return null;
  }
}

export function usePrayerAlerts(lang: Lang, onNotify: (msg: string) => void) {
  const t = UI_TEXT[lang];
  const [settings, setSettings] = useState<PrayerAlertSettings>(() => loadSettings());
  const [permission, setPermission] = useState<NotificationPermission>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'denied';
    return Notification.permission;
  });
  const [isPlaying, setIsPlaying] = useState(false);
  const [playingVoiceId, setPlayingVoiceId] = useState<AdhanVoiceId | null>(null);
  const [pushActive, setPushActive] = useState(false);
  const [pushEndpoint, setPushEndpoint] = useState<string | null>(null);
  const [customFileName, setCustomFileName] = useState<string | null>(() => getCustomAdhanFileName());
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [testAlarmAt, setTestAlarmAt] = useState<number | null>(null);
  const [testAlarmMode, setTestAlarmMode] = useState<'native-alarm' | 'capacitor' | 'web' | null>(null);
  const [testAlarmFallbackUsed, setTestAlarmFallbackUsed] = useState(false);
  const [alarmDiagnostics, setAlarmDiagnostics] = useState<NativeAlarmDiagnostics>(() =>
    getNativeAlarmDiagnostics()
  );
  const lastToggleAtRef = useRef<number>(0);
  const testTimerRef = useRef<number | null>(null);

  const refreshDiagnostics = useCallback(() => {
    const diag = getNativeAlarmDiagnostics();
    setAlarmDiagnostics(diag);
    if (diag.notificationsEnabled === true) setPermission('granted');
    else if (diag.notificationsEnabled === false) setPermission('denied');
  }, []);

  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === 'visible') {
        refreshDiagnostics();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      if (testTimerRef.current !== null) {
        window.clearTimeout(testTimerRef.current);
      }
    };
  }, [refreshDiagnostics]);

  const nativeAndroid = typeof window !== 'undefined' && isNativeAndroidApp();
  const notificationsSupported =
    nativeAndroid || (typeof window !== 'undefined' && 'Notification' in window);
  const pushSupported =
    !nativeAndroid &&
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window;

  useEffect(() => {
    const unsubPlaying = subscribeAdhanPlaying(setIsPlaying);
    const unsubVoice = subscribeAdhanVoice(setPlayingVoiceId);
    return () => {
      unsubPlaying();
      unsubVoice();
    };
  }, []);

  // Listen to Service Worker messages when a background push arrives while app is open
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; kind?: string; prayerKey?: string } | undefined;
      if (data?.type !== 'PRAYER_PUSH_AUDIO') return;
      if (data.kind === 'pre') {
        if (settings.preReminderMode === 'voice' && settings.leadMinutes !== 0) {
          void playPreReminderVoice(lang, data.prayerKey ?? 'fajr', settings.leadMinutes);
        }
      } else {
        if (!settings.playSound) return;
        void playAdhanAudio(data.prayerKey, settings.adhanVoice);
      }
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, [settings.playSound, settings.adhanVoice, settings.preReminderMode, settings.leadMinutes, lang]);

  // Keep current day & countdown fresh
  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 15000);
    return () => window.clearInterval(id);
  }, []);

  const syncPushSubscription = useCallback(
    async (targetSettings: PrayerAlertSettings, targetLang: Lang) => {
      if (!pushSupported) {
        setPushActive(false);
        setPushEndpoint(null);
        return false;
      }

      const reg = await getReadyServiceWorker();
      if (!reg || !reg.pushManager) {
        setPushActive(false);
        setPushEndpoint(null);
        return false;
      }

      // If notifications are disabled, unsubscribe cleanly on both browser and server
      if (!targetSettings.enabled || Notification.permission !== 'granted') {
        try {
          const existing = await reg.pushManager.getSubscription();
          if (existing) {
            await apiRemovePushSubscription(existing.endpoint);
            await existing.unsubscribe();
          }
        } catch {
          // ignore
        }
        setPushActive(false);
        setPushEndpoint(null);
        return false;
      }

      const vapidPublicKey = await apiGetVapidPublicKey();
      if (!vapidPublicKey) {
        // Offline / local preview without Cloudflare D1 — foreground timer fallback stays active
        setPushActive(false);
        return false;
      }

      try {
        let sub = await reg.pushManager.getSubscription();
        if (!sub) {
          sub = await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
          });
        }
        const ok = await apiSavePushSubscription({
          subscription: sub.toJSON(),
          lang: targetLang,
          leadMinutes: targetSettings.leadMinutes,
          notifyAtExact: targetSettings.notifyAtExact,
          playSound: targetSettings.playSound,
          prayers: targetSettings.prayers,
        });
        setPushActive(ok);
        setPushEndpoint(ok ? sub.endpoint : null);
        return ok;
      } catch {
        setPushActive(false);
        return false;
      }
    },
    [pushSupported]
  );

  // Native Android APK: keep real OS exact Adhan alarms synced for the next 10 days (once per day or on change)
  const todayKey = formatBerlinDateKey(new Date(nowTick));
  useEffect(() => {
    if (!nativeAndroid) return;
    let active = true;
    void (async () => {
      const perm = await checkNativeNotificationPermission();
      if (!active) return;
      setPermission(perm);
      const ok = await syncNativeAndroidPrayerAlarms(settings, lang);
      if (!active) return;
      setPushActive(Boolean(settings.enabled && ok));
    })();
    return () => {
      active = false;
    };
  }, [nativeAndroid, settings, lang, todayKey]);

  // Re-sync browser Web Push subscription whenever preferences or language change while enabled
  useEffect(() => {
    if (nativeAndroid) return;
    if (!settings.enabled || permission !== 'granted') {
      if (pushActive && !settings.enabled) {
        void syncPushSubscription(settings, lang);
      }
      return;
    }
    void syncPushSubscription(settings, lang);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nativeAndroid, settings, lang, permission]);

  const todayResult = useMemo(() => {
    return computeBitburgPrayerTimes(new Date(nowTick));
    // Recompute daily based on calendar date
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formatBerlinDateKey(new Date(nowTick))]);

  const todayTimes = todayResult.times;
  const isOfficialTimes = todayResult.isOfficial;

  const prayerList = useMemo(() => {
    return PRAYER_KEYS.map((key) => ({
      key,
      label: t.prayerNames[key],
      date: todayTimes[key],
      timeText: formatBerlinHHMM(todayTimes[key]),
    }));
  }, [todayTimes, t.prayerNames]);

  const nextPrayer = useMemo(() => {
    const upcoming = prayerList.find((p) => p.date.getTime() > nowTick);
    if (upcoming) {
      const minsLeft = Math.max(1, Math.ceil((upcoming.date.getTime() - nowTick) / 60000));
      return { ...upcoming, minsLeft, isTomorrow: false };
    }
    const tomorrow = new Date(nowTick + 24 * 60 * 60 * 1000);
    const tomorrowFajr = computeBitburgPrayerTimes(tomorrow).times.fajr;
    const minsLeft = Math.max(1, Math.ceil((tomorrowFajr.getTime() - nowTick) / 60000));
    return {
      key: 'fajr' as PrayerKey,
      label: t.prayerNames.fajr,
      date: tomorrowFajr,
      timeText: formatBerlinHHMM(tomorrowFajr),
      minsLeft,
      isTomorrow: true,
    };
  }, [prayerList, nowTick, t.prayerNames.fajr]);

  const updateSettings = useCallback((next: PrayerAlertSettings) => {
    setSettings(next);
    saveSettings(next);
  }, []);

  const stopAudio = useCallback(() => {
    stopAdhanAudio();
  }, []);

  // Global Escape key stops playing Adhan immediately
  useEffect(() => {
    if (!isPlaying) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') stopAdhanAudio();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isPlaying]);

  const requestPermissionAndEnable = useCallback(async () => {
    if (isPlaying) {
      stopAdhanAudio();
    }

    // Track rapid double-toggle ("aus / an / aus") to force-mute immediately
    const now = Date.now();
    const isRapidToggle = now - lastToggleAtRef.current < 1500;
    lastToggleAtRef.current = now;
    if (isRapidToggle && isPlaying) {
      stopAdhanAudio();
      return;
    }

    if (settings.enabled) {
      stopAdhanAudio();
      const next = { ...settings, consentDecided: true, enabled: false };
      updateSettings(next);
      if (nativeAndroid) {
        void syncNativeAndroidPrayerAlarms(next, lang);
        setPushActive(false);
      } else {
        void syncPushSubscription(next, lang);
      }
      onNotify(t.alertToastOff);
      return;
    }

    if (nativeAndroid) {
      const granted = await requestNativeNotificationPermission();
      setPermission(granted ? 'granted' : 'denied');
      if (!granted) {
        onNotify(t.alertToastPermissionDenied);
      }
    } else if (notificationsSupported && Notification.permission === 'default') {
      try {
        const result = await Notification.requestPermission();
        setPermission(result);
        if (result === 'denied') {
          onNotify(t.alertToastPermissionDenied);
        }
      } catch {
        // continue with in-app alerts even if OS blocks popup
      }
    } else if (notificationsSupported) {
      setPermission(Notification.permission);
    }

    const next = { ...settings, consentDecided: true, enabled: true };
    updateSettings(next);
    if (nativeAndroid) {
      const ok = await syncNativeAndroidPrayerAlarms(next, lang);
      setPushActive(ok);
    }
    onNotify(t.alertToastOn);
  }, [nativeAndroid, isPlaying, settings, notificationsSupported, updateSettings, syncPushSubscription, lang, onNotify, t]);

  const acceptConsent = useCallback(
    async (enableAdhan: boolean) => {
      if (nativeAndroid) {
        const granted = await requestNativeNotificationPermission();
        setPermission(granted ? 'granted' : 'denied');
        if (!granted) {
          onNotify(t.alertToastPermissionDenied);
        }
      } else {
        let perm: NotificationPermission = notificationsSupported ? Notification.permission : 'denied';
        if (notificationsSupported && perm === 'default') {
          try {
            perm = await Notification.requestPermission();
            setPermission(perm);
            if (perm === 'denied') {
              onNotify(t.alertToastPermissionDenied);
            }
          } catch {
            // continue with in-app reminders
          }
        } else if (notificationsSupported) {
          setPermission(perm);
        }
      }
      const next = {
        ...settings,
        consentDecided: true,
        enabled: true,
        playSound: enableAdhan,
      };
      updateSettings(next);
      if (nativeAndroid) {
        const ok = await syncNativeAndroidPrayerAlarms(next, lang);
        setPushActive(ok);
      }
      onNotify(enableAdhan ? t.alertToastOn : t.alertToastSilentOn);
    },
    [nativeAndroid, notificationsSupported, settings, updateSettings, lang, onNotify, t]
  );

  const declineConsent = useCallback(() => {
    stopAdhanAudio();
    const next = {
      ...settings,
      consentDecided: true,
      enabled: false,
      playSound: false,
    };
    updateSettings(next);
    if (nativeAndroid) {
      void syncNativeAndroidPrayerAlarms(next, lang);
      setPushActive(false);
    } else {
      void syncPushSubscription(next, lang);
    }
    onNotify(t.alertToastDeclined);
  }, [nativeAndroid, settings, updateSettings, syncPushSubscription, lang, onNotify, t]);

  const togglePrayer = useCallback(
    (key: PrayerKey) => {
      updateSettings({
        ...settings,
        prayers: { ...settings.prayers, [key]: !settings.prayers[key] },
      });
    },
    [settings, updateSettings]
  );

  const setLeadMinutes = useCallback(
    (leadMinutes: 0 | 5 | 10 | 15) => {
      if (leadMinutes === 0) {
        updateSettings({ ...settings, leadMinutes: 0, preReminderMode: 'off' });
      } else {
        updateSettings({
          ...settings,
          leadMinutes,
          preReminderMode: settings.preReminderMode === 'off' ? 'voice' : settings.preReminderMode,
        });
      }
    },
    [settings, updateSettings]
  );

  const setPreReminderMode = useCallback(
    (preReminderMode: PreReminderMode) => {
      if (preReminderMode === 'off') {
        updateSettings({ ...settings, preReminderMode: 'off', leadMinutes: 0 });
      } else {
        updateSettings({
          ...settings,
          preReminderMode,
          leadMinutes: settings.leadMinutes === 0 ? 15 : settings.leadMinutes,
        });
      }
    },
    [settings, updateSettings]
  );

  const toggleSound = useCallback(() => {
    if (settings.playSound && isPlaying) {
      stopAdhanAudio();
    }
    updateSettings({ ...settings, playSound: !settings.playSound });
  }, [settings, isPlaying, updateSettings]);

  const toggleExact = useCallback(() => {
    updateSettings({ ...settings, notifyAtExact: !settings.notifyAtExact });
  }, [settings, updateSettings]);

  const triggerTestPreAlert = useCallback(async () => {
    const mins: 5 | 10 | 15 =
      settings.leadMinutes === 10 || settings.leadMinutes === 15 ? settings.leadMinutes : 5;
    const msg = t.alertPreBody
      .replace('{prayer}', nextPrayer.label)
      .replace('{mins}', String(mins));
    onNotify(msg);
    if (settings.preReminderMode === 'voice') {
      void playPreReminderVoice(lang, nextPrayer.key, mins);
    }

    // If subscribed to real server Web Push, also send a real background push test
    if (pushActive && pushEndpoint) {
      const sent = await apiSendTestPush({
        endpoint: pushEndpoint,
        lang,
        playSound: settings.preReminderMode === 'voice',
      });
      if (sent) return;
    }

    await showBrowserNotification(t.alertPreTitle.replace('{prayer}', nextPrayer.label), msg, 'prayer-test-pre');
  }, [settings.leadMinutes, settings.preReminderMode, nextPrayer.label, nextPrayer.key, pushActive, pushEndpoint, lang, t, onNotify]);

  const setAdhanVoice = useCallback(
    (adhanVoice: AdhanVoiceId) => {
      updateSettings({ ...settings, adhanVoice, playSound: true });
    },
    [settings, updateSettings]
  );

  const previewAdhanVoice = useCallback(
    async (voiceId: AdhanVoiceId) => {
      if (isPlaying && playingVoiceId === voiceId) {
        stopAdhanAudio();
        return;
      }
      await playAdhanAudio(undefined, voiceId, true);
    },
    [isPlaying, playingVoiceId]
  );

  const triggerTestAdhan = useCallback(async () => {
    if (isPlaying) {
      stopAdhanAudio();
      return;
    }
    const msg = t.alertExactBody.replace('{prayer}', nextPrayer.label);
    const title = t.alertExactTitle.replace('{prayer}', nextPrayer.label);
    onNotify(msg);
    const chosenVoice = getAdhanVoiceOption(settings.adhanVoice);
    const rawName = chosenVoice.androidSound.replace(/\.mp3$/i, '');
    const shownNative = showInstantNativeNotification(
      title,
      msg,
      chosenVoice.androidChannelId,
      rawName
    );
    if (!shownNative) {
      await showBrowserNotification(title, msg, 'prayer-test-adhan');
      await playAdhanAudio(undefined, settings.adhanVoice);
    }
    refreshDiagnostics();
  }, [isPlaying, nextPrayer.label, settings.adhanVoice, t, onNotify, refreshDiagnostics]);

  const openAndroidSetting = useCallback(
    (kind: 'notifications' | 'exact' | 'battery' | 'sound') => {
      openAndroidPermissionSetting(kind);
    },
    []
  );

  const triggerTestAlarmIn1Min = useCallback(async () => {
    const delaySeconds = 60;
    const formatClock = (date: Date) => {
      try {
        return new Intl.DateTimeFormat('de-DE', {
          timeZone: 'Europe/Berlin',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: false,
        }).format(date);
      } catch {
        return formatBerlinHHMM(date);
      }
    };

    refreshDiagnostics();
    if (nativeAndroid) {
      const res = await scheduleNativeTestAdhanAlarm(delaySeconds, { ...settings, playSound: true }, lang);
      setTestAlarmMode(res.mode);
      if (res.status === 'denied') {
        setPermission('denied');
        onNotify(t.alertDiagNotifOff);
        return;
      }
      if (res.status === 'scheduled') {
        setPermission('granted');
        setTestAlarmAt(res.fireAt.getTime());
        setTestAlarmFallbackUsed(res.usedFallbackChannel);
        onNotify(t.alertTestIn1MinScheduled.replace('{time}', formatClock(res.fireAt)));
        if (testTimerRef.current !== null) window.clearTimeout(testTimerRef.current);
        testTimerRef.current = window.setTimeout(() => {
          setTestAlarmAt(null);
        }, (delaySeconds + 5) * 1000);
        return;
      }
    }

    // Web / PWA fallback (requests permission if needed, fires notification + Adhan in 60s)
    if (notificationsSupported && Notification.permission === 'default') {
      try {
        const perm = await Notification.requestPermission();
        setPermission(perm);
      } catch {
        // continue with in-app toast & audio
      }
    }
    const fireAt = new Date(Date.now() + delaySeconds * 1000);
    setTestAlarmMode('web');
    setTestAlarmFallbackUsed(false);
    setTestAlarmAt(fireAt.getTime());
    onNotify(t.alertTestIn1MinHintWeb.replace('{time}', formatClock(fireAt)));
    if (testTimerRef.current !== null) window.clearTimeout(testTimerRef.current);
    testTimerRef.current = window.setTimeout(() => {
      setTestAlarmAt(null);
      onNotify(t.alertTestIn1MinBody);
      void showBrowserNotification(t.alertTestIn1MinTitle, t.alertTestIn1MinBody, 'prayer-test-1min');
      void playAdhanAudio(undefined, settings.adhanVoice);
    }, delaySeconds * 1000);
  }, [nativeAndroid, notificationsSupported, settings, lang, onNotify, t, refreshDiagnostics]);

  const uploadCustomAdhan = useCallback(
    async (file: File) => {
      if (!file.type.startsWith('audio/') && !/\.(mp3|m4a|wav|ogg)$/i.test(file.name)) {
        onNotify(t.alertAudioInvalid);
        return;
      }
      if (file.size > 15 * 1024 * 1024) {
        onNotify(t.alertAudioTooLarge);
        return;
      }
      try {
        const name = await saveCustomAdhanFile(file);
        setCustomFileName(name);
        onNotify(t.alertAudioSaved);
      } catch {
        onNotify(t.cfSaveErr);
      }
    },
    [onNotify, t]
  );

  const clearCustomAdhan = useCallback(async () => {
    stopAdhanAudio();
    await removeCustomAdhanFile();
    setCustomFileName(null);
    onNotify(t.alertAudioRemoved);
  }, [onNotify, t]);

  // Foreground scheduler: always drives in-app toast & optional Adhan audio,
  // and acts as OS notification fallback when server Web Push is not active.
  useEffect(() => {
    if (!settings.enabled) return;

    const check = () => {
      const now = Date.now();
      const dateKey = formatBerlinDateKey(new Date(now));
      const { times } = computeBitburgPrayerTimes(new Date(now));
      const fired = loadFiredMap();

      for (const key of PRAYER_KEYS) {
        if (!settings.prayers[key]) continue;
        const prayerTime = times[key].getTime();
        const label = t.prayerNames[key];

        // Pre-reminder (e.g., 5 / 10 / 15 min before — voice / text / off)
        if (settings.preReminderMode !== 'off' && settings.leadMinutes > 0) {
          const preTarget = prayerTime - settings.leadMinutes * 60000;
          const preId = `${dateKey}:${key}:pre:${settings.leadMinutes}`;
          if (!fired[preId] && now >= preTarget && now < preTarget + 90000) {
            markFired(preId);
            const title = t.alertPreTitle.replace('{prayer}', label);
            const body = t.alertPreBody
              .replace('{prayer}', label)
              .replace('{mins}', String(settings.leadMinutes));
            onNotify(body);
            if (settings.preReminderMode === 'voice' && settings.leadMinutes !== 0) {
              void playPreReminderVoice(lang, key, settings.leadMinutes);
            }
            if (!pushActive) {
              void showBrowserNotification(title, body, preId);
            }
          }
        }

        // Exact prayer time (with optional Adhan)
        if (settings.notifyAtExact) {
          const exactId = `${dateKey}:${key}:exact`;
          if (!fired[exactId] && now >= prayerTime && now < prayerTime + 90000) {
            markFired(exactId);
            const title = t.alertExactTitle.replace('{prayer}', label);
            const body = t.alertExactBody.replace('{prayer}', label);
            onNotify(body);
            if (settings.playSound) void playAdhanAudio(key, settings.adhanVoice);
            if (!pushActive) {
              void showBrowserNotification(title, body, exactId);
            }
          }
        }
      }
    };

    check();
    const timer = window.setInterval(check, 10000);
    const onVis = () => {
      if (document.visibilityState === 'visible') check();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [settings, lang, t, onNotify, pushActive]);

  return {
    settings,
    permission,
    notificationsSupported,
    pushSupported,
    pushActive,
    isOfficialTimes,
    prayerList,
    nextPrayer,
    isPlaying,
    playingVoiceId,
    customFileName,
    testAlarmAt,
    testAlarmMode,
    testAlarmFallbackUsed,
    alarmDiagnostics,
    stopAudio,
    requestPermissionAndEnable,
    acceptConsent,
    declineConsent,
    togglePrayer,
    setLeadMinutes,
    setPreReminderMode,
    toggleSound,
    toggleExact,
    setAdhanVoice,
    previewAdhanVoice,
    triggerTestPreAlert,
    triggerTestAdhan,
    triggerTestAlarmIn1Min,
    openAndroidSetting,
    uploadCustomAdhan,
    clearCustomAdhan,
  };
}

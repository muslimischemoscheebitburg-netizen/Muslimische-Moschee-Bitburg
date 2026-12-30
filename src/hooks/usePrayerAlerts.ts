import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CalculationMethod, Coordinates, Madhab, PrayerTimes } from 'adhan';
import { UI_TEXT } from '../i18n/translations';
import { Lang } from '../types';
import {
  getCustomAdhanFileName,
  playAdhanAudio,
  playPreReminderChime,
  removeCustomAdhanFile,
  saveCustomAdhanFile,
  stopAdhanAudio,
  subscribeAdhanPlaying,
} from '../utils/adhanAudio';

export type PrayerKey = 'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha';

export const PRAYER_KEYS: PrayerKey[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];

export interface PrayerAlertSettings {
  consentDecided: boolean;
  enabled: boolean;
  leadMinutes: 0 | 5 | 10 | 15;
  notifyAtExact: boolean;
  playSound: boolean;
  prayers: Record<PrayerKey, boolean>;
}

const STORAGE_KEY = 'bitburger_moschee_prayer_alerts_v1';
const FIRED_KEY = 'bitburger_moschee_prayer_alerts_fired_v1';
const BITBURG_COORDS = new Coordinates(49.9675, 6.526);

const DEFAULT_SETTINGS: PrayerAlertSettings = {
  consentDecided: false,
  enabled: false,
  leadMinutes: 5,
  notifyAtExact: true,
  playSound: false,
  prayers: {
    fajr: true,
    dhuhr: true,
    asr: true,
    maghrib: true,
    isha: true,
  },
};

function loadSettings(): PrayerAlertSettings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<PrayerAlertSettings>;
    const lead = parsed.leadMinutes;
    return {
      consentDecided: Boolean(parsed.consentDecided || parsed.enabled),
      enabled: Boolean(parsed.enabled),
      leadMinutes: lead === 0 || lead === 5 || lead === 10 || lead === 15 ? lead : 5,
      notifyAtExact: parsed.notifyAtExact !== false,
      playSound: Boolean(parsed.playSound),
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
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Berlin',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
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

function computeBitburgPrayerTimes(date: Date): Record<PrayerKey, Date> {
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

export function usePrayerAlerts(lang: Lang, onNotify: (msg: string) => void) {
  const t = UI_TEXT[lang];
  const [settings, setSettings] = useState<PrayerAlertSettings>(() => loadSettings());
  const [permission, setPermission] = useState<NotificationPermission>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'denied';
    return Notification.permission;
  });
  const [isPlaying, setIsPlaying] = useState(false);
  const [customFileName, setCustomFileName] = useState<string | null>(() => getCustomAdhanFileName());
  const [nowTick, setNowTick] = useState(() => Date.now());
  const lastToggleAtRef = useRef<number>(0);

  const notificationsSupported = typeof window !== 'undefined' && 'Notification' in window;

  useEffect(() => {
    return subscribeAdhanPlaying(setIsPlaying);
  }, []);

  // Keep current day & countdown fresh
  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 15000);
    return () => window.clearInterval(id);
  }, []);

  const todayTimes = useMemo(() => {
    return computeBitburgPrayerTimes(new Date(nowTick));
    // Recompute daily based on calendar date
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formatBerlinDateKey(new Date(nowTick))]);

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
    const tomorrowFajr = computeBitburgPrayerTimes(tomorrow).fajr;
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
    // If sound is currently playing, immediately silence it on toggle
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
      updateSettings({ ...settings, consentDecided: true, enabled: false });
      onNotify(t.alertToastOff);
      return;
    }

    if (notificationsSupported && Notification.permission === 'default') {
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

    updateSettings({ ...settings, consentDecided: true, enabled: true });
    onNotify(t.alertToastOn);
  }, [isPlaying, settings, notificationsSupported, updateSettings, onNotify, t]);

  const acceptConsent = useCallback(
    async (enableAdhan: boolean) => {
      if (notificationsSupported && Notification.permission === 'default') {
        try {
          const result = await Notification.requestPermission();
          setPermission(result);
          if (result === 'denied') {
            onNotify(t.alertToastPermissionDenied);
          }
        } catch {
          // continue with in-app reminders
        }
      } else if (notificationsSupported) {
        setPermission(Notification.permission);
      }
      updateSettings({
        ...settings,
        consentDecided: true,
        enabled: true,
        playSound: enableAdhan,
      });
      onNotify(enableAdhan ? t.alertToastOn : t.alertToastSilentOn);
    },
    [notificationsSupported, settings, updateSettings, onNotify, t]
  );

  const declineConsent = useCallback(() => {
    stopAdhanAudio();
    updateSettings({
      ...settings,
      consentDecided: true,
      enabled: false,
      playSound: false,
    });
    onNotify(t.alertToastDeclined);
  }, [settings, updateSettings, onNotify, t]);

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
      updateSettings({ ...settings, leadMinutes });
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
    const mins = settings.leadMinutes || 5;
    const msg = t.alertPreBody
      .replace('{prayer}', nextPrayer.label)
      .replace('{mins}', String(mins));
    onNotify(msg);
    if (settings.playSound) playPreReminderChime();
    await showBrowserNotification(t.alertPreTitle.replace('{prayer}', nextPrayer.label), msg, 'prayer-test-pre');
  }, [settings.leadMinutes, settings.playSound, nextPrayer.label, t, onNotify]);

  const triggerTestAdhan = useCallback(async () => {
    if (isPlaying) {
      stopAdhanAudio();
      return;
    }
    const msg = t.alertExactBody.replace('{prayer}', nextPrayer.label);
    onNotify(msg);
    await showBrowserNotification(t.alertExactTitle.replace('{prayer}', nextPrayer.label), msg, 'prayer-test-adhan');
    await playAdhanAudio();
  }, [isPlaying, nextPrayer.label, t, onNotify]);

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

  // Real-time scheduler: checks every 10s while app/PWA is open
  useEffect(() => {
    if (!settings.enabled) return;

    const check = () => {
      const now = Date.now();
      const dateKey = formatBerlinDateKey(new Date(now));
      const times = computeBitburgPrayerTimes(new Date(now));
      const fired = loadFiredMap();

      for (const key of PRAYER_KEYS) {
        if (!settings.prayers[key]) continue;
        const prayerTime = times[key].getTime();
        const label = t.prayerNames[key];

        // Pre-reminder (e.g., 5 min before)
        if (settings.leadMinutes > 0) {
          const preTarget = prayerTime - settings.leadMinutes * 60000;
          const preId = `${dateKey}:${key}:pre:${settings.leadMinutes}`;
          if (!fired[preId] && now >= preTarget && now < preTarget + 90000) {
            markFired(preId);
            const title = t.alertPreTitle.replace('{prayer}', label);
            const body = t.alertPreBody
              .replace('{prayer}', label)
              .replace('{mins}', String(settings.leadMinutes));
            onNotify(body);
            if (settings.playSound) playPreReminderChime();
            void showBrowserNotification(title, body, preId);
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
            if (settings.playSound) void playAdhanAudio();
            void showBrowserNotification(title, body, exactId);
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
  }, [settings, t, onNotify]);

  return {
    settings,
    permission,
    notificationsSupported,
    prayerList,
    nextPrayer,
    isPlaying,
    customFileName,
    stopAudio,
    requestPermissionAndEnable,
    acceptConsent,
    declineConsent,
    togglePrayer,
    setLeadMinutes,
    toggleSound,
    toggleExact,
    triggerTestPreAlert,
    triggerTestAdhan,
    uploadCustomAdhan,
    clearCustomAdhan,
  };
}

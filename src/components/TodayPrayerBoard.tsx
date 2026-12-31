import React, { useEffect, useMemo, useState } from 'react';
import { CalculationMethod, Coordinates, Madhab, PrayerTimes } from 'adhan';
import { Bell, Calendar, Clock, FileText, MapPin, Moon, Sun, Sunrise, Sunset } from 'lucide-react';
import {
  RAMADAN_2027_DAYS,
  berlinLocalTimeToDate,
  getOfficialTimesForDate,
} from '../data/prayerTimes2027';
import { UI_TEXT } from '../i18n/translations';
import { KhutbaConfig, Lang } from '../types';
import { getActiveKhutbaInfo } from '../utils/storage';

interface TodayPrayerBoardProps {
  lang: Lang;
  khutba: KhutbaConfig;
  address?: string;
}

type BoardSlotKey = 'fajr' | 'shuruk' | 'dhuhr' | 'asr' | 'maghrib' | 'isha';

const BITBURG_COORDS = new Coordinates(49.9675, 6.526);

const ARABIC_NAMES: Record<BoardSlotKey, string> = {
  fajr: 'الفجر',
  shuruk: 'الشروق',
  dhuhr: 'الظهر',
  asr: 'العصر',
  maghrib: 'المغرب',
  isha: 'العشاء',
};

function getBerlinDateKey(date: Date): string {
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

function getNextBerlinDateKey(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map((n) => parseInt(n, 10));
  const next = new Date(Date.UTC(y, m - 1, d + 1, 12, 0, 0));
  return next.toISOString().slice(0, 10);
}

function getPrevBerlinDateKey(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map((n) => parseInt(n, 10));
  const prev = new Date(Date.UTC(y, m - 1, d - 1, 12, 0, 0));
  return prev.toISOString().slice(0, 10);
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

function formatBerlinClock(date: Date): string {
  try {
    return new Intl.DateTimeFormat('de-DE', {
      timeZone: 'Europe/Berlin',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(date);
  } catch {
    return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}:${String(date.getSeconds()).padStart(2, '0')}`;
  }
}

function formatGregorianDate(date: Date, lang: Lang): string {
  const locale = lang === 'ar' ? 'ar-DE' : lang === 'en' ? 'en-GB' : 'de-DE';
  try {
    return new Intl.DateTimeFormat(locale, {
      timeZone: 'Europe/Berlin',
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(date);
  } catch {
    return getBerlinDateKey(date);
  }
}

function formatHijriDate(date: Date, lang: Lang): string {
  const locale =
    lang === 'ar'
      ? 'ar-SA-u-ca-islamic-umalqura'
      : lang === 'en'
        ? 'en-GB-u-ca-islamic-umalqura'
        : 'de-DE-u-ca-islamic-umalqura';
  try {
    return new Intl.DateTimeFormat(locale, {
      timeZone: 'Europe/Berlin',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(date);
  } catch {
    return '';
  }
}

function computeDaySlots(dateKey: string): {
  slots: Record<BoardSlotKey, Date>;
  isOfficial: boolean;
} {
  const official = getOfficialTimesForDate(dateKey);
  if (official) {
    return {
      isOfficial: true,
      slots: {
        fajr: berlinLocalTimeToDate(dateKey, official[0]),
        shuruk: berlinLocalTimeToDate(dateKey, official[1]),
        dhuhr: berlinLocalTimeToDate(dateKey, official[2]),
        asr: berlinLocalTimeToDate(dateKey, official[3]),
        maghrib: berlinLocalTimeToDate(dateKey, official[4]),
        isha: berlinLocalTimeToDate(dateKey, official[5]),
      },
    };
  }

  const [y, m, d] = dateKey.split('-').map((n) => parseInt(n, 10));
  const refDate = new Date(y, m - 1, d, 12, 0, 0);
  const params = CalculationMethod.MuslimWorldLeague();
  params.madhab = Madhab.Shafi;
  const pt = new PrayerTimes(BITBURG_COORDS, refDate, params);
  return {
    isOfficial: false,
    slots: {
      fajr: pt.fajr,
      shuruk: pt.sunrise,
      dhuhr: pt.dhuhr,
      asr: pt.asr,
      maghrib: pt.maghrib,
      isha: pt.isha,
    },
  };
}

export const TodayPrayerBoard: React.FC<TodayPrayerBoardProps> = ({ lang, khutba, address }) => {
  const t = UI_TEXT[lang];
  const fullAddress = address || `${t.street}, ${t.postalCity}`;
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const todayKey = getBerlinDateKey(now);
  const activeKhutba = useMemo(() => getActiveKhutbaInfo(khutba, now), [khutba, now]);

  const dayData = useMemo(() => {
    const today = computeDaySlots(todayKey);
    const tomorrow = computeDaySlots(getNextBerlinDateKey(todayKey));
    const yesterday = computeDaySlots(getPrevBerlinDateKey(todayKey));
    const ramadanEntry = RAMADAN_2027_DAYS.find((r) => r.date === todayKey) ?? null;
    return { today, tomorrow, yesterday, ramadanEntry };
  }, [todayKey]);

  const gregorian = useMemo(() => formatGregorianDate(now, lang), [todayKey, lang]); // eslint-disable-line react-hooks/exhaustive-deps
  const hijri = useMemo(() => formatHijriDate(now, lang), [todayKey, lang]); // eslint-disable-line react-hooks/exhaustive-deps
  const clockStr = formatBerlinClock(now);

  const slotLabels: Record<BoardSlotKey, string> = {
    fajr: t.prayerNames.fajr,
    shuruk: t.tableShuruk,
    dhuhr: t.prayerNames.dhuhr,
    asr: t.prayerNames.asr,
    maghrib: t.prayerNames.maghrib,
    isha: t.prayerNames.isha,
  };

  const slotIcons: Record<BoardSlotKey, React.ComponentType<{ className?: string }>> = {
    fajr: Sunrise,
    shuruk: Sun,
    dhuhr: Sun,
    asr: Sun,
    maghrib: Sunset,
    isha: Moon,
  };

  const orderedKeys: BoardSlotKey[] = ['fajr', 'shuruk', 'dhuhr', 'asr', 'maghrib', 'isha'];
  const fardKeys: BoardSlotKey[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];

  // Determine exact upcoming prayer (skipping Shuruk for the main prayer countdown)
  const nowMs = now.getTime();
  let nextKey: BoardSlotKey = 'fajr';
  let nextAt: Date = dayData.tomorrow.slots.fajr;
  let prevAt: Date = dayData.today.slots.isha;
  let isTomorrow = true;

  for (let i = 0; i < fardKeys.length; i++) {
    const k = fardKeys[i];
    const target = dayData.today.slots[k];
    if (target.getTime() > nowMs) {
      nextKey = k;
      nextAt = target;
      prevAt = i === 0 ? dayData.yesterday.slots.isha : dayData.today.slots[fardKeys[i - 1]];
      isTomorrow = false;
      break;
    }
  }

  const diffSec = Math.max(0, Math.floor((nextAt.getTime() - nowMs) / 1000));
  const hours = Math.floor(diffSec / 3600);
  const minutes = Math.floor((diffSec % 3600) / 60);
  const seconds = diffSec % 60;

  const spanMs = Math.max(1, nextAt.getTime() - prevAt.getTime());
  const progressPct = Math.min(100, Math.max(0, ((nowMs - prevAt.getTime()) / spanMs) * 100));

  const nextTimeStr = formatBerlinHHMM(nextAt);

  return (
    <section
      id="heute"
      aria-label={t.boardTitle}
      className="relative py-8 sm:py-12 bg-[#F5F6F4] border-b border-[#E1E6E3]"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-8">
        <div
          className="relative overflow-hidden text-white shadow-xl border border-[#D8BC79]/35"
          style={{
            background:
              'radial-gradient(ellipse 90% 55% at 50% 0%, rgba(22, 92, 68, 0.72) 0%, rgba(7, 30, 22, 0.98) 65%, #051611 100%)',
            borderRadius: 'calc(var(--radius-card) + 4px)',
          }}
        >
          {/* Decorative Islamic dot-star pattern & inner gold frame */}
          <div className="subtle-pattern absolute inset-0 opacity-35 pointer-events-none" aria-hidden="true" />
          <div
            aria-hidden="true"
            className="absolute inset-2.5 sm:inset-3.5 border border-[#E3C98C]/18 pointer-events-none"
            style={{ borderRadius: 'var(--radius-card)' }}
          />

          <div className="relative z-10 p-5 sm:p-8 lg:p-9">
            {/* Top Bar: Mosque Heading + Dates + Live Clock */}
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 pb-5 border-b border-white/12">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#E3C98C]">
                  {t.boardKicker}
                </p>
                <h2 className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
                  {t.boardTitle}
                </h2>
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm text-white/80">
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="h-3.5 w-3.5 text-[#E3C98C] shrink-0" />
                    {gregorian}
                  </span>
                  {hijri && (
                    <>
                      <span className="text-white/30" aria-hidden="true">·</span>
                      <span className="text-[#E3C98C]/90">{hijri}</span>
                    </>
                  )}
                </div>
              </div>

              <div className="shrink-0 sm:text-end flex sm:flex-col items-baseline sm:items-end justify-between gap-2 bg-[#051812]/55 sm:bg-transparent border border-white/10 sm:border-0 rounded-lg px-3.5 py-2 sm:p-0">
                <span className="text-[11px] uppercase tracking-[0.16em] text-white/60 flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-[#E3C98C]" />
                  {t.boardLiveClockLabel}
                </span>
                <p
                  dir="ltr"
                  className="font-mono-nums text-2xl sm:text-4xl font-semibold tracking-tight text-white"
                >
                  {clockStr}
                </p>
              </div>
            </div>

            {/* Centerpiece Live Countdown Banner */}
            <div className="my-5 sm:my-7 rounded-xl bg-[#04140F]/65 border border-[#E3C98C]/28 p-3.5 sm:p-6">
              <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 sm:gap-5">
                <div className="min-w-0 text-center lg:text-start">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#E3C98C]">
                    {t.boardNextLabel}
                    {isTomorrow ? ` · ${t.boardTomorrowLabel}` : ''}
                  </p>
                  <div className="mt-1 flex flex-wrap items-baseline justify-center lg:justify-start gap-x-3 gap-y-0.5">
                    <span className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white">
                      {slotLabels[nextKey]}
                    </span>
                    {lang !== 'ar' && (
                      <span dir="rtl" lang="ar" className="font-quran text-2xl sm:text-3xl text-[#E3C98C]/90">
                        {ARABIC_NAMES[nextKey]}
                      </span>
                    )}
                    <span className="font-mono-nums text-xl sm:text-2xl font-medium text-white/75">
                      {nextTimeStr}
                    </span>
                  </div>
                </div>

                <div className="flex flex-col items-center lg:items-end gap-1.5 shrink-0">
                  <p className="text-[11px] uppercase tracking-[0.16em] text-white/60">
                    {t.boardTimeLeftLabel}
                  </p>
                  <div dir="ltr" className="flex items-center gap-1 sm:gap-2.5">
                    <div className="min-w-[54px] sm:min-w-[84px] rounded-lg bg-[#0B2A20] border border-[#E3C98C]/35 px-2 sm:px-3 py-2 text-center">
                      <p className="font-mono-nums text-2xl sm:text-4xl font-bold leading-none text-[#F2D99A]">
                        {String(hours).padStart(2, '0')}
                      </p>
                      <p className="mt-1 text-[10px] sm:text-[11px] uppercase tracking-wider text-white/65">
                        {t.boardHoursShort}
                      </p>
                    </div>
                    <span className="font-mono-nums text-lg sm:text-3xl font-bold text-[#E3C98C]/70">:</span>
                    <div className="min-w-[54px] sm:min-w-[84px] rounded-lg bg-[#0B2A20] border border-[#E3C98C]/35 px-2 sm:px-3 py-2 text-center">
                      <p className="font-mono-nums text-2xl sm:text-4xl font-bold leading-none text-[#F2D99A]">
                        {String(minutes).padStart(2, '0')}
                      </p>
                      <p className="mt-1 text-[10px] sm:text-[11px] uppercase tracking-wider text-white/65">
                        {t.boardMinsShort}
                      </p>
                    </div>
                    <span className="font-mono-nums text-lg sm:text-3xl font-bold text-[#E3C98C]/70">:</span>
                    <div className="min-w-[54px] sm:min-w-[84px] rounded-lg bg-[#0B2A20] border border-white/15 px-2 sm:px-3 py-2 text-center">
                      <p className="font-mono-nums text-2xl sm:text-4xl font-bold leading-none text-white">
                        {String(seconds).padStart(2, '0')}
                      </p>
                      <p className="mt-1 text-[10px] sm:text-[11px] uppercase tracking-wider text-white/65">
                        {t.boardSecsShort}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Elapsed Progress Bar toward Next Prayer */}
              <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-white/10" aria-hidden="true">
                <div
                  className="h-full rounded-full transition-[width] duration-700 ease-out"
                  style={{
                    width: `${progressPct.toFixed(1)}%`,
                    background: 'linear-gradient(90deg, #0E8A63 0%, #E3C98C 100%)',
                  }}
                />
              </div>
            </div>

            {/* All 6 Today's Prayer Times Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-3">
              {orderedKeys.map((key) => {
                const slotDate = dayData.today.slots[key];
                const timeText = formatBerlinHHMM(slotDate);
                const isNext = !isTomorrow && key === nextKey;
                const isPassed = slotDate.getTime() <= nowMs;
                const isShuruk = key === 'shuruk';
                const Icon = slotIcons[key];

                return (
                  <div
                    key={key}
                    className={`rounded-xl px-3.5 py-4 text-center flex flex-col items-center justify-between gap-1.5 border transition-colors ${
                      isNext
                        ? 'bg-[#123D2F] border-[#E3C98C] shadow-[0_0_24px_rgba(227,201,140,0.16)]'
                        : isShuruk
                          ? isPassed
                            ? 'bg-white/[0.03] border-white/10 text-white/50'
                            : 'bg-white/[0.05] border-white/12 text-white/80'
                          : isPassed
                            ? 'bg-white/[0.03] border-white/10 text-white/55'
                            : 'bg-white/[0.07] border-white/15 text-white'
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 ${
                        isNext
                          ? 'text-[#E3C98C]'
                          : isPassed
                            ? 'text-white/35'
                            : isShuruk
                              ? 'text-amber-300/80'
                              : 'text-[#9AD1BC]'
                      }`}
                    />

                    <div>
                      <p
                        className={`text-xs font-semibold uppercase tracking-[0.1em] ${
                          isNext ? 'text-[#F2D99A]' : isPassed ? 'text-white/50' : 'text-white/85'
                        }`}
                      >
                        {slotLabels[key]}
                      </p>
                      {lang !== 'ar' && (
                        <p
                          dir="rtl"
                          lang="ar"
                          className={`font-quran text-sm leading-tight ${
                            isNext ? 'text-[#E3C98C]/90' : 'text-white/40'
                          }`}
                        >
                          {ARABIC_NAMES[key]}
                        </p>
                      )}
                    </div>

                    <p
                      dir="ltr"
                      className={`font-mono-nums text-2xl sm:text-[1.65rem] font-bold tracking-tight ${
                        isNext ? 'text-white' : isPassed ? 'text-white/55' : 'text-white'
                      }`}
                    >
                      {timeText}
                    </p>

                    <span
                      className={`text-[10px] font-semibold uppercase tracking-wider h-4 ${
                        isNext ? 'text-[#E3C98C]' : 'text-transparent select-none'
                      }`}
                    >
                      {isNext ? t.boardNextChip : '.'}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Footer Strip: Friday Khutba, Ramadan Imsak, Source & Quick Links */}
            <div className="mt-5 pt-4 border-t border-white/12 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs text-white/75">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <a
                  href="#galerie"
                  className="inline-flex items-start gap-1.5 text-white hover:text-[#E3C98C] font-medium transition-colors"
                >
                  <MapPin className="h-3.5 w-3.5 text-[#E3C98C] shrink-0 mt-0.5" />
                  <span className="break-words">{fullAddress}</span>
                </a>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#E3C98C]" aria-hidden="true" />
                  <span>
                    {t.khutbaTitle}:{' '}
                    <strong className="font-mono-nums text-white">{activeKhutba.activeTime}</strong>{' '}
                    ({activeKhutba.isSummer ? t.seasonSummerShort : t.seasonWinterShort})
                  </span>
                </span>
                {dayData.ramadanEntry && (
                  <span className="inline-flex items-center gap-1.5 text-[#E3C98C]">
                    <Moon className="h-3.5 w-3.5 shrink-0" />
                    {t.boardImsakToday}:{' '}
                    <strong className="font-mono-nums">{dayData.ramadanEntry.imsak}</strong>
                  </span>
                )}
                <span className="text-white/55">
                  {dayData.today.isOfficial
                    ? t.officialTimesBadge.replace('2027', todayKey.slice(0, 4))
                    : t.boardAutoNote}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <a
                  href="#erinnerungen"
                  className="inline-flex items-center gap-1.5 text-[#E3C98C] hover:text-[#F5E4B8] font-medium transition-colors"
                >
                  <Bell className="h-3.5 w-3.5 shrink-0" />
                  {t.boardAlertsLink}
                </a>
                <a
                  href="#gebetsplan"
                  className="inline-flex items-center gap-1.5 text-white/80 hover:text-white font-medium transition-colors"
                >
                  <FileText className="h-3.5 w-3.5 shrink-0" />
                  {t.boardPlansLink}
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

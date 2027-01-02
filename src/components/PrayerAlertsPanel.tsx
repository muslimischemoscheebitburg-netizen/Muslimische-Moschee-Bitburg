import React, { useEffect, useRef, useState } from 'react';
import { Bell, BellOff, Check, Clock, MessageSquare, Music, Play, ShieldCheck, Square, Trash2, Upload, Volume2, VolumeX } from 'lucide-react';
import { UI_TEXT } from '../i18n/translations';
import { Lang } from '../types';
import { PrayerAlertSettings, PrayerKey, PreReminderMode } from '../hooks/usePrayerAlerts';
import { ADHAN_VOICES, AdhanVoiceId } from '../utils/adhanAudio';
import { NativeAlarmDiagnostics } from '../utils/nativeAdhan';

interface PrayerAlertsPanelProps {
  lang: Lang;
  settings: PrayerAlertSettings;
  permission: NotificationPermission;
  notificationsSupported: boolean;
  pushActive?: boolean;
  isOfficialTimes?: boolean;
  prayerList: Array<{ key: PrayerKey; label: string; timeText: string }>;
  nextPrayer: { key: PrayerKey; label: string; timeText: string; minsLeft: number; isTomorrow: boolean };
  isPlaying: boolean;
  playingVoiceId?: AdhanVoiceId | null;
  customFileName: string | null;
  testAlarmAt?: number | null;
  testAlarmMode?: 'native-alarm' | 'capacitor' | 'web' | null;
  testAlarmFallbackUsed?: boolean;
  alarmDiagnostics?: NativeAlarmDiagnostics;
  onToggleMaster: () => void;
  onTogglePrayer: (key: PrayerKey) => void;
  onChangeLead: (mins: 0 | 5 | 10 | 15) => void;
  onChangePreMode: (mode: PreReminderMode) => void;
  onToggleSound: () => void;
  onToggleExact: () => void;
  onSelectVoice: (voiceId: AdhanVoiceId) => void;
  onPreviewVoice: (voiceId: AdhanVoiceId) => void;
  onTestPre: () => void;
  onTestAdhan: () => void;
  onTestAlarmIn1Min?: () => void;
  onOpenAndroidSetting?: (kind: 'notifications' | 'exact' | 'battery' | 'sound') => void;
  onStopAudio: () => void;
  onUploadAudio: (file: File) => void;
  onRemoveAudio: () => void;
}

export const PrayerAlertsPanel: React.FC<PrayerAlertsPanelProps> = ({
  lang,
  settings,
  permission,
  notificationsSupported,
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
  onToggleMaster,
  onTogglePrayer,
  onChangeLead,
  onChangePreMode,
  onToggleSound,
  onToggleExact,
  onSelectVoice,
  onPreviewVoice,
  onTestPre,
  onTestAdhan,
  onTestAlarmIn1Min,
  onOpenAndroidSetting,
  onStopAudio,
  onUploadAudio,
  onRemoveAudio,
}) => {
  const t = UI_TEXT[lang];
  const fileRef = useRef<HTMLInputElement>(null);
  const [secsRemaining, setSecsRemaining] = useState(0);

  useEffect(() => {
    if (!testAlarmAt) {
      setSecsRemaining(0);
      return;
    }
    const update = () => {
      const rem = Math.max(0, Math.ceil((testAlarmAt - Date.now()) / 1000));
      setSecsRemaining(rem);
    };
    update();
    const id = window.setInterval(update, 1000);
    return () => window.clearInterval(id);
  }, [testAlarmAt]);

  const testTargetClock = testAlarmAt
    ? new Intl.DateTimeFormat('de-DE', {
        timeZone: 'Europe/Berlin',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      }).format(new Date(testAlarmAt))
    : '';

  const hoursLeft = Math.floor(nextPrayer.minsLeft / 60);
  const minsRem = nextPrayer.minsLeft % 60;
  const countdownText =
    hoursLeft > 0 ? `${hoursLeft}h ${minsRem}m` : `${minsRem}m`;

  return (
    <div
      id="erinnerungen"
      className="mt-8 sm:mt-10 card-modern p-5 sm:p-7 space-y-5 bg-[#F8FAF9]"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] accent-text">
            {settings.enabled ? <Bell className="h-4 w-4 shrink-0" /> : <BellOff className="h-4 w-4 shrink-0" />}
            <span>{t.alertKicker}</span>
            {isOfficialTimes && (
              <span className="text-[11px] font-medium normal-case tracking-normal text-[#0D5B42] border-s border-[#CFD7D3] ps-2">
                {t.officialTimesBadge}
              </span>
            )}
          </div>
          <h3 className="mt-1.5 font-display text-xl sm:text-2xl font-bold text-[#101613]">
            {t.alertTitle}
          </h3>
          <p className="mt-1 text-xs sm:text-sm text-[#525C56] max-w-2xl">
            {isOfficialTimes ? t.alertOfficialSubtitle : t.alertSubtitle}
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {isPlaying && (
            <button
              type="button"
              onClick={onStopAudio}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-red-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-800 cursor-pointer whitespace-nowrap"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              {t.alertStopBtn}
            </button>
          )}
          <button
            type="button"
            onClick={onToggleMaster}
            aria-pressed={settings.enabled}
            className={`inline-flex min-h-[44px] items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              settings.enabled
                ? 'btn-accent'
                : 'bg-white border border-[#CFD7D3] text-[#101613] hover:border-[var(--accent)]'
            }`}
            style={{ borderRadius: 'var(--radius-btn)' }}
          >
            {settings.enabled ? <Bell className="h-4 w-4 shrink-0" /> : <BellOff className="h-4 w-4 shrink-0" />}
            {settings.enabled ? t.alertOnLabel : t.alertOffLabel}
          </button>
        </div>
      </div>

      {/* Next Prayer Info Line */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#E1E6E3] text-xs sm:text-sm">
        <span className="text-[#525C56]">
          {t.alertNextLabel}:{' '}
          <strong className="text-[#101613]">{nextPrayer.label}</strong>{' '}
          <span className="font-mono-nums text-[#101613]">{nextPrayer.timeText}</span>
          {' · '}
          <span className="font-mono-nums accent-text">{countdownText}</span>
        </span>
        {notificationsSupported && permission === 'denied' ? (
          <span className="text-xs font-medium text-amber-800">{t.alertPermissionHint}</span>
        ) : settings.enabled && pushActive ? (
          <span className="text-xs font-medium accent-text">{t.alertPushActiveLabel}</span>
        ) : settings.enabled ? (
          <span className="text-xs font-medium text-[#67716B]">{t.alertPushFallbackLabel}</span>
        ) : null}
      </div>

      {/* 5 Daily Prayers Individual On/Off Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
        {prayerList.map((p) => {
          const active = settings.enabled && settings.prayers[p.key];
          const selected = settings.prayers[p.key];
          return (
            <button
              key={p.key}
              type="button"
              onClick={() => onTogglePrayer(p.key)}
              aria-pressed={selected}
              className={`min-h-[58px] p-3 text-start transition-colors border cursor-pointer flex items-center justify-between gap-2 last:col-span-2 sm:last:col-span-1 ${
                active
                  ? 'bg-white border-[var(--accent)] text-[#101613]'
                  : selected
                    ? 'bg-white border-[#D7DDD9] text-[#101613]'
                    : 'bg-[#EFF2F0] border-[#DCE2DF] text-[#78827C]'
              }`}
              style={{ borderRadius: 'var(--radius-btn)' }}
            >
              <div className="min-w-0">
                <p className="text-xs font-semibold leading-snug">{p.label}</p>
                <p className="font-mono-nums text-base font-semibold">{p.timeText}</p>
              </div>
              {selected ? (
                <Bell className={`h-4 w-4 shrink-0 ${active ? 'accent-text' : 'text-[#849089]'}`} />
              ) : (
                <BellOff className="h-4 w-4 shrink-0 text-[#9CA6A0]" />
              )}
            </button>
          );
        })}
      </div>

      {/* Reminder Timing & Sound Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-3 border-t border-[#E1E6E3]">
        <div className="lg:col-span-6 space-y-2.5">
          <p className="text-xs font-medium uppercase tracking-wider text-[#67716B]">
            {t.alertLeadLabel}
          </p>
          <div className="grid grid-cols-3 gap-1.5" role="group" aria-label={t.alertPreModeLabel}>
            {(
              [
                { id: 'voice', label: t.alertPreModeVoice, Icon: Volume2 },
                { id: 'text', label: t.alertPreModeText, Icon: MessageSquare },
                { id: 'off', label: t.alertPreModeOff, Icon: BellOff },
              ] as const
            ).map(({ id, label, Icon }) => {
              const active = settings.preReminderMode === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onChangePreMode(id)}
                  aria-pressed={active}
                  className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'accent-bg-soft border-[var(--accent)] accent-text'
                      : 'bg-white border-[#DCE2DF] text-[#525C56] hover:text-[#101613]'
                  }`}
                  style={{ borderRadius: 'var(--radius-btn)' }}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </div>
          {settings.preReminderMode !== 'off' && (
            <div className="grid grid-cols-3 gap-1.5">
              {([5, 10, 15] as const).map((mins) => (
                <button
                  key={mins}
                  type="button"
                  onClick={() => onChangeLead(mins)}
                  aria-pressed={settings.leadMinutes === mins}
                  className={`min-h-[40px] px-2.5 py-2 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    settings.leadMinutes === mins
                      ? 'bg-[#071B15] text-white'
                      : 'bg-white border border-[#DCE2DF] text-[#525C56] hover:text-[#101613]'
                  }`}
                  style={{ borderRadius: 'var(--radius-btn)' }}
                >
                  {mins} {t.alertMinBefore}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-6 space-y-2">
          <p className="text-xs font-medium uppercase tracking-wider text-[#67716B]">
            {t.alertSoundLabel}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onToggleExact}
              aria-pressed={settings.notifyAtExact}
              className={`inline-flex min-h-[40px] items-center gap-1.5 px-3 py-2 text-xs font-medium text-start leading-snug border cursor-pointer ${
                settings.notifyAtExact
                  ? 'accent-bg-soft border-[var(--accent)] accent-text'
                  : 'bg-white border-[#DCE2DF] text-[#525C56]'
              }`}
              style={{ borderRadius: 'var(--radius-btn)' }}
            >
              <Bell className="h-3.5 w-3.5 shrink-0" />
              <span>{t.alertAtExactLabel}</span>
            </button>

            <button
              type="button"
              onClick={onToggleSound}
              aria-pressed={settings.playSound}
              className={`inline-flex min-h-[40px] items-center gap-1.5 px-3 py-2 text-xs font-medium text-start leading-snug border cursor-pointer ${
                settings.playSound
                  ? 'accent-bg-soft border-[var(--accent)] accent-text'
                  : 'bg-white border-[#DCE2DF] text-[#525C56]'
              }`}
              style={{ borderRadius: 'var(--radius-btn)' }}
            >
              {settings.playSound ? (
                <Volume2 className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <VolumeX className="h-3.5 w-3.5 shrink-0" />
              )}
              <span>{settings.playSound ? t.alertSoundOn : t.alertSoundOff}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Adhan Voice Selection (Saad Al-Ghamdi + 5 additional authentic recordings) */}
      <div className="space-y-2.5 pt-3 border-t border-[#E1E6E3]">
        <p className="text-xs font-medium uppercase tracking-wider text-[#67716B]">
          {t.alertVoiceLabel}
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {ADHAN_VOICES.map((voice) => {
            const selected = !customFileName && settings.adhanVoice === voice.id;
            const voicePlaying = isPlaying && playingVoiceId === voice.id;
            return (
              <div
                key={voice.id}
                className={`flex items-center justify-between gap-2 p-2.5 border transition-colors ${
                  selected
                    ? 'bg-white border-[var(--accent)] shadow-xs'
                    : 'bg-white/80 border-[#DCE2DF] hover:border-[#B8C4BE]'
                }`}
                style={{ borderRadius: 'var(--radius-btn)' }}
              >
                <button
                  type="button"
                  onClick={() => onSelectVoice(voice.id)}
                  aria-pressed={selected}
                  className="flex flex-1 min-w-0 items-center gap-2.5 text-start cursor-pointer min-h-[40px]"
                >
                  <span
                    aria-hidden="true"
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                      selected
                        ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                        : 'bg-[#F8FAF9] border-[#C5CFC9]'
                    }`}
                  >
                    {selected && <Check className="h-3 w-3" />}
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-semibold text-[#101613] truncate">
                      {t.alertVoiceNames[voice.id]}
                    </p>
                    <p className="text-[11px] text-[#67716B] truncate">
                      {t.alertVoiceSubs[voice.id]}
                    </p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onPreviewVoice(voice.id)}
                  aria-label={`${t.alertVoicePreviewAria}: ${t.alertVoiceNames[voice.id]}`}
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                    voicePlaying
                      ? 'bg-red-700 border-red-700 text-white hover:bg-red-800'
                      : 'bg-[#F8FAF9] border-[#DCE2DF] text-[#101613] hover:border-[var(--accent)] hover:text-[var(--accent)]'
                  }`}
                >
                  {voicePlaying ? (
                    <Square className="h-3.5 w-3.5 fill-current" />
                  ) : (
                    <Play className="h-3.5 w-3.5 fill-current" />
                  )}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Test Buttons & Optional Custom Adhan MP3 */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-3 border-t border-[#E1E6E3]">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onTestPre}
            className="inline-flex min-h-[40px] items-center gap-1.5 btn-outline-modern px-3.5 py-2 text-xs font-medium cursor-pointer"
          >
            <Bell className="h-3.5 w-3.5 shrink-0" />
            {t.alertTestPreBtn}
          </button>
          <button
            type="button"
            onClick={onTestAdhan}
            className={`inline-flex min-h-[40px] items-center gap-1.5 px-3.5 py-2 text-xs font-medium cursor-pointer ${
              isPlaying
                ? 'rounded-lg bg-red-700 text-white hover:bg-red-800'
                : 'btn-outline-modern'
            }`}
          >
            {isPlaying ? (
              <>
                <Square className="h-3.5 w-3.5 fill-current shrink-0" />
                {t.alertStopBtn}
              </>
            ) : (
              <>
                <Volume2 className="h-3.5 w-3.5 shrink-0" />
                {t.alertTestAdhanBtn}
              </>
            )}
          </button>
          {onTestAlarmIn1Min && (
            <button
              type="button"
              onClick={onTestAlarmIn1Min}
              className={`inline-flex min-h-[40px] items-center gap-1.5 px-3.5 py-2 text-xs font-medium cursor-pointer ${
                secsRemaining > 0
                  ? 'accent-bg-soft border border-[var(--accent)] accent-text'
                  : 'btn-outline-modern'
              }`}
              style={secsRemaining > 0 ? { borderRadius: 'var(--radius-btn)' } : undefined}
            >
              <Clock className="h-3.5 w-3.5 shrink-0" />
              {secsRemaining > 0
                ? t.alertTestIn1MinActive.replace('{secs}', String(secsRemaining))
                : t.alertTestIn1MinBtn}
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <input
            ref={fileRef}
            type="file"
            accept="audio/*,.mp3,.m4a,.wav"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onUploadAudio(f);
              e.target.value = '';
            }}
          />
          {customFileName ? (
            <div className="inline-flex items-center gap-2 rounded-lg bg-white border border-[#DCE2DF] px-3 py-1.5 text-[#101613]">
              <Music className="h-3.5 w-3.5 accent-text shrink-0" />
              <span className="truncate max-w-[160px]">{customFileName}</span>
              <button
                type="button"
                onClick={onRemoveAudio}
                aria-label={t.admDelete}
                className="text-red-700 hover:text-red-800 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex min-h-[40px] items-center gap-1.5 text-xs font-medium accent-text hover:underline cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5 shrink-0" />
              {t.alertUploadAudioBtn}
            </button>
          )}
        </div>
      </div>

      {secsRemaining > 0 && testTargetClock && (
        <div
          className={`rounded-lg border px-3.5 py-2.5 text-xs font-medium ${
            testAlarmMode === 'web'
              ? 'bg-amber-50 border-amber-200 text-amber-900'
              : 'bg-[#EAF4EF] border-[#BFD9CD] text-[#0D5B42]'
          }`}
        >
          {(testAlarmMode === 'web' ? t.alertTestIn1MinHintWeb : t.alertTestIn1MinHint).replace(
            '{time}',
            testTargetClock
          )}
        </div>
      )}

      {alarmDiagnostics?.mode === 'native-alarm' && (
        <div className="space-y-2">
          {alarmDiagnostics.bridgeVersion >= 3 &&
            alarmDiagnostics.notificationsEnabled === true &&
            alarmDiagnostics.exactAlarmAllowed !== false &&
            alarmDiagnostics.batteryUnrestricted !== false &&
            alarmDiagnostics.alarmVolume !== 0 && (
              <div className="rounded-lg bg-[#EAF4EF] border border-[#BFD9CD] px-3.5 py-2 text-xs text-[#0D5B42] font-medium">
                {t.alertDiagReady}
              </div>
            )}

          {alarmDiagnostics.bridgeVersion < 3 && (
            <div className="rounded-lg bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900">
              {t.alertDiagAudioUpgrade}
            </div>
          )}

          {(alarmDiagnostics.notificationsEnabled === false ||
            alarmDiagnostics.exactAlarmAllowed === false ||
            alarmDiagnostics.batteryUnrestricted === false ||
            alarmDiagnostics.alarmVolume === 0) && (
            <div className="rounded-lg bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900 space-y-2">
              {alarmDiagnostics.notificationsEnabled === false && <p>{t.alertDiagNotifOff}</p>}
              {alarmDiagnostics.exactAlarmAllowed === false && <p>{t.alertDiagExactOff}</p>}
              {alarmDiagnostics.alarmVolume === 0 && <p>{t.alertDiagVolumeZero}</p>}
              {alarmDiagnostics.batteryUnrestricted === false && <p>{t.alertDiagBatteryOn}</p>}
              {onOpenAndroidSetting && (
                <div className="flex flex-wrap gap-2 pt-0.5">
                  {alarmDiagnostics.notificationsEnabled === false && (
                    <button
                      type="button"
                      onClick={() => onOpenAndroidSetting('notifications')}
                      className="rounded-lg bg-amber-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-950 cursor-pointer"
                    >
                      {t.alertDiagOpenNotifBtn}
                    </button>
                  )}
                  {alarmDiagnostics.exactAlarmAllowed === false && (
                    <button
                      type="button"
                      onClick={() => onOpenAndroidSetting('exact')}
                      className="rounded-lg bg-amber-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-950 cursor-pointer"
                    >
                      {t.alertDiagOpenExactBtn}
                    </button>
                  )}
                  {alarmDiagnostics.alarmVolume === 0 && (
                    <button
                      type="button"
                      onClick={() => onOpenAndroidSetting('sound')}
                      className="rounded-lg bg-amber-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-950 cursor-pointer"
                    >
                      {t.alertDiagOpenSoundBtn}
                    </button>
                  )}
                  {alarmDiagnostics.batteryUnrestricted === false && (
                    <button
                      type="button"
                      onClick={() => onOpenAndroidSetting('battery')}
                      className="rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 cursor-pointer"
                    >
                      {t.alertDiagOpenBatteryBtn}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {alarmDiagnostics?.mode === 'capacitor' && (
        <div className="rounded-lg bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900">
          {t.alertDiagLegacyApk}
        </div>
      )}

      {testAlarmFallbackUsed && (
        <div className="rounded-lg bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900">
          {t.alertTestIn1MinFallback}
        </div>
      )}

      <p className="text-[11px] leading-relaxed text-[#67716B]">{t.alertFootnote}</p>
    </div>
  );
};

export const AdhanPlayingBanner: React.FC<{
  lang: Lang;
  visible: boolean;
  prayerLabel: string;
  onStop: () => void;
}> = ({ lang, visible, prayerLabel, onStop }) => {
  const t = UI_TEXT[lang];
  if (!visible) return null;

  return (
    <div
      role="alert"
      className="fixed bottom-4 inset-x-3 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 z-50 flex items-center justify-between gap-4 rounded-xl bg-[#071B15] border border-[#D8BC79]/40 px-4 py-3 text-white shadow-2xl sm:min-w-[340px]"
    >
      <div className="flex items-center gap-3 min-w-0">
        <Volume2 className="h-5 w-5 text-[#D8BC79] shrink-0" />
        <div className="min-w-0">
          <p className="text-sm font-semibold truncate">{t.alertBannerTitle}</p>
          <p className="text-xs text-white/75 truncate">{prayerLabel}</p>
        </div>
      </div>
      <button
        type="button"
        onClick={onStop}
        className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 cursor-pointer whitespace-nowrap"
      >
        <Square className="h-3.5 w-3.5 fill-current" />
        {t.alertStopBtn}
      </button>
    </div>
  );
};

export const PrayerConsentModal: React.FC<{
  lang: Lang;
  open: boolean;
  onAccept: (enableAdhan: boolean) => void;
  onDecline: () => void;
}> = ({ lang, open, onAccept, onDecline }) => {
  const t = UI_TEXT[lang];
  const [wantAdhan, setWantAdhan] = useState(false);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#061812]/70 backdrop-blur-sm p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="prayer-consent-title"
    >
      <div
        className="w-full max-w-md bg-white border border-[#DCE2DF] shadow-2xl overflow-hidden"
        style={{ borderRadius: 'var(--radius-card)' }}
      >
        <div
          className="px-5 py-4 text-white flex items-center gap-3"
          style={{ backgroundColor: 'var(--dark-surface)' }}
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white/10 text-[#D8BC79]">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#D8BC79]">
              {t.alertConsentKicker}
            </p>
            <h2 id="prayer-consent-title" className="font-display text-lg font-bold leading-snug">
              {t.alertConsentTitle}
            </h2>
          </div>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-sm leading-relaxed text-[#424C46]">
            {t.alertConsentDesc}
          </p>

          {/* Optional separate Adhan choice */}
          <button
            type="button"
            onClick={() => setWantAdhan((v) => !v)}
            aria-pressed={wantAdhan}
            className={`w-full p-3.5 text-start border transition-colors cursor-pointer flex items-start justify-between gap-3 ${
              wantAdhan
                ? 'accent-bg-soft border-[var(--accent)]'
                : 'bg-[#F8FAF9] border-[#DCE2DF] hover:border-[#B8C4BE]'
            }`}
            style={{ borderRadius: 'var(--radius-btn)' }}
          >
            <div className="flex items-start gap-2.5 min-w-0">
              {wantAdhan ? (
                <Volume2 className="h-4 w-4 mt-0.5 accent-text shrink-0" />
              ) : (
                <VolumeX className="h-4 w-4 mt-0.5 text-[#67716B] shrink-0" />
              )}
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#101613]">
                  {t.alertConsentAdhanLabel}
                </p>
                <p className="mt-0.5 text-xs text-[#5E6862] leading-snug">
                  {wantAdhan ? t.alertConsentAdhanOnHint : t.alertConsentAdhanOffHint}
                </p>
              </div>
            </div>
            <span
              aria-hidden="true"
              className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border ${
                wantAdhan
                  ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                  : 'bg-white border-[#B8C4BE]'
              }`}
            >
              {wantAdhan && <Check className="h-3.5 w-3.5" />}
            </span>
          </button>

          <div className="flex flex-col gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => onAccept(wantAdhan)}
              className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 btn-accent px-5 py-2.5 text-sm font-semibold cursor-pointer"
            >
              <Bell className="h-4 w-4 shrink-0" />
              {t.alertConsentAcceptBtn}
            </button>
            <button
              type="button"
              onClick={onDecline}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 btn-outline-modern px-5 py-2.5 text-sm font-medium cursor-pointer"
            >
              <BellOff className="h-4 w-4 shrink-0" />
              {t.alertConsentDeclineBtn}
            </button>
          </div>

          <p className="text-[11px] text-center leading-relaxed text-[#67716B]">
            {t.alertConsentNote}
          </p>
        </div>
      </div>
    </div>
  );
};

import React from 'react';
import { Clock, Download, Eye, FileText, Snowflake, Sun } from 'lucide-react';
import { MONTH_NAMES, UI_TEXT } from '../i18n/translations';
import { KhutbaConfig, Lang, MonthlyPrayerPdf } from '../types';
import { downloadPdfAttachment } from '../utils/api';
import { formatFileSize, getActiveKhutbaInfo } from '../utils/storage';

interface PrayerPdfSectionProps {
  lang: Lang;
  khutba: KhutbaConfig;
  monthlyPdfs: MonthlyPrayerPdf[];
  alertsPanel?: React.ReactNode;
  onPreviewPdf: (month: MonthlyPrayerPdf) => void;
  onNotify: (msg: string) => void;
}

export const PrayerPdfSection: React.FC<PrayerPdfSectionProps> = ({
  lang,
  khutba,
  monthlyPdfs,
  alertsPanel,
  onPreviewPdf,
  onNotify,
}) => {
  const t = UI_TEXT[lang];
  const monthNames = MONTH_NAMES[lang];
  const active = getActiveKhutbaInfo(khutba);
  const uploadedCount = monthlyPdfs.filter((m) => m.pdf !== null).length;

  const handleDownload = async (m: MonthlyPrayerPdf) => {
    if (!m.pdf) return;
    const ok = await downloadPdfAttachment(m.pdf);
    if (!ok) {
      onNotify(t.toastPdfMissing);
    }
  };

  return (
    <section id="gebetsplan" className="scroll-mt-20 py-16 sm:py-24 bg-white border-b border-[#E1E6E3]">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] accent-text">
              {t.prayerKicker} {khutba.sheetsYear} · {t.prayerSheetsLabel}
            </p>
            <h2 className="mt-2 font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#101613]">
              {t.prayerTitle}
            </h2>
            <p className="mt-2 max-w-2xl text-sm sm:text-base leading-relaxed text-[#525C56]">
              {t.prayerSubtitle}
            </p>
          </div>
          <p className="text-sm font-mono-nums text-[#525C56] shrink-0">
            {uploadedCount} / 12 {t.pdfsAvailable}
          </p>
        </div>

        {/* Khutba Seasonal Card */}
        <div className="mt-10 grid grid-cols-1 gap-4 lg:grid-cols-12 items-stretch">
          <div
            className="lg:col-span-7 p-6 sm:p-8 text-white flex flex-col justify-between relative overflow-hidden"
            style={{ backgroundColor: 'var(--dark-surface)', borderRadius: 'var(--radius-card)' }}
          >
            <div className="subtle-pattern absolute inset-0 opacity-40 pointer-events-none" aria-hidden="true" />
            <div className="relative flex items-center justify-between gap-4">
              <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-[0.12em] text-[#D8BC79]">
                {active.isSummer ? (
                  <Sun className="h-4 w-4 text-amber-300" />
                ) : (
                  <Snowflake className="h-4 w-4 text-sky-200" />
                )}
                <span>
                  {t.seasonActiveLabel} · {active.isSummer ? t.seasonSummerLong : t.seasonWinterLong}
                </span>
              </div>
              <Clock className="h-5 w-5 text-white/60 shrink-0" />
            </div>

            <div className="relative mt-6 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
              <div>
                <p className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
                  {t.khutbaTitle}
                </p>
                <p className="mt-1.5 text-sm text-white/75 max-w-md">{t.khutbaNote}</p>
              </div>
              <div className="shrink-0">
                <p className="font-mono-nums text-4xl sm:text-5xl font-semibold tracking-tight text-white">
                  {active.activeTime}
                </p>
                <p className="text-xs text-white/70 mt-0.5 text-start sm:text-end">
                  {t.hourSuffix ? `${t.hourSuffix} · ` : ''}
                  {t.khutbaStartLabel}
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-4">
            <div
              className={`card-modern p-5 flex items-center justify-between gap-4 ${
                !active.isSummer ? 'ring-2 ring-[var(--accent)] border-transparent' : ''
              }`}
            >
              <div>
                <p className="flex items-center gap-2 text-sm font-semibold text-[#101613]">
                  <Snowflake className="h-4 w-4 text-sky-700" />
                  {t.seasonWinterLong}
                </p>
                <p className="mt-0.5 text-xs text-[#5E6862]">
                  {!active.isSummer ? t.seasonWinterDesc : t.seasonWinterDescInactive}
                </p>
              </div>
              <span className="font-mono-nums text-2xl font-semibold text-[#101613]">
                {khutba.winterTime}
              </span>
            </div>

            <div
              className={`card-modern p-5 flex items-center justify-between gap-4 ${
                active.isSummer ? 'ring-2 ring-[var(--accent)] border-transparent' : ''
              }`}
            >
              <div>
                <p className="flex items-center gap-2 text-sm font-semibold text-[#101613]">
                  <Sun className="h-4 w-4 text-amber-600" />
                  {t.seasonSummerLong}
                </p>
                <p className="mt-0.5 text-xs text-[#5E6862]">
                  {active.isSummer ? t.seasonSummerDesc : t.seasonSummerDescInactive}
                </p>
              </div>
              <span className="font-mono-nums text-2xl font-semibold text-[#101613]">
                {khutba.summerTime}
              </span>
            </div>
          </div>
        </div>

        {alertsPanel}

        {/* 12 Monthly PDF Cards */}
        <div className="mt-8 sm:mt-10 grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
          {monthlyPdfs.map((m) => {
            const hasPdf = m.pdf !== null;
            const monthLabel = monthNames[m.monthIndex];
            return (
              <div
                key={m.monthIndex}
                className={`card-modern p-3.5 sm:p-5 flex flex-col justify-between transition-colors ${
                  hasPdf ? 'hover:border-[var(--accent)]' : 'bg-[#F9FAF9]'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-nums text-[11px] sm:text-xs text-[#67716B]">
                      {String(m.monthIndex + 1).padStart(2, '0')} / {m.year}
                    </span>
                    <FileText className={`h-4 w-4 shrink-0 ${hasPdf ? 'accent-text' : 'text-[#B4BEB8]'}`} />
                  </div>
                  <h3 className="mt-1.5 sm:mt-2 font-display text-base sm:text-xl font-semibold text-[#101613] truncate">
                    {monthLabel}
                  </h3>
                  {hasPdf ? (
                    <p className="mt-1 truncate text-[11px] sm:text-xs text-[#525C56]">
                      {m.pdf!.fileName} · {formatFileSize(m.pdf!.sizeBytes)}
                    </p>
                  ) : (
                    <p className="mt-1 text-[11px] sm:text-xs text-[#79837D] leading-snug">{t.pdfComingSoon}</p>
                  )}
                </div>

                <div className="mt-4 sm:mt-5 pt-2.5 sm:pt-3 border-t border-[#ECEFED]">
                  {hasPdf ? (
                    <div className="flex items-center gap-1.5 sm:gap-2">
                      <button
                        type="button"
                        onClick={() => onPreviewPdf(m)}
                        className="flex-1 inline-flex min-h-[38px] items-center justify-center gap-1.5 btn-outline-modern px-2 sm:px-3 py-2 text-xs font-medium cursor-pointer"
                      >
                        <Eye className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{t.viewBtn}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownload(m)}
                        aria-label={`${monthLabel} ${t.downloadBtn}`}
                        className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center btn-accent px-2.5 sm:px-3 py-2 text-xs font-medium cursor-pointer shrink-0"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <span className="block text-[11px] sm:text-xs text-[#8A948E]">{t.notUploadedYet}</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};

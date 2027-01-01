import React, { useEffect, useState } from 'react';
import {
  Calendar,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  Eye,
  FileText,
  Moon,
  Snowflake,
  Sun,
  Table2,
  X,
} from 'lucide-react';
import {
  OFFICIAL_ANNUAL_PDF_URL,
  OFFICIAL_RAMADAN_PDF_URL,
  OFFICIAL_TIMETABLE_YEAR,
  RAMADAN_2027_DAYS,
  RAMADAN_2027_INFO,
  getOfficialMonthDays,
} from '../data/prayerTimes2027';
import { MONTH_NAMES, UI_TEXT } from '../i18n/translations';
import { KhutbaConfig, Lang, MonthlyPrayerPdf, PdfAttachment } from '../types';
import { downloadPdfAttachment } from '../utils/api';
import { formatFileSize, getActiveKhutbaInfo } from '../utils/storage';
import { PdfCanvasViewer } from './PdfCanvasViewer';

interface PrayerPdfSectionProps {
  lang: Lang;
  khutba: KhutbaConfig;
  monthlyPdfs: MonthlyPrayerPdf[];
  alertsPanel?: React.ReactNode;
  onPreviewPdf: (month: MonthlyPrayerPdf) => void;
  onPreviewAttachment?: (pdf: PdfAttachment, title: string) => void;
  onNotify: (msg: string) => void;
}

const ANNUAL_PDF_ATTACHMENT: PdfAttachment = {
  id: 'official-annual-2027',
  fileName: `Gebetszeiten_${OFFICIAL_TIMETABLE_YEAR}_Bitburg.pdf`,
  sizeBytes: 1031168,
  uploadedAt: '2027-01-01T00:00:00.000Z',
  url: OFFICIAL_ANNUAL_PDF_URL,
};

const RAMADAN_PDF_ATTACHMENT: PdfAttachment = {
  id: 'official-ramadan-2027',
  fileName: 'Ramadan_2027_Bitburg.pdf',
  sizeBytes: 506880,
  uploadedAt: '2027-01-01T00:00:00.000Z',
  url: OFFICIAL_RAMADAN_PDF_URL,
};

function getBerlinTodayKey(): string {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Berlin',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === 'year')?.value ?? '';
    const m = parts.find((p) => p.type === 'month')?.value ?? '';
    const d = parts.find((p) => p.type === 'day')?.value ?? '';
    return `${y}-${m}-${d}`;
  } catch {
    return '';
  }
}

export const PrayerPdfSection: React.FC<PrayerPdfSectionProps> = ({
  lang,
  khutba,
  monthlyPdfs,
  alertsPanel,
  onPreviewPdf,
  onPreviewAttachment,
  onNotify,
}) => {
  const t = UI_TEXT[lang];
  const monthNames = MONTH_NAMES[lang];
  const active = getActiveKhutbaInfo(khutba);
  const uploadedCount = monthlyPdfs.filter((m) => m.pdf !== null).length;

  const [ramadanOpen, setRamadanOpen] = useState(false);
  const [ramadanPreviewOpen, setRamadanPreviewOpen] = useState(false);
  const [annualPreviewOpen, setAnnualPreviewOpen] = useState(false);
  const [inlinePreviewPage, setInlinePreviewPage] = useState<number>(() => {
    const m = new Date().getMonth() + 1;
    return Math.min(Math.max(1, m), 12);
  });
  const [tableMonth, setTableMonth] = useState<MonthlyPrayerPdf | null>(null);
  const todayKey = getBerlinTodayKey();

  useEffect(() => {
    if (!tableMonth) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setTableMonth(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tableMonth]);

  const handleDownloadAttachment = async (pdf: PdfAttachment) => {
    const ok = await downloadPdfAttachment(pdf);
    onNotify(ok ? t.toastPdfDownloaded : t.toastPdfMissing);
  };

  const handlePreviewDirect = (pdf: PdfAttachment, title: string) => {
    if (onPreviewAttachment) {
      onPreviewAttachment(pdf, title);
    } else if (pdf.url) {
      window.open(pdf.url, '_blank', 'noopener,noreferrer');
    }
  };

  const modalRows = tableMonth
    ? getOfficialMonthDays(tableMonth.year, tableMonth.monthIndex)
    : [];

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
              <div className="min-w-0">
                <p className="flex items-center gap-2 text-sm font-semibold text-[#101613]">
                  <Snowflake className="h-4 w-4 text-sky-700 shrink-0" />
                  {t.seasonWinterLong}
                </p>
                <p className="mt-0.5 text-xs text-[#5E6862]">
                  {!active.isSummer ? t.seasonWinterDesc : t.seasonWinterDescInactive}
                </p>
              </div>
              <span className="font-mono-nums text-2xl font-semibold text-[#101613] shrink-0">
                {khutba.winterTime}
              </span>
            </div>

            <div
              className={`card-modern p-5 flex items-center justify-between gap-4 ${
                active.isSummer ? 'ring-2 ring-[var(--accent)] border-transparent' : ''
              }`}
            >
              <div className="min-w-0">
                <p className="flex items-center gap-2 text-sm font-semibold text-[#101613]">
                  <Sun className="h-4 w-4 text-amber-600 shrink-0" />
                  {t.seasonSummerLong}
                </p>
                <p className="mt-0.5 text-xs text-[#5E6862]">
                  {active.isSummer ? t.seasonSummerDesc : t.seasonSummerDescInactive}
                </p>
              </div>
              <span className="font-mono-nums text-2xl font-semibold text-[#101613] shrink-0">
                {khutba.summerTime}
              </span>
            </div>
          </div>
        </div>

        {/* Full-Year 2027 PDF Download Bar + On-Demand Inline Preview */}
        <div className="mt-6 card-modern overflow-hidden bg-[#F8FAF9]">
          <div className={`p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 ${annualPreviewOpen ? 'border-b border-[#E1E6E3]' : ''}`}>
            <div className="flex items-start gap-3.5 min-w-0">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg accent-bg-soft accent-text">
                <FileText className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h3 className="font-display text-base sm:text-lg font-bold text-[#101613]">
                  {t.inlinePreviewTitle}
                </h3>
                <p className="mt-0.5 text-xs sm:text-sm text-[#525C56]">
                  {t.inlinePreviewHint}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setAnnualPreviewOpen((v) => !v)}
                aria-expanded={annualPreviewOpen}
                className="flex-1 sm:flex-initial inline-flex min-h-[42px] items-center justify-center gap-1.5 btn-outline-modern px-4 py-2 text-xs sm:text-sm font-semibold cursor-pointer"
              >
                <Eye className="h-4 w-4 shrink-0" />
                <span>{annualPreviewOpen ? t.ramadanHidePreview : t.ramadanPreviewPdf}</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  handlePreviewDirect(
                    {
                      ...ANNUAL_PDF_ATTACHMENT,
                      url: `${OFFICIAL_ANNUAL_PDF_URL}#page=${inlinePreviewPage}`,
                    },
                    `${monthNames[Math.max(0, Math.min(11, inlinePreviewPage - 1))]} ${OFFICIAL_TIMETABLE_YEAR}`
                  )
                }
                className="flex-1 sm:flex-initial inline-flex min-h-[42px] items-center justify-center gap-1.5 btn-outline-modern px-4 py-2 text-xs sm:text-sm font-medium cursor-pointer"
              >
                <Eye className="h-4 w-4 shrink-0" />
                <span>{t.pdfFullscreen}</span>
              </button>
              <button
                type="button"
                onClick={() => handleDownloadAttachment(ANNUAL_PDF_ATTACHMENT)}
                className="w-full sm:w-auto inline-flex min-h-[42px] items-center justify-center gap-1.5 btn-accent px-4 py-2 text-xs sm:text-sm font-semibold cursor-pointer"
              >
                <Download className="h-4 w-4 shrink-0" />
                <span>{t.downloadBtn}</span>
              </button>
            </div>
          </div>

          {annualPreviewOpen && (
            <PdfCanvasViewer
              lang={lang}
              url={
                monthlyPdfs[Math.max(0, Math.min(11, inlinePreviewPage - 1))]?.pdf?.url?.startsWith('/api/files/')
                  ? monthlyPdfs[Math.max(0, Math.min(11, inlinePreviewPage - 1))]!.pdf!.url!
                  : OFFICIAL_ANNUAL_PDF_URL
              }
              page={
                monthlyPdfs[Math.max(0, Math.min(11, inlinePreviewPage - 1))]?.pdf?.url?.startsWith('/api/files/')
                  ? undefined
                  : inlinePreviewPage
              }
              onPageChange={(p) => {
                const activePdf = monthlyPdfs[Math.max(0, Math.min(11, inlinePreviewPage - 1))]?.pdf;
                if (!activePdf?.url?.startsWith('/api/files/')) {
                  setInlinePreviewPage(Math.min(Math.max(1, p), 12));
                }
              }}
              title={`${monthNames[Math.max(0, Math.min(11, inlinePreviewPage - 1))]} ${OFFICIAL_TIMETABLE_YEAR}`}
              compact
              maxWidth={780}
              onOpenFullscreen={() => {
                const activeMonth = monthlyPdfs[Math.max(0, Math.min(11, inlinePreviewPage - 1))];
                const targetPdf = activeMonth?.pdf?.url?.startsWith('/api/files/')
                  ? activeMonth.pdf
                  : {
                      ...ANNUAL_PDF_ATTACHMENT,
                      url: `${OFFICIAL_ANNUAL_PDF_URL}#page=${inlinePreviewPage}`,
                    };
                handlePreviewDirect(
                  targetPdf,
                  `${monthNames[Math.max(0, Math.min(11, inlinePreviewPage - 1))]} ${OFFICIAL_TIMETABLE_YEAR}`
                );
              }}
            />
          )}
        </div>

        {/* Featured Ramadan 2027 Special Card */}
        <div
          className="mt-6 overflow-hidden border border-[#C7AC6A]/45 text-white relative"
          style={{
            background: 'linear-gradient(135deg, #071E17 0%, #0C2E23 62%, #133C2E 100%)',
            borderRadius: 'var(--radius-card)',
          }}
        >
          <div className="subtle-pattern absolute inset-0 opacity-25 pointer-events-none" aria-hidden="true" />
          <div className="relative p-5 sm:p-7">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
              <div className="min-w-0">
                <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-[#E3C98C]">
                  <Moon className="h-4 w-4 shrink-0" />
                  <span>{t.ramadanKicker}</span>
                </p>
                <h3 className="mt-2 font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
                  {t.ramadanTitle}
                </h3>
                <p className="mt-1.5 text-sm text-white/80 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <Calendar className="h-4 w-4 text-[#D8BC79] shrink-0" />
                  <span>{t.ramadanPeriod}</span>
                  <span className="text-white/40">·</span>
                  <span className="text-[#E3C98C]">{t.ramadanDaysCount}</span>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handlePreviewDirect(RAMADAN_PDF_ATTACHMENT, t.ramadanTitle)}
                  className="flex-1 sm:flex-initial inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg border border-white/30 bg-white/10 px-4 py-2 text-xs sm:text-sm font-medium text-white hover:bg-white/20 cursor-pointer"
                >
                  <Eye className="h-4 w-4 shrink-0" />
                  <span>{t.ramadanViewPdf}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadAttachment(RAMADAN_PDF_ATTACHMENT)}
                  className="flex-1 sm:flex-initial inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg bg-[#E3C98C] px-4 py-2 text-xs sm:text-sm font-semibold text-[#071B15] hover:bg-[#F0DCA9] cursor-pointer"
                >
                  <Download className="h-4 w-4 shrink-0" />
                  <span>{t.ramadanDownloadPdf}</span>
                </button>
              </div>
            </div>

            {/* Key Ramadan Facts: Zakat al-Fitr & Eid Prayer */}
            <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-3 pt-5 border-t border-white/15">
              <div className="rounded-lg bg-white/8 border border-white/10 px-4 py-3">
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#E3C98C]">
                  {t.ramadanZakatLabel}
                </p>
                <p className="mt-1 font-display text-lg sm:text-xl font-bold text-white font-mono-nums">
                  {t.ramadanZakatValue}
                </p>
              </div>
              <div className="rounded-lg bg-white/8 border border-white/10 px-4 py-3">
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#E3C98C]">
                  {t.ramadanEidLabel}
                </p>
                <p className="mt-1 text-sm sm:text-base font-semibold text-white">
                  {RAMADAN_2027_INFO.eidDatesText[lang]}
                </p>
              </div>
            </div>

            {/* Expand/Collapse 31-day Ramadan Table & Live PDF Preview */}
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRamadanPreviewOpen((v) => !v)}
                  aria-expanded={ramadanPreviewOpen}
                  className="flex-1 sm:flex-initial inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg border border-white/35 bg-white/10 px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-white/20 cursor-pointer"
                >
                  <Eye className="h-4 w-4 shrink-0" />
                  <span>{ramadanPreviewOpen ? t.ramadanHidePreview : t.ramadanPreviewPdf}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setRamadanOpen((v) => !v)}
                  aria-expanded={ramadanOpen}
                  className="flex-1 sm:flex-initial inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg border border-[#E3C98C]/50 bg-[#0A241B] px-4 py-2 text-xs sm:text-sm font-semibold text-[#F5E4B8] hover:bg-[#103427] cursor-pointer"
                >
                  <Table2 className="h-4 w-4 shrink-0" />
                  <span>{ramadanOpen ? t.ramadanHideTable : t.ramadanShowTable}</span>
                  {ramadanOpen ? <ChevronUp className="h-4 w-4 shrink-0" /> : <ChevronDown className="h-4 w-4 shrink-0" />}
                </button>
              </div>
              <p className="text-[11px] text-white/65">{t.ramadanNote}</p>
            </div>

            {ramadanPreviewOpen && (
              <div className="mt-4 overflow-hidden rounded-xl border border-white/20 bg-white text-[#101613]">
                <PdfCanvasViewer
                  lang={lang}
                  url={OFFICIAL_RAMADAN_PDF_URL}
                  title={t.ramadanTitle}
                  compact
                  maxWidth={780}
                  onOpenFullscreen={() => handlePreviewDirect(RAMADAN_PDF_ATTACHMENT, t.ramadanTitle)}
                />
              </div>
            )}

            {ramadanOpen && (
              <div className="mt-4 overflow-hidden rounded-xl border border-white/15 bg-white text-[#101613]">
                <div className="overflow-x-auto max-h-[520px]">
                  <table className="w-full min-w-[640px] text-xs sm:text-sm text-start border-collapse">
                    <thead className="sticky top-0 z-10 bg-[#071B15] text-white text-[11px] uppercase tracking-wider">
                      <tr>
                        <th className="py-2.5 px-3 text-start font-semibold">{t.tableDay}</th>
                        <th className="py-2.5 px-2 text-center font-semibold">{t.tableHijri}</th>
                        <th className="py-2.5 px-2 text-center font-semibold text-[#E3C98C]">{t.tableImsak}</th>
                        <th className="py-2.5 px-2 text-center font-semibold">{t.tableFajr}</th>
                        <th className="py-2.5 px-2 text-center font-semibold">{t.tableShuruk}</th>
                        <th className="py-2.5 px-2 text-center font-semibold">{t.tableDhuhr}</th>
                        <th className="py-2.5 px-2 text-center font-semibold">{t.tableAsr}</th>
                        <th className="py-2.5 px-2 text-center font-semibold text-[#E3C98C]">{t.tableMaghrib}</th>
                        <th className="py-2.5 px-2 text-center font-semibold">{t.tableIsha}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E7ECE9] font-mono-nums">
                      {RAMADAN_2027_DAYS.map((row) => {
                        const isToday = row.date === todayKey;
                        const isFriday = row.weekday === 'Fr';
                        return (
                          <tr
                            key={row.date}
                            className={
                              isToday
                                ? 'bg-[#E6F4EE] font-semibold text-[#073626]'
                                : isFriday
                                  ? 'bg-[#FBF8F0]'
                                  : 'bg-white hover:bg-[#F5F8F6]'
                            }
                          >
                            <td className="py-2 px-3 whitespace-nowrap text-start">
                              <span className="font-semibold text-[#101613]">{row.dayLabel}</span>{' '}
                              <span className="text-[#67716B] font-sans text-xs">{row.weekday}</span>
                              {isToday && (
                                <span className="ms-1.5 text-[10px] font-sans font-semibold uppercase tracking-wide text-[#0D5B42]">
                                  {t.tableTodayTag}
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-2 text-center text-[#525C56]">
                              {row.hijri}
                              {row.hijriAlt ? `/${row.hijriAlt}` : ''}
                            </td>
                            <td className="py-2 px-2 text-center font-semibold text-[#7A5B14] bg-[#FBF6E8]/70">
                              {row.imsak}
                            </td>
                            <td className="py-2 px-2 text-center">{row.fajr}</td>
                            <td className="py-2 px-2 text-center text-[#67716B]">{row.shuruk}</td>
                            <td className="py-2 px-2 text-center">{row.dhuhr}</td>
                            <td className="py-2 px-2 text-center">{row.asr}</td>
                            <td className="py-2 px-2 text-center font-semibold text-[#0D5B42] bg-[#EDF7F3]/70">
                              {row.maghrib}
                            </td>
                            <td className="py-2 px-2 text-center">{row.isha}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>

        {alertsPanel}

        {/* 12 Monthly PDF Cards */}
        <div className="mt-8 sm:mt-10 grid grid-cols-1 min-[420px]:grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
          {monthlyPdfs.map((m) => {
            const hasPdf = m.pdf !== null;
            const monthLabel = monthNames[m.monthIndex];
            const hasTableData = getOfficialMonthDays(m.year, m.monthIndex).length > 0;
            return (
              <div
                key={m.monthIndex}
                className={`card-modern p-4 sm:p-5 flex flex-col justify-between transition-colors ${
                  hasPdf ? 'hover:border-[var(--accent)]' : 'bg-[#F9FAF9]'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-nums text-xs text-[#67716B]">
                      {String(m.monthIndex + 1).padStart(2, '0')} / {m.year}
                    </span>
                    <FileText className={`h-4 w-4 shrink-0 ${hasPdf ? 'accent-text' : 'text-[#B4BEB8]'}`} />
                  </div>
                  <h3 className="mt-1.5 sm:mt-2 font-display text-lg sm:text-xl font-semibold text-[#101613] leading-snug">
                    {monthLabel}
                  </h3>
                  {hasPdf ? (
                    <p className="mt-1 text-xs text-[#525C56]">
                      PDF · {formatFileSize(m.pdf!.sizeBytes)}
                    </p>
                  ) : (
                    <p className="mt-1 text-xs text-[#79837D] leading-snug">{t.pdfComingSoon}</p>
                  )}
                </div>

                <div className="mt-4 sm:mt-5 pt-3 border-t border-[#ECEFED] space-y-2">
                  {hasTableData && (
                    <button
                      type="button"
                      onClick={() => setTableMonth(m)}
                      className="w-full inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-[#EDF4F0] text-[#0D5B42] hover:bg-[#DDECE4] px-3 py-2 text-xs font-semibold cursor-pointer"
                    >
                      <Table2 className="h-3.5 w-3.5 shrink-0" />
                      <span>{t.tableViewBtn}</span>
                    </button>
                  )}

                  {hasPdf ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onPreviewPdf(m)}
                        className="flex-1 inline-flex min-h-[40px] items-center justify-center gap-1.5 btn-outline-modern px-3 py-2 text-xs font-medium cursor-pointer"
                      >
                        <Eye className="h-3.5 w-3.5 shrink-0" />
                        <span>{t.viewBtn}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => m.pdf && handleDownloadAttachment(m.pdf)}
                        aria-label={`${monthLabel} ${t.downloadBtn}`}
                        className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center btn-accent px-3 py-2 text-xs font-medium cursor-pointer shrink-0"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <span className="block text-xs text-[#8A948E]">{t.notUploadedYet}</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Mobile-friendly Monthly Prayer Table Modal */}
      {tableMonth && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#061812]/75 backdrop-blur-sm p-2 sm:p-5"
          role="dialog"
          aria-modal="true"
          aria-labelledby="month-table-modal-title"
          onClick={() => setTableMonth(null)}
        >
          <div
            className="w-full max-w-3xl max-h-[90vh] bg-white flex flex-col overflow-hidden shadow-2xl border border-[#DCE2DF]"
            style={{ borderRadius: 'var(--radius-card)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="px-4 sm:px-6 py-4 text-white flex items-center justify-between gap-3 shrink-0"
              style={{ backgroundColor: 'var(--dark-surface)' }}
            >
              <div className="min-w-0">
                <p className="text-[11px] uppercase tracking-[0.14em] text-[#E3C98C]">
                  {t.officialTimesBadge}
                </p>
                <h3 id="month-table-modal-title" className="font-display text-lg sm:text-2xl font-bold leading-snug break-words">
                  {monthNames[tableMonth.monthIndex]} {tableMonth.year}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setTableMonth(null)}
                aria-label={t.closeLabel}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white/10 text-white hover:bg-white/20 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-auto">
              <table className="w-full min-w-[500px] text-xs sm:text-sm text-start border-collapse">
                <thead className="sticky top-0 z-10 bg-[#EFF4F1] text-[#101613] text-[11px] uppercase tracking-wider border-b border-[#DCE2DF]">
                  <tr>
                    <th className="py-2.5 px-3 text-start font-semibold">{t.tableDay}</th>
                    <th className="py-2.5 px-2 text-center font-semibold">{t.tableFajr}</th>
                    <th className="py-2.5 px-2 text-center font-semibold">{t.tableShuruk}</th>
                    <th className="py-2.5 px-2 text-center font-semibold">{t.tableDhuhr}</th>
                    <th className="py-2.5 px-2 text-center font-semibold">{t.tableAsr}</th>
                    <th className="py-2.5 px-2 text-center font-semibold">{t.tableMaghrib}</th>
                    <th className="py-2.5 px-2 text-center font-semibold">{t.tableIsha}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECEFED] font-mono-nums">
                  {modalRows.map((r) => {
                    const isToday = r.date === todayKey;
                    const dayNum = String(r.day).padStart(2, '0');
                    const monthNum = String(tableMonth.monthIndex + 1).padStart(2, '0');
                    return (
                      <tr
                        key={r.date}
                        className={
                          isToday
                            ? 'bg-[#E6F4EE] font-semibold text-[#073626]'
                            : 'hover:bg-[#F7FAF8]'
                        }
                      >
                        <td className="py-2 px-3 whitespace-nowrap text-start font-semibold">
                          {dayNum}.{monthNum}.
                          {isToday && (
                            <span className="ms-1.5 text-[10px] font-sans font-semibold uppercase tracking-wide text-[#0D5B42]">
                              {t.tableTodayTag}
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-2 text-center">{r.times[0]}</td>
                        <td className="py-2 px-2 text-center text-[#67716B]">{r.times[1]}</td>
                        <td className="py-2 px-2 text-center">{r.times[2]}</td>
                        <td className="py-2 px-2 text-center">{r.times[3]}</td>
                        <td className="py-2 px-2 text-center font-semibold text-[#0D5B42]">{r.times[4]}</td>
                        <td className="py-2 px-2 text-center">{r.times[5]}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="px-4 sm:px-6 py-3.5 bg-[#F8FAF9] border-t border-[#E1E6E3] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 shrink-0">
              <p className="text-[11px] text-[#5E6862]">{t.tableModalNote}</p>
              {tableMonth.pdf && (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      const m = tableMonth;
                      setTableMonth(null);
                      onPreviewPdf(m);
                    }}
                    className="inline-flex min-h-[38px] items-center justify-center gap-1.5 btn-outline-modern px-3.5 py-1.5 text-xs font-medium cursor-pointer"
                  >
                    <Eye className="h-3.5 w-3.5 shrink-0" />
                    {t.viewPdfBtn}
                  </button>
                  <button
                    type="button"
                    onClick={() => tableMonth.pdf && handleDownloadAttachment(tableMonth.pdf)}
                    className="inline-flex min-h-[38px] items-center justify-center gap-1.5 btn-accent px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5 shrink-0" />
                    {t.downloadBtn}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};

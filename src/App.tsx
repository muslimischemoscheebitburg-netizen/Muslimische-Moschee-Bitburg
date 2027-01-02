import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, LayoutDashboard, MapPin, WifiOff, X } from 'lucide-react';
import { DocumentsAndSchoolSection } from './components/DocumentsAndSchoolSection';
import {
  ModernContactSection,
  ModernDonationModal,
  ModernEventsSection,
  ModernFooter,
  ModernLegalModal,
  QiblaAndGallerySection,
} from './components/ModernEventsAndContact';
import { ModernHeader } from './components/ModernHeader';

const AdminDashboard = lazy(() =>
  import('./components/AdminDashboard').then((m) => ({ default: m.AdminDashboard }))
);
const PdfPreviewModal = lazy(() =>
  import('./components/PdfPreviewModal').then((m) => ({ default: m.PdfPreviewModal }))
);
import {
  AdhanPlayingBanner,
  PrayerAlertsPanel,
  PrayerConsentModal,
} from './components/PrayerAlertsPanel';
import { PrayerPdfSection } from './components/PrayerPdfSection';
import { QuranVersesBand } from './components/QuranVersesBand';
import { ResilientImage } from './components/ResilientImage';
import { SearchOverlay } from './components/SearchAndAdminAuth';
import { TodayPrayerBoard } from './components/TodayPrayerBoard';
import {
  ACCENT_PRESETS,
  createInitialSiteData,
  upgradeLegacyMedia,
  upgradeLegacyMonthlyPdfs,
} from './data/defaults';
import { usePrayerAlerts } from './hooks/usePrayerAlerts';
import { MONTH_NAMES, UI_TEXT } from './i18n/translations';
import {
  AdminAuthHashes,
  ContactInquiry,
  EventRsvp,
  Lang,
  LegalTab,
  MonthlyPrayerPdf,
  MosqueDocument,
  MosqueSiteData,
  PdfAttachment,
} from './types';
import { FESTIVAL_THEMES, normalizeFestivalMode } from './utils/festivalTheme';
import {
  apiAdminDeleteInquiry,
  apiAdminLoadData,
  apiAdminSaveSite,
  apiAdminToggleInquiry,
  apiAuthLogout,
  apiCancelRsvp,
  apiGetAdminSessionStatus,
  apiLoadPublicSite,
  apiSubmitInquiry,
  apiSubmitRsvp,
  AuthMode,
  checkCloudflareStatus,
  setAdminToken,
} from './utils/api';
import {
  getActiveKhutbaInfo,
  loadAuthHashes,
  loadLang,
  loadSiteData,
  saveLang,
  saveSiteData,
} from './utils/storage';

function darkenHex(hex: string, pct = 0.16): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const r = Math.max(0, Math.floor(parseInt(clean.slice(0, 2), 16) * (1 - pct)));
  const g = Math.max(0, Math.floor(parseInt(clean.slice(2, 4), 16) * (1 - pct)));
  const b = Math.max(0, Math.floor(parseInt(clean.slice(4, 6), 16) * (1 - pct)));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

const ADMIN_SIGNED_IN_KEY = 'bitburger_moschee_admin_signed_in_v1';
const ADMIN_VIEW_KEY = 'bitburger_moschee_admin_view_v1';

function readPersistedAdminSignedIn(): boolean {
  try {
    return window.localStorage.getItem(ADMIN_SIGNED_IN_KEY) === '1';
  } catch {
    return false;
  }
}

function readPersistedAdminView(): boolean {
  try {
    const saved = window.localStorage.getItem(ADMIN_VIEW_KEY);
    return saved !== 'site';
  } catch {
    return true;
  }
}

function writePersistedAdminState(signedIn: boolean, viewOpen: boolean): void {
  try {
    if (signedIn) {
      window.localStorage.setItem(ADMIN_SIGNED_IN_KEY, '1');
      window.localStorage.setItem(ADMIN_VIEW_KEY, viewOpen ? 'dashboard' : 'site');
    } else {
      window.localStorage.removeItem(ADMIN_SIGNED_IN_KEY);
      window.localStorage.removeItem(ADMIN_VIEW_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function App() {
  const [lang, setLangState] = useState<Lang>(() => loadLang());
  const [siteData, setSiteData] = useState<MosqueSiteData>(() =>
    loadSiteData(createInitialSiteData())
  );
  const [authHashes] = useState<AdminAuthHashes>(() => loadAuthHashes());

  const [cloudOnline, setCloudOnline] = useState(false);
  const [hasDb, setHasDb] = useState(false);
  const [hasR2, setHasR2] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode>('setup');
  const [adminName, setAdminName] = useState<string>('');
  const saveTimerRef = useRef<number | null>(null);

  const [searchOpen, setSearchOpen] = useState(false);
  const [adminSessionActive, setAdminSessionActive] = useState<boolean>(() =>
    readPersistedAdminSignedIn()
  );
  const [adminViewOpen, setAdminViewOpen] = useState<boolean>(() =>
    readPersistedAdminSignedIn() && readPersistedAdminView()
  );
  const [activeDoc, setActiveDoc] = useState<MosqueDocument | null>(null);
  const [pdfPreview, setPdfPreview] = useState<{ pdf: PdfAttachment; title: string } | null>(null);
  const [contactSubject, setContactSubject] = useState('');
  const [donateOpen, setDonateOpen] = useState(false);
  const [legalTab, setLegalTab] = useState<LegalTab | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const t = UI_TEXT[lang];

  const setLang = (next: Lang) => {
    setLangState(next);
    saveLang(next);
  };

  const notify = useCallback((msg: string) => setToast(msg), []);
  const prayerAlerts = usePrayerAlerts(lang, notify);

  // Detect Cloudflare backend (Pages Functions / optional D1 & R2) & keep admin signed in persistently
  useEffect(() => {
    let active = true;
    checkCloudflareStatus().then(async (status) => {
      if (!active) return;
      if (!status.online) {
        // Offline or local-only mode: NEVER log the admin out — restore remembered UI state.
        if (readPersistedAdminSignedIn()) {
          setAdminSessionActive(true);
          setAdminViewOpen(readPersistedAdminView());
        }
        return;
      }
      setCloudOnline(true);
      setHasDb(status.hasDb);
      setHasR2(status.hasR2);
      setAuthMode(status.authMode);
      if (status.hasDb) {
        try {
          const pub = await apiLoadPublicSite();
          if (!active) return;
          const fallback = createInitialSiteData();
          setSiteData((prev) => {
            const base = pub.site
              ? {
                  ...fallback,
                  ...pub.site,
                  media: upgradeLegacyMedia(pub.site.media, fallback.media),
                  monthlyPdfs: upgradeLegacyMonthlyPdfs(pub.site.monthlyPdfs, fallback.monthlyPdfs),
                  inquiries: [],
                  rsvps: [],
                }
              : prev;
            const merged: MosqueSiteData = {
              ...base,
              events: base.events.map((ev) => ({
                ...ev,
                initialRegistrations:
                  pub.rsvpCounts[ev.id] !== undefined
                    ? pub.rsvpCounts[ev.id]
                    : ev.initialRegistrations,
              })),
            };
            saveSiteData({ ...merged, inquiries: [], rsvps: [] });
            return merged;
          });
        } catch {
          // Keep cached/default data if DB has not been seeded yet
        }
      }

      // Check long-lived server-verified HttpOnly cookie (400-day sliding TTL).
      // Only clear signed-in state when the server EXPLICITLY returns 'unauthenticated'.
      const sessionStatus = await apiGetAdminSessionStatus();
      if (!active) return;
      if (sessionStatus.state === 'unauthenticated') {
        setAdminToken(null);
        setAdminName('');
        writePersistedAdminState(false, false);
        setAdminSessionActive(false);
        setAdminViewOpen(false);
        return;
      }
      if (sessionStatus.state === 'offline') {
        // Network blip / offline: keep remembered signed-in state intact.
        return;
      }

      // Authenticated! Keep the admin signed in and preserve their last view (dashboard or site preview).
      if (sessionStatus.adminName) {
        setAdminName(sessionStatus.adminName);
      }
      const preferredView = readPersistedAdminSignedIn() ? readPersistedAdminView() : true;
      writePersistedAdminState(true, preferredView);
      setAdminSessionActive(true);
      setAdminViewOpen(preferredView);

      if (status.hasDb) {
        try {
          const adminData = await apiAdminLoadData();
          if (!active) return;
          const fallback = createInitialSiteData();
          setSiteData((prev) => ({
            ...(adminData.site
              ? {
                  ...fallback,
                  ...adminData.site,
                  media: upgradeLegacyMedia(adminData.site.media, fallback.media),
                  monthlyPdfs: upgradeLegacyMonthlyPdfs(adminData.site.monthlyPdfs, fallback.monthlyPdfs),
                }
              : prev),
            inquiries: adminData.inquiries,
            rsvps: adminData.rsvps,
          }));
        } catch {
          // Keep cached data if loading admin records temporarily failed
        }
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const tm = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(tm);
  }, [toast]);

  // Apply language, RTL direction & live Admin Design CSS variables
  useEffect(() => {
    const root = document.documentElement;
    root.lang = lang;
    root.dir = lang === 'ar' ? 'rtl' : 'ltr';

    const festivalMode = normalizeFestivalMode(siteData.design.festivalMode);
    const activeFestivalTheme = festivalMode === 'none' ? null : FESTIVAL_THEMES[festivalMode];

    if (festivalMode === 'none') {
      delete root.dataset.festival;
    } else {
      root.dataset.festival = festivalMode;
    }

    const preset = ACCENT_PRESETS[siteData.design.accentPreset] ?? ACCENT_PRESETS.emerald;
    const accent = activeFestivalTheme
      ? activeFestivalTheme.accent
      : siteData.design.useCustomAccent
        ? siteData.design.customAccentHex
        : preset.primary;
    const hover = activeFestivalTheme
      ? activeFestivalTheme.accentHover
      : siteData.design.useCustomAccent
        ? darkenHex(accent, 0.18)
        : preset.hover;
    const soft = activeFestivalTheme
      ? activeFestivalTheme.accentSoft
      : siteData.design.useCustomAccent
        ? `${accent}14`
        : preset.soft;

    root.style.setProperty('--accent', accent);
    root.style.setProperty('--accent-hover', hover);
    root.style.setProperty('--accent-soft', soft);
    root.style.setProperty('--dark-surface', activeFestivalTheme ? activeFestivalTheme.darkSurface : preset.darkSurface);
    root.style.setProperty('--gold', activeFestivalTheme ? activeFestivalTheme.gold : '#C4A052');
    root.style.setProperty('--gold-soft', activeFestivalTheme ? activeFestivalTheme.goldSoft : '#F7F1E2');

    const cardRadius =
      siteData.design.radius === 'sharp' ? '2px' : siteData.design.radius === 'soft' ? '22px' : '14px';
    const btnRadius =
      siteData.design.radius === 'sharp' ? '2px' : siteData.design.radius === 'soft' ? '999px' : '8px';
    root.style.setProperty('--radius-card', cardRadius);
    root.style.setProperty('--radius-btn', btnRadius);

    const fontMap = {
      grotesk: '"Bricolage Grotesque", "Plus Jakarta Sans", sans-serif',
      geometric: '"Outfit", "Plus Jakarta Sans", sans-serif',
      editorial: '"Cormorant Garamond", Georgia, serif',
    };
    root.style.setProperty('--font-display', fontMap[siteData.design.font]);

    const titleName = siteData.overrides.name || t.siteName;
    document.title = `${titleName} — ${t.navPrayer}, ${t.navDocs}`;
  }, [lang, siteData.design, siteData.overrides.name, t.siteName, t.navPrayer, t.navDocs]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSearchOpen(false);
        setActiveDoc(null);
        setPdfPreview(null);
        setDonateOpen(false);
        setLegalTab(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const updateSiteData = (next: MosqueSiteData) => {
    setSiteData(next);
    if (cloudOnline && hasDb && adminSessionActive) {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = window.setTimeout(() => {
        apiAdminSaveSite(next)
          .then(() => {
            saveSiteData({ ...next, inquiries: [], rsvps: [] });
            if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
              navigator.serviceWorker.controller.postMessage({ type: 'PURGE_CONTENT_CACHE' });
            }
          })
          .catch((err) => {
            if (err instanceof Error && err.message === 'UNAUTHORIZED') {
              writePersistedAdminState(false, false);
              setAdminToken(null);
              setAdminName('');
              setAdminSessionActive(false);
              setAdminViewOpen(false);
              notify(t.admSessionsLoggedOut);
              return;
            }
            notify(t.cfSaveErr);
          });
      }, 350);
    } else if (!hasDb) {
      saveSiteData(next);
    }
  };

  const handleForceLogout = useCallback(
    (reason?: string) => {
      setAdminToken(null);
      setAdminName('');
      writePersistedAdminState(false, false);
      setAdminSessionActive(false);
      setAdminViewOpen(false);
      notify(reason ?? t.admSessionsLoggedOut);
    },
    [notify, t.admSessionsLoggedOut]
  );

  const handleToggleInquiry = async (id: string, resolved: boolean) => {
    const next = {
      ...siteData,
      inquiries: siteData.inquiries.map((x) => (x.id === id ? { ...x, resolved } : x)),
    };
    setSiteData(next);
    if (cloudOnline && hasDb) {
      await apiAdminToggleInquiry(id, resolved).catch(() => notify(t.cfSaveErr));
    } else {
      saveSiteData(next);
    }
  };

  const handleDeleteInquiry = async (id: string) => {
    const next = {
      ...siteData,
      inquiries: siteData.inquiries.filter((x) => x.id !== id),
    };
    setSiteData(next);
    if (cloudOnline && hasDb) {
      await apiAdminDeleteInquiry(id).catch(() => notify(t.cfSaveErr));
    } else {
      saveSiteData(next);
    }
  };

  const handleSaveInquiry = async (inq: ContactInquiry) => {
    if (cloudOnline && hasDb) {
      try {
        await apiSubmitInquiry({
          subject: inq.subject,
          name: inq.name,
          email: inq.email,
          phone: inq.phone,
          message: inq.message,
        });
      } catch {
        notify(t.cfSaveErr);
      }
      return;
    }
    updateSiteData({ ...siteData, inquiries: [inq, ...siteData.inquiries] });
  };

  const handleSaveRsvp = async (rsvp: EventRsvp) => {
    if (cloudOnline && hasDb) {
      try {
        const res = await apiSubmitRsvp({
          eventId: rsvp.eventId,
          name: rsvp.name,
          email: rsvp.email,
          guests: rsvp.guests,
        });
        setSiteData((prev) => ({
          ...prev,
          rsvps: [...prev.rsvps.filter((r) => r.eventId !== rsvp.eventId), rsvp],
          events: prev.events.map((ev) =>
            ev.id === rsvp.eventId ? { ...ev, initialRegistrations: res.total } : ev
          ),
        }));
      } catch {
        notify(t.cfSaveErr);
      }
      return;
    }
    updateSiteData({
      ...siteData,
      rsvps: [...siteData.rsvps.filter((r) => r.eventId !== rsvp.eventId), rsvp],
    });
  };

  const handleCancelRsvp = async (eventId: string) => {
    const own = siteData.rsvps.find((r) => r.eventId === eventId);
    if (cloudOnline && hasDb && own) {
      try {
        const res = await apiCancelRsvp(eventId, own.email);
        setSiteData((prev) => ({
          ...prev,
          rsvps: prev.rsvps.filter((r) => r.eventId !== eventId),
          events: prev.events.map((ev) =>
            ev.id === eventId ? { ...ev, initialRegistrations: res.total } : ev
          ),
        }));
      } catch {
        notify(t.cfSaveErr);
      }
      return;
    }
    updateSiteData({ ...siteData, rsvps: siteData.rsvps.filter((r) => r.eventId !== eventId) });
  };

  const handleUnlockAdmin = async (newAuthMode?: AuthMode, signedInName?: string) => {
    if (newAuthMode) setAuthMode(newAuthMode);
    if (signedInName) setAdminName(signedInName);
    if (cloudOnline && hasDb) {
      try {
        const adminData = await apiAdminLoadData();
        const fallback = createInitialSiteData();
        setSiteData({
          ...(adminData.site
            ? {
                ...fallback,
                ...adminData.site,
                media: upgradeLegacyMedia(adminData.site.media, fallback.media),
                monthlyPdfs: upgradeLegacyMonthlyPdfs(adminData.site.monthlyPdfs, fallback.monthlyPdfs),
              }
            : siteData),
          inquiries: adminData.inquiries,
          rsvps: adminData.rsvps,
        });
      } catch {
        notify(t.cfSaveErr);
      }
    }
    writePersistedAdminState(true, true);
    setAdminSessionActive(true);
    setAdminViewOpen(true);
    notify(t.toastAdminWelcome);
  };

  const handleViewPublicSite = () => {
    writePersistedAdminState(true, false);
    setAdminViewOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleReturnToAdmin = () => {
    writePersistedAdminState(true, true);
    setAdminViewOpen(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handlePreviewMonthPdf = (m: MonthlyPrayerPdf) => {
    if (!m.pdf) return;
    setPdfPreview({
      pdf: m.pdf,
      title: `${MONTH_NAMES[lang][m.monthIndex]} ${m.year} — ${t.navPrayer}`,
    });
  };

  const siteName = siteData.overrides.name || t.siteName;
  const street = siteData.overrides.street || t.street;
  const postalCity = siteData.overrides.postalCity || t.postalCity;
  const activeKhutba = getActiveKhutbaInfo(siteData.khutba);
  const uploadedCount = siteData.monthlyPdfs.filter((m) => m.pdf !== null).length;

  if (adminSessionActive && adminViewOpen) {
    return (
      <>
        <Suspense fallback={<div className="min-h-screen flex items-center justify-center bg-[#F5F6F4] text-sm text-[#525C56]">…</div>}>
          <AdminDashboard
            lang={lang}
            onChangeLang={setLang}
            cloudOnline={cloudOnline}
            hasDb={hasDb}
            hasR2={hasR2}
            adminName={adminName}
            data={siteData}
            onUpdateData={updateSiteData}
            onToggleInquiry={handleToggleInquiry}
            onDeleteInquiry={handleDeleteInquiry}
            onPreviewPdf={(pdf, title) => setPdfPreview({ pdf, title })}
            onViewPublicSite={handleViewPublicSite}
            onLogout={() => {
              if (cloudOnline) {
                void apiAuthLogout();
              } else {
                setAdminToken(null);
              }
              setAdminName('');
              writePersistedAdminState(false, false);
              setAdminSessionActive(false);
              setAdminViewOpen(false);
              notify(t.toastAdminExit);
            }}
            onForceLogout={handleForceLogout}
            onNotify={notify}
          />
        </Suspense>
        {pdfPreview && (
          <Suspense fallback={null}>
            <PdfPreviewModal
              lang={lang}
              pdf={pdfPreview.pdf}
              title={pdfPreview.title}
              onClose={() => setPdfPreview(null)}
            />
          </Suspense>
        )}
        <AdhanPlayingBanner
          lang={lang}
          visible={prayerAlerts.isPlaying}
          prayerLabel={prayerAlerts.nextPrayer.label}
          onStop={prayerAlerts.stopAudio}
        />
        {toast && (
          <div
            role="status"
            aria-live="polite"
            className={`fixed ${prayerAlerts.isPlaying ? 'bottom-24' : 'bottom-5'} end-5 z-50 flex items-center gap-3 rounded-lg bg-[#071B15] px-4 py-3 text-sm text-white shadow-xl`}
          >
            <span>{toast}</span>
            <button type="button" onClick={() => setToast(null)} className="text-white/70 hover:text-white cursor-pointer">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
      </>
    );
  }

  const activeFestivalMode = normalizeFestivalMode(siteData.design.festivalMode);
  const activeFestivalTheme =
    activeFestivalMode === 'none' ? null : FESTIVAL_THEMES[activeFestivalMode];
  const activeFestivalCopy =
    activeFestivalMode === 'none' ? null : t.festContent[activeFestivalMode];
  const customFestivalNote = siteData.design.festivalNote?.trim() || '';
  const isLightHero = !activeFestivalTheme && siteData.design.heroMode === 'light';

  return (
    <div id="top" className="min-h-screen text-[#101613] flex flex-col">
      <ModernHeader
        siteName={siteName}
        lang={lang}
        onChangeLang={setLang}
        showSchool={siteData.design.showSchoolSection}
        showEvents={siteData.design.showEventsSection}
        onOpenSearch={() => setSearchOpen(true)}
        adminSessionActive={adminSessionActive}
        onOpenAdmin={handleReturnToAdmin}
        androidApkUrl={siteData.overrides.androidApkUrl}
      />

      {siteData.design.showAnnouncementBar && (
        <div
          className="border-b border-white/10 text-white"
          style={{ backgroundColor: 'var(--dark-surface)' }}
        >
          <div className="mx-auto max-w-6xl px-5 sm:px-8 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
            <p className="text-white/95">
              {activeFestivalCopy
                ? customFestivalNote || activeFestivalCopy.announcement
                : siteData.overrides.announcementText || t.announcementDefault}
            </p>
            <span className="font-mono-nums shrink-0" style={{ color: 'var(--gold)' }}>
              {t.khutbaTitle}: {activeKhutba.activeTime} ({activeKhutba.isSummer ? t.seasonSummerShort : t.seasonWinterShort})
            </span>
          </div>
        </div>
      )}

      <main className="flex-1">
        {/* PRESTIGIOUS FULL-BLEED ARCHITECTURAL HERO (Transforms cleanly during Ramadan / Eid) */}
        <section
          className={`relative overflow-hidden ${isLightHero ? 'bg-white text-[#101613]' : 'text-white'}`}
          style={isLightHero ? undefined : { backgroundColor: 'var(--dark-surface)' }}
        >
          {!isLightHero && (
            <>
              <ResilientImage
                src={activeFestivalTheme ? activeFestivalTheme.banner : siteData.media.heroImage}
                alt={activeFestivalCopy ? activeFestivalCopy.headline : siteName}
                className="absolute inset-0 h-full w-full object-cover object-center transition-opacity duration-500"
                fallbackTitle={siteName}
                loading="eager"
              />
              <div
                aria-hidden="true"
                className={`absolute inset-0 ${
                  activeFestivalTheme
                    ? activeFestivalTheme.scrimClass
                    : 'bg-gradient-to-t from-[#061812]/94 via-[#071D16]/62 to-[#061812]/42'
                }`}
              />
            </>
          )}

          <div className="relative z-10 mx-auto max-w-5xl px-4 sm:px-8 pt-14 pb-10 sm:pt-24 sm:pb-16 lg:pt-28 lg:pb-20 text-center">
            <p
              dir="rtl"
              lang="ar"
              className={`font-quran ${
                activeFestivalTheme
                  ? 'text-2xl sm:text-4xl lg:text-5xl text-[#F7E7B8] leading-relaxed'
                  : isLightHero
                    ? 'text-lg sm:text-2xl accent-text'
                    : 'text-lg sm:text-2xl text-[#E3C98C]'
              }`}
            >
              {activeFestivalTheme ? activeFestivalTheme.arabicCalligraphy : t.bismillah}
            </p>

            {activeFestivalTheme && (
              <div
                aria-hidden="true"
                className="festival-gold-rule mx-auto my-4 h-px w-40 sm:w-56 opacity-80"
              />
            )}

            <p
              className={`mt-3 sm:mt-4 text-[11px] sm:text-sm font-semibold uppercase tracking-[0.14em] sm:tracking-[0.16em] ${
                isLightHero ? 'text-[#5E6862]' : 'text-[#E3C98C]'
              }`}
            >
              {activeFestivalCopy
                ? activeFestivalCopy.kicker
                : siteData.overrides.heroKicker || t.heroKicker}
            </p>

            <h1 className="mx-auto mt-3 sm:mt-4 max-w-4xl font-display text-[clamp(1.75rem,5.6vw,4.1rem)] font-bold leading-[1.12] tracking-tight break-words">
              {activeFestivalCopy
                ? activeFestivalCopy.headline
                : siteData.overrides.heroHeadline || t.heroHeadline}
            </h1>

            <p
              className={`mx-auto mt-4 sm:mt-6 max-w-2xl text-sm sm:text-lg leading-relaxed ${
                isLightHero ? 'text-[#525C56]' : 'text-white/90'
              }`}
            >
              {activeFestivalCopy
                ? customFestivalNote || activeFestivalCopy.message
                : siteData.overrides.heroSubtitle || t.heroSubtitle}
            </p>

            <div className="mt-7 sm:mt-9 flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 sm:gap-3.5 max-w-sm sm:max-w-none mx-auto">
              <a
                href="#gebetsplan"
                className={`inline-flex min-h-[48px] items-center justify-center gap-2 px-7 py-3 text-sm font-semibold transition-colors ${
                  isLightHero ? 'btn-accent' : 'bg-[#F7F1E2] text-[#071B15] hover:bg-white'
                }`}
                style={{ borderRadius: 'var(--radius-btn)' }}
              >
                {t.heroPrimaryCta}
                <ArrowRight className="h-4 w-4 shrink-0" />
              </a>
              <a
                href="#dokumente"
                className={`inline-flex min-h-[48px] items-center justify-center px-7 py-3 text-sm font-medium border transition-colors ${
                  isLightHero
                    ? 'border-[#D2D9D5] text-[#101613] hover:bg-[#F4F6F5]'
                    : 'border-white/35 bg-white/5 text-white hover:bg-white/15'
                }`}
                style={{ borderRadius: 'var(--radius-btn)' }}
              >
                {t.heroSecondaryCta}
              </a>
            </div>
          </div>

          {/* Grounded Architectural Info Ribbon */}
          <div
            className={`relative z-10 border-t ${
              activeFestivalTheme
                ? `${activeFestivalTheme.ribbonBgClass} backdrop-blur-md`
                : isLightHero
                  ? 'border-[#E1E6E3] bg-[#F8FAF9]'
                  : 'border-white/15 bg-[#05140F]/85 backdrop-blur-md'
            }`}
          >
            <div className="mx-auto max-w-6xl px-4 sm:px-8 py-3.5 sm:py-4 grid grid-cols-2 lg:grid-cols-4 gap-x-4 gap-y-3 text-start">
              <div>
                <p className={`text-[11px] uppercase tracking-wider ${isLightHero ? 'text-[#67716B]' : 'text-white/60'}`}>
                  {t.statKhutbaLabel}
                </p>
                <p className="mt-0.5 font-mono-nums text-base sm:text-lg font-semibold">
                  {activeKhutba.activeTime} · {activeKhutba.isSummer ? t.seasonSummerShort : t.seasonWinterShort}
                </p>
              </div>
              <div>
                <p className={`text-[11px] uppercase tracking-wider ${isLightHero ? 'text-[#67716B]' : 'text-white/60'}`}>
                  {t.statPdfsLabel} {siteData.khutba.sheetsYear}
                </p>
                <p className="mt-0.5 font-mono-nums text-base sm:text-lg font-semibold">
                  {uploadedCount} / 12 {t.pdfsUnit}
                </p>
              </div>
              <div>
                <p className={`text-[11px] uppercase tracking-wider ${isLightHero ? 'text-[#67716B]' : 'text-white/60'}`}>
                  {t.statDocsLabel}
                </p>
                <p className="mt-0.5 font-mono-nums text-base sm:text-lg font-semibold">
                  {siteData.documents.length} {t.docsUnit}
                </p>
              </div>
              <div className="col-span-2 lg:col-span-1 pt-2 border-t border-white/10 lg:border-t-0 lg:pt-0">
                <p className={`text-[11px] uppercase tracking-wider ${isLightHero ? 'text-[#67716B]' : 'text-white/60'}`}>
                  {t.statAddressLabel}
                </p>
                <a
                  href="#galerie"
                  className={`mt-0.5 inline-flex items-start gap-1.5 text-sm sm:text-base font-medium leading-snug hover:underline ${
                    isLightHero ? 'text-[#101613]' : 'text-white'
                  }`}
                >
                  <MapPin className={`h-4 w-4 shrink-0 mt-0.5 ${isLightHero ? 'accent-text' : 'text-[#E3C98C]'}`} />
                  <span className="break-words">
                    {street}, {postalCity}
                  </span>
                </a>
              </div>
            </div>
          </div>
        </section>

        {/* LIVE MOSQUE PRAYER TIMES BOARD (Today's Times + Countdown) */}
        <TodayPrayerBoard lang={lang} khutba={siteData.khutba} address={`${street}, ${postalCity}`} />

        {/* AUTHENTIC QURAN VERSES BAND (Mercy, Kindness, Respect) */}
        {siteData.design.showVersesSection && <QuranVersesBand lang={lang} />}

        {/* 12 Monthly PDFs & Seasonal Friday Prayer (Khutba) */}
        <PrayerPdfSection
          lang={lang}
          khutba={siteData.khutba}
          monthlyPdfs={siteData.monthlyPdfs}
          alertsPanel={
            <PrayerAlertsPanel
              lang={lang}
              settings={prayerAlerts.settings}
              permission={prayerAlerts.permission}
              notificationsSupported={prayerAlerts.notificationsSupported}
              pushActive={prayerAlerts.pushActive}
              isOfficialTimes={prayerAlerts.isOfficialTimes}
              prayerList={prayerAlerts.prayerList}
              nextPrayer={prayerAlerts.nextPrayer}
              isPlaying={prayerAlerts.isPlaying}
              playingVoiceId={prayerAlerts.playingVoiceId}
              customFileName={prayerAlerts.customFileName}
              testAlarmAt={prayerAlerts.testAlarmAt}
              testAlarmMode={prayerAlerts.testAlarmMode}
              testAlarmFallbackUsed={prayerAlerts.testAlarmFallbackUsed}
              alarmDiagnostics={prayerAlerts.alarmDiagnostics}
              onToggleMaster={prayerAlerts.requestPermissionAndEnable}
              onTogglePrayer={prayerAlerts.togglePrayer}
              onChangeLead={prayerAlerts.setLeadMinutes}
              onChangePreMode={prayerAlerts.setPreReminderMode}
              onToggleSound={prayerAlerts.toggleSound}
              onToggleExact={prayerAlerts.toggleExact}
              onSelectVoice={prayerAlerts.setAdhanVoice}
              onPreviewVoice={prayerAlerts.previewAdhanVoice}
              onTestPre={prayerAlerts.triggerTestPreAlert}
              onTestAdhan={prayerAlerts.triggerTestAdhan}
              onTestAlarmIn1Min={prayerAlerts.triggerTestAlarmIn1Min}
              onOpenAndroidSetting={prayerAlerts.openAndroidSetting}
              onStopAudio={prayerAlerts.stopAudio}
              onUploadAudio={prayerAlerts.uploadCustomAdhan}
              onRemoveAudio={prayerAlerts.clearCustomAdhan}
            />
          }
          onPreviewPdf={handlePreviewMonthPdf}
          onPreviewAttachment={(pdf, title) => setPdfPreview({ pdf, title })}
          onNotify={notify}
        />

        {/* Hausordnung, Rules, Articles, Forms & Mosque School */}
        <DocumentsAndSchoolSection
          lang={lang}
          overrides={siteData.overrides}
          schoolImage={siteData.media.schoolImage}
          showSchoolSection={siteData.design.showSchoolSection}
          documents={siteData.documents}
          activeDocument={activeDoc}
          onSelectDocument={setActiveDoc}
          onPreviewPdf={(pdf, title) => setPdfPreview({ pdf, title })}
          onRequestContact={(subj) => {
            setContactSubject(subj);
            document.getElementById('kontakt')?.scrollIntoView({ behavior: 'smooth' });
          }}
          onNotify={notify}
        />

        {/* Events */}
        {siteData.design.showEventsSection && (
          <ModernEventsSection
            lang={lang}
            events={siteData.events}
            rsvps={siteData.rsvps}
            siteName={siteName}
            address={`${street}, ${postalCity}`}
            onSaveRsvp={handleSaveRsvp}
            onCancelRsvp={handleCancelRsvp}
            onNotify={notify}
          />
        )}

        {/* Gallery, Qibla & Location */}
        <QiblaAndGallerySection
          lang={lang}
          overrides={siteData.overrides}
          heroImage={siteData.media.heroImage}
          schoolImage={siteData.media.schoolImage}
          communityImage={siteData.media.communityImage}
          architectureImage={siteData.media.architectureImage}
          showGallery={siteData.design.showGalleryStrip}
          showQibla={siteData.design.showQiblaSection}
          onNotify={notify}
        />

        {/* Contact */}
        <ModernContactSection
          lang={lang}
          overrides={siteData.overrides}
          prefillSubject={contactSubject}
          onSaveInquiry={handleSaveInquiry}
          onNotify={notify}
        />
      </main>

      <ModernFooter
        lang={lang}
        overrides={siteData.overrides}
        onOpenDonate={() => setDonateOpen(true)}
        onOpenLegal={(tab) => setLegalTab(tab)}
      />

      <SearchOverlay
        lang={lang}
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        cloudOnline={cloudOnline}
        authMode={authMode}
        authHashes={authHashes}
        documents={siteData.documents}
        events={siteData.events}
        monthlyPdfs={siteData.monthlyPdfs}
        onUnlockAdmin={handleUnlockAdmin}
        onSelectDocument={(doc) => setActiveDoc(doc)}
        onSelectPdf={handlePreviewMonthPdf}
        onJumpToEvents={() => document.getElementById('kalender')?.scrollIntoView({ behavior: 'smooth' })}
      />

      {pdfPreview && (
        <Suspense fallback={null}>
          <PdfPreviewModal
            lang={lang}
            pdf={pdfPreview.pdf}
            title={pdfPreview.title}
            onClose={() => setPdfPreview(null)}
          />
        </Suspense>
      )}

      <ModernDonationModal
        lang={lang}
        open={donateOpen}
        overrides={siteData.overrides}
        purposes={siteData.donationPurposes}
        onClose={() => setDonateOpen(false)}
        onNotify={notify}
      />

      <ModernLegalModal
        lang={lang}
        tab={legalTab}
        overrides={siteData.overrides}
        onChangeTab={(tb) => setLegalTab(tb)}
        onClose={() => setLegalTab(null)}
      />

      <PrayerConsentModal
        lang={lang}
        open={!prayerAlerts.settings.consentDecided && !searchOpen && !donateOpen && !legalTab && !pdfPreview}
        onAccept={prayerAlerts.acceptConsent}
        onDecline={prayerAlerts.declineConsent}
      />

      <AdhanPlayingBanner
        lang={lang}
        visible={prayerAlerts.isPlaying}
        prayerLabel={prayerAlerts.nextPrayer.label}
        onStop={prayerAlerts.stopAudio}
      />

      {!isOnline && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 start-4 z-40 inline-flex max-w-[calc(100vw-2rem)] items-center gap-2 rounded-lg bg-[#071B15]/95 border border-[#D8BC79]/40 px-3.5 py-2 text-xs font-medium text-white shadow-lg"
        >
          <WifiOff className="h-3.5 w-3.5 text-[#E3C98C] shrink-0" />
          <span>{t.offlineNotice}</span>
        </div>
      )}

      {adminSessionActive && !adminViewOpen && (
        <button
          type="button"
          onClick={handleReturnToAdmin}
          aria-label={t.admReturnDashboard}
          className={`fixed ${prayerAlerts.isPlaying ? 'bottom-24' : 'bottom-5'} end-5 z-40 inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#071B15] border border-[#D8BC79]/60 px-4 py-2.5 text-sm font-semibold text-[#E3C98C] shadow-xl hover:bg-[#0D2B22] cursor-pointer`}
        >
          <LayoutDashboard className="h-4 w-4 shrink-0" />
          <span>{t.admReturnDashboard}</span>
        </button>
      )}

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed ${prayerAlerts.isPlaying ? 'bottom-36' : adminSessionActive && !adminViewOpen ? 'bottom-20' : 'bottom-5'} end-5 z-50 flex items-center gap-3 rounded-lg bg-[#071B15] px-4 py-3 text-sm text-white shadow-xl`}
        >
          <span>{toast}</span>
          <button type="button" onClick={() => setToast(null)} aria-label={t.closeLabel} className="text-white/70 hover:text-white cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}

export default App;

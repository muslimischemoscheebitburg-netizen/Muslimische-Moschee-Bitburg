import React, { useState } from 'react';
import { LayoutDashboard, Menu, Search, X } from 'lucide-react';
import { UI_TEXT } from '../i18n/translations';
import { Lang } from '../types';
import { PWAInstallButton } from './PWAInstallButton';

interface ModernHeaderProps {
  siteName: string;
  lang: Lang;
  onChangeLang: (lang: Lang) => void;
  showSchool: boolean;
  showEvents: boolean;
  onOpenSearch: () => void;
  adminSessionActive?: boolean;
  onOpenAdmin?: () => void;
  androidApkUrl?: string;
}

const LANG_OPTIONS: Array<{ id: Lang; label: string; aria: string }> = [
  { id: 'de', label: 'DE', aria: 'Deutsch' },
  { id: 'en', label: 'EN', aria: 'English' },
  { id: 'ar', label: 'ع', aria: 'العربية' },
];

export const ModernHeader: React.FC<ModernHeaderProps> = ({
  siteName,
  lang,
  onChangeLang,
  showSchool,
  showEvents,
  onOpenSearch,
  adminSessionActive = false,
  onOpenAdmin,
  androidApkUrl,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const t = UI_TEXT[lang];

  const navLinks = [
    { href: '#gebetsplan', label: t.navPrayer },
    { href: '#dokumente', label: t.navDocs },
    ...(showSchool ? [{ href: '#schule', label: t.navSchool }] : []),
    ...(showEvents ? [{ href: '#kalender', label: t.navEvents }] : []),
    { href: '#kontakt', label: t.navContact },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-[#E1E6E3] bg-white/95 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 sm:gap-6 px-3 sm:px-8">
        <a
          href="#top"
          className="font-display text-[15px] sm:text-xl font-bold tracking-tight text-[#101613] leading-tight min-w-0"
        >
          {siteName}
        </a>

        <nav aria-label="Main navigation" className="hidden lg:flex items-center gap-7">
          {navLinks.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="text-sm font-medium text-[#525C56] hover:text-[var(--accent)] transition-colors whitespace-nowrap shrink-0"
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Sleek Language Switcher DE | EN | ع */}
          <div
            role="group"
            aria-label="Language"
            className="inline-flex items-center rounded-lg border border-[#D8DFDB] bg-[#F4F6F5] p-0.5"
          >
            {LANG_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeLang(opt.id)}
                aria-label={opt.aria}
                aria-pressed={lang === opt.id}
                className={`min-h-[32px] px-1.5 sm:px-2.5 py-1 text-[11px] sm:text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  lang === opt.id
                    ? 'bg-[#071B15] text-white'
                    : 'text-[#525C56] hover:text-[#101613]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <PWAInstallButton lang={lang} variant="header" androidApkUrl={androidApkUrl} />

          {adminSessionActive && onOpenAdmin && (
            <button
              type="button"
              onClick={onOpenAdmin}
              aria-label={t.admReturnDashboard}
              title={t.admReturnDashboard}
              className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center gap-1.5 rounded-lg bg-[#071B15] px-2.5 sm:px-3 py-1.5 text-sm font-semibold text-[#E3C98C] hover:bg-[#0D2B22] cursor-pointer whitespace-nowrap shrink-0"
            >
              <LayoutDashboard className="h-4 w-4 shrink-0" />
              <span className="hidden md:inline">{t.admReturnDashboard}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenSearch}
            className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center gap-1.5 btn-outline-modern px-2.5 sm:px-3.5 py-1.5 text-sm font-medium cursor-pointer whitespace-nowrap shrink-0"
            aria-label={t.searchBtn}
          >
            <Search className="h-4 w-4 text-[#525C56]" />
            <span className="hidden sm:inline">{t.searchBtn}</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? t.menuClose : t.menuOpen}
            aria-expanded={mobileOpen}
            className="inline-flex lg:hidden h-10 w-10 items-center justify-center rounded-lg border border-[#D2D9D5] text-[#101613] hover:bg-[#F4F6F5] cursor-pointer"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <nav className="lg:hidden border-t border-[#E1E6E3] bg-white px-4 pb-5 pt-2 shadow-lg">
          <div className="flex flex-col divide-y divide-[#EEF1EF]">
            {navLinks.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={() => setMobileOpen(false)}
                className="py-3.5 text-base font-medium text-[#101613] hover:text-[var(--accent)]"
              >
                {link.label}
              </a>
            ))}
          </div>
          <div className="mt-3 space-y-2">
            {adminSessionActive && onOpenAdmin && (
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  onOpenAdmin();
                }}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#071B15] min-h-[46px] px-4 py-2.5 text-sm font-semibold text-[#E3C98C] hover:bg-[#0D2B22] cursor-pointer"
              >
                <LayoutDashboard className="h-4 w-4" />
                {t.admReturnDashboard}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onOpenSearch();
              }}
              className="w-full inline-flex items-center justify-center gap-2 btn-accent min-h-[46px] px-4 py-2.5 text-sm font-semibold cursor-pointer"
            >
              <Search className="h-4 w-4" />
              {t.searchBtn}
            </button>
            <PWAInstallButton lang={lang} variant="drawer" androidApkUrl={androidApkUrl} />
          </div>
        </nav>
      )}
    </header>
  );
};

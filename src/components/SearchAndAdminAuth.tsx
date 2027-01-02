import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Calendar, Eye, EyeOff, FileText, Lock, Search, ShieldCheck, UserRound, X } from 'lucide-react';
import { pickI18n } from '../data/defaults';
import { DOC_CATEGORY_LABELS, MONTH_NAMES, UI_TEXT } from '../i18n/translations';
import { AdminAuthHashes, Lang, MonthlyPrayerPdf, MosqueDocument, MosqueEvent } from '../types';
import {
  apiAuthBootstrap,
  apiAuthCompleteLogin,
  apiAuthStep1,
  apiAuthStep2,
  AuthMode,
} from '../utils/api';
import { sha256Hex } from '../utils/storage';

interface SearchOverlayProps {
  lang: Lang;
  open: boolean;
  onClose: () => void;
  cloudOnline: boolean;
  authMode: AuthMode;
  authHashes: AdminAuthHashes;
  documents: MosqueDocument[];
  events: MosqueEvent[];
  monthlyPdfs: MonthlyPrayerPdf[];
  onUnlockAdmin: (newAuthMode?: AuthMode, adminName?: string) => void;
  onSelectDocument: (doc: MosqueDocument) => void;
  onSelectPdf: (month: MonthlyPrayerPdf) => void;
  onJumpToEvents: () => void;
}

export const SearchOverlay: React.FC<SearchOverlayProps> = ({
  lang,
  open,
  onClose,
  cloudOnline,
  authMode,
  authHashes,
  documents,
  events,
  monthlyPdfs,
  onUnlockAdmin,
  onSelectDocument,
  onSelectPdf,
  onJumpToEvents,
}) => {
  const t = UI_TEXT[lang];
  const monthNames = MONTH_NAMES[lang];
  const docCatLabels = DOC_CATEGORY_LABELS[lang];

  const [step, setStep] = useState<'search' | 'step2' | 'name' | 'setup'>('search');
  const [query, setQuery] = useState('');
  const [step2Password, setStep2Password] = useState('');
  const [adminDisplayName, setAdminDisplayName] = useState('');
  const [challengeToken, setChallengeToken] = useState('');
  const [setupPw1, setSetupPw1] = useState('');
  const [setupPw2, setSetupPw2] = useState('');
  const [showStep2Pw, setShowStep2Pw] = useState(false);
  const [showSetupPw1, setShowSetupPw1] = useState(false);
  const [showSetupPw2, setShowSetupPw2] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [checking, setChecking] = useState(false);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const step2InputRef = useRef<HTMLInputElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setStep('search');
      setQuery('');
      setStep2Password('');
      setAdminDisplayName('');
      setChallengeToken('');
      setSetupPw1('');
      setSetupPw2('');
      setErrorMsg('');
      const tm = window.setTimeout(() => searchInputRef.current?.focus(), 60);
      return () => window.clearTimeout(tm);
    }
  }, [open]);

  useEffect(() => {
    if (open && step === 'step2') {
      const tm = window.setTimeout(() => step2InputRef.current?.focus(), 60);
      return () => window.clearTimeout(tm);
    }
    if (open && step === 'name') {
      const tm = window.setTimeout(() => nameInputRef.current?.focus(), 60);
      return () => window.clearTimeout(tm);
    }
  }, [open, step]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || q.length < 2) return { docs: [], evts: [], pdfs: [] };
    return {
      docs: documents
        .filter((d) => {
          const title = pickI18n(d.titleI18n, d.title, lang).toLowerCase();
          const summary = pickI18n(d.summaryI18n, d.summary, lang).toLowerCase();
          const content = pickI18n(d.contentI18n, d.content, lang).toLowerCase();
          const cat = docCatLabels[d.category].toLowerCase();
          return title.includes(q) || summary.includes(q) || content.includes(q) || cat.includes(q);
        })
        .slice(0, 5),
      evts: events
        .filter((e) => {
          const title = pickI18n(e.titleI18n, e.title, lang).toLowerCase();
          const desc = pickI18n(e.descriptionI18n, e.description, lang).toLowerCase();
          return title.includes(q) || desc.includes(q);
        })
        .slice(0, 4),
      pdfs: monthlyPdfs
        .filter((m) => m.pdf !== null && (monthNames[m.monthIndex].toLowerCase().includes(q) || 'pdf'.includes(q)))
        .slice(0, 4),
    };
  }, [query, documents, events, monthlyPdfs, lang, monthNames, docCatLabels]);

  if (!open) return null;

  const handleSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = query.trim();
    if (!val) return;
    setChecking(true);
    setErrorMsg('');
    try {
      if (cloudOnline) {
        if (authMode === 'setup') {
          setStep('setup');
          return;
        }
        const res = await apiAuthStep1(val);
        if (res.locked) {
          setErrorMsg(t.cfLockedErr);
          return;
        }
        if (res.error) {
          setErrorMsg(res.error === 'NETWORK_ERROR' ? t.cfSaveErr : res.error);
          return;
        }
        if (res.ok && res.challengeToken) {
          setQuery('');
          setChallengeToken(res.challengeToken);
          setStep('step2');
          setStep2Password('');
        }
      } else if (authHashes.step1Hash && authHashes.step2Hash) {
        const hash = await sha256Hex(val);
        if (hash === authHashes.step1Hash) {
          setQuery('');
          setStep('step2');
          setStep2Password('');
        }
      }
    } finally {
      setChecking(false);
    }
  };

  const handleStep2Submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!step2Password.trim()) {
      setErrorMsg(t.adminStep2Empty);
      return;
    }
    setChecking(true);
    setErrorMsg('');
    try {
      if (cloudOnline) {
        const res = await apiAuthStep2(challengeToken, step2Password.trim());
        if (res.locked) {
          setErrorMsg(t.cfLockedErr);
          return;
        }
        if (res.expired) {
          setErrorMsg(t.adminChallengeExpired);
          setStep('search');
          setChallengeToken('');
          setStep2Password('');
          return;
        }
        if (res.error) {
          setErrorMsg(res.error === 'NETWORK_ERROR' ? t.cfSaveErr : res.error);
          return;
        }
        if (res.ok && res.needsName) {
          if (res.challengeToken) setChallengeToken(res.challengeToken);
          setStep2Password('');
          setAdminDisplayName('');
          setStep('name');
        } else if (res.ok && res.token) {
          onClose();
          onUnlockAdmin();
        } else {
          setErrorMsg(t.adminStep2Wrong);
          setStep2Password('');
        }
      } else if (authHashes.step1Hash && authHashes.step2Hash) {
        const hash = await sha256Hex(step2Password);
        if (hash === authHashes.step2Hash) {
          setStep2Password('');
          setAdminDisplayName('');
          setStep('name');
        } else {
          setErrorMsg(t.adminStep2Wrong);
          setStep2Password('');
        }
      } else {
        setErrorMsg(t.adminServerRequired);
      }
    } finally {
      setChecking(false);
    }
  };

  const handleNameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = adminDisplayName.replace(/\s+/g, ' ').trim();
    if (cleaned.length < 2) {
      setErrorMsg(t.adminNameEmpty);
      return;
    }
    setChecking(true);
    setErrorMsg('');
    try {
      if (cloudOnline) {
        const res = await apiAuthCompleteLogin(challengeToken, cleaned);
        if (res.expired) {
          setErrorMsg(t.adminChallengeExpired);
          setStep('search');
          setChallengeToken('');
          setAdminDisplayName('');
          return;
        }
        if (res.ok) {
          onClose();
          onUnlockAdmin(undefined, res.adminName ?? cleaned);
        } else {
          setErrorMsg(res.error ?? t.cfSaveErr);
        }
      } else {
        onClose();
        onUnlockAdmin(undefined, cleaned);
      }
    } finally {
      setChecking(false);
    }
  };

  const handleSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (setupPw1.trim().length < 6 || setupPw2.trim().length < 6) {
      setErrorMsg(t.cfSetupErrLen);
      return;
    }
    setChecking(true);
    setErrorMsg('');
    try {
      const res = await apiAuthBootstrap(setupPw1.trim(), setupPw2.trim());
      if (res.ok) {
        onClose();
        onUnlockAdmin('db');
      } else {
        setErrorMsg(res.error ?? t.cfSaveErr);
      }
    } finally {
      setChecking(false);
    }
  };

  const hasResults = results.docs.length > 0 || results.evts.length > 0 || results.pdfs.length > 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 px-3 sm:px-4 pt-6 pb-8 sm:pt-20 backdrop-blur-xs"
      onClick={onClose}
    >
      {step === 'search' ? (
        <div
          className="w-full max-w-2xl overflow-hidden bg-white shadow-2xl border border-[#DCE2DF]"
          style={{ borderRadius: 'var(--radius-card)' }}
          onClick={(e) => e.stopPropagation()}
        >
          <form onSubmit={handleSearchSubmit} className="flex items-center gap-2 sm:gap-3 border-b border-[#E1E6E3] px-3.5 sm:px-5 py-3.5 sm:py-4">
            <Search className="h-5 w-5 text-[#5E6862] shrink-0" />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.searchPlaceholder}
              aria-label={t.searchBtn}
              autoCapitalize="none"
              autoCorrect="off"
              autoComplete="off"
              spellCheck={false}
              className="w-full bg-transparent text-base text-[#101613] placeholder:text-[#86908A] focus:outline-none"
            />
            <button type="submit" disabled={checking} className="btn-accent px-4 py-2 text-sm font-medium shrink-0 cursor-pointer">
              {t.searchBtn}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={t.closeLabel}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#5E6862] hover:bg-[#F2F5F3] cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </form>

          {cloudOnline && authMode === 'setup' && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E1E6E3] bg-[#F4F8F6] px-5 py-3 text-xs sm:text-sm">
              <span className="text-[#23322B]">{t.cfSetupBanner}</span>
              <button
                type="button"
                onClick={() => { setErrorMsg(''); setStep('setup'); }}
                className="font-semibold accent-text hover:underline cursor-pointer"
              >
                {t.cfSetupOpenBtn}
              </button>
            </div>
          )}

          {errorMsg && (
            <p className="px-5 pt-3 text-sm font-medium text-red-700">{errorMsg}</p>
          )}

          <div className="max-h-[60vh] overflow-y-auto p-5">
            {query.trim().length < 2 ? (
              <p className="py-4 text-center text-sm text-[#67716B]">{t.searchEmptyHint}</p>
            ) : !hasResults ? (
              <p className="py-6 text-center text-sm text-[#67716B]">{t.searchNoResults}</p>
            ) : (
              <div className="space-y-5">
                {results.pdfs.length > 0 && (
                  <div>
                    <p className="mb-2 text-xs font-medium uppercase tracking-wider text-[#67716B]">{t.searchGroupPdfs}</p>
                    <div className="divide-y divide-[#ECEFED] border border-[#E1E6E3] rounded-lg">
                      {results.pdfs.map((m) => (
                        <button
                          key={m.monthIndex}
                          type="button"
                          onClick={() => { onClose(); onSelectPdf(m); }}
                          className="flex w-full items-center justify-between gap-3 px-4 py-3 hover:bg-[#F6F8F7] cursor-pointer"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <FileText className="h-4 w-4 accent-text shrink-0" />
                            <span className="truncate text-sm font-medium text-[#101613]">
                              {monthNames[m.monthIndex]} {m.year} — {m.pdf?.fileName}
                            </span>
                          </div>
                          <ArrowRight className="h-4 w-4 text-[#67716B] shrink-0" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {results.docs.length > 0 && (
                  <div>
                    <p className="mb-2 text-xs font-medium uppercase tracking-wider text-[#67716B]">{t.searchGroupDocs}</p>
                    <div className="divide-y divide-[#ECEFED] border border-[#E1E6E3] rounded-lg">
                      {results.docs.map((doc) => (
                        <button
                          key={doc.id}
                          type="button"
                          onClick={() => { onClose(); onSelectDocument(doc); }}
                          className="flex w-full items-center justify-between gap-3 px-4 py-3 text-start hover:bg-[#F6F8F7] cursor-pointer"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-[#101613]">{pickI18n(doc.titleI18n, doc.title, lang)}</p>
                            <p className="truncate text-xs text-[#67716B]">{docCatLabels[doc.category]}</p>
                          </div>
                          <ArrowRight className="h-4 w-4 text-[#67716B] shrink-0" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {results.evts.length > 0 && (
                  <div>
                    <p className="mb-2 text-xs font-medium uppercase tracking-wider text-[#67716B]">{t.searchGroupEvents}</p>
                    <div className="divide-y divide-[#ECEFED] border border-[#E1E6E3] rounded-lg">
                      {results.evts.map((ev) => (
                        <button
                          key={ev.id}
                          type="button"
                          onClick={() => { onClose(); onJumpToEvents(); }}
                          className="flex w-full items-center justify-between gap-3 px-4 py-3 text-start hover:bg-[#F6F8F7] cursor-pointer"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <Calendar className="h-4 w-4 accent-text shrink-0" />
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium text-[#101613]">{pickI18n(ev.titleI18n, ev.title, lang)}</p>
                              <p className="text-xs text-[#67716B] font-mono-nums">{ev.date} · {ev.startTime}</p>
                            </div>
                          </div>
                          <ArrowRight className="h-4 w-4 text-[#67716B] shrink-0" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      ) : step === 'setup' ? (
        <div
          className="w-full max-w-md overflow-hidden bg-white shadow-2xl border border-[#DCE2DF] p-7 sm:p-8"
          style={{ borderRadius: 'var(--radius-card)' }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-start justify-between gap-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl accent-bg-soft accent-text">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={t.closeLabel}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#5E6862] hover:bg-[#F2F5F3] cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <h2 className="mt-5 font-display text-2xl font-bold text-[#101613] tracking-tight">
            {t.cfSetupTitle}
          </h2>
          <p className="mt-2 text-sm text-[#5E6862]">{t.cfSetupDesc}</p>
          <form onSubmit={handleSetupSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="cf-setup-pw1" className="block text-xs font-medium uppercase tracking-wider text-[#5E6862] mb-1.5">
                {t.admPw1New}
              </label>
              <div className="relative">
                <input
                  id="cf-setup-pw1"
                  type={showSetupPw1 ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={setupPw1}
                  onChange={(e) => setSetupPw1(e.target.value)}
                  placeholder="••••••••"
                  autoComplete="new-password"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  className="w-full border border-[#CFD7D3] bg-[#F8FAF9] ps-4 pe-11 py-3 text-sm text-[#101613] focus:border-[var(--accent)] focus:bg-white focus:outline-none"
                  style={{ borderRadius: 'var(--radius-btn)' }}
                />
                <button
                  type="button"
                  onClick={() => setShowSetupPw1((v) => !v)}
                  aria-label={showSetupPw1 ? t.pwHide : t.pwShow}
                  className="absolute end-2 top-1/2 -translate-y-1/2 inline-flex h-8 w-8 items-center justify-center rounded text-[#67716B] hover:text-[#101613] cursor-pointer"
                >
                  {showSetupPw1 ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <div>
              <label htmlFor="cf-setup-pw2" className="block text-xs font-medium uppercase tracking-wider text-[#5E6862] mb-1.5">
                {t.admPw2New}
              </label>
              <div className="relative">
                <input
                  id="cf-setup-pw2"
                  type={showSetupPw2 ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={setupPw2}
                  onChange={(e) => setSetupPw2(e.target.value)}
                  placeholder="••••••••"
                  autoComplete="new-password"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  className="w-full border border-[#CFD7D3] bg-[#F8FAF9] ps-4 pe-11 py-3 text-sm text-[#101613] focus:border-[var(--accent)] focus:bg-white focus:outline-none"
                  style={{ borderRadius: 'var(--radius-btn)' }}
                />
                <button
                  type="button"
                  onClick={() => setShowSetupPw2((v) => !v)}
                  aria-label={showSetupPw2 ? t.pwHide : t.pwShow}
                  className="absolute end-2 top-1/2 -translate-y-1/2 inline-flex h-8 w-8 items-center justify-center rounded text-[#67716B] hover:text-[#101613] cursor-pointer"
                >
                  {showSetupPw2 ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            {errorMsg && <p className="text-sm font-medium text-red-700">{errorMsg}</p>}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 sm:gap-3 pt-1">
              <button type="submit" disabled={checking} className="flex-1 btn-accent min-h-[46px] px-5 py-3 text-sm font-semibold cursor-pointer whitespace-nowrap">
                {t.cfSetupBtn}
              </button>
              <button
                type="button"
                onClick={() => { setStep('search'); setErrorMsg(''); }}
                className="btn-outline-modern min-h-[46px] px-4 py-3 text-sm font-medium cursor-pointer"
              >
                {t.backBtn}
              </button>
            </div>
          </form>
        </div>
      ) : step === 'name' ? (
        <div
          className="w-full max-w-md overflow-hidden bg-white shadow-2xl border border-[#DCE2DF] p-7 sm:p-8"
          style={{ borderRadius: 'var(--radius-card)' }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-start justify-between gap-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl accent-bg-soft accent-text">
              <UserRound className="h-6 w-6" />
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={t.closeLabel}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#5E6862] hover:bg-[#F2F5F3] cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <h2 className="mt-5 font-display text-2xl font-bold text-[#101613] tracking-tight">
            {t.adminNameTitle}
          </h2>
          <p className="mt-2 text-sm text-[#5E6862]">{t.adminNameDesc}</p>
          <form onSubmit={handleNameSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="admin-display-name" className="block text-xs font-medium uppercase tracking-wider text-[#5E6862] mb-1.5">
                {t.adminNameLabel}
              </label>
              <input
                ref={nameInputRef}
                id="admin-display-name"
                type="text"
                maxLength={60}
                value={adminDisplayName}
                onChange={(e) => setAdminDisplayName(e.target.value)}
                placeholder={t.adminNamePlaceholder}
                autoComplete="name"
                className="w-full border border-[#CFD7D3] bg-[#F8FAF9] px-4 py-3 text-sm text-[#101613] focus:border-[var(--accent)] focus:bg-white focus:outline-none"
                style={{ borderRadius: 'var(--radius-btn)' }}
              />
            </div>
            {errorMsg && <p className="text-sm font-medium text-red-700">{errorMsg}</p>}
            <div className="flex items-center gap-3 pt-1">
              <button type="submit" disabled={checking} className="flex-1 btn-accent min-h-[46px] px-5 py-3 text-sm font-semibold cursor-pointer">
                {t.adminNameBtn}
              </button>
              <button
                type="button"
                onClick={() => { setStep('search'); setErrorMsg(''); }}
                className="btn-outline-modern min-h-[46px] px-4 py-3 text-sm font-medium cursor-pointer"
              >
                {t.backBtn}
              </button>
            </div>
          </form>
        </div>
      ) : (
        <div
          className="w-full max-w-md overflow-hidden bg-white shadow-2xl border border-[#DCE2DF] p-7 sm:p-8"
          style={{ borderRadius: 'var(--radius-card)' }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-start justify-between gap-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl accent-bg-soft accent-text">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={t.closeLabel}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#5E6862] hover:bg-[#F2F5F3] cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <h2 className="mt-5 font-display text-2xl font-bold text-[#101613] tracking-tight">
            {t.adminStep2Title}
          </h2>
          <p className="mt-2 text-sm text-[#5E6862]">{t.adminStep2Desc}</p>
          <form onSubmit={handleStep2Submit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="admin-step2-password" className="block text-xs font-medium uppercase tracking-wider text-[#5E6862] mb-1.5">
                {t.adminStep2Label}
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#67716B]" />
                <input
                  ref={step2InputRef}
                  id="admin-step2-password"
                  type={showStep2Pw ? 'text' : 'password'}
                  value={step2Password}
                  onChange={(e) => setStep2Password(e.target.value)}
                  placeholder="••••••••"
                  autoComplete="current-password"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  className="w-full border border-[#CFD7D3] bg-[#F8FAF9] ps-10 pe-11 py-3 text-sm text-[#101613] focus:border-[var(--accent)] focus:bg-white focus:outline-none"
                  style={{ borderRadius: 'var(--radius-btn)' }}
                />
                <button
                  type="button"
                  onClick={() => setShowStep2Pw((v) => !v)}
                  aria-label={showStep2Pw ? t.pwHide : t.pwShow}
                  className="absolute end-2 top-1/2 -translate-y-1/2 inline-flex h-8 w-8 items-center justify-center rounded text-[#67716B] hover:text-[#101613] cursor-pointer"
                >
                  {showStep2Pw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            {errorMsg && <p className="text-sm font-medium text-red-700">{errorMsg}</p>}
            <div className="flex items-center gap-3 pt-1">
              <button type="submit" disabled={checking} className="flex-1 btn-accent px-5 py-3 text-sm font-semibold cursor-pointer">
                {t.adminStep2Btn}
              </button>
              <button
                type="button"
                onClick={() => { setStep('search'); setErrorMsg(''); }}
                className="btn-outline-modern px-4 py-3 text-sm font-medium cursor-pointer"
              >
                {t.backBtn}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

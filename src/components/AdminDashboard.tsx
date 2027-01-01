import React, { useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Check,
  Download,
  Eye,
  EyeOff,
  FileText,
  Image as ImageIcon,
  Inbox,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Palette,
  Plus,
  RotateCcw,
  Trash2,
  Type,
  Upload,
  X,
} from 'lucide-react';
import {
  ACCENT_PRESETS,
  DEFAULT_IMAGES,
  DOC_CATEGORY_IDS,
  EVENT_CATEGORY_IDS,
  pickI18n,
} from '../data/defaults';
import {
  DOC_CATEGORY_LABELS,
  EVENT_CATEGORY_LABELS,
  MONTH_NAMES,
  UI_TEXT,
} from '../i18n/translations';
import { FestivalModeCard } from './FestivalModeCard';
import {
  AdminAuthHashes,
  DesignAccentPreset,
  DesignFont,
  DesignRadius,
  DocCategoryId,
  EventCategoryId,
  Lang,
  MonthlyPrayerPdf,
  MosqueDocument,
  MosqueEvent,
  MosqueSiteData,
  PdfAttachment,
  SiteContentOverrides,
} from '../types';
import {
  apiChangePasswords,
  apiDeleteFile,
  apiUploadFile,
  AuthMode,
  getSafeApkUrl,
  getSafePaypalUrl,
} from '../utils/api';
import {
  deleteBinaryFile,
  formatFileSize,
  getActiveKhutbaInfo,
  saveBinaryFile,
  sha256Hex,
} from '../utils/storage';

type AdminTab =
  | 'overview'
  | 'pdfs'
  | 'docs'
  | 'events'
  | 'texts'
  | 'media'
  | 'design'
  | 'inbox'
  | 'security';

interface AdminDashboardProps {
  lang: Lang;
  onChangeLang: (lang: Lang) => void;
  cloudOnline: boolean;
  hasDb: boolean;
  hasR2: boolean;
  authMode: AuthMode;
  data: MosqueSiteData;
  authHashes: AdminAuthHashes;
  onUpdateData: (next: MosqueSiteData) => void;
  onUpdateAuth: (next: AdminAuthHashes) => void;
  onToggleInquiry: (id: string, resolved: boolean) => void;
  onDeleteInquiry: (id: string) => void;
  onPreviewPdf: (pdf: PdfAttachment, title: string) => void;
  onResetAll: () => void;
  onViewPublicSite: () => void;
  onLogout: () => void;
  onNotify: (msg: string) => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  lang,
  onChangeLang,
  cloudOnline,
  hasDb,
  hasR2,
  authMode,
  data,
  authHashes,
  onUpdateData,
  onUpdateAuth,
  onToggleInquiry,
  onDeleteInquiry,
  onPreviewPdf,
  onResetAll,
  onViewPublicSite,
  onLogout,
  onNotify,
}) => {
  const t = UI_TEXT[lang];
  const monthNames = MONTH_NAMES[lang];
  const docCatLabels = DOC_CATEGORY_LABELS[lang];
  const evCatLabels = EVENT_CATEGORY_LABELS[lang];

  const [tab, setTab] = useState<AdminTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Document Editor State
  const [editingDoc, setEditingDoc] = useState<MosqueDocument | null>(null);
  const [docFormOpen, setDocFormOpen] = useState(false);
  const [docTitle, setDocTitle] = useState('');
  const [docCat, setDocCat] = useState<DocCategoryId>('rules');
  const [docAuthor, setDocAuthor] = useState('');
  const [docSummary, setDocSummary] = useState('');
  const [docContent, setDocContent] = useState('');
  const [docPinned, setDocPinned] = useState(false);
  const [docPdf, setDocPdf] = useState<PdfAttachment | null>(null);

  // Event Editor State
  const [evTitle, setEvTitle] = useState('');
  const [evCat, setEvCat] = useState<EventCategoryId>('community');
  const [evDate, setEvDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [evStart, setEvStart] = useState('18:30');
  const [evEnd, setEvEnd] = useState('20:00');
  const [evLoc, setEvLoc] = useState('');
  const [evSpeaker, setEvSpeaker] = useState('');
  const [evCap, setEvCap] = useState(60);
  const [evDesc, setEvDesc] = useState('');

  // Password Change State
  const [pw1New, setPw1New] = useState('');
  const [pw1Confirm, setPw1Confirm] = useState('');
  const [pw2New, setPw2New] = useState('');
  const [pw2Confirm, setPw2Confirm] = useState('');
  const [showChangePw, setShowChangePw] = useState(false);
  const [pwMessage, setPwMessage] = useState('');
  const [pwError, setPwError] = useState(false);

  const navItems: Array<{ id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'overview', label: t.admNavOverview, icon: LayoutDashboard },
    { id: 'pdfs', label: t.admNavPdfs, icon: FileText },
    { id: 'docs', label: t.admNavDocs, icon: FileText },
    { id: 'events', label: t.admNavEvents, icon: Calendar },
    { id: 'texts', label: t.admNavTexts, icon: Type },
    { id: 'media', label: t.admNavMedia, icon: ImageIcon },
    { id: 'design', label: t.admNavDesign, icon: Palette },
    { id: 'inbox', label: t.admNavInbox, icon: Inbox },
    { id: 'security', label: t.admNavSecurity, icon: KeyRound },
  ];

  const uploadedPdfCount = data.monthlyPdfs.filter((m) => m.pdf !== null).length;
  const openInquiries = data.inquiries.filter((i) => !i.resolved).length;
  const activeKhutba = getActiveKhutbaInfo(data.khutba);

  const updateOverride = <K extends keyof SiteContentOverrides>(key: K, val: string) => {
    onUpdateData({ ...data, overrides: { ...data.overrides, [key]: val } });
  };

  const isR2Url = (url?: string) => Boolean(url && url.startsWith('/api/files/'));
  const extractR2Id = (url?: string) => {
    if (!url || !url.startsWith('/api/files/')) return null;
    const id = url.slice('/api/files/'.length).split(/[?#]/)[0];
    return id || null;
  };

  const cleanupAttachment = async (pdf: PdfAttachment | null | undefined) => {
    if (!pdf) return;
    if (cloudOnline && hasR2 && isR2Url(pdf.url)) {
      await apiDeleteFile(pdf.id).catch(() => undefined);
    } else if (!pdf.url) {
      await deleteBinaryFile(pdf.id);
    }
  };

  const handleMonthPdfUpload = async (month: MonthlyPrayerPdf, file: File) => {
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) return;
    try {
      const previous = month.pdf;
      let attachment: PdfAttachment;
      if (cloudOnline && hasR2) {
        attachment = await apiUploadFile(file);
      } else {
        const id = `month-pdf-${month.year}-${month.monthIndex}-${Date.now()}`;
        await saveBinaryFile(id, file);
        attachment = {
          id,
          fileName: file.name,
          sizeBytes: file.size,
          uploadedAt: new Date().toISOString().slice(0, 10),
        };
      }
      // Automatically delete previous file only after the new one succeeds
      if (previous && previous.id !== attachment.id) {
        await cleanupAttachment(previous);
      }
      onUpdateData({
        ...data,
        monthlyPdfs: data.monthlyPdfs.map((m) =>
          m.monthIndex === month.monthIndex ? { ...m, pdf: attachment } : m
        ),
      });
      onNotify(`${monthNames[month.monthIndex]} — PDF`);
    } catch {
      onNotify(t.cfUploadErr);
    }
  };

  const handleMonthPdfRemove = async (month: MonthlyPrayerPdf) => {
    await cleanupAttachment(month.pdf);
    onUpdateData({
      ...data,
      monthlyPdfs: data.monthlyPdfs.map((m) =>
        m.monthIndex === month.monthIndex ? { ...m, pdf: null } : m
      ),
    });
  };

  const openNewDoc = () => {
    setEditingDoc(null);
    setDocTitle('');
    setDocCat('rules');
    setDocAuthor('');
    setDocSummary('');
    setDocContent('');
    setDocPinned(false);
    setDocPdf(null);
    setDocFormOpen(true);
  };

  const openEditDoc = (doc: MosqueDocument) => {
    setEditingDoc(doc);
    setDocTitle(pickI18n(doc.titleI18n, doc.title, lang));
    setDocCat(doc.category);
    setDocAuthor(pickI18n(doc.authorI18n, doc.author, lang));
    setDocSummary(pickI18n(doc.summaryI18n, doc.summary, lang));
    setDocContent(pickI18n(doc.contentI18n, doc.content, lang));
    setDocPinned(Boolean(doc.pinned));
    setDocPdf(doc.pdf);
    setDocFormOpen(true);
  };

  const handleDocPdfFile = async (file: File) => {
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) return;
    try {
      const previous = docPdf;
      const savedOriginalId = editingDoc?.pdf?.id;
      let nextPdf: PdfAttachment;
      if (cloudOnline && hasR2) {
        nextPdf = await apiUploadFile(file);
      } else {
        const id = `doc-pdf-${Date.now()}`;
        await saveBinaryFile(id, file);
        nextPdf = {
          id,
          fileName: file.name,
          sizeBytes: file.size,
          uploadedAt: new Date().toISOString().slice(0, 10),
        };
      }
      setDocPdf(nextPdf);
      // Clean up temporary replaced PDF immediately (saved original is cleaned on Save)
      if (previous && previous.id !== nextPdf.id && previous.id !== savedOriginalId) {
        await cleanupAttachment(previous);
      }
    } catch {
      onNotify(t.cfUploadErr);
    }
  };

  const handleSaveDoc = (e: React.FormEvent) => {
    e.preventDefault();
    if (!docTitle.trim()) return;
    const today = new Date().toISOString().slice(0, 10);
    if (editingDoc) {
      const oldPdf = editingDoc.pdf;
      if (oldPdf && oldPdf.id !== docPdf?.id) {
        void cleanupAttachment(oldPdf);
      }
      onUpdateData({
        ...data,
        documents: data.documents.map((d) =>
          d.id === editingDoc.id
            ? {
                ...d,
                category: docCat,
                title: docTitle.trim(),
                summary: docSummary.trim(),
                content: docContent.trim(),
                author: docAuthor.trim() || 'Admin',
                titleI18n: { de: docTitle.trim(), en: docTitle.trim(), ar: docTitle.trim() },
                summaryI18n: { de: docSummary.trim(), en: docSummary.trim(), ar: docSummary.trim() },
                contentI18n: { de: docContent.trim(), en: docContent.trim(), ar: docContent.trim() },
                authorI18n: undefined,
                pinned: docPinned,
                updatedAt: today,
                pdf: docPdf,
              }
            : d
        ),
      });
    } else {
      const created: MosqueDocument = {
        id: `doc-${Date.now()}`,
        category: docCat,
        title: docTitle.trim(),
        summary: docSummary.trim() || docContent.trim().slice(0, 140),
        content: docContent.trim(),
        author: docAuthor.trim() || 'Admin',
        pinned: docPinned,
        updatedAt: today,
        pdf: docPdf,
      };
      onUpdateData({ ...data, documents: [created, ...data.documents] });
    }
    setDocFormOpen(false);
    setEditingDoc(null);
  };

  const handleDeleteDoc = async (doc: MosqueDocument) => {
    await cleanupAttachment(doc.pdf);
    onUpdateData({ ...data, documents: data.documents.filter((d) => d.id !== doc.id) });
  };

  const handleAddEvent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!evTitle.trim()) return;
    const created: MosqueEvent = {
      id: `evt-${Date.now()}`,
      category: evCat,
      title: evTitle.trim(),
      date: evDate,
      startTime: evStart,
      endTime: evEnd,
      location: evLoc.trim() || '-',
      speaker: evSpeaker.trim() || '-',
      description: evDesc.trim() || '',
      capacity: Math.max(5, Number(evCap) || 60),
      initialRegistrations: 0,
    };
    onUpdateData({ ...data, events: [...data.events, created] });
    setEvTitle('');
    setEvDesc('');
  };

  const handleMediaFile = async (slot: keyof MosqueSiteData['media'], file: File) => {
    if (!file.type.startsWith('image/') || file.size > 5 * 1024 * 1024) {
      onNotify(t.cfUploadErr);
      return;
    }
    if (cloudOnline && hasR2) {
      try {
        const previousId = extractR2Id(data.media[slot]);
        const uploaded = await apiUploadFile(file);
        if (uploaded.url) {
          if (previousId && previousId !== uploaded.id) {
            void apiDeleteFile(previousId).catch(() => undefined);
          }
          onUpdateData({ ...data, media: { ...data.media, [slot]: uploaded.url } });
        }
      } catch {
        onNotify(t.cfUploadErr);
      }
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onUpdateData({ ...data, media: { ...data.media, [slot]: reader.result } });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleUpdatePasswords = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwMessage('');
    setPwError(false);

    const p1 = pw1New.trim();
    const p1c = pw1Confirm.trim();
    const p2 = pw2New.trim();
    const p2c = pw2Confirm.trim();

    if (p1 && p1 !== p1c) { setPwError(true); setPwMessage(t.admPwMismatchErr); return; }
    if (p2 && p2 !== p2c) { setPwError(true); setPwMessage(t.admPwMismatchErr); return; }
    if (!p1 && !p2) { setPwError(true); setPwMessage(t.admPwNoneErr); return; }

    if (cloudOnline && hasDb) {
      if ((p1 && p1.length < 6) || (p2 && p2.length < 6)) {
        setPwError(true);
        setPwMessage(t.cfSetupErrLen);
        return;
      }
      const res = await apiChangePasswords({
        step1Password: p1 || undefined,
        step2Password: p2 || undefined,
      });
      if (!res.ok) {
        setPwError(true);
        setPwMessage(res.error ?? t.cfSaveErr);
        return;
      }
      onUpdateAuth({ ...authHashes, updatedAt: res.updatedAt ?? new Date().toLocaleString() });
      setPw1New(''); setPw1Confirm(''); setPw2New(''); setPw2Confirm('');
      setPwError(false);
      setPwMessage(t.admPwSavedOk);
      return;
    }

    let next1 = authHashes.step1Hash;
    let next2 = authHashes.step2Hash;
    if (p1) {
      if (p1.length < 4) { setPwError(true); setPwMessage(t.admPwShortErr); return; }
      next1 = await sha256Hex(p1);
    }
    if (p2) {
      if (p2.length < 4) { setPwError(true); setPwMessage(t.admPwShortErr); return; }
      next2 = await sha256Hex(p2);
    }
    onUpdateAuth({ step1Hash: next1, step2Hash: next2, updatedAt: new Date().toLocaleString() });
    setPw1New(''); setPw1Confirm(''); setPw2New(''); setPw2Confirm('');
    setPwError(false);
    setPwMessage(t.admPwSavedOk);
  };

  const handleExportBackup = () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bitburger-moschee-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportBackup = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as MosqueSiteData;
        if (!parsed.design) return;
        onUpdateData(parsed);
      } catch {
        // ignore invalid json
      }
    };
    reader.readAsText(file);
  };

  const activeNavItem = navItems.find((n) => n.id === tab) ?? navItems[0];

  return (
    <div className="min-h-screen bg-[#F3F5F4] text-[#101613] flex flex-col lg:flex-row">
      {/* Compact Sticky Mobile Admin Header */}
      <div className="lg:hidden sticky top-0 z-30 bg-[#071B15] text-white border-b border-white/10">
        <div className="flex items-center justify-between gap-2 px-3.5 py-3">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label={mobileMenuOpen ? t.menuClose : t.menuOpen}
            aria-expanded={mobileMenuOpen}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/20 text-white hover:bg-white/10 cursor-pointer"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>

          <div className="min-w-0 flex-1 text-center">
            <p className="text-[10px] uppercase tracking-[0.14em] text-[#D8BC79] truncate">
              {t.admTitle}
            </p>
            <p className="text-sm font-semibold truncate">{activeNavItem.label}</p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <div className="inline-flex rounded border border-white/15 bg-white/5 p-0.5 text-[11px]">
              {(['de', 'en', 'ar'] as const).map((l) => (
                <button
                  key={l}
                  type="button"
                  onClick={() => onChangeLang(l)}
                  className={`px-1.5 py-1 rounded-xs font-semibold cursor-pointer ${
                    lang === l ? 'bg-white text-[#071B15]' : 'text-white/75'
                  }`}
                >
                  {l === 'ar' ? 'ع' : l.toUpperCase()}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onViewPublicSite}
              aria-label={t.admViewSite}
              title={t.admViewSite}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-white/20 text-white hover:bg-white/10 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
            </button>
            <button
              type="button"
              onClick={onLogout}
              aria-label={t.admLogout}
              title={t.admLogout}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-white/20 text-white hover:bg-white/10 cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <nav className="border-t border-white/10 bg-[#0A241C] px-3 py-3 grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-[70dvh] overflow-y-auto">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`flex min-h-[44px] items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium transition-colors cursor-pointer text-start ${
                    active ? 'bg-white text-[#071B15]' : 'text-white/85 hover:bg-white/10'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                  {item.id === 'inbox' && openInquiries > 0 && (
                    <span className="ms-auto font-mono-nums text-xs px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-200">
                      {openInquiries}
                    </span>
                  )}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onViewPublicSite();
              }}
              className="sm:col-span-2 mt-1 flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#D8BC79] px-4 py-2.5 text-sm font-semibold text-[#071B15] hover:bg-[#E3C98C] cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
              {t.admViewSite}
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="sm:col-span-2 flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-white/20 px-4 py-2.5 text-sm font-medium text-white hover:bg-white/10 cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
              {t.admLogout}
            </button>
          </nav>
        )}
      </div>

      {/* Desktop / Laptop Sidebar */}
      <aside className="hidden lg:flex lg:w-72 lg:min-h-screen lg:sticky lg:top-0 lg:self-start bg-[#071B15] text-white flex-col shrink-0">
        <div className="p-6 border-b border-white/10">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs uppercase tracking-[0.14em] text-[#D8BC79]">{t.admSubtitle}</p>
            <div className="inline-flex rounded border border-white/15 bg-white/5 p-0.5 text-[11px]">
              {(['de', 'en', 'ar'] as const).map((l) => (
                <button
                  key={l}
                  type="button"
                  onClick={() => onChangeLang(l)}
                  className={`px-1.5 py-0.5 rounded-xs font-semibold cursor-pointer ${
                    lang === l ? 'bg-white text-[#071B15]' : 'text-white/70 hover:text-white'
                  }`}
                >
                  {l === 'ar' ? 'ع' : l.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
          <h1 className="mt-2 font-display text-xl font-bold tracking-tight">{t.admTitle}</h1>
          <p className="mt-0.5 text-xs text-white/65 truncate">{data.overrides.name || t.siteName}</p>
          {cloudOnline && (
            <p className="mt-2 text-[11px] font-medium text-[#D8BC79]">
              {hasDb ? t.cfBackendBadge : t.cfPagesAuthBadge}
            </p>
          )}
        </div>

        <nav className="flex-1 p-3 flex flex-col gap-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer text-start ${
                  active ? 'bg-white text-[#071B15]' : 'text-white/75 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
                {item.id === 'inbox' && openInquiries > 0 && (
                  <span className="ms-auto font-mono-nums text-xs px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-200">
                    {openInquiries}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-2">
          <button
            type="button"
            onClick={onViewPublicSite}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#D8BC79] px-4 py-2.5 text-sm font-semibold text-[#071B15] hover:bg-[#E3C98C] cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
            {t.admViewSite}
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-white/20 px-4 py-2.5 text-sm font-medium text-white hover:bg-white/10 cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            {t.admLogout}
          </button>
        </div>
      </aside>

      <main className="flex-1 p-4 sm:p-8 lg:p-10 max-w-6xl w-full mx-auto min-w-0">
        {tab === 'overview' && (
          <div className="space-y-8">
            <div>
              <h2 className="font-display text-3xl font-bold tracking-tight">{t.admHello}</h2>
              <p className="mt-1 text-sm text-[#525C56]">{t.admHelloSub}</p>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              <div className="card-modern p-5">
                <p className="text-xs text-[#67716B]">{t.admKpiPdfs}</p>
                <p className="mt-2 font-mono-nums text-3xl font-bold text-[#101613]">{uploadedPdfCount} / 12</p>
              </div>
              <div className="card-modern p-5">
                <p className="text-xs text-[#67716B]">{t.admKpiDocs}</p>
                <p className="mt-2 font-mono-nums text-3xl font-bold text-[#101613]">{data.documents.length}</p>
              </div>
              <div className="card-modern p-5">
                <p className="text-xs text-[#67716B]">{t.admKpiKhutba}</p>
                <p className="mt-2 font-mono-nums text-3xl font-bold accent-text">{activeKhutba.activeTime}</p>
                <p className="text-xs text-[#67716B]">{activeKhutba.isSummer ? t.seasonSummerLong : t.seasonWinterLong}</p>
              </div>
              <div className="card-modern p-5">
                <p className="text-xs text-[#67716B]">{t.admKpiInbox}</p>
                <p className="mt-2 font-mono-nums text-3xl font-bold text-[#101613]">{openInquiries}</p>
              </div>
            </div>
            <FestivalModeCard
              lang={lang}
              design={data.design}
              onChange={(nextDesign) => onUpdateData({ ...data, design: nextDesign })}
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {[
                { id: 'pdfs' as AdminTab, title: t.admNavPdfs, desc: t.admCardPdfsDesc },
                { id: 'docs' as AdminTab, title: t.admNavDocs, desc: t.admCardDocsDesc },
                { id: 'design' as AdminTab, title: t.admNavDesign, desc: t.admCardDesignDesc },
                { id: 'media' as AdminTab, title: t.admNavMedia, desc: t.admCardMediaDesc },
                { id: 'texts' as AdminTab, title: t.admNavTexts, desc: t.admCardTextsDesc },
                { id: 'security' as AdminTab, title: t.admNavSecurity, desc: t.admCardSecDesc },
              ].map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setTab(c.id)}
                  className="card-modern p-5 text-start hover:border-[var(--accent)] transition-colors cursor-pointer"
                >
                  <h3 className="font-display text-lg font-semibold text-[#101613]">{c.title}</h3>
                  <p className="mt-1 text-sm text-[#525C56]">{c.desc}</p>
                </button>
              ))}
            </div>
          </div>
        )}

        {tab === 'pdfs' && (
          <div className="space-y-8">
            <h2 className="font-display text-3xl font-bold">{t.admNavPdfs}</h2>
            <div className="card-modern p-6 grid grid-cols-1 md:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-medium uppercase text-[#67716B] mb-1">{t.admYearLabel}</label>
                <input
                  type="number"
                  value={data.khutba.sheetsYear}
                  onChange={(e) => {
                    const y = Number(e.target.value) || new Date().getFullYear();
                    onUpdateData({
                      ...data,
                      khutba: { ...data.khutba, sheetsYear: y },
                      monthlyPdfs: data.monthlyPdfs.map((m) => ({ ...m, year: y })),
                    });
                  }}
                  className="w-full rounded-lg border border-[#CFD7D3] px-3 py-2 font-mono-nums text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium uppercase text-[#67716B] mb-1">{t.admModeLabel}</label>
                <select
                  value={data.khutba.mode}
                  onChange={(e) =>
                    onUpdateData({
                      ...data,
                      khutba: { ...data.khutba, mode: e.target.value as MosqueSiteData['khutba']['mode'] },
                    })
                  }
                  className="w-full rounded-lg border border-[#CFD7D3] bg-white px-3 py-2 text-sm"
                >
                  <option value="auto">{t.admModeAuto}</option>
                  <option value="winter">{t.admModeWinter}</option>
                  <option value="summer">{t.admModeSummer}</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium uppercase text-[#67716B] mb-1">{t.admWinterTime}</label>
                <input
                  type="time"
                  value={data.khutba.winterTime}
                  onChange={(e) => onUpdateData({ ...data, khutba: { ...data.khutba, winterTime: e.target.value } })}
                  className="w-full rounded-lg border border-[#CFD7D3] px-3 py-2 font-mono-nums text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium uppercase text-[#67716B] mb-1">{t.admSummerTime}</label>
                <input
                  type="time"
                  value={data.khutba.summerTime}
                  onChange={(e) => onUpdateData({ ...data, khutba: { ...data.khutba, summerTime: e.target.value } })}
                  className="w-full rounded-lg border border-[#CFD7D3] px-3 py-2 font-mono-nums text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {data.monthlyPdfs.map((m) => (
                <div key={m.monthIndex} className="card-modern p-5 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between">
                      <h3 className="font-display text-lg font-semibold">
                        {monthNames[m.monthIndex]} {m.year}
                      </h3>
                      <span className="font-mono-nums text-xs text-[#67716B]">{String(m.monthIndex + 1).padStart(2, '0')}</span>
                    </div>
                    <p className="mt-2 truncate text-xs text-[#525C56]">
                      {m.pdf ? `${m.pdf.fileName} (${formatFileSize(m.pdf.sizeBytes)})` : t.admNoPdfYet}
                    </p>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <label className="flex-1 inline-flex items-center justify-center gap-1.5 btn-accent px-3 py-2 text-xs font-medium cursor-pointer">
                      <Upload className="h-3.5 w-3.5" />
                      {m.pdf ? t.admReplacePdf : t.admUploadPdf}
                      <input type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleMonthPdfUpload(m, f); e.target.value = ''; }} />
                    </label>
                    {m.pdf && (
                      <>
                        <button type="button" onClick={() => onPreviewPdf(m.pdf!, `${monthNames[m.monthIndex]} ${m.year}`)} className="btn-outline-modern px-2.5 py-2 cursor-pointer" aria-label={t.viewBtn}>
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        <button type="button" onClick={() => handleMonthPdfRemove(m)} className="rounded-lg border border-red-200 px-2.5 py-2 text-red-700 hover:bg-red-50 cursor-pointer" aria-label={t.admDelete}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'docs' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <h2 className="font-display text-3xl font-bold">{t.admNavDocs}</h2>
              <button type="button" onClick={openNewDoc} className="inline-flex items-center gap-2 btn-accent px-4 py-2.5 text-sm font-medium cursor-pointer">
                <Plus className="h-4 w-4" />
                {t.admNewDoc}
              </button>
            </div>
            {docFormOpen && (
              <form onSubmit={handleSaveDoc} className="card-modern p-6 space-y-4">
                <h3 className="font-display text-xl font-semibold">{editingDoc ? t.admEditDoc : t.admCreateDoc}</h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="md:col-span-2">
                    <label className="block text-xs font-medium uppercase text-[#67716B] mb-1">{t.admTitleField}</label>
                    <input type="text" required value={docTitle} onChange={(e) => setDocTitle(e.target.value)} className="w-full rounded-lg border border-[#CFD7D3] px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium uppercase text-[#67716B] mb-1">{t.admCatField}</label>
                    <select value={docCat} onChange={(e) => setDocCat(e.target.value as DocCategoryId)} className="w-full rounded-lg border border-[#CFD7D3] bg-white px-3 py-2 text-sm">
                      {DOC_CATEGORY_IDS.filter((c) => c !== 'all').map((c) => (
                        <option key={c} value={c}>{docCatLabels[c]}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="md:col-span-2">
                    <label className="block text-xs font-medium uppercase text-[#67716B] mb-1">{t.admSummaryField}</label>
                    <input type="text" value={docSummary} onChange={(e) => setDocSummary(e.target.value)} className="w-full rounded-lg border border-[#CFD7D3] px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium uppercase text-[#67716B] mb-1">{t.admAuthorField}</label>
                    <input type="text" value={docAuthor} onChange={(e) => setDocAuthor(e.target.value)} className="w-full rounded-lg border border-[#CFD7D3] px-3 py-2 text-sm" />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium uppercase text-[#67716B] mb-1">{t.admContentField}</label>
                  <textarea rows={6} value={docContent} onChange={(e) => setDocContent(e.target.value)} className="w-full rounded-lg border border-[#CFD7D3] px-3 py-2 text-sm" />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <label className="inline-flex items-center gap-2 text-sm cursor-pointer">
                    <input type="checkbox" checked={docPinned} onChange={(e) => setDocPinned(e.target.checked)} className="h-4 w-4 accent-[var(--accent)]" />
                    {t.admPinField}
                  </label>
                  <label className="inline-flex items-center gap-2 btn-outline-modern px-3.5 py-2 text-xs font-medium cursor-pointer">
                    <Upload className="h-3.5 w-3.5" />
                    {docPdf ? docPdf.fileName : t.admAttachPdf}
                    <input type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleDocPdfFile(f); e.target.value = ''; }} />
                  </label>
                </div>
                <div className="flex gap-2 justify-end pt-2 border-t border-[#ECEFED]">
                  <button type="button" onClick={() => setDocFormOpen(false)} className="btn-outline-modern px-4 py-2 text-sm cursor-pointer">{t.admCancel}</button>
                  <button type="submit" className="btn-accent px-5 py-2 text-sm font-medium cursor-pointer">{t.admSave}</button>
                </div>
              </form>
            )}
            <div className="card-modern divide-y divide-[#ECEFED]">
              {data.documents.map((doc) => (
                <div key={doc.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-xs text-[#67716B]">
                      <span className="font-medium accent-text">{docCatLabels[doc.category]}</span> · {doc.updatedAt}
                      {doc.pinned ? ` · ${t.importantLabel}` : ''}
                    </p>
                    <h3 className="mt-1 font-display text-lg font-semibold text-[#101613]">
                      {pickI18n(doc.titleI18n, doc.title, lang)}
                    </h3>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button type="button" onClick={() => openEditDoc(doc)} className="btn-outline-modern px-3 py-1.5 text-xs font-medium cursor-pointer">{t.admEdit}</button>
                    <button type="button" onClick={() => handleDeleteDoc(doc)} className="rounded-lg border border-red-200 px-2.5 py-1.5 text-red-700 hover:bg-red-50 cursor-pointer" aria-label={t.admDelete}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'events' && (
          <div className="space-y-6">
            <h2 className="font-display text-3xl font-bold">{t.admEventsTitle}</h2>
            <form onSubmit={handleAddEvent} className="card-modern p-6 grid grid-cols-1 md:grid-cols-3 gap-4">
              <input type="text" required value={evTitle} onChange={(e) => setEvTitle(e.target.value)} placeholder={t.admTitleField} className="md:col-span-2 rounded-lg border border-[#CFD7D3] px-3 py-2 text-sm" />
              <select value={evCat} onChange={(e) => setEvCat(e.target.value as EventCategoryId)} className="rounded-lg border border-[#CFD7D3] bg-white px-3 py-2 text-sm">
                {EVENT_CATEGORY_IDS.filter((c) => c !== 'all').map((c) => (
                  <option key={c} value={c}>{evCatLabels[c]}</option>
                ))}
              </select>
              <input type="date" value={evDate} onChange={(e) => setEvDate(e.target.value)} className="rounded-lg border border-[#CFD7D3] px-3 py-2 font-mono-nums text-sm" />
              <div className="grid grid-cols-2 gap-2">
                <input type="time" value={evStart} onChange={(e) => setEvStart(e.target.value)} className="rounded-lg border border-[#CFD7D3] px-2 py-2 font-mono-nums text-sm" />
                <input type="time" value={evEnd} onChange={(e) => setEvEnd(e.target.value)} className="rounded-lg border border-[#CFD7D3] px-2 py-2 font-mono-nums text-sm" />
              </div>
              <input type="text" value={evLoc} onChange={(e) => setEvLoc(e.target.value)} placeholder={t.admPlaceholdersRoom} className="rounded-lg border border-[#CFD7D3] px-3 py-2 text-sm" />
              <input type="text" value={evSpeaker} onChange={(e) => setEvSpeaker(e.target.value)} placeholder={t.leaderLabel} className="rounded-lg border border-[#CFD7D3] px-3 py-2 text-sm" />
              <input type="number" value={evCap} onChange={(e) => setEvCap(Number(e.target.value))} placeholder={t.admPlaceholderSeats} className="rounded-lg border border-[#CFD7D3] px-3 py-2 font-mono-nums text-sm" />
              <textarea rows={2} value={evDesc} onChange={(e) => setEvDesc(e.target.value)} placeholder={t.admPlaceholderDesc} className="md:col-span-3 rounded-lg border border-[#CFD7D3] px-3 py-2 text-sm" />
              <div className="md:col-span-3 flex justify-end">
                <button type="submit" className="btn-accent px-5 py-2 text-sm font-medium cursor-pointer">{t.admAddEvent}</button>
              </div>
            </form>
            <div className="card-modern divide-y divide-[#ECEFED]">
              {data.events.map((ev) => (
                <div key={ev.id} className="p-5 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-mono-nums text-[#67716B]">{ev.date} · {ev.startTime}–{ev.endTime} · {evCatLabels[ev.category]}</p>
                    <h3 className="font-display text-lg font-semibold">{pickI18n(ev.titleI18n, ev.title, lang)}</h3>
                  </div>
                  <button type="button" onClick={() => onUpdateData({ ...data, events: data.events.filter((x) => x.id !== ev.id) })} className="rounded-lg border border-red-200 px-2.5 py-1.5 text-red-700 hover:bg-red-50 cursor-pointer" aria-label={t.admDelete}>
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'texts' && (
          <div className="space-y-6">
            <div>
              <h2 className="font-display text-3xl font-bold">{t.admTextsTitle}</h2>
              <p className="mt-1 text-sm text-[#525C56]">{t.admTextsSub}</p>
            </div>
            <div className="card-modern p-6 space-y-4">
              {(Object.keys(t.admTextLabels) as Array<keyof typeof t.admTextLabels>).map((key) => {
                const val = data.overrides[key as keyof SiteContentOverrides] ?? '';
                const isPaypalField = key === 'donationPaypalUrl';
                const isApkField = key === 'androidApkUrl';
                const paypalInvalid = isPaypalField && val.trim().length > 0 && !getSafePaypalUrl(val);
                const apkInvalid = isApkField && val.trim().length > 0 && !getSafeApkUrl(val);
                const invalid = paypalInvalid || apkInvalid;
                return (
                  <div key={key}>
                    <label className="block text-xs font-medium uppercase tracking-wider text-[#67716B] mb-1">
                      {t.admTextLabels[key]}
                    </label>
                    <input
                      type={isPaypalField || isApkField ? 'url' : 'text'}
                      value={val}
                      placeholder={
                        isPaypalField
                          ? 'https://www.paypal.com/donate/?hosted_button_id=...'
                          : isApkField
                            ? 'https://github.com/.../releases/latest/download/Bitburger-Moschee.apk'
                            : undefined
                      }
                      onChange={(e) => updateOverride(key as keyof SiteContentOverrides, e.target.value)}
                      className={`w-full rounded-lg border px-3 py-2 text-sm ${
                        invalid ? 'border-red-400 bg-red-50/40' : 'border-[#CFD7D3]'
                      }`}
                    />
                    {isPaypalField && (
                      <p className={`mt-1 text-xs ${paypalInvalid ? 'font-medium text-red-700' : 'text-[#67716B]'}`}>
                        {paypalInvalid ? t.admPaypalInvalid : t.admPaypalHint}
                      </p>
                    )}
                    {isApkField && (
                      <p className={`mt-1 text-xs ${apkInvalid ? 'font-medium text-red-700' : 'text-[#67716B]'}`}>
                        {apkInvalid ? t.admApkInvalid : t.admApkHint}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {tab === 'media' && (
          <div className="space-y-6">
            <div>
              <h2 className="font-display text-3xl font-bold">{t.admMediaTitle}</h2>
              <p className="mt-1 text-sm text-[#525C56]">{t.admMediaSub}</p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {(
                [
                  ['heroImage', t.admHeroPhoto, DEFAULT_IMAGES.hero],
                  ['schoolImage', t.admSchoolPhoto, DEFAULT_IMAGES.school],
                  ['communityImage', t.admCommunityPhoto, DEFAULT_IMAGES.community],
                  ['architectureImage', t.admArchPhoto, DEFAULT_IMAGES.architecture],
                ] as Array<[keyof MosqueSiteData['media'], string, string]>
              ).map(([slot, label, fallback]) => (
                <div key={slot} className="card-modern overflow-hidden">
                  <div className="aspect-[16/10] bg-[#ECEFED]">
                    <img src={data.media[slot]} alt={label} className="h-full w-full object-cover" />
                  </div>
                  <div className="p-5 space-y-3">
                    <h3 className="font-display text-lg font-semibold">{label}</h3>
                    <div className="flex flex-wrap gap-2">
                      <label className="inline-flex items-center gap-1.5 btn-accent px-3.5 py-2 text-xs font-medium cursor-pointer">
                        <Upload className="h-3.5 w-3.5" />
                        {t.admUploadPhoto}
                        <input type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleMediaFile(slot, f); e.target.value = ''; }} />
                      </label>
                      <button type="button" onClick={() => onUpdateData({ ...data, media: { ...data.media, [slot]: fallback } })} className="btn-outline-modern px-3 py-2 text-xs cursor-pointer">
                        {t.admResetDefault}
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'design' && (
          <div className="space-y-6">
            <div>
              <h2 className="font-display text-3xl font-bold">{t.admDesignTitle}</h2>
              <p className="mt-1 text-sm text-[#525C56]">{t.admDesignSub}</p>
            </div>
            <FestivalModeCard
              lang={lang}
              design={data.design}
              onChange={(nextDesign) => onUpdateData({ ...data, design: nextDesign })}
            />
            <div className="card-modern p-6 space-y-6">
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-[#67716B] mb-3">{t.admAccentColor}</p>
                <div className="flex flex-wrap gap-3">
                  {(Object.keys(ACCENT_PRESETS) as DesignAccentPreset[]).map((key) => {
                    const active = !data.design.useCustomAccent && data.design.accentPreset === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => onUpdateData({ ...data, design: { ...data.design, accentPreset: key, useCustomAccent: false } })}
                        className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium cursor-pointer ${
                          active ? 'border-[#101613] bg-[#F1F4F2]' : 'border-[#DCE2DF] bg-white'
                        }`}
                      >
                        <span className="h-4 w-4 rounded-full" style={{ backgroundColor: ACCENT_PRESETS[key].primary }} />
                        {t.accentNames[key]}
                      </button>
                    );
                  })}
                </div>
                <div className="mt-4 flex items-center gap-3">
                  <label className="text-sm text-[#525C56]">{t.admCustomColor}</label>
                  <input
                    type="color"
                    value={data.design.customAccentHex}
                    onChange={(e) => onUpdateData({ ...data, design: { ...data.design, customAccentHex: e.target.value, useCustomAccent: true } })}
                    className="h-9 w-14 cursor-pointer rounded border border-[#CFD7D3]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-[#ECEFED] pt-5">
                <div>
                  <label className="block text-xs font-medium uppercase text-[#67716B] mb-2">{t.admRadius}</label>
                  <select value={data.design.radius} onChange={(e) => onUpdateData({ ...data, design: { ...data.design, radius: e.target.value as DesignRadius } })} className="w-full rounded-lg border border-[#CFD7D3] bg-white px-3 py-2 text-sm">
                    <option value="sharp">{t.admRadiusSharp}</option>
                    <option value="balanced">{t.admRadiusBalanced}</option>
                    <option value="soft">{t.admRadiusSoft}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium uppercase text-[#67716B] mb-2">{t.admFont}</label>
                  <select value={data.design.font} onChange={(e) => onUpdateData({ ...data, design: { ...data.design, font: e.target.value as DesignFont } })} className="w-full rounded-lg border border-[#CFD7D3] bg-white px-3 py-2 text-sm">
                    <option value="grotesk">{t.admFontGrotesk}</option>
                    <option value="geometric">{t.admFontGeo}</option>
                    <option value="editorial">{t.admFontEdit}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium uppercase text-[#67716B] mb-2">{t.admHeroStyle}</label>
                  <select value={data.design.heroMode} onChange={(e) => onUpdateData({ ...data, design: { ...data.design, heroMode: e.target.value as MosqueSiteData['design']['heroMode'] } })} className="w-full rounded-lg border border-[#CFD7D3] bg-white px-3 py-2 text-sm">
                    <option value="dark">{t.admHeroDark}</option>
                    <option value="light">{t.admHeroLight}</option>
                  </select>
                </div>
              </div>

              <div className="border-t border-[#ECEFED] pt-5 space-y-2.5">
                <p className="text-xs font-medium uppercase tracking-wider text-[#67716B] mb-2">{t.admSectionsToggle}</p>
                {(
                  [
                    ['showAnnouncementBar', t.admTogAnn],
                    ['showVersesSection', t.admTogVerses],
                    ['showSchoolSection', t.admTogSchool],
                    ['showEventsSection', t.admTogEvents],
                    ['showGalleryStrip', t.admTogGallery],
                    ['showQiblaSection', t.admTogQibla],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="flex items-center gap-2.5 text-sm cursor-pointer">
                    <input type="checkbox" checked={data.design[key]} onChange={(e) => onUpdateData({ ...data, design: { ...data.design, [key]: e.target.checked } })} className="h-4 w-4 accent-[var(--accent)]" />
                    {label}
                  </label>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === 'inbox' && (
          <div className="space-y-6">
            <h2 className="font-display text-3xl font-bold">{t.admInboxTitle}</h2>
            {data.inquiries.length === 0 ? (
              <div className="card-modern p-10 text-center text-sm text-[#67716B]">{t.admInboxEmpty}</div>
            ) : (
              <div className="space-y-3">
                {data.inquiries.map((inq) => (
                  <div key={inq.id} className="card-modern p-5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-[#101613]">{inq.subject}</span>
                        <span className="ms-2 text-xs text-[#67716B]">· {inq.name} ({inq.email})</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onToggleInquiry(inq.id, !inq.resolved)}
                          className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${inq.resolved ? 'accent-bg-soft accent-text' : 'btn-outline-modern'}`}
                        >
                          <Check className="h-3.5 w-3.5" />
                          {inq.resolved ? t.admDone : t.admMarkDone}
                        </button>
                        <button type="button" onClick={() => onDeleteInquiry(inq.id)} className="rounded-lg border border-red-200 p-1.5 text-red-700 hover:bg-red-50 cursor-pointer" aria-label={t.admDelete}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <p className="text-sm text-[#2F3733]">{inq.message}</p>
                    <a href={`mailto:${inq.email}?subject=${encodeURIComponent(`Re: ${inq.subject}`)}`} className="inline-block text-xs font-semibold accent-text hover:underline">
                      {t.admReplyEmail} →
                    </a>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'security' && (
          <div className="space-y-6">
            <div>
              <h2 className="font-display text-3xl font-bold">{t.admSecTitle}</h2>
              <p className="mt-1 text-sm text-[#525C56]">{t.admSecSub}</p>
            </div>
            {cloudOnline && authMode === 'env' ? (
              <div className="card-modern p-6 text-sm text-[#2F3733]">{t.cfEnvManagedNote}</div>
            ) : (
              <form onSubmit={handleUpdatePasswords} className="card-modern p-6 space-y-5">
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setShowChangePw((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#525C56] hover:text-[#101613] cursor-pointer"
                  >
                    {showChangePw ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    {showChangePw ? t.pwHide : t.pwShow}
                  </button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium uppercase text-[#67716B] mb-1">{t.admPw1New}</label>
                    <input type={showChangePw ? 'text' : 'password'} autoCapitalize="none" autoCorrect="off" spellCheck={false} value={pw1New} onChange={(e) => setPw1New(e.target.value)} placeholder={t.admKeepPlaceholder} className="w-full rounded-lg border border-[#CFD7D3] px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium uppercase text-[#67716B] mb-1">{t.admPw1Rep}</label>
                    <input type={showChangePw ? 'text' : 'password'} autoCapitalize="none" autoCorrect="off" spellCheck={false} value={pw1Confirm} onChange={(e) => setPw1Confirm(e.target.value)} className="w-full rounded-lg border border-[#CFD7D3] px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium uppercase text-[#67716B] mb-1">{t.admPw2New}</label>
                    <input type={showChangePw ? 'text' : 'password'} autoCapitalize="none" autoCorrect="off" spellCheck={false} value={pw2New} onChange={(e) => setPw2New(e.target.value)} placeholder={t.admKeepPlaceholder} className="w-full rounded-lg border border-[#CFD7D3] px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium uppercase text-[#67716B] mb-1">{t.admPw2Rep}</label>
                    <input type={showChangePw ? 'text' : 'password'} autoCapitalize="none" autoCorrect="off" spellCheck={false} value={pw2Confirm} onChange={(e) => setPw2Confirm(e.target.value)} className="w-full rounded-lg border border-[#CFD7D3] px-3 py-2 text-sm" />
                  </div>
                </div>
                {pwMessage && <p className={`text-sm font-medium ${pwError ? 'text-red-700' : 'accent-text'}`}>{pwMessage}</p>}
                <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-[#ECEFED]">
                  <span className="text-xs text-[#67716B]">
                    {authHashes.updatedAt ? `${t.admPwChangedLast} ${authHashes.updatedAt}` : t.admPwDefaultActive}
                  </span>
                  <button type="submit" className="btn-accent px-5 py-2.5 text-sm font-semibold cursor-pointer">{t.admSavePw}</button>
                </div>
              </form>
            )}

            <div className="card-modern p-6 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="font-display text-lg font-semibold">{t.admBackupTitle}</h3>
                <p className="text-sm text-[#525C56]">{t.admBackupDesc}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={handleExportBackup} className="inline-flex items-center gap-1.5 btn-outline-modern px-4 py-2 text-sm font-medium cursor-pointer">
                  <Download className="h-4 w-4" />
                  {t.admExportJson}
                </button>
                <label className="inline-flex items-center gap-1.5 btn-outline-modern px-4 py-2 text-sm font-medium cursor-pointer">
                  <Upload className="h-4 w-4" />
                  {t.admImportJson}
                  <input type="file" accept="application/json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleImportBackup(f); e.target.value = ''; }} />
                </label>
                <button type="button" onClick={onResetAll} className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50 cursor-pointer">
                  <RotateCcw className="h-4 w-4" />
                  {t.admResetAll}
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

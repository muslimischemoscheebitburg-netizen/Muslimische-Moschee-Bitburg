import React, { useMemo, useState } from 'react';
import { ArrowRight, BookOpen, Download, Eye, FileText, X } from 'lucide-react';
import { DOC_CATEGORY_IDS, pickI18n } from '../data/defaults';
import { CONTACT_SUBJECTS_I18N, DOC_CATEGORY_LABELS, UI_TEXT } from '../i18n/translations';
import {
  DocCategoryId,
  Lang,
  MosqueDocument,
  PdfAttachment,
  SiteContentOverrides,
} from '../types';
import { downloadPdfAttachment } from '../utils/api';
import { formatFileSize } from '../utils/storage';
import { ResilientImage } from './ResilientImage';

interface DocumentsAndSchoolSectionProps {
  lang: Lang;
  overrides: SiteContentOverrides;
  schoolImage: string;
  showSchoolSection: boolean;
  documents: MosqueDocument[];
  activeDocument: MosqueDocument | null;
  onSelectDocument: (doc: MosqueDocument | null) => void;
  onPreviewPdf: (pdf: PdfAttachment, title: string) => void;
  onRequestContact: (subject: string) => void;
  onNotify: (msg: string) => void;
}

export const DocumentsAndSchoolSection: React.FC<DocumentsAndSchoolSectionProps> = ({
  lang,
  overrides,
  schoolImage,
  showSchoolSection,
  documents,
  activeDocument,
  onSelectDocument,
  onPreviewPdf,
  onRequestContact,
  onNotify,
}) => {
  const t = UI_TEXT[lang];
  const catLabels = DOC_CATEGORY_LABELS[lang];
  const [category, setCategory] = useState<'all' | DocCategoryId>('all');

  const filteredDocs = useMemo(() => {
    return [...documents]
      .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)))
      .filter((d) => category === 'all' || d.category === category);
  }, [documents, category]);

  const handleDownloadPdf = async (pdf: PdfAttachment) => {
    const ok = await downloadPdfAttachment(pdf);
    onNotify(ok ? t.toastPdfDownloaded : t.toastPdfMissing);
  };

  return (
    <>
      <section id="dokumente" className="scroll-mt-20 py-16 sm:py-24 bg-[#F5F6F4] border-b border-[#E1E6E3]">
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] accent-text">
              {t.docsKicker}
            </p>
            <h2 className="mt-2 font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#101613]">
              {t.docsTitle}
            </h2>
            <p className="mt-2 max-w-2xl text-sm sm:text-base leading-relaxed text-[#525C56]">
              {t.docsSubtitle}
            </p>
          </div>

          <div className="mt-7 -mx-5 px-5 sm:mx-0 sm:px-0 flex overflow-x-auto no-scrollbar sm:flex-wrap sm:overflow-visible gap-2 pb-1">
            {DOC_CATEGORY_IDS.map((catId) => (
              <button
                key={catId}
                type="button"
                onClick={() => setCategory(catId)}
                className={`min-h-[40px] shrink-0 px-4 py-2 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  category === catId
                    ? 'bg-[#071B15] text-white'
                    : 'bg-white border border-[#DCE2DF] text-[#4C5650] hover:border-[var(--accent)] hover:text-[#101613]'
                }`}
                style={{ borderRadius: 'var(--radius-btn)' }}
              >
                {catLabels[catId]}
              </button>
            ))}
          </div>

          {filteredDocs.length === 0 ? (
            <div className="mt-8 card-modern p-12 text-center">
              <p className="font-display text-xl font-semibold text-[#101613]">{t.docsEmptyTitle}</p>
              <p className="mt-1 text-sm text-[#5E6862]">{t.docsEmptySub}</p>
            </div>
          ) : (
            <div className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
              {filteredDocs.map((doc) => {
                const title = pickI18n(doc.titleI18n, doc.title, lang);
                const summary = pickI18n(doc.summaryI18n, doc.summary, lang);
                return (
                  <article
                    key={doc.id}
                    className="card-modern p-6 flex flex-col justify-between hover:border-[var(--accent)] transition-colors"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#67716B]">
                        <span className="font-medium accent-text">{catLabels[doc.category]}</span>
                        {doc.pinned && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-semibold text-[#101613]">{t.importantLabel}</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-nums">{doc.updatedAt}</span>
                      </div>

                      <h3 className="mt-2.5 font-display text-xl font-semibold leading-snug text-[#101613]">
                        <button
                          type="button"
                          onClick={() => onSelectDocument(doc)}
                          className="text-start hover:text-[var(--accent)] transition-colors cursor-pointer"
                        >
                          {title}
                        </button>
                      </h3>

                      <p className="mt-2 text-sm leading-relaxed text-[#525C56] line-clamp-3">
                        {summary}
                      </p>
                    </div>

                    <div className="mt-6 pt-4 border-t border-[#ECEFED] flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => onSelectDocument(doc)}
                        className="inline-flex items-center gap-1.5 text-sm font-semibold accent-text hover:underline cursor-pointer"
                      >
                        {t.readBtn}
                        <ArrowRight className="h-4 w-4" />
                      </button>

                      {doc.pdf && (
                        <button
                          type="button"
                          onClick={() => onPreviewPdf(doc.pdf!, title)}
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#101613] hover:text-[var(--accent)] cursor-pointer"
                        >
                          <FileText className="h-3.5 w-3.5 accent-text" />
                          {t.viewPdfBtn}
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {showSchoolSection && (
        <section id="schule" className="scroll-mt-20 py-16 sm:py-24 bg-white border-b border-[#E1E6E3]">
          <div className="mx-auto max-w-6xl px-5 sm:px-8">
            <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 items-stretch">
              <div className="lg:col-span-6 overflow-hidden bg-[#ECEFED]" style={{ borderRadius: 'var(--radius-card)' }}>
                <ResilientImage
                  src={schoolImage}
                  alt={overrides.schoolTitle || t.schoolTitle}
                  className="h-full min-h-[300px] w-full object-cover"
                  fallbackTitle={t.schoolTitle}
                />
              </div>

              <div className="lg:col-span-6 flex flex-col justify-center">
                <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] accent-text">
                  <BookOpen className="h-4 w-4" />
                  {t.schoolKicker}
                </p>
                <h2 className="mt-2 font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#101613]">
                  {overrides.schoolTitle || t.schoolTitle}
                </h2>
                <p className="mt-3 text-base leading-relaxed text-[#525C56]">
                  {overrides.schoolSubtitle || t.schoolSubtitle}
                </p>

                <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-4 border-y border-[#E1E6E3] py-5 text-sm">
                  <div>
                    <p className="text-xs uppercase tracking-wider text-[#67716B]">{t.schoolTimeLabel}</p>
                    <p className="mt-1 font-medium text-[#101613]">
                      {overrides.schoolSchedule || t.schoolScheduleDefault}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs uppercase tracking-wider text-[#67716B]">{t.schoolGroupsLabel}</p>
                    <p className="mt-1 font-medium text-[#101613]">
                      {overrides.schoolAgeGroups || t.schoolGroupsDefault}
                    </p>
                  </div>
                </div>

                <ul className="mt-6 space-y-2.5 text-sm text-[#3E4742]">
                  {t.schoolHighlights.map((point, idx) => (
                    <li key={idx} className="flex items-start gap-2.5">
                      <span className="font-mono-nums text-xs accent-text pt-0.5">0{idx + 1}.</span>
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>

                <div className="mt-8 flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => onRequestContact(CONTACT_SUBJECTS_I18N[lang][1])}
                    className="btn-accent px-5 py-2.5 text-sm font-medium cursor-pointer"
                  >
                    {t.schoolRegisterBtn}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCategory('school');
                      document.getElementById('dokumente')?.scrollIntoView({ behavior: 'smooth' });
                    }}
                    className="btn-outline-modern px-5 py-2.5 text-sm font-medium cursor-pointer"
                  >
                    {t.schoolDocsBtn}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {activeDocument && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto"
          onClick={() => onSelectDocument(null)}
        >
          <div
            className="w-full max-w-2xl bg-white shadow-2xl border border-[#DCE2DF] p-6 sm:p-9 my-8 max-h-[88vh] overflow-y-auto"
            style={{ borderRadius: 'var(--radius-card)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-[#E1E6E3] pb-4">
              <div>
                <p className="text-xs text-[#67716B]">
                  <span className="font-medium accent-text">{catLabels[activeDocument.category]}</span>
                  <span aria-hidden="true"> · </span>
                  <span>{pickI18n(activeDocument.authorI18n, activeDocument.author, lang)}</span>
                  <span aria-hidden="true"> · </span>
                  <span className="font-mono-nums">{activeDocument.updatedAt}</span>
                </p>
                <h3 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold text-[#101613]">
                  {pickI18n(activeDocument.titleI18n, activeDocument.title, lang)}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => onSelectDocument(null)}
                aria-label={t.closeLabel}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#5E6862] hover:bg-[#F2F5F3] cursor-pointer shrink-0"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="mt-5 text-sm font-medium text-[#3E4742]">
              {pickI18n(activeDocument.summaryI18n, activeDocument.summary, lang)}
            </p>
            <div className="mt-5 whitespace-pre-line text-sm sm:text-base leading-relaxed text-[#252B28]">
              {pickI18n(activeDocument.contentI18n, activeDocument.content, lang)}
            </div>

            {activeDocument.pdf && (
              <div
                className="mt-8 border border-[#DCE2DF] bg-[#F6F8F7] p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
                style={{ borderRadius: 'var(--radius-btn)' }}
              >
                <div className="flex items-start sm:items-center gap-3 min-w-0">
                  <FileText className="h-5 w-5 accent-text shrink-0 mt-0.5 sm:mt-0" />
                  <div className="min-w-0">
                    <p className="break-words text-sm font-semibold text-[#101613] leading-snug">
                      {activeDocument.pdf.fileName}
                    </p>
                    <p className="text-xs text-[#67716B]">
                      {t.pdfAttachmentLabel} · {formatFileSize(activeDocument.pdf.sizeBytes)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      onPreviewPdf(
                        activeDocument.pdf!,
                        pickI18n(activeDocument.titleI18n, activeDocument.title, lang)
                      )
                    }
                    className="flex-1 sm:flex-initial inline-flex min-h-[40px] items-center justify-center gap-1.5 btn-outline-modern px-3.5 py-2 text-xs font-medium cursor-pointer"
                  >
                    <Eye className="h-3.5 w-3.5 shrink-0" />
                    {t.viewBtn}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadPdf(activeDocument.pdf!)}
                    className="flex-1 sm:flex-initial inline-flex min-h-[40px] items-center justify-center gap-1.5 btn-accent px-3.5 py-2 text-xs font-medium cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5 shrink-0" />
                    {t.downloadBtn}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};

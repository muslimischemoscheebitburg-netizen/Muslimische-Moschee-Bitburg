import React, { useEffect, useState } from 'react';
import { Download, ExternalLink, FileText, X } from 'lucide-react';
import { UI_TEXT } from '../i18n/translations';
import { Lang, PdfAttachment } from '../types';
import { downloadPdfAttachment, isSafeHttpOrRelativeUrl } from '../utils/api';
import { isNativeAndroidApp } from '../utils/nativeAdhan';
import { formatFileSize, getBinaryFile } from '../utils/storage';
import { PdfCanvasViewer } from './PdfCanvasViewer';

interface PdfPreviewModalProps {
  lang: Lang;
  pdf: PdfAttachment | null;
  title: string;
  onClose: () => void;
}

export const PdfPreviewModal: React.FC<PdfPreviewModalProps> = ({ lang, pdf, title, onClose }) => {
  const t = UI_TEXT[lang];
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [missing, setMissing] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const nativeAndroid = isNativeAndroidApp();

  useEffect(() => {
    if (!pdf) {
      setObjectUrl(null);
      return;
    }
    if (pdf.url && isSafeHttpOrRelativeUrl(pdf.url)) {
      setMissing(false);
      setLoading(false);
      setObjectUrl(pdf.url);
      return;
    }
    let createdUrl: string | null = null;
    let cancelled = false;
    setLoading(true);
    setMissing(false);
    getBinaryFile(pdf.id).then((blob) => {
      if (cancelled) return;
      if (!blob) {
        setMissing(true);
        setLoading(false);
        return;
      }
      createdUrl = URL.createObjectURL(blob);
      setObjectUrl(createdUrl);
      setLoading(false);
    });
    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [pdf]);

  if (!pdf) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-2 sm:p-5"
      onClick={onClose}
    >
      <div
        className="flex h-[92dvh] w-full max-w-5xl flex-col overflow-hidden bg-white shadow-2xl"
        style={{ borderRadius: 'var(--radius-card)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-[#E1E6E3] px-4 sm:px-5 py-3.5 shrink-0">
          <div className="min-w-0 flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg accent-bg-soft accent-text">
              <FileText className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h3 className="truncate font-display text-base sm:text-lg font-semibold text-[#101613]">{title}</h3>
              <p className="truncate text-xs text-[#5E6862]">
                {pdf.fileName} · {formatFileSize(pdf.sizeBytes)}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {objectUrl && (
              <>
                {!nativeAndroid && (
                  <a
                    href={objectUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium btn-outline-modern"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    {t.pdfOpenNew}
                  </a>
                )}
                <button
                  type="button"
                  disabled={downloading}
                  onClick={async () => {
                    if (!pdf || downloading) return;
                    setDownloading(true);
                    try {
                      await downloadPdfAttachment(pdf);
                    } finally {
                      setDownloading(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium btn-accent cursor-pointer disabled:opacity-60"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{t.downloadBtn}</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={t.closeLabel}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#5E6862] hover:bg-[#F2F5F3] hover:text-[#101613] cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>
        <div className="flex-1 bg-[#E9ECEA] overflow-hidden flex flex-col">
          {loading ? (
            <div className="flex h-full items-center justify-center text-sm text-[#5E6862]">
              {t.pdfLoading}
            </div>
          ) : missing || !objectUrl ? (
            <div className="flex h-full items-center justify-center p-6 text-center text-sm text-[#5E6862]">
              {t.pdfMissing}
            </div>
          ) : (
            <PdfCanvasViewer
              lang={lang}
              url={objectUrl}
              title={title}
              className="flex-1 min-h-0"
              maxWidth={1100}
            />
          )}
        </div>
      </div>
    </div>
  );
};

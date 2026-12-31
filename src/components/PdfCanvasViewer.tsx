import React, { useEffect, useRef, useState } from 'react';
import pdfWorkerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { ChevronLeft, ChevronRight, ExternalLink, Loader2, Maximize2, ZoomIn, ZoomOut } from 'lucide-react';
import { UI_TEXT } from '../i18n/translations';
import { Lang } from '../types';

type PdfJsModule = typeof import('pdfjs-dist/legacy/build/pdf.mjs');
type PdfDocProxy = Awaited<ReturnType<PdfJsModule['getDocument']>['promise']>;
type PdfLoadingTask = ReturnType<PdfJsModule['getDocument']>;
type PdfRenderTask = ReturnType<Awaited<ReturnType<PdfDocProxy['getPage']>>['render']>;

let pdfJsPromise: Promise<PdfJsModule> | null = null;

function loadPdfJs(): Promise<PdfJsModule> {
  if (!pdfJsPromise) {
    pdfJsPromise = import('pdfjs-dist/legacy/build/pdf.mjs').then((mod) => {
      mod.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
      return mod;
    });
  }
  return pdfJsPromise;
}

interface PdfCanvasViewerProps {
  lang: Lang;
  url: string;
  initialPage?: number;
  page?: number;
  onPageChange?: (page: number, totalPages: number) => void;
  title?: string;
  compact?: boolean;
  maxWidth?: number;
  onOpenFullscreen?: () => void;
  showControls?: boolean;
  className?: string;
}

function parseUrlAndPage(rawUrl: string): { cleanUrl: string; hashPage: number | null } {
  const hashIdx = rawUrl.indexOf('#');
  if (hashIdx === -1) return { cleanUrl: rawUrl, hashPage: null };
  const cleanUrl = rawUrl.slice(0, hashIdx);
  const hash = rawUrl.slice(hashIdx + 1);
  const match = hash.match(/page=(\d+)/i);
  const hashPage = match ? Math.max(1, parseInt(match[1], 10)) : null;
  return { cleanUrl, hashPage };
}

export const PdfCanvasViewer: React.FC<PdfCanvasViewerProps> = ({
  lang,
  url,
  initialPage,
  page: controlledPage,
  onPageChange,
  title,
  compact = false,
  maxWidth = 900,
  onOpenFullscreen,
  showControls = true,
  className = '',
}) => {
  const t = UI_TEXT[lang];
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const docRef = useRef<PdfDocProxy | null>(null);
  const loadingTaskRef = useRef<PdfLoadingTask | null>(null);
  const renderTaskRef = useRef<PdfRenderTask | null>(null);

  const { cleanUrl, hashPage } = parseUrlAndPage(url);
  const startPage = controlledPage ?? initialPage ?? hashPage ?? 1;

  const [internalPage, setInternalPage] = useState<number>(startPage);
  const [totalPages, setTotalPages] = useState<number>(0);
  const [zoom, setZoom] = useState<number>(1);
  const [containerWidth, setContainerWidth] = useState<number>(0);
  const [loadingDoc, setLoadingDoc] = useState<boolean>(true);
  const [rendering, setRendering] = useState<boolean>(false);
  const [error, setError] = useState<boolean>(false);

  const activePage = controlledPage ?? internalPage;

  // Track container width for crisp responsive canvas scaling
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const w = el.clientWidth;
      if (w > 0) setContainerWidth(w);
    };
    update();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', update);
      return () => window.removeEventListener('resize', update);
    }
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Dynamically load legacy polyfilled pdfjs-dist + PDF document
  useEffect(() => {
    let cancelled = false;
    setLoadingDoc(true);
    setError(false);
    setTotalPages(0);

    docRef.current = null;
    if (loadingTaskRef.current) {
      loadingTaskRef.current.destroy().catch(() => undefined);
      loadingTaskRef.current = null;
    }

    loadPdfJs()
      .then((pdfjsLib) => {
        if (cancelled) return;
        const loadingTask = pdfjsLib.getDocument({ url: cleanUrl });
        loadingTaskRef.current = loadingTask;
        return loadingTask.promise.then((doc) => {
          if (cancelled) {
            doc.cleanup();
            return;
          }
          docRef.current = doc;
          setTotalPages(doc.numPages);
          const target = Math.min(
            Math.max(1, controlledPage ?? initialPage ?? hashPage ?? 1),
            doc.numPages
          );
          if (controlledPage === undefined) {
            setInternalPage(target);
          }
          onPageChange?.(target, doc.numPages);
          setLoadingDoc(false);
        });
      })
      .catch(() => {
        if (cancelled) return;
        setError(true);
        setLoadingDoc(false);
      });

    return () => {
      cancelled = true;
      if (loadingTaskRef.current) {
        const lt = loadingTaskRef.current;
        loadingTaskRef.current = null;
        lt.destroy().catch(() => undefined);
      }
    };
  }, [cleanUrl]); // eslint-disable-line react-hooks/exhaustive-deps

  // Sync internal page when hashPage/initialPage changes for same PDF
  useEffect(() => {
    if (controlledPage !== undefined || totalPages === 0) return;
    const next = Math.min(Math.max(1, initialPage ?? hashPage ?? 1), totalPages);
    setInternalPage(next);
  }, [hashPage, initialPage, controlledPage, totalPages]);

  // Render active page onto HiDPI canvas
  useEffect(() => {
    const doc = docRef.current;
    const canvas = canvasRef.current;
    if (!doc || !canvas || totalPages === 0 || containerWidth <= 0) return;

    const safePage = Math.min(Math.max(1, activePage), totalPages);
    let cancelled = false;
    setRendering(true);

    if (renderTaskRef.current) {
      renderTaskRef.current.cancel();
      renderTaskRef.current = null;
    }

    doc
      .getPage(safePage)
      .then((pdfPage) => {
        if (cancelled) return;
        const baseViewport = pdfPage.getViewport({ scale: 1 });
        const availWidth = Math.max(240, Math.min(containerWidth - (compact ? 16 : 32), maxWidth));
        const fitScale = availWidth / baseViewport.width;
        const cssScale = fitScale * zoom;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);

        const viewport = pdfPage.getViewport({ scale: cssScale });
        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, viewport.width, viewport.height);

        const renderTask = pdfPage.render({
          canvas,
          canvasContext: ctx,
          viewport,
        });
        renderTaskRef.current = renderTask;
        return renderTask.promise;
      })
      .then(() => {
        if (!cancelled) setRendering(false);
      })
      .catch((err: unknown) => {
        const name =
          err && typeof err === 'object' && 'name' in err
            ? String((err as { name: unknown }).name)
            : '';
        if (name === 'RenderingCancelledException') return;
        if (!cancelled) {
          setRendering(false);
          setError(true);
        }
      });

    return () => {
      cancelled = true;
      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
        renderTaskRef.current = null;
      }
    };
  }, [activePage, totalPages, containerWidth, zoom, compact, maxWidth]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
        renderTaskRef.current = null;
      }
      if (loadingTaskRef.current) {
        loadingTaskRef.current.destroy().catch(() => undefined);
        loadingTaskRef.current = null;
      }
      docRef.current = null;
    };
  }, []);

  const goToPage = (next: number) => {
    if (totalPages === 0) return;
    const clamped = Math.min(Math.max(1, next), totalPages);
    if (controlledPage === undefined) {
      setInternalPage(clamped);
    }
    onPageChange?.(clamped, totalPages);
  };

  const pageLabel = t.pdfPageOf
    .replace('{page}', String(Math.min(Math.max(1, activePage), Math.max(1, totalPages))))
    .replace('{total}', String(totalPages || 1));

  return (
    <div className={`flex flex-col ${className}`}>
      {showControls && (totalPages > 0 || onOpenFullscreen) && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-[#F1F5F3] border-b border-[#DCE2DF] text-xs">
          <div className="flex items-center gap-1.5">
            {totalPages > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => goToPage(activePage - 1)}
                  disabled={activePage <= 1}
                  aria-label={t.galleryPhotoPrev}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#CFD7D3] bg-white text-[#101613] hover:bg-[#E7EEEC] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                >
                  <ChevronLeft className="h-4 w-4 rtl:rotate-180" />
                </button>
                <span className="px-2 font-mono-nums font-medium text-[#101613] whitespace-nowrap">
                  {pageLabel}
                </span>
                <button
                  type="button"
                  onClick={() => goToPage(activePage + 1)}
                  disabled={activePage >= totalPages}
                  aria-label={t.galleryPhotoNext}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#CFD7D3] bg-white text-[#101613] hover:bg-[#E7EEEC] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                >
                  <ChevronRight className="h-4 w-4 rtl:rotate-180" />
                </button>
              </>
            )}
            {totalPages <= 1 && (
              <span className="px-1 text-[#525C56] font-medium truncate max-w-[200px] sm:max-w-xs">
                {title || pageLabel}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.75, Math.round((z - 0.25) * 100) / 100))}
              disabled={zoom <= 0.75}
              aria-label={t.pdfZoomOut}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#CFD7D3] bg-white text-[#101613] hover:bg-[#E7EEEC] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <span className="font-mono-nums text-[11px] text-[#525C56] min-w-[38px] text-center">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.25, Math.round((z + 0.25) * 100) / 100))}
              disabled={zoom >= 2.25}
              aria-label={t.pdfZoomIn}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#CFD7D3] bg-white text-[#101613] hover:bg-[#E7EEEC] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            {onOpenFullscreen && (
              <button
                type="button"
                onClick={onOpenFullscreen}
                aria-label={t.pdfFullscreen}
                className="inline-flex h-8 items-center justify-center gap-1.5 rounded-md border border-[#CFD7D3] bg-white px-2.5 text-xs font-medium text-[#101613] hover:bg-[#E7EEEC] cursor-pointer ms-1"
              >
                <Maximize2 className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline">{t.pdfFullscreen}</span>
              </button>
            )}
          </div>
        </div>
      )}

      <div
        ref={containerRef}
        className={`relative overflow-auto bg-[#E8ECEA] flex justify-center ${
          compact ? 'p-2 sm:p-3 max-h-[620px]' : 'p-2 sm:p-4 flex-1 min-h-[300px]'
        }`}
      >
        {loadingDoc && (
          <div className="flex flex-col items-center justify-center gap-2 py-16 text-sm text-[#525C56]">
            <Loader2 className="h-6 w-6 animate-spin accent-text" />
            <span>{t.pdfLoading}</span>
          </div>
        )}

        {error && !loadingDoc && (
          <div className="w-full flex flex-col items-center justify-center gap-3 p-4 text-center text-sm text-[#525C56]">
            <iframe
              src={url}
              title={title || 'PDF'}
              className={`w-full rounded-md border border-[#D2D9D5] bg-white ${compact ? 'h-[420px]' : 'h-[65dvh]'}`}
            />
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 btn-outline-modern px-4 py-2 text-xs font-medium"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              {t.pdfOpenNew}
            </a>
          </div>
        )}

        <canvas
          ref={canvasRef}
          aria-label={title}
          className={`bg-white shadow-md rounded-[4px] transition-opacity ${
            loadingDoc || error ? 'hidden' : rendering ? 'opacity-60' : 'opacity-100'
          }`}
        />
      </div>
    </div>
  );
};

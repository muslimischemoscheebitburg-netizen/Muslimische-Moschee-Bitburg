import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { UI_TEXT } from '../i18n/translations';
import { Lang } from '../types';

interface PWAInstallButtonProps {
  lang: Lang;
  variant?: 'header' | 'drawer' | 'footer';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  lang,
  variant = 'header',
}) => {
  const t = UI_TEXT[lang];
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [iosGuideOpen, setIosGuideOpen] = useState(false);

  if (isInstalled) return null;

  const baseClass =
    variant === 'drawer'
      ? 'w-full inline-flex items-center justify-center gap-2 btn-outline-modern min-h-[44px] px-4 py-2.5 text-sm font-medium cursor-pointer'
      : variant === 'footer'
        ? 'inline-flex items-center gap-1.5 text-sm font-medium text-[#525C56] hover:text-[var(--accent)] transition-colors cursor-pointer whitespace-nowrap'
        : 'hidden sm:inline-flex items-center gap-1.5 btn-outline-modern min-h-[38px] px-3 py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0';

  if (isInstallable) {
    return (
      <button type="button" onClick={() => void install()} className={baseClass}>
        <Download className="h-3.5 w-3.5 shrink-0" />
        <span>{t.pwaInstallBtn}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button type="button" onClick={() => setIosGuideOpen(true)} className={baseClass}>
          <Share className="h-3.5 w-3.5 shrink-0" />
          <span>{t.pwaInstallBtn}</span>
        </button>

        {iosGuideOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t.pwaIosTitle}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
            onClick={() => setIosGuideOpen(false)}
          >
            <div
              className="w-full max-w-sm bg-white p-6 shadow-2xl border border-[#DCE2DF] text-[#101613]"
              style={{ borderRadius: 'var(--radius-card)' }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <h3 className="font-display text-lg font-bold">{t.pwaIosTitle}</h3>
                <button
                  type="button"
                  onClick={() => setIosGuideOpen(false)}
                  aria-label={t.closeLabel}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#5E6862] hover:bg-[#F2F5F3] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-[#525C56]">{t.pwaIosStep1}</p>
              <p className="mt-2 text-sm leading-relaxed text-[#525C56]">{t.pwaIosStep2}</p>
              <button
                type="button"
                onClick={() => setIosGuideOpen(false)}
                className="mt-5 w-full btn-accent min-h-[44px] px-4 py-2 text-sm font-semibold cursor-pointer"
              >
                {t.closeLabel}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

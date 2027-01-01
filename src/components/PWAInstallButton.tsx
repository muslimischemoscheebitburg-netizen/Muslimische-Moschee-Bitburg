import React, { useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { UI_TEXT } from '../i18n/translations';
import { Lang } from '../types';
import { DEFAULT_ANDROID_APK_URL, getSafeApkUrl } from '../utils/api';
import { isNativeAndroidApp } from '../utils/nativeAdhan';

interface PWAInstallButtonProps {
  lang: Lang;
  variant?: 'header' | 'drawer' | 'footer';
  androidApkUrl?: string;
}

function isAndroidDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android/i.test(navigator.userAgent || '');
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  lang,
  variant = 'header',
  androidApkUrl,
}) => {
  const t = UI_TEXT[lang];
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [iosGuideOpen, setIosGuideOpen] = useState(false);
  const [androidGuideOpen, setAndroidGuideOpen] = useState(false);

  if (isInstalled || isNativeAndroidApp()) return null;

  const isAndroid = isAndroidDevice();
  const safeApkUrl = getSafeApkUrl(androidApkUrl) || DEFAULT_ANDROID_APK_URL;

  const baseClass =
    variant === 'drawer'
      ? 'w-full inline-flex items-center justify-center gap-2 btn-outline-modern min-h-[44px] px-4 py-2.5 text-sm font-medium cursor-pointer'
      : variant === 'footer'
        ? 'inline-flex items-center gap-1.5 text-sm font-medium text-[#525C56] hover:text-[var(--accent)] transition-colors cursor-pointer whitespace-nowrap'
        : 'hidden sm:inline-flex items-center gap-1.5 btn-outline-modern min-h-[38px] px-3 py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0';

  // Android: Offer native APK download directly (full Adhan when closed) + optional PWA install
  if (isAndroid) {
    return (
      <>
        <button type="button" onClick={() => setAndroidGuideOpen(true)} className={baseClass}>
          <Smartphone className="h-3.5 w-3.5 shrink-0" />
          <span>{t.pwaInstallBtn}</span>
        </button>

        {androidGuideOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t.pwaAndroidTitle}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
            onClick={() => setAndroidGuideOpen(false)}
          >
            <div
              className="w-full max-w-sm bg-white p-6 shadow-2xl border border-[#DCE2DF] text-[#101613]"
              style={{ borderRadius: 'var(--radius-card)' }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <h3 className="font-display text-lg font-bold">{t.pwaAndroidTitle}</h3>
                <button
                  type="button"
                  onClick={() => setAndroidGuideOpen(false)}
                  aria-label={t.closeLabel}
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#5E6862] hover:bg-[#F2F5F3] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <p className="mt-3 text-sm leading-relaxed text-[#525C56]">
                {t.pwaAndroidDesc}
              </p>

              <a
                href={safeApkUrl}
                download="Bitburger-Moschee.apk"
                rel="noopener noreferrer"
                className="mt-5 w-full inline-flex items-center justify-center gap-2 btn-accent min-h-[46px] px-4 py-2.5 text-sm font-semibold"
              >
                <Download className="h-4 w-4 shrink-0" />
                <span>{t.pwaAndroidDownloadBtn}</span>
              </a>

              <div className="mt-4 rounded-lg border border-[#E1E6E3] bg-[#F8FAF9] p-3.5 space-y-1.5 text-xs leading-relaxed text-[#525C56]">
                <p>{t.pwaAndroidStep1}</p>
                <p>{t.pwaAndroidStep2}</p>
              </div>
            </div>
          </div>
        )}
      </>
    );
  }

  // iPhone / iPad (Apple): Only PWA via Safari "Add to Home Screen" is allowed without App Store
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
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#5E6862] hover:bg-[#F2F5F3] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-[#525C56]">{t.pwaIosStep1}</p>
              <p className="mt-2 text-sm leading-relaxed text-[#525C56]">{t.pwaIosStep2}</p>
              <p className="mt-3 rounded-lg border border-[#E1E6E3] bg-[#F8FAF9] p-3 text-xs leading-relaxed text-[#67716B]">
                {t.pwaIosAppleNote}
              </p>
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

  // Desktop / other browsers: standard PWA install prompt
  if (isInstallable) {
    return (
      <button type="button" onClick={() => void install()} className={baseClass}>
        <Download className="h-3.5 w-3.5 shrink-0" />
        <span>{t.pwaInstallBtn}</span>
      </button>
    );
  }

  return null;
};

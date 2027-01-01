import React from 'react';
import { Check, Moon, RotateCcw } from 'lucide-react';
import { UI_TEXT } from '../i18n/translations';
import { DesignConfig, FestivalMode, Lang } from '../types';
import { FESTIVAL_THEMES, normalizeFestivalMode } from '../utils/festivalTheme';

interface FestivalModeCardProps {
  lang: Lang;
  design: DesignConfig;
  onChange: (nextDesign: DesignConfig) => void;
}

export const FestivalModeCard: React.FC<FestivalModeCardProps> = ({
  lang,
  design,
  onChange,
}) => {
  const t = UI_TEXT[lang];
  const currentMode = normalizeFestivalMode(design.festivalMode);

  const options: Array<{
    id: FestivalMode;
    title: string;
    subtitle: string;
    arabic?: string;
    preview?: string;
  }> = [
    {
      id: 'none',
      title: t.festOptNormal,
      subtitle: t.festOptNormalSub,
    },
    {
      id: 'ramadan',
      title: t.festOptRamadan,
      subtitle: t.festOptRamadanSub,
      arabic: FESTIVAL_THEMES.ramadan.arabicCalligraphy,
      preview: FESTIVAL_THEMES.ramadan.banner,
    },
    {
      id: 'eid_fitr',
      title: t.festOptFitr,
      subtitle: t.festOptFitrSub,
      arabic: FESTIVAL_THEMES.eid_fitr.arabicCalligraphy,
      preview: FESTIVAL_THEMES.eid_fitr.banner,
    },
    {
      id: 'eid_adha',
      title: t.festOptAdha,
      subtitle: t.festOptAdhaSub,
      arabic: FESTIVAL_THEMES.eid_adha.arabicCalligraphy,
      preview: FESTIVAL_THEMES.eid_adha.banner,
    },
  ];

  const handleSelect = (mode: FestivalMode) => {
    onChange({ ...design, festivalMode: mode });
  };

  return (
    <div className="card-modern p-5 sm:p-6 space-y-5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider accent-text">
            <Moon className="h-4 w-4 shrink-0" />
            <span>{t.festAdminKicker}</span>
          </div>
          <h3 className="mt-1 font-display text-xl sm:text-2xl font-bold text-[#101613]">
            {t.festAdminTitle}
          </h3>
          <p className="mt-1 text-sm text-[#525C56] max-w-2xl">{t.festAdminSub}</p>
        </div>

        {currentMode !== 'none' && (
          <button
            type="button"
            onClick={() => handleSelect('none')}
            className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 btn-outline-modern px-4 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5 shrink-0" />
            <span>{t.festResetBtn}</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {options.map((opt) => {
          const active = currentMode === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => handleSelect(opt.id)}
              aria-pressed={active}
              className={`group flex flex-col overflow-hidden text-start border transition-colors cursor-pointer ${
                active
                  ? 'border-[var(--accent)] bg-[#F7FAF8] ring-1 ring-[var(--accent)]'
                  : 'border-[#DCE2DF] bg-white hover:border-[#B4C0B9]'
              }`}
              style={{ borderRadius: 'var(--radius-btn)' }}
            >
              <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#071B15]">
                {opt.preview ? (
                  <>
                    <img
                      src={opt.preview}
                      alt={opt.title}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover object-center transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent"
                    />
                    {opt.arabic && (
                      <span
                        dir="rtl"
                        lang="ar"
                        className="absolute bottom-2 inset-x-2.5 font-quran text-sm leading-snug text-[#F7E7B8] truncate"
                      >
                        {opt.arabic}
                      </span>
                    )}
                  </>
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-[#EEF1EF] text-[#525C56]">
                    <RotateCcw className="h-5 w-5" />
                  </div>
                )}

                <span
                  aria-hidden="true"
                  className={`absolute top-2 end-2 flex h-6 w-6 items-center justify-center rounded-full border ${
                    active
                      ? 'bg-[var(--accent)] border-white/80 text-white shadow-sm'
                      : 'bg-black/40 border-white/60 text-transparent'
                  }`}
                >
                  <Check className="h-3.5 w-3.5" />
                </span>
              </div>

              <div className="p-3 min-w-0">
                <p className="text-sm font-semibold text-[#101613] truncate">{opt.title}</p>
                <p className="mt-0.5 text-xs text-[#67716B] truncate">{opt.subtitle}</p>
              </div>
            </button>
          );
        })}
      </div>

      {currentMode !== 'none' && (
        <div className="pt-4 border-t border-[#ECEFED] space-y-1.5">
          <label
            htmlFor="festival-custom-note"
            className="block text-xs font-medium uppercase tracking-wider text-[#67716B]"
          >
            {t.festNoteLabel}
          </label>
          <input
            id="festival-custom-note"
            type="text"
            value={design.festivalNote ?? ''}
            onChange={(e) => onChange({ ...design, festivalNote: e.target.value })}
            placeholder={t.festNotePlaceholder}
            className="w-full rounded-lg border border-[#CFD7D3] bg-white px-3.5 py-2.5 text-sm text-[#101613] focus:border-[var(--accent)]"
          />
          <p className="text-xs text-[#67716B]">{t.festNoteHint}</p>
        </div>
      )}
    </div>
  );
};

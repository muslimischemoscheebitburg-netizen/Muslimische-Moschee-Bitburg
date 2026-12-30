import React, { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { QURAN_VERSES } from '../data/defaults';
import { UI_TEXT } from '../i18n/translations';
import { Lang } from '../types';

interface QuranVersesBandProps {
  lang: Lang;
}

export const QuranVersesBand: React.FC<QuranVersesBandProps> = ({ lang }) => {
  const t = UI_TEXT[lang];
  const [idx, setIdx] = useState(0);
  const current = QURAN_VERSES[idx];

  const prev = () => setIdx((i) => (i - 1 + QURAN_VERSES.length) % QURAN_VERSES.length);
  const next = () => setIdx((i) => (i + 1) % QURAN_VERSES.length);

  return (
    <section className="relative bg-[#071B15] text-white overflow-hidden border-b border-[#C4A052]/25">
      <div className="subtle-pattern absolute inset-0 opacity-60 pointer-events-none" aria-hidden="true" />
      <div className="relative mx-auto max-w-5xl px-4 sm:px-8 py-12 sm:py-20">
        <div className="text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#D8BC79]">
            {t.versesKicker}
          </p>
          <h2 className="mt-2 font-display text-xl sm:text-3xl font-bold tracking-tight text-white">
            {t.versesTitle}
          </h2>
        </div>

        {/* Ornamental brass hairline */}
        <div className="mx-auto my-6 sm:my-8 flex max-w-xs items-center gap-4">
          <div className="h-[1px] flex-1 bg-gradient-to-r from-transparent to-[#C4A052]/60" />
          <span className="h-2 w-2 rotate-45 border border-[#C4A052]/80" aria-hidden="true" />
          <div className="h-[1px] flex-1 bg-gradient-to-l from-transparent to-[#C4A052]/60" />
        </div>

        <div className="min-h-[180px] sm:min-h-[220px] flex flex-col items-center justify-center text-center">
          <p
            dir="rtl"
            lang="ar"
            className="font-quran text-[1.45rem] sm:text-3xl lg:text-4xl text-[#F7F1E2] max-w-4xl leading-[1.95]"
          >
            ﴿ {current.arabic} ﴾
          </p>

          {lang !== 'ar' && (
            <p className="mt-5 sm:mt-6 max-w-3xl text-sm sm:text-lg leading-relaxed text-white/85">
              „{current.translation[lang]}“
            </p>
          )}

          <p className="mt-4 sm:mt-5 text-xs sm:text-sm font-medium text-[#D8BC79] tracking-wide">
            {current.surah[lang]} · {current.theme[lang]}
          </p>
        </div>

        <div className="mt-7 sm:mt-8 flex items-center justify-center gap-4 sm:gap-5">
          <button
            type="button"
            onClick={lang === 'ar' ? next : prev}
            aria-label={t.versePrev}
            className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-white/25 text-white/90 hover:border-[#C4A052] hover:text-white transition-colors cursor-pointer"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <div className="flex items-center gap-2.5">
            {QURAN_VERSES.map((v, i) => (
              <button
                key={v.id}
                type="button"
                onClick={() => setIdx(i)}
                aria-label={v.surah[lang]}
                className={`h-2 rounded-full transition-all cursor-pointer ${
                  i === idx ? 'w-7 bg-[#C4A052]' : 'w-2 bg-white/30 hover:bg-white/55'
                }`}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={lang === 'ar' ? prev : next}
            aria-label={t.verseNext}
            className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-white/25 text-white/90 hover:border-[#C4A052] hover:text-white transition-colors cursor-pointer"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </section>
  );
};

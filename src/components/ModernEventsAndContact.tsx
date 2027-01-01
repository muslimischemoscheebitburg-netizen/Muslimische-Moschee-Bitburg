import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  CalendarPlus,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  Copy,
  ExternalLink,
  Mail,
  MapPin,
  Maximize2,
  Navigation,
  Send,
  Users,
  X,
} from 'lucide-react';
import { Coordinates, Qibla } from 'adhan';
import { EVENT_CATEGORY_IDS, MOSQUE_GALLERY, pickI18n, PUBLIC_LINKS } from '../data/defaults';
import {
  CONTACT_SUBJECTS_I18N,
  EVENT_CATEGORY_LABELS,
  UI_TEXT,
} from '../i18n/translations';
import {
  ContactInquiry,
  DonationPurpose,
  EventCategoryId,
  EventRsvp,
  Lang,
  LegalTab,
  MosqueEvent,
  SiteContentOverrides,
} from '../types';
import { getSafePaypalUrl } from '../utils/api';
import { ResilientImage } from './ResilientImage';
import { PWAInstallButton } from './PWAInstallButton';

const BITBURG_COORDS = new Coordinates(49.9675, 6.526);

function formatLocalizedDate(iso: string, lang: Lang): string {
  const d = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  const locale = lang === 'ar' ? 'ar-EG' : lang === 'en' ? 'en-GB' : 'de-DE';
  return new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(d);
}

function downloadEventIcs(ev: MosqueEvent, lang: Lang, siteName: string, address: string) {
  const cleanDate = ev.date.replace(/-/g, '');
  const s = ev.startTime.replace(':', '') + '00';
  const e = ev.endTime.replace(':', '') + '00';
  const title = pickI18n(ev.titleI18n, ev.title, lang);
  const desc = pickI18n(ev.descriptionI18n, ev.description, lang).replace(/\n/g, '\\n');
  const loc = pickI18n(ev.locationI18n, ev.location, lang);
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Bitburger Moschee//DE',
    'BEGIN:VEVENT',
    `UID:${ev.id}@bitburger-moschee.de`,
    `DTSTART;TZID=Europe/Berlin:${cleanDate}T${s}`,
    `DTEND;TZID=Europe/Berlin:${cleanDate}T${e}`,
    `SUMMARY:${title}`,
    `DESCRIPTION:${desc}`,
    `LOCATION:${loc}, ${siteName}, ${address}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${ev.id}.ics`;
  a.click();
  URL.revokeObjectURL(url);
}

// ---------------------------------------------------------------------------
// Modern Events Section
// ---------------------------------------------------------------------------
export const ModernEventsSection: React.FC<{
  lang: Lang;
  events: MosqueEvent[];
  rsvps: EventRsvp[];
  siteName: string;
  address: string;
  onSaveRsvp: (rsvp: EventRsvp) => void;
  onCancelRsvp: (eventId: string) => void;
  onNotify: (msg: string) => void;
}> = ({ lang, events, rsvps, siteName, address, onSaveRsvp, onCancelRsvp, onNotify }) => {
  const t = UI_TEXT[lang];
  const catLabels = EVENT_CATEGORY_LABELS[lang];
  const [cat, setCat] = useState<'all' | EventCategoryId>('all');
  const [activeEvent, setActiveEvent] = useState<MosqueEvent | null>(null);
  const [rsvpName, setRsvpName] = useState('');
  const [rsvpEmail, setRsvpEmail] = useState('');
  const [rsvpGuests, setRsvpGuests] = useState(1);

  const filtered = useMemo(() => {
    return [...events]
      .sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`))
      .filter((e) => cat === 'all' || e.category === cat);
  }, [events, cat]);

  const getRsvp = (id: string) => rsvps.find((r) => r.eventId === id);

  return (
    <section id="kalender" className="scroll-mt-20 py-16 sm:py-24 bg-[#F5F6F4] border-b border-[#E1E6E3]">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] accent-text">
              {t.eventsKicker}
            </p>
            <h2 className="mt-2 font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#101613]">
              {t.eventsTitle}
            </h2>
          </div>

          <div className="-mx-5 px-5 sm:mx-0 sm:px-0 flex overflow-x-auto no-scrollbar sm:flex-wrap sm:overflow-visible gap-1.5 pb-1">
            {EVENT_CATEGORY_IDS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCat(c)}
                className={`min-h-[40px] shrink-0 px-3.5 py-2 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  cat === c
                    ? 'bg-[#071B15] text-white'
                    : 'bg-white border border-[#DCE2DF] text-[#525C56] hover:text-[#101613]'
                }`}
                style={{ borderRadius: 'var(--radius-btn)' }}
              >
                {catLabels[c]}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-3">
          {filtered.map((ev) => {
            const rsvp = getRsvp(ev.id);
            const count = ev.initialRegistrations + (rsvp ? rsvp.guests : 0);
            const title = pickI18n(ev.titleI18n, ev.title, lang);
            const loc = pickI18n(ev.locationI18n, ev.location, lang);
            const desc = pickI18n(ev.descriptionI18n, ev.description, lang);
            const rec = ev.recurringI18n ? ev.recurringI18n[lang] : ev.recurringLabel;

            return (
              <article key={ev.id} className="card-modern p-6 flex flex-col justify-between hover:border-[var(--accent)] transition-colors">
                <div>
                  <div className="flex flex-wrap items-center gap-x-2 text-xs text-[#67716B]">
                    <span className="font-medium accent-text">{catLabels[ev.category]}</span>
                    {rec && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{rec}</span>
                      </>
                    )}
                  </div>
                  <h3 className="mt-2 font-display text-xl font-semibold text-[#101613] leading-snug">
                    {title}
                  </h3>
                  <div className="mt-3 space-y-1 text-xs text-[#525C56]">
                    <p className="flex items-center gap-2">
                      <Calendar className="h-3.5 w-3.5 accent-text shrink-0" />
                      {formatLocalizedDate(ev.date, lang)}
                    </p>
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono-nums">
                      <Clock className="h-3.5 w-3.5 accent-text shrink-0" />
                      <span>{ev.startTime}–{ev.endTime} · {loc}</span>
                    </p>
                  </div>
                  <p className="mt-3 text-sm text-[#525C56] line-clamp-2">{desc}</p>
                </div>

                <div className="mt-6 pt-4 border-t border-[#ECEFED] flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveEvent(ev);
                      setRsvpName(rsvp?.name ?? '');
                      setRsvpEmail(rsvp?.email ?? '');
                      setRsvpGuests(rsvp?.guests ?? 1);
                    }}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium cursor-pointer ${
                      rsvp ? 'accent-bg-soft accent-text rounded-lg' : 'btn-accent'
                    }`}
                  >
                    {rsvp ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        {t.registeredLabel}
                      </>
                    ) : (
                      t.detailsRsvpBtn
                    )}
                  </button>
                  <span className="text-xs font-mono-nums text-[#67716B]">
                    {count}/{ev.capacity}
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      </div>

      {activeEvent && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto"
          onClick={() => setActiveEvent(null)}
        >
          <div
            className="w-full max-w-lg bg-white border border-[#DCE2DF] p-6 sm:p-8 shadow-2xl my-8"
            style={{ borderRadius: 'var(--radius-card)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-[#E1E6E3] pb-4">
              <div>
                <p className="text-xs font-medium accent-text">{catLabels[activeEvent.category]}</p>
                <h3 className="mt-1 font-display text-2xl font-bold text-[#101613]">
                  {pickI18n(activeEvent.titleI18n, activeEvent.title, lang)}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveEvent(null)}
                aria-label={t.closeLabel}
                className="p-1 text-[#5E6862] hover:text-[#101613] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-1.5 text-sm text-[#525C56]">
              <p className="flex items-center gap-2">
                <Calendar className="h-4 w-4 accent-text" />
                {formatLocalizedDate(activeEvent.date, lang)}
              </p>
              <p className="flex items-center gap-2 font-mono-nums">
                <Clock className="h-4 w-4 accent-text" />
                {activeEvent.startTime}–{activeEvent.endTime}
              </p>
              <p className="flex items-center gap-2">
                <MapPin className="h-4 w-4 accent-text" />
                {pickI18n(activeEvent.locationI18n, activeEvent.location, lang)}
              </p>
              <p className="flex items-center gap-2">
                <Users className="h-4 w-4 accent-text" />
                {t.leaderLabel}: {pickI18n(activeEvent.speakerI18n, activeEvent.speaker, lang)}
              </p>
            </div>

            <p className="mt-4 text-sm leading-relaxed text-[#2F3733]">
              {pickI18n(activeEvent.descriptionI18n, activeEvent.description, lang)}
            </p>

            <button
              type="button"
              onClick={() => {
                downloadEventIcs(activeEvent, lang, siteName, address);
                onNotify(t.toastIcsSaved);
              }}
              className="mt-4 inline-flex items-center gap-1.5 btn-outline-modern px-3.5 py-2 text-xs font-medium cursor-pointer"
            >
              <CalendarPlus className="h-3.5 w-3.5" />
              {t.saveIcsBtn}
            </button>

            <div className="mt-6 pt-5 border-t border-[#E1E6E3]">
              {getRsvp(activeEvent.id) ? (
                <div className="rounded-lg accent-bg-soft p-4 text-sm accent-text">
                  <p className="font-semibold">
                    {t.youAreRegistered} ({getRsvp(activeEvent.id)!.guests}{' '}
                    {getRsvp(activeEvent.id)!.guests === 1 ? t.personOne : t.personMany}).
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      onCancelRsvp(activeEvent.id);
                      onNotify(t.toastRsvpCancelled);
                    }}
                    className="mt-2 text-xs underline cursor-pointer"
                  >
                    {t.cancelRsvpBtn}
                  </button>
                </div>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!rsvpName.trim() || !rsvpEmail.includes('@')) return;
                    onSaveRsvp({
                      eventId: activeEvent.id,
                      name: rsvpName.trim(),
                      email: rsvpEmail.trim(),
                      guests: rsvpGuests,
                      createdAt: new Date().toISOString(),
                    });
                    onNotify(t.toastRsvpSaved);
                  }}
                  className="space-y-3"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      required
                      placeholder={t.yourName}
                      value={rsvpName}
                      onChange={(e) => setRsvpName(e.target.value)}
                      className="rounded-lg border border-[#CFD7D3] px-3 py-2 text-sm"
                    />
                    <input
                      type="email"
                      required
                      placeholder={t.emailLabel}
                      value={rsvpEmail}
                      onChange={(e) => setRsvpEmail(e.target.value)}
                      className="rounded-lg border border-[#CFD7D3] px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <select
                      value={rsvpGuests}
                      onChange={(e) => setRsvpGuests(Number(e.target.value))}
                      className="rounded-lg border border-[#CFD7D3] bg-white px-3 py-2 text-sm"
                    >
                      {[1, 2, 3, 4, 5].map((n) => (
                        <option key={n} value={n}>
                          {n} {n === 1 ? t.personOne : t.personMany}
                        </option>
                      ))}
                    </select>
                    <button type="submit" className="btn-accent px-5 py-2 text-sm font-medium cursor-pointer">
                      {t.reserveBtn}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};

// ---------------------------------------------------------------------------
// Gallery & Qibla / Location Strip
// ---------------------------------------------------------------------------
export const QiblaAndGallerySection: React.FC<{
  lang: Lang;
  overrides: SiteContentOverrides;
  heroImage: string;
  schoolImage: string;
  communityImage: string;
  architectureImage: string;
  showGallery: boolean;
  showQibla: boolean;
  onNotify: (msg: string) => void;
}> = ({
  lang,
  overrides,
  heroImage,
  schoolImage,
  communityImage,
  architectureImage,
  showGallery,
  showQibla,
  onNotify,
}) => {
  const t = UI_TEXT[lang];
  const isRtl = lang === 'ar';
  const qiblaDeg = useMemo(() => Math.round(((Qibla(BITBURG_COORDS) + 360) % 360) * 10) / 10, []);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  const galleryItems = useMemo(() => {
    const slotMap = {
      hero: heroImage,
      school: schoolImage,
      community: communityImage,
      architecture: architectureImage,
    };
    return MOSQUE_GALLERY.map((item) => ({
      ...item,
      src: item.slot ? slotMap[item.slot] || item.src : item.src,
    }));
  }, [heroImage, schoolImage, communityImage, architectureImage]);

  useEffect(() => {
    if (lightboxIdx === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxIdx(null);
      if (e.key === 'ArrowRight') {
        setLightboxIdx((i) =>
          i === null ? null : (i + (isRtl ? -1 : 1) + galleryItems.length) % galleryItems.length
        );
      }
      if (e.key === 'ArrowLeft') {
        setLightboxIdx((i) =>
          i === null ? null : (i + (isRtl ? 1 : -1) + galleryItems.length) % galleryItems.length
        );
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxIdx, isRtl, galleryItems.length]);

  if (!showGallery && !showQibla) return null;

  const street = overrides.street || t.street;
  const postalCity = overrides.postalCity || t.postalCity;
  const fullAddress = `${street}, ${postalCity}`;
  const siteName = overrides.name || t.siteName;
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fullAddress)}`;
  const activePhoto = lightboxIdx !== null ? galleryItems[lightboxIdx] : null;

  return (
    <section id="galerie" className="scroll-mt-20 py-16 sm:py-20 bg-white border-b border-[#E1E6E3]">
      <div className="mx-auto max-w-6xl px-5 sm:px-8 space-y-12">
        {showGallery && (
          <div className="space-y-6">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.14em] accent-text">
                  {t.galleryKicker}
                </p>
                <h2 className="mt-1.5 font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#101613]">
                  {t.galleryTitle}
                </h2>
              </div>
              <p className="text-sm text-[#67716B]">{t.gallerySubtitle}</p>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              {galleryItems.map((item, idx) => {
                const isFeatured = idx === 0;
                const title = item.title[lang];
                const isWikimedia =
                  item.isWikimedia && item.src.includes('real_bitburger_moschee.jpg');
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setLightboxIdx(idx)}
                    aria-label={`${title} — ${t.galleryOpenLabel}`}
                    className={`group relative overflow-hidden bg-[#ECEFED] text-start cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                      isFeatured
                        ? 'col-span-2 aspect-[16/9] lg:aspect-auto lg:min-h-[250px]'
                        : 'aspect-[4/3]'
                    }`}
                    style={{ borderRadius: 'var(--radius-card)' }}
                  >
                    <ResilientImage
                      src={item.src}
                      alt={title}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      fallbackTitle={title}
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-t from-[#061812]/80 via-[#061812]/15 to-transparent opacity-90 group-hover:opacity-100 transition-opacity"
                    />
                    <div className="absolute inset-x-0 bottom-0 p-3 sm:p-4 flex items-end justify-between gap-2 text-white">
                      <div className="min-w-0">
                        <p className={`font-semibold leading-snug line-clamp-2 ${isFeatured ? 'text-base sm:text-lg' : 'text-xs sm:text-sm'}`}>
                          {title}
                        </p>
                        {isFeatured && (
                          <p className="mt-1 hidden sm:block text-xs text-white/80 line-clamp-1">
                            {item.caption[lang]}
                          </p>
                        )}
                        {isWikimedia && (
                          <p className="mt-0.5 text-[11px] text-white/70 truncate">
                            Wikimedia Commons · CC BY-SA 3.0
                          </p>
                        )}
                      </div>
                      <span className="hidden sm:inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/15 backdrop-blur-sm text-white group-hover:bg-white/25 transition-colors">
                        <Maximize2 className="h-3.5 w-3.5" />
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {architectureImage.includes('real_bitburger_moschee.jpg') && (
              <p className="text-[11px] text-[#67716B]">
                {t.galleryTitle} · {galleryItems[galleryItems.length - 1].title[lang]}:{' '}
                <a
                  href="https://commons.wikimedia.org/wiki/File:Bitburger_Moschee.jpg"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline hover:text-[#101613]"
                >
                  Abdulohamido · Wikimedia Commons (CC BY-SA 3.0)
                </a>
              </p>
            )}
          </div>
        )}

        {activePhoto && lightboxIdx !== null && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={activePhoto.title[lang]}
            className="fixed inset-0 z-50 flex flex-col justify-between bg-[#05120E]/95 backdrop-blur-sm p-4 sm:p-6"
            onClick={() => setLightboxIdx(null)}
          >
            <div
              className="flex items-center justify-between gap-4 text-white"
              onClick={(e) => e.stopPropagation()}
            >
              <span className="font-mono-nums text-xs sm:text-sm text-white/75">
                {lightboxIdx + 1} / {galleryItems.length}
              </span>
              <button
                type="button"
                onClick={() => setLightboxIdx(null)}
                aria-label={t.closeLabel}
                className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 cursor-pointer transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div
              className="relative my-auto flex items-center justify-center py-4 max-h-[75dvh]"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() =>
                  setLightboxIdx((lightboxIdx - 1 + galleryItems.length) % galleryItems.length)
                }
                aria-label={t.galleryPhotoPrev}
                className="absolute start-0 sm:start-2 z-10 inline-flex h-11 w-11 items-center justify-center rounded-full bg-[#061812]/75 border border-white/15 text-white hover:bg-[#061812] cursor-pointer transition-colors"
              >
                {isRtl ? <ChevronRight className="h-5 w-5" /> : <ChevronLeft className="h-5 w-5" />}
              </button>

              <img
                src={activePhoto.src}
                alt={activePhoto.title[lang]}
                referrerPolicy="no-referrer"
                className="max-h-[70dvh] max-w-full w-auto object-contain shadow-2xl"
                style={{ borderRadius: 'var(--radius-card)' }}
              />

              <button
                type="button"
                onClick={() => setLightboxIdx((lightboxIdx + 1) % galleryItems.length)}
                aria-label={t.galleryPhotoNext}
                className="absolute end-0 sm:end-2 z-10 inline-flex h-11 w-11 items-center justify-center rounded-full bg-[#061812]/75 border border-white/15 text-white hover:bg-[#061812] cursor-pointer transition-colors"
              >
                {isRtl ? <ChevronLeft className="h-5 w-5" /> : <ChevronRight className="h-5 w-5" />}
              </button>
            </div>

            <div
              className="mx-auto max-w-2xl text-center text-white"
              onClick={(e) => e.stopPropagation()}
            >
              <p className="font-display text-lg sm:text-xl font-semibold">
                {activePhoto.title[lang]}
              </p>
              <p className="mt-1 text-xs sm:text-sm text-white/75">
                {activePhoto.caption[lang]}
              </p>
              {activePhoto.isWikimedia && activePhoto.src.includes('real_bitburger_moschee.jpg') && (
                <p className="mt-1.5 text-[11px] text-white/60">
                  <a
                    href="https://commons.wikimedia.org/wiki/File:Bitburger_Moschee.jpg"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline hover:text-white"
                  >
                    Abdulohamido · Wikimedia Commons (CC BY-SA 3.0)
                  </a>
                </p>
              )}
            </div>
          </div>
        )}

        {showQibla && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            <div className="lg:col-span-5 card-modern p-5 sm:p-8 flex items-center justify-between gap-4 sm:gap-6">
              <div className="min-w-0">
                <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] accent-text">
                  <Compass className="h-4 w-4 shrink-0" />
                  {t.qiblaLabel}
                </p>
                <p className="mt-2 font-mono-nums text-3xl sm:text-4xl font-semibold text-[#101613]">
                  {qiblaDeg.toLocaleString(lang === 'de' ? 'de-DE' : 'en-US')}°
                </p>
                <p className="mt-1 text-xs text-[#67716B]">{t.qiblaDesc}</p>
              </div>
              <svg viewBox="0 0 120 120" className="h-20 w-20 sm:h-24 sm:w-24 shrink-0" aria-label={t.qiblaLabel}>
                <circle cx="60" cy="60" r="54" fill="#F6F8F7" stroke="#D5DBD7" strokeWidth="1.5" />
                <text x="60" y="20" textAnchor="middle" fontSize="11" fill="#101613" fontWeight="600">N</text>
                <g transform={`rotate(${qiblaDeg} 60 60)`}>
                  <line x1="60" y1="60" x2="60" y2="20" stroke="var(--accent)" strokeWidth="3" strokeLinecap="round" />
                  <polygon points="60,12 54,25 66,25" fill="var(--accent)" />
                </g>
                <circle cx="60" cy="60" r="4.5" fill="var(--accent)" />
              </svg>
            </div>

            <div className="lg:col-span-7 card-modern p-5 sm:p-8 flex flex-col justify-between gap-5">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.14em] accent-text">
                  {t.locationKicker}
                </p>
                <h3 className="mt-1.5 font-display text-xl sm:text-2xl font-bold text-[#101613] break-words">
                  {fullAddress}
                </h3>
                <p className="mt-2 text-sm text-[#525C56]">{overrides.parkingNote || t.parkingNote}</p>
              </div>

              <div className="grid grid-cols-1 sm:flex sm:flex-wrap gap-2.5">
                <a
                  href={mapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 btn-accent px-4 py-2.5 text-sm font-medium"
                >
                  <Navigation className="h-4 w-4 shrink-0" />
                  {t.routeBtn}
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                </a>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(`${siteName}, ${fullAddress}`);
                    onNotify(t.toastAddressCopied);
                  }}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 btn-outline-modern px-4 py-2.5 text-sm font-medium cursor-pointer"
                >
                  <Copy className="h-4 w-4 shrink-0" />
                  {t.copyAddressBtn}
                </button>
                <a
                  href={PUBLIC_LINKS.mawaqit}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 btn-outline-modern px-4 py-2.5 text-sm font-medium"
                >
                  {t.mawaqitText}
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                </a>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};

// ---------------------------------------------------------------------------
// Modern Contact Section
// ---------------------------------------------------------------------------
export const ModernContactSection: React.FC<{
  lang: Lang;
  overrides: SiteContentOverrides;
  prefillSubject: string;
  onSaveInquiry: (inq: ContactInquiry) => void;
  onNotify: (msg: string) => void;
}> = ({ lang, overrides, prefillSubject, onSaveInquiry, onNotify }) => {
  const t = UI_TEXT[lang];
  const subjects = CONTACT_SUBJECTS_I18N[lang];
  const [subject, setSubject] = useState(prefillSubject || subjects[0]);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState<ContactInquiry | null>(null);

  useEffect(() => {
    setSubject(prefillSubject || subjects[0]);
  }, [prefillSubject, lang, subjects]);

  const targetEmail = overrides.email || 'muslimische.moschee.bitburg@gmail.com';
  const siteName = overrides.name || t.siteName;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) {
      setError(t.errName);
      return;
    }
    if (!email.includes('@')) {
      setError(t.errEmail);
      return;
    }
    if (message.trim().length < 8) {
      setError(t.errMessage);
      return;
    }

    const inq: ContactInquiry = {
      id: `inq-${Date.now()}`,
      subject,
      name: name.trim(),
      email: email.trim(),
      phone: phone.trim() || undefined,
      message: message.trim(),
      createdAt: new Date().toISOString(),
      resolved: false,
    };

    onSaveInquiry(inq);
    setSubmitted(inq);
    setError('');
    setName('');
    setEmail('');
    setPhone('');
    setMessage('');
    onNotify(t.toastInquirySaved);
  };

  return (
    <section id="kontakt" className="scroll-mt-20 py-16 sm:py-24 bg-[#F5F6F4]">
      <div className="mx-auto max-w-6xl px-5 sm:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10">
        <div className="lg:col-span-5">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] accent-text">
            {t.contactKicker}
          </p>
          <h2 className="mt-2 font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#101613]">
            {t.contactTitle}
          </h2>
          <p className="mt-3 text-sm sm:text-base leading-relaxed text-[#525C56]">
            {t.contactSubtitle}
          </p>

          <dl className="mt-8 space-y-5 text-sm border-t border-[#DCE2DF] pt-6">
            <div className="flex gap-3">
              <MapPin className="h-5 w-5 accent-text shrink-0 mt-0.5" />
              <div className="min-w-0">
                <dt className="font-semibold text-[#101613]">{siteName}</dt>
                <dd className="text-[#525C56] break-words">
                  {overrides.association || t.association}
                  <br />
                  {overrides.street || t.street}, {overrides.postalCity || t.postalCity}
                </dd>
              </div>
            </div>
            <div className="flex gap-3">
              <Mail className="h-5 w-5 accent-text shrink-0 mt-0.5" />
              <div>
                <dt className="font-semibold text-[#101613]">{t.emailLabel}</dt>
                <dd>
                  <a href={`mailto:${targetEmail}`} className="accent-text hover:underline break-all">
                    {targetEmail}
                  </a>
                </dd>
              </div>
            </div>
            <div className="flex gap-3">
              <Clock className="h-5 w-5 accent-text shrink-0 mt-0.5" />
              <div>
                <dt className="font-semibold text-[#101613]">{t.officeHoursLabel}</dt>
                <dd className="text-[#525C56]">{overrides.officeHours || t.officeHours}</dd>
              </div>
            </div>
          </dl>
        </div>

        <div className="lg:col-span-7 card-modern p-6 sm:p-8">
          {submitted ? (
            <div className="py-4">
              <CheckCircle2 className="h-10 w-10 accent-text" />
              <h3 className="mt-4 font-display text-2xl font-bold text-[#101613]">
                {t.thanksTitle}, {submitted.name}!
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#525C56]">{t.thanksDesc}</p>
              <div className="mt-5 flex flex-wrap gap-3">
                <a
                  href={`mailto:${targetEmail}?subject=${encodeURIComponent(`[${siteName}] ${submitted.subject}`)}&body=${encodeURIComponent(`${submitted.name}\n${submitted.email}\n\n${submitted.message}`)}`}
                  className="inline-flex items-center gap-2 btn-accent px-5 py-2.5 text-sm font-medium"
                >
                  <Mail className="h-4 w-4" />
                  {t.sendEmailBtn}
                </a>
                <button
                  type="button"
                  onClick={() => setSubmitted(null)}
                  className="btn-outline-modern px-5 py-2.5 text-sm font-medium cursor-pointer"
                >
                  {t.newMessageBtn}
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-[#5E6862] mb-1.5">
                  {t.subjectLabel}
                </label>
                <select
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full border border-[#CFD7D3] bg-[#F8FAF9] px-3.5 py-2.5 text-sm"
                  style={{ borderRadius: 'var(--radius-btn)' }}
                >
                  {subjects.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium uppercase tracking-wider text-[#5E6862] mb-1.5">
                    {t.nameLabel}
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={t.namePlaceholder}
                    className="w-full border border-[#CFD7D3] bg-[#F8FAF9] px-3.5 py-2.5 text-sm"
                    style={{ borderRadius: 'var(--radius-btn)' }}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium uppercase tracking-wider text-[#5E6862] mb-1.5">
                    {t.emailReqLabel}
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full border border-[#CFD7D3] bg-[#F8FAF9] px-3.5 py-2.5 text-sm"
                    style={{ borderRadius: 'var(--radius-btn)' }}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-[#5E6862] mb-1.5">
                  {t.phoneOptLabel}
                </label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+49 ..."
                  className="w-full border border-[#CFD7D3] bg-[#F8FAF9] px-3.5 py-2.5 text-sm"
                  style={{ borderRadius: 'var(--radius-btn)' }}
                />
              </div>

              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-[#5E6862] mb-1.5">
                  {t.messageLabel}
                </label>
                <textarea
                  rows={4}
                  required
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder={t.messagePlaceholder}
                  className="w-full border border-[#CFD7D3] bg-[#F8FAF9] px-3.5 py-2.5 text-sm"
                  style={{ borderRadius: 'var(--radius-btn)' }}
                />
              </div>

              {error && <p className="text-sm font-medium text-red-700">{error}</p>}

              <button type="submit" className="inline-flex items-center gap-2 btn-accent px-6 py-3 text-sm font-semibold cursor-pointer">
                <Send className="h-4 w-4" />
                {t.sendBtn}
              </button>
            </form>
          )}
        </div>
      </div>
    </section>
  );
};

// ---------------------------------------------------------------------------
// Modern Footer, Donation & Legal Modals
// ---------------------------------------------------------------------------
export const ModernFooter: React.FC<{
  lang: Lang;
  overrides: SiteContentOverrides;
  onOpenLegal: (tab: LegalTab) => void;
  onOpenDonate: () => void;
}> = ({ lang, overrides, onOpenLegal, onOpenDonate }) => {
  const t = UI_TEXT[lang];
  const siteName = overrides.name || t.siteName;
  return (
    <footer className="border-t border-[#E1E6E3] bg-white">
      <div className="mx-auto max-w-6xl px-5 sm:px-8 py-12 flex flex-col gap-8 md:flex-row md:items-start md:justify-between">
        <div className="max-w-md">
          <p className="font-display text-xl font-bold text-[#101613]">{siteName}</p>
          <p className="mt-1 text-sm text-[#525C56]">{overrides.association || t.association}</p>
          <p className="mt-3 text-sm text-[#67716B]">{t.footerTagline}</p>
        </div>

        <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-[#525C56]">
          <a href="#gebetsplan" className="hover:text-[#101613]">{t.navPrayer}</a>
          <a href="#dokumente" className="hover:text-[#101613]">{t.navDocs}</a>
          <a href="#schule" className="hover:text-[#101613]">{t.navSchool}</a>
          <a href="#kalender" className="hover:text-[#101613]">{t.navEvents}</a>
          <button type="button" onClick={onOpenDonate} className="font-semibold accent-text hover:underline cursor-pointer">
            {t.donateBtn}
          </button>
          <button type="button" onClick={() => onOpenLegal('impressum')} className="hover:text-[#101613] cursor-pointer">
            {t.tabImpressum}
          </button>
          <button type="button" onClick={() => onOpenLegal('datenschutz')} className="hover:text-[#101613] cursor-pointer">
            {t.tabDatenschutz}
          </button>
          <PWAInstallButton lang={lang} variant="footer" androidApkUrl={overrides.androidApkUrl} />
        </div>
      </div>
      <div className="border-t border-[#ECEFED] py-4 px-5 sm:px-8">
        <div className="mx-auto max-w-6xl flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-xs text-[#79837D]">
          <span>© {new Date().getFullYear()} {siteName}</span>
          <span className="break-words">{overrides.street || t.street}, {overrides.postalCity || t.postalCity}</span>
        </div>
      </div>
    </footer>
  );
};

export const ModernDonationModal: React.FC<{
  lang: Lang;
  open: boolean;
  overrides: SiteContentOverrides;
  purposes: DonationPurpose[];
  onClose: () => void;
  onNotify: (msg: string) => void;
}> = ({ lang, open, overrides, purposes, onClose, onNotify }) => {
  const t = UI_TEXT[lang];
  const [purposeIdx, setPurposeIdx] = useState(0);
  if (!open) return null;

  const currentPurpose = purposes[purposeIdx] ?? purposes[0];
  const purposeLabel = currentPurpose
    ? pickI18n(currentPurpose.labelI18n, currentPurpose.label, lang)
    : '';
  const targetEmail = overrides.email || 'muslimische.moschee.bitburg@gmail.com';
  const safePaypalUrl = getSafePaypalUrl(overrides.donationPaypalUrl);

  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={onClose}>
      <div className="w-full max-w-md bg-white border border-[#DCE2DF] p-6 sm:p-8 shadow-2xl" style={{ borderRadius: 'var(--radius-card)' }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-4 border-b border-[#E1E6E3] pb-4">
          <h2 className="font-display text-2xl font-bold text-[#101613]">{t.donateTitle}</h2>
          <button type="button" onClick={onClose} aria-label={t.closeLabel} className="p-1 text-[#5E6862] hover:text-[#101613] cursor-pointer">
            <X className="h-5 w-5" />
          </button>
        </div>
        <p className="mt-4 text-sm text-[#525C56] leading-relaxed">{t.donateIntro}</p>

        <div className="mt-4">
          <label className="block text-xs font-medium uppercase tracking-wider text-[#67716B] mb-1.5">
            {t.purposeLabel}
          </label>
          <select
            value={purposeIdx}
            onChange={(e) => setPurposeIdx(Number(e.target.value))}
            className="w-full border border-[#CFD7D3] bg-[#F8FAF9] px-3 py-2 text-sm"
            style={{ borderRadius: 'var(--radius-btn)' }}
          >
            {purposes.map((p, i) => (
              <option key={p.id} value={i}>
                {pickI18n(p.labelI18n, p.label, lang)}
              </option>
            ))}
          </select>
        </div>

        <div className="mt-5 rounded-lg border border-[#E1E6E3] bg-[#F8FAF9] p-4 space-y-2.5 text-sm">
          <div className="flex flex-col sm:flex-row sm:justify-between gap-1 sm:gap-2">
            <span className="text-[#67716B] shrink-0">{t.recipientLabel}</span>
            <span className="font-medium sm:text-end text-[#101613] break-words">{overrides.association || t.association}</span>
          </div>
          {overrides.donationIban ? (
            <>
              <div className="flex flex-col sm:flex-row sm:justify-between gap-1 sm:gap-2 sm:items-center">
                <span className="text-[#67716B] shrink-0">IBAN</span>
                <button
                  type="button"
                  onClick={() => { navigator.clipboard?.writeText(overrides.donationIban || ''); onNotify(t.toastIbanCopied); }}
                  className="font-mono-nums text-xs sm:text-sm font-semibold accent-text hover:underline cursor-pointer break-all text-start sm:text-end"
                >
                  {overrides.donationIban}
                </button>
              </div>
              {overrides.donationBankName && (
                <div className="flex flex-col sm:flex-row sm:justify-between gap-1 sm:gap-2">
                  <span className="text-[#67716B] shrink-0">{t.bankLabel}</span>
                  <span className="sm:text-end break-words">{overrides.donationBankName}</span>
                </div>
              )}
            </>
          ) : (
            <p className="text-xs text-[#67716B]">{t.bankPlaceholder}</p>
          )}
        </div>

        {safePaypalUrl && (
          <div className="mt-5 space-y-2">
            <a
              href={safePaypalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#0070BA] hover:bg-[#005EA6] px-4 py-3 text-sm font-semibold text-white transition-colors"
              style={{ borderRadius: 'var(--radius-btn)' }}
            >
              <span>{t.donatePaypalBtn}</span>
              <ExternalLink className="h-4 w-4 shrink-0" />
            </a>
            <p className="text-[11px] leading-relaxed text-[#67716B] text-center">
              {t.donatePaypalNote}
            </p>
          </div>
        )}

        <a
          href={`mailto:${targetEmail}?subject=${encodeURIComponent(purposeLabel)}`}
          className={`${safePaypalUrl ? 'mt-3 btn-outline-modern' : 'mt-5 btn-accent'} w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium`}
        >
          <Mail className="h-4 w-4" />
          {t.donateEmailBtn}
        </a>
      </div>
    </div>
  );
};

export const ModernLegalModal: React.FC<{
  lang: Lang;
  tab: LegalTab | null;
  overrides: SiteContentOverrides;
  onChangeTab: (t: LegalTab) => void;
  onClose: () => void;
}> = ({ lang, tab, overrides, onChangeTab, onClose }) => {
  const t = UI_TEXT[lang];
  if (!tab) return null;
  const tabLabels: Record<LegalTab, string> = {
    impressum: t.tabImpressum,
    datenschutz: t.tabDatenschutz,
    hinweise: t.tabHinweise,
  };
  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto" onClick={onClose}>
      <div className="w-full max-w-2xl bg-white border border-[#DCE2DF] p-6 sm:p-8 shadow-2xl my-8 max-h-[85vh] overflow-y-auto" style={{ borderRadius: 'var(--radius-card)' }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-4 border-b border-[#E1E6E3] pb-4">
          <h2 className="font-display text-2xl font-bold text-[#101613]">{t.legalTitle}</h2>
          <button type="button" onClick={onClose} aria-label={t.closeLabel} className="p-1 text-[#5E6862] hover:text-[#101613] cursor-pointer">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 flex overflow-x-auto no-scrollbar gap-4 sm:gap-5 border-b border-[#E1E6E3] text-sm">
          {(['impressum', 'datenschutz', 'hinweise'] as const).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => onChangeTab(key)}
              className={`pb-2.5 font-medium border-b-2 cursor-pointer whitespace-nowrap shrink-0 ${
                tab === key ? 'border-[var(--accent)] accent-text' : 'border-transparent text-[#67716B]'
              }`}
            >
              {tabLabels[key]}
            </button>
          ))}
        </div>

        <div className="mt-5 space-y-3 text-sm leading-relaxed text-[#353D39]">
          {tab === 'impressum' && (
            <>
              <p className="font-semibold text-[#101613] break-words">{overrides.association || t.association}</p>
              <p className="break-words">
                {overrides.name || t.siteName}<br />
                {overrides.street || t.street}<br />
                {overrides.postalCity || t.postalCity}, {t.country}
              </p>
              <p className="break-all">{t.emailLabel}: {overrides.email || 'muslimische.moschee.bitburg@gmail.com'}</p>
              <p>{t.boardLabel}: {overrides.boardMembers || '—'}</p>
              <p>{t.registerLabel}: {overrides.registerInfo || '—'}</p>
            </>
          )}
          {tab === 'datenschutz' && <p>{t.privacyBody}</p>}
          {tab === 'hinweise' && <p>{t.notesBody}</p>}
        </div>
      </div>
    </div>
  );
};

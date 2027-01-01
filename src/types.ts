export type Lang = 'de' | 'en' | 'ar';

export interface LocalizedText {
  de: string;
  en: string;
  ar: string;
}

export type DocCategoryId =
  | 'rules'
  | 'school'
  | 'articles'
  | 'notices'
  | 'forms';

export type EventCategoryId =
  | 'lectures'
  | 'school'
  | 'youth'
  | 'sisters'
  | 'community';

export interface PdfAttachment {
  id: string;
  fileName: string;
  sizeBytes: number;
  uploadedAt: string;
  url?: string;
}

export interface MonthlyPrayerPdf {
  monthIndex: number; // 0..11
  year: number;
  pdf: PdfAttachment | null;
  note?: string;
}

export interface MosqueDocument {
  id: string;
  category: DocCategoryId;
  title: string;
  summary: string;
  content: string;
  author: string;
  titleI18n?: LocalizedText;
  summaryI18n?: LocalizedText;
  contentI18n?: LocalizedText;
  authorI18n?: LocalizedText;
  updatedAt: string;
  pinned?: boolean;
  pdf: PdfAttachment | null;
}

export interface MosqueEvent {
  id: string;
  category: EventCategoryId;
  title: string;
  location: string;
  speaker: string;
  description: string;
  titleI18n?: LocalizedText;
  locationI18n?: LocalizedText;
  speakerI18n?: LocalizedText;
  descriptionI18n?: LocalizedText;
  recurringI18n?: LocalizedText;
  date: string; // YYYY-MM-DD
  startTime: string;
  endTime: string;
  capacity: number;
  initialRegistrations: number;
  recurringLabel?: string;
}

export interface EventRsvp {
  eventId: string;
  name: string;
  email: string;
  guests: number;
  createdAt: string;
}

export interface ContactInquiry {
  id: string;
  subject: string;
  name: string;
  email: string;
  phone?: string;
  message: string;
  createdAt: string;
  resolved?: boolean;
}

export interface DonationPurpose {
  id: string;
  label: string;
  labelI18n?: LocalizedText;
  description: string;
  descriptionI18n?: LocalizedText;
}

export type DesignAccentPreset = 'emerald' | 'midnight' | 'slate' | 'bronze' | 'teal';
export type DesignRadius = 'sharp' | 'balanced' | 'soft';
export type DesignFont = 'grotesk' | 'editorial' | 'geometric';
export type DesignHeroMode = 'dark' | 'light';
export type FestivalMode = 'none' | 'ramadan' | 'eid_fitr' | 'eid_adha';

export interface DesignConfig {
  accentPreset: DesignAccentPreset;
  customAccentHex: string;
  useCustomAccent: boolean;
  radius: DesignRadius;
  font: DesignFont;
  heroMode: DesignHeroMode;
  festivalMode?: FestivalMode;
  festivalNote?: string;
  showVersesSection: boolean;
  showEventsSection: boolean;
  showSchoolSection: boolean;
  showQiblaSection: boolean;
  showGalleryStrip: boolean;
  showAnnouncementBar: boolean;
}

export interface MediaConfig {
  heroImage: string;
  schoolImage: string;
  communityImage: string;
  architectureImage: string;
}

export interface KhutbaConfig {
  mode: 'auto' | 'winter' | 'summer';
  winterTime: string;
  summerTime: string;
  sheetsYear: number;
}

/**
 * Editable copy overrides stored when admin edits texts in the Dashboard.
 * When empty/unset for a key, the full trilingual translation dictionary is used!
 */
export interface SiteContentOverrides {
  name?: string;
  association?: string;
  street?: string;
  postalCity?: string;
  country?: string;
  email?: string;
  phone?: string;
  openingHours?: string;
  officeHours?: string;
  parkingNote?: string;
  announcementText?: string;
  heroKicker?: string;
  heroHeadline?: string;
  heroSubtitle?: string;
  schoolTitle?: string;
  schoolSubtitle?: string;
  schoolSchedule?: string;
  schoolAgeGroups?: string;
  donationIban?: string;
  donationBankName?: string;
  donationPaypalUrl?: string;
  androidApkUrl?: string;
  boardMembers?: string;
  registerInfo?: string;
}

export interface MosqueSiteData {
  overrides: SiteContentOverrides;
  design: DesignConfig;
  media: MediaConfig;
  khutba: KhutbaConfig;
  monthlyPdfs: MonthlyPrayerPdf[];
  documents: MosqueDocument[];
  events: MosqueEvent[];
  rsvps: EventRsvp[];
  inquiries: ContactInquiry[];
  donationPurposes: DonationPurpose[];
}

export interface AdminAuthHashes {
  step1Hash: string;
  step2Hash: string;
  updatedAt: string;
}

export interface QuranVerse {
  id: string;
  arabic: string;
  surah: LocalizedText;
  translation: LocalizedText;
  theme: LocalizedText;
}

export type LegalTab = 'impressum' | 'datenschutz' | 'hinweise';

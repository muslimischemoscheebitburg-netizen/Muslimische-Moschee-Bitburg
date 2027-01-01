import {
  OFFICIAL_ANNUAL_PDF_URL,
  OFFICIAL_TIMETABLE_YEAR,
} from './prayerTimes2027';
import {
  DesignAccentPreset,
  DocCategoryId,
  EventCategoryId,
  Lang,
  LocalizedText,
  MonthlyPrayerPdf,
  MosqueSiteData,
  QuranVerse,
} from '../types';

export const DEFAULT_IMAGES = {
  hero: '/src/assets/images/bitburg_hall_hero_1798668923291.jpg',
  school: '/src/assets/images/bitburg_school_room_1798668926948.jpg',
  community: '/src/assets/images/bitburg_mihrab_minbar_1798668924548.jpg',
  architecture: '/src/assets/images/real_bitburger_moschee.jpg',
};

const LEGACY_MEDIA_PATHS: Record<keyof MosqueSiteData['media'], string[]> = {
  heroImage: [
    '/src/assets/images/bitburg_moschee_hero_v2_1798665922745.jpg',
    '/src/assets/images/hero_bitburger_moschee_1798663701289.jpg',
  ],
  schoolImage: ['/src/assets/images/moschee_bibliothek_1798663702821.jpg'],
  communityImage: [
    '/src/assets/images/bitburg_moschee_wudu_interior_1798665962119.jpg',
    '/src/assets/images/moschee_gemeinschaft_1798663701893.jpg',
  ],
  architectureImage: ['/src/assets/images/moschee_architektur_detail_1798663703481.jpg'],
};

export function upgradeLegacyMedia(
  media: Partial<MosqueSiteData['media']> | undefined,
  fallback: MosqueSiteData['media']
): MosqueSiteData['media'] {
  const merged: MosqueSiteData['media'] = { ...fallback, ...(media ?? {}) };
  (Object.keys(LEGACY_MEDIA_PATHS) as Array<keyof MosqueSiteData['media']>).forEach((key) => {
    if (LEGACY_MEDIA_PATHS[key].includes(merged[key])) {
      merged[key] = fallback[key];
    }
  });
  return merged;
}

export interface MosqueGalleryItem {
  id: string;
  slot?: 'hero' | 'community' | 'school' | 'architecture';
  src: string;
  title: LocalizedText;
  caption: LocalizedText;
  isWikimedia?: boolean;
}

export const MOSQUE_GALLERY: MosqueGalleryItem[] = [
  {
    id: 'hall-main',
    slot: 'hero',
    src: '/src/assets/images/bitburg_hall_hero_1798668923291.jpg',
    title: {
      de: 'Hauptgebetsraum',
      en: 'Main Prayer Hall',
      ar: 'المصلى الرئيسي',
    },
    caption: {
      de: 'Heller Gebetsraum mit türkisfarbenem Teppich, Mosaikfliesen und Empore',
      en: 'Bright prayer hall featuring turquoise carpet, mosaic tiles, and gallery',
      ar: 'مصلى رحب ومضيء بالسجاد الفيروزي وفسيفساء الجدران والشرفة العلوية',
    },
  },
  {
    id: 'mihrab-minbar',
    slot: 'community',
    src: '/src/assets/images/bitburg_mihrab_minbar_1798668924548.jpg',
    title: {
      de: 'Mihrab & Minbar',
      en: 'Mihrab & Minbar',
      ar: 'المحراب والمنبر',
    },
    caption: {
      de: 'Gebetsnische (Mihrab) mit blau-goldener Ornamentik und Holz-Minbar',
      en: 'Arched blue-and-gold mihrab niche alongside the carved wooden minbar',
      ar: 'محراب مزخرف بالأزرق والذهبي بجانب المنبر الخشبي المنحوت',
    },
  },
  {
    id: 'hall-columns',
    src: '/src/assets/images/bitburg_hall_columns_1798668925391.jpg',
    title: {
      de: 'Blick zur Gebetsnische',
      en: 'View Toward the Mihrab',
      ar: 'إطلالة نحو المحراب',
    },
    caption: {
      de: 'Mosaik-Säulen, Kristallkronleuchter und klare Gebetsreihen',
      en: 'Mosaic-clad columns, crystal chandelier, and aligned prayer rows',
      ar: 'أعمدة مزينة بالفسيفساء وثريا كريستال وصفوف صلاة مرتبة',
    },
  },
  {
    id: 'chandelier-mezzanine',
    src: '/src/assets/images/bitburg_chandelier_detail_1798668926804.jpg',
    title: {
      de: 'Kronleuchter & Empore',
      en: 'Chandelier & Mezzanine',
      ar: 'الثريا والشرفة العلوية',
    },
    caption: {
      de: 'Großer Messing-Ringkronleuchter über dem zentralen Teppich-Medaillon',
      en: 'Ornate circular brass chandelier above the central carpet medallion',
      ar: 'ثريا نحاسية دائرية كبيرة فوق الزخرفة المركزية للسجاد',
    },
  },
  {
    id: 'vestibule-mosaic',
    src: '/src/assets/images/bitburg_vestibule_1798668927360.jpg',
    title: {
      de: 'Eingangsbereich',
      en: 'Entrance Hallway',
      ar: 'مدخل المسجد',
    },
    caption: {
      de: 'Freundlicher Flur mit geometrischen blauen Mosaikfliesen',
      en: 'Welcoming vestibule tiled with geometric blue-and-white mosaics',
      ar: 'ممر استقبال أنيق مزين ببلاط الفسيفساء الهندسي الأزرق والأبيض',
    },
  },
  {
    id: 'school-room',
    slot: 'school',
    src: '/src/assets/images/bitburg_school_room_1798668926948.jpg',
    title: {
      de: 'Unterrichtsraum (Schule)',
      en: 'Mosque School Classroom',
      ar: 'قاعة مدرسة المسجد',
    },
    caption: {
      de: 'Ruhiger, heller Lernraum für den Wochenendunterricht der Kinder',
      en: 'Calm, sunlit classroom for weekend children’s classes',
      ar: 'قاعة هادئة ومضيئة لدروس الأطفال في نهاية الأسبوع',
    },
  },
  {
    id: 'exterior-real',
    slot: 'architecture',
    src: '/src/assets/images/real_bitburger_moschee.jpg',
    title: {
      de: 'Außenansicht',
      en: 'Exterior View',
      ar: 'الواجهة الخارجية',
    },
    caption: {
      de: 'Bitburger Moschee, Prälat-Benz-Straße 4a',
      en: 'Bitburg Mosque, Prälat-Benz-Straße 4a',
      ar: 'مسجد بيتبورغ، Prälat-Benz-Straße 4a',
    },
    isWikimedia: true,
  },
];

export const PUBLIC_LINKS = {
  website: 'https://www.bitburger-moschee.de',
  mawaqit: 'https://mawaqit.net/de/bitburger-moschee',
};

export const DOC_CATEGORY_IDS: Array<'all' | DocCategoryId> = [
  'all',
  'rules',
  'school',
  'articles',
  'notices',
  'forms',
];

export const EVENT_CATEGORY_IDS: Array<'all' | EventCategoryId> = [
  'all',
  'lectures',
  'school',
  'youth',
  'sisters',
  'community',
];

export const ACCENT_PRESETS: Record<
  DesignAccentPreset,
  { primary: string; hover: string; soft: string; darkSurface: string }
> = {
  emerald: {
    primary: '#0D5C43',
    hover: '#094532',
    soft: '#E9F3EE',
    darkSurface: '#071B15',
  },
  midnight: {
    primary: '#1D3E8F',
    hover: '#152F6E',
    soft: '#ECF1FC',
    darkSurface: '#0A1429',
  },
  slate: {
    primary: '#1F2933',
    hover: '#11181F',
    soft: '#F0F2F4',
    darkSurface: '#0D1116',
  },
  bronze: {
    primary: '#8A5D28',
    hover: '#6C471D',
    soft: '#F8F2E8',
    darkSurface: '#1D150D',
  },
  teal: {
    primary: '#0E6B64',
    hover: '#0A514C',
    soft: '#EBF5F4',
    darkSurface: '#091E1C',
  },
};

export const QURAN_VERSES: QuranVerse[] = [
  {
    id: 'al-hujurat-13',
    arabic:
      'يَا أَيُّهَا النَّاسُ إِنَّا خَلَقْنَاكُم مِّن ذَكَرٍ وَأُنثَىٰ وَجَعَلْنَاكُمْ شُعُوبًا وَقَبَائِلَ لِتَعَارَفُوا ۚ إِنَّ أَكْرَمَكُمْ عِندَ اللَّهِ أَتْقَاكُمْ',
    surah: {
      de: 'Sure Al-Hujurat · 49:13',
      en: 'Surah Al-Hujurat · 49:13',
      ar: 'سورة الحجرات · ٤٩:١٣',
    },
    theme: {
      de: 'Respekt & Vielfalt',
      en: 'Respect & Diversity',
      ar: 'التعارف والاحترام',
    },
    translation: {
      de: 'O ihr Menschen, Wir haben euch ja von einem männlichen und einem weiblichen Wesen erschaffen, und Wir haben euch zu Völkern und Stämmen gemacht, damit ihr einander kennenlernt. Gewiß, der Geehrteste von euch bei Allah ist der Gottesfürchtigste von euch.',
      en: 'O mankind, indeed We have created you from male and female and made you peoples and tribes that you may know one another. Indeed, the most noble of you in the sight of Allah is the most righteous of you.',
      ar: 'يا أيها الناس إنا خلقناكم من ذكر وأنثى وجعلناكم شعوبًا وقبائل لتعارفوا، إن أكرمكم عند الله أتقاكم.',
    },
  },
  {
    id: 'al-mumtahanah-8',
    arabic:
      'لَّا يَنْهَاكُمُ اللَّهُ عَنِ الَّذِينَ لَمْ يُقَاتِلُوكُمْ فِي الدِّينِ وَلَمْ يُخْرِجُوكُم مِّن دِيَارِكُمْ أَن تَبَرُّوهُمْ وَتُقْسِطُوا إِلَيْهِمْ ۚ إِنَّ اللَّهَ يُحِبُّ الْمُقْسِطِينَ',
    surah: {
      de: 'Sure Al-Mumtahanah · 60:8',
      en: 'Surah Al-Mumtahanah · 60:8',
      ar: 'سورة الممتحنة · ٦٠:٨',
    },
    theme: {
      de: 'Güte & Gerechtigkeit',
      en: 'Kindness & Justice',
      ar: 'البر والقسط',
    },
    translation: {
      de: 'Allah verbietet euch nicht, gegenüber denjenigen, die nicht gegen euch der Religion wegen gekämpft und euch nicht aus euren Wohnstätten vertrieben haben, gütig zu sein und sie gerecht zu behandeln. Gewiß, Allah liebt die Gerechten.',
      en: 'Allah does not forbid you from those who do not fight you because of religion and do not expel you from your homes — from being righteous toward them and acting justly toward them. Indeed, Allah loves those who act justly.',
      ar: 'لا ينهاكم الله عن الذين لم يقاتلوكم في الدين ولم يخرجوكم من دياركم أن تبروهم وتقسطوا إليهم، إن الله يحب المقسطين.',
    },
  },
  {
    id: 'fussilat-34',
    arabic:
      'وَلَا تَسْتَوِي الْحَسَنَةُ وَلَا السَّيِّئَةُ ۚ ادْفَعْ بِالَّتِي هِيَ أَحْسَنُ فَإِذَا الَّذِي بَيْنَكَ وَبَيْنَهُ عَدَاوَةٌ كَأَنَّهُ وَلِيٌّ حَمِيمٌ',
    surah: {
      de: 'Sure Fussilat · 41:34',
      en: 'Surah Fussilat · 41:34',
      ar: 'سورة فصلت · ٤١:٣٤',
    },
    theme: {
      de: 'Versöhnung & Güte',
      en: 'Goodness & Reconciliation',
      ar: 'الإحسان والمودة',
    },
    translation: {
      de: 'Und nicht gleich sind die gute Tat und die schlechte Tat. Wehre (sie) mit einer ab, die besser ist, dann wird derjenige, zwischen dem und dir Feindschaft herrscht, so, als wäre er ein trauter Freund.',
      en: 'And not equal are the good deed and the bad. Repel evil by that which is better; and thereupon, the one whom between you and him is enmity will become as though he was a devoted friend.',
      ar: 'ولا تستوي الحسنة ولا السيئة، ادفع بالتي هي أحسن فإذا الذي بينك وبينه عداوة كأنه ولي حميم.',
    },
  },
  {
    id: 'al-anbiya-107',
    arabic: 'وَمَا أَرْسَلْنَاكَ إِلَّا رَحْمَةً لِّلْعَالَمِينَ',
    surah: {
      de: 'Sure Al-Anbiya · 21:107',
      en: 'Surah Al-Anbiya · 21:107',
      ar: 'سورة الأنبياء · ٢١:١٠٧',
    },
    theme: {
      de: 'Barmherzigkeit',
      en: 'Mercy to All',
      ar: 'الرحمة للعالمين',
    },
    translation: {
      de: 'Und Wir haben dich nur als Barmherzigkeit für die Weltenbewohner gesandt.',
      en: 'And We have not sent you, [O Muhammad], except as a mercy to the worlds.',
      ar: 'وما أرسلناك إلا رحمة للعالمين.',
    },
  },
  {
    id: 'al-imran-159',
    arabic:
      'فَبِمَا رَحْمَةٍ مِّنَ اللَّهِ لِنتَ لَهُمْ ۖ وَلَوْ كُنتَ فَظًّا غَلِيظَ الْقَلْبِ لَانفَضُّوا مِنْ حَوْلِكَ ۖ فَاعْفُ عَنْهُمْ وَاسْتَغْفِرْ لَهُمْ',
    surah: {
      de: 'Sure Al-Imran · 3:159',
      en: 'Surah Al-Imran · 3:159',
      ar: 'سورة آل عمران · ٣:١٥٩',
    },
    theme: {
      de: 'Milde & Vergebung',
      en: 'Gentleness & Forgiveness',
      ar: 'اللين والعفو',
    },
    translation: {
      de: 'Durch Barmherzigkeit von Allah bist du ihnen gegenüber milde gewesen. Wärest du grob und hartherzig gewesen, wären sie von deiner Umgebung auseinandergelaufen. Verzeihe ihnen darum und bitte für sie um Vergebung.',
      en: 'So by mercy from Allah, you were lenient with them. And if you had been rude in speech and harsh in heart, they would have disbanded from about you. So pardon them and ask forgiveness for them.',
      ar: 'فبما رحمة من الله لنت لهم ولو كنت فظًا غليظ القلب لانفضوا من حولك فاعف عنهم واستغفر لهم.',
    },
  },
];

const DE_MONTH_SHORT = [
  'Januar', 'Februar', 'Maerz', 'April', 'Mai', 'Juni',
  'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember',
];

function createOfficialMonthlyPdfs(year: number): MonthlyPrayerPdf[] {
  return Array.from({ length: 12 }, (_, idx) => ({
    monthIndex: idx,
    year,
    pdf: {
      id: `official-2027-${String(idx + 1).padStart(2, '0')}`,
      fileName: `Gebetszeiten_2027_Bitburg_${String(idx + 1).padStart(2, '0')}_${DE_MONTH_SHORT[idx]}.pdf`,
      sizeBytes: 1030584,
      uploadedAt: '2026-12-31',
      url: `${OFFICIAL_ANNUAL_PDF_URL}#page=${idx + 1}`,
    },
    note: '',
  }));
}

export function upgradeLegacyMonthlyPdfs(
  saved: MonthlyPrayerPdf[] | undefined,
  fallback: MonthlyPrayerPdf[]
): MonthlyPrayerPdf[] {
  if (!Array.isArray(saved) || saved.length !== 12) return fallback;
  const anyUploaded = saved.some((m) => m.pdf !== null);
  return anyUploaded ? saved : fallback;
}

function formatIsoOffset(daysFromToday: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysFromToday);
  return d.toISOString().slice(0, 10);
}

export function pickI18n(
  i18n: LocalizedText | undefined,
  fallback: string,
  lang: Lang
): string {
  if (i18n && i18n[lang]) return i18n[lang];
  return fallback;
}

export function createInitialSiteData(): MosqueSiteData {
  const planYear = OFFICIAL_TIMETABLE_YEAR;
  return {
    overrides: {
      email: 'muslimische.moschee.bitburg@gmail.com',
    },
    design: {
      accentPreset: 'emerald',
      customAccentHex: '#0D5C43',
      useCustomAccent: false,
      radius: 'balanced',
      font: 'grotesk',
      heroMode: 'dark',
      festivalMode: 'none',
      festivalNote: '',
      showVersesSection: true,
      showEventsSection: true,
      showSchoolSection: true,
      showQiblaSection: true,
      showGalleryStrip: true,
      showAnnouncementBar: true,
    },
    media: {
      heroImage: DEFAULT_IMAGES.hero,
      schoolImage: DEFAULT_IMAGES.school,
      communityImage: DEFAULT_IMAGES.community,
      architectureImage: DEFAULT_IMAGES.architecture,
    },
    khutba: {
      mode: 'auto',
      winterTime: '13:00',
      summerTime: '14:00',
      sheetsYear: planYear,
    },
    monthlyPdfs: createOfficialMonthlyPdfs(planYear),
    documents: [
      {
        id: 'doc-hausordnung',
        category: 'rules',
        title: 'Hausordnung der Bitburger Moschee',
        summary: 'Verbindliche Grundregeln für ein ruhiges, sauberes und respektvolles Miteinander.',
        content: '1. Ruhe und Rücksichtnahme im Gebetsraum.\n2. Schuhe bitte in die Regale stellen.\n3. Nachbarschaft und Parkordnung respektieren.\n4. Eltern tragen die Aufsichtspflicht für ihre Kinder.',
        author: 'Vorstand',
        titleI18n: {
          de: 'Hausordnung der Bitburger Moschee',
          en: 'House Rules of the Bitburg Mosque',
          ar: 'النظام الداخلي لمسجد بيتبورغ',
        },
        summaryI18n: {
          de: 'Verbindliche Grundregeln für ein ruhiges, sauberes und respektvolles Miteinander in allen Räumen und im Außenbereich.',
          en: 'Binding guidelines for a peaceful, clean, and respectful atmosphere inside and around the mosque.',
          ar: 'قواعد أساسية لضمان الهدوء والنظافة والاحترام المتبادل في جميع مرافق المسجد ومحيطه.',
        },
        contentI18n: {
          de: '1. Ruhe und Rücksichtnahme: Im Gebetsraum und im Eingangsbereich bitten wir um ruhiges Verhalten. Mobiltelefone bitte lautlos stellen.\n\n2. Sauberkeit & Schuhe: Schuhe ausschließlich in den vorgesehenen Regalen abstellen. Alle Besucher achten auf die Sauberkeit der Waschräume (Wudu).\n\n3. Nachbarschaft & Parken: Bitte nehmen Sie beim An- und Abfahren Rücksicht auf unsere Nachbarn und halten Sie Einfahrten frei.\n\n4. Kinder in der Moschee: Eltern tragen während der Gebetszeiten die Aufsichtspflicht für ihre Kinder.',
          en: '1. Quiet & Respect: Please keep quiet in the prayer hall and entrance area. Switch mobile phones to silent mode.\n\n2. Cleanliness & Shoes: Place shoes only on the designated racks. Please keep the ablution (Wudu) areas clean.\n\n3. Neighbors & Parking: Please be considerate of our neighbors when arriving and leaving, and keep driveways clear.\n\n4. Children: Parents are responsible for supervising their children during prayer times.',
          ar: '1. الهدوء والاحترام: يُرجى الحفاظ على الهدوء داخل المصلى والمدخل، ووضع الهواتف على الوضع الصامت.\n\n2. النظافة والأحذية: توضع الأحذية في الأرفف المخصصة فقط، مع الحفاظ على نظافة أماكن الوضوء.\n\n3. الجيران والمواقف: يُرجى مراعاة الجيران عند القدوم والمغادرة وعدم إغلاق المداخل.\n\n4. الأطفال في المسجد: يتحمل الأهل مسؤولية الإشراف على أطفالهم أثناء أوقات الصلاة.',
        },
        authorI18n: { de: 'Vorstand', en: 'Board', ar: 'مجلس الإدارة' },
        updatedAt: formatIsoOffset(-2),
        pinned: true,
        pdf: null,
      },
      {
        id: 'doc-schule-regeln',
        category: 'school',
        title: 'Schulordnung & Informationen für Eltern (Kinderabteilung)',
        summary: 'Ablauf, Pünktlichkeit und Materialien für den Wochenendunterricht.',
        content: 'Samstags 10:00 – 12:30 Uhr.',
        author: 'Schulleitung',
        titleI18n: {
          de: 'Schulordnung & Informationen für Eltern (Kinderabteilung)',
          en: 'School Rules & Parent Guide (Children’s Department)',
          ar: 'لائحة المدرسة ومعلومات الأهل (قسم الأطفال)',
        },
        summaryI18n: {
          de: 'Ablauf, Pünktlichkeit, Entschuldigungsregelung und benötigte Materialien für den Wochenendunterricht.',
          en: 'Schedule, punctuality, absence policy, and required materials for weekend classes.',
          ar: 'الأوقات، والالتزام بالمواعيد، وإجراءات الاعتذار، والأدوات المطلوبة لدروس نهاية الأسبوع.',
        },
        contentI18n: {
          de: 'Herzlich willkommen in der Kinderabteilung der Bitburger Moschee!\n\nUnterrichtszeiten: Jeden Samstag von 10:00 bis 12:30 Uhr (außer in den Schulferien Rheinland-Pfalz).\n\nPünktlichkeit: Bitte bringen Sie die Kinder 5–10 Minuten früher und holen Sie sie pünktlich um 12:30 Uhr ab.\n\nMaterialien: Heft, Bleistift, Radiergummi, Trinkflasche und ein kleiner Snack.',
          en: 'Welcome to the Children’s Department of the Bitburg Mosque!\n\nClass hours: Every Saturday from 10:00 to 12:30 (except Rhineland-Palatinate school holidays).\n\nPunctuality: Please bring children 5–10 minutes early and pick them up on time at 12:30.\n\nSupplies: Notebook, pencil, eraser, water bottle, and a small snack.',
          ar: 'مرحبًا بكم في قسم الأطفال بمسجد بيتبورغ!\n\nأوقات الدروس: كل يوم سبت من 10:00 إلى 12:30 (عدا العطل المدرسية في ولاية راينلاند بالاتينات).\n\nالالتزام بالوقت: يُرجى إحضار الأطفال قبل الموعد بـ 5–10 دقائق واستلامهم في تمام 12:30.\n\nالأدوات المطلوبة: دفتر، قلم رصاص، ممحاة، زجاجة ماء ووجبة خفيفة.',
        },
        authorI18n: { de: 'Schulleitung', en: 'School Leadership', ar: 'إدارة المدرسة' },
        updatedAt: formatIsoOffset(-5),
        pinned: true,
        pdf: null,
      },
      {
        id: 'doc-freitag-regelung',
        category: 'notices',
        title: 'Regelung Freitagsgebet (Sommer- & Winterzeit)',
        summary: 'Winterzeit 13:00 Uhr · Sommerzeit 14:00 Uhr.',
        content: 'Wechsel erfolgt automatisch mit der Zeitumstellung.',
        author: 'Vorstand',
        titleI18n: {
          de: 'Regelung Freitagsgebet (Sommer- und Winterzeit)',
          en: 'Friday Prayer Schedule (Summer & Winter Time)',
          ar: 'تنظيم وقت صلاة الجمعة (التوقيت الصيفي والشتوي)',
        },
        summaryI18n: {
          de: 'Übersicht zum Wechsel zwischen 13:00 Uhr in der Winterzeit und 14:00 Uhr in der Sommerzeit.',
          en: 'Overview of the seasonal change between 13:00 in winter and 14:00 in summer.',
          ar: 'توضيح التبديل بين الساعة 13:00 في الشتاء والساعة 14:00 في الصيف.',
        },
        contentI18n: {
          de: 'Aus Rücksicht auf die kürzeren Tage im Winter und längeren Tage im Sommer gelten folgende feste Zeiten für den Beginn der Freitagspredigt (Khutba):\n\n• Winterzeit (MEZ): 13:00 Uhr\n• Sommerzeit (MESZ): 14:00 Uhr',
          en: 'Considering shorter winter days and longer summer days, the following times apply for the Friday sermon (Khutbah):\n\n• Winter Time (CET): 13:00\n• Summer Time (CEST): 14:00',
          ar: 'مراعاةً لقِصر النهار في الشتاء وطوله في الصيف، تُعتمد الأوقات الثابتة التالية لبداية خطبة الجمعة:\n\n• التوقيت الشتوي (MEZ): الساعة 13:00\n• التوقيت الصيفي (MESZ): الساعة 14:00',
        },
        authorI18n: { de: 'Vorstand', en: 'Board', ar: 'مجلس الإدارة' },
        updatedAt: formatIsoOffset(-1),
        pinned: false,
        pdf: null,
      },
      {
        id: 'doc-artikel-guete',
        category: 'articles',
        title: 'Gute Nachbarschaft und Barmherzigkeit im Alltag',
        summary: 'Impulse für respektvolles Zusammenleben in Bitburg.',
        content: 'Freundlichkeit, Respekt und Hilfsbereitschaft sind zentrale Werte unseres Glaubens.',
        author: 'Gemeindeteam',
        titleI18n: {
          de: 'Gute Nachbarschaft und Barmherzigkeit im Alltag',
          en: 'Good Neighborliness and Mercy in Daily Life',
          ar: 'حسن الجوار والرحمة في حياتنا اليومية',
        },
        summaryI18n: {
          de: 'Gedanken und praktische Impulse für respektvolles und herzliches Zusammenleben in Bitburg und der Eifel.',
          en: 'Reflections and practical reminders for warm, respectful coexistence in Bitburg and the Eifel region.',
          ar: 'تأملات وإرشادات عملية للتعايش الطيب والاحترام المتبادل في بيتبورغ ومنطقة آيفل.',
        },
        contentI18n: {
          de: 'Freundlichkeit gegenüber Nachbarn, Sauberkeit vor der Tür, Hilfsbereitschaft und offener Dialog sind zentrale Werte unseres Glaubens. Wir heißen alle Menschen in Bitburg herzlich willkommen.',
          en: 'Kindness toward neighbors, cleanliness, helpfulness, and open dialogue are core values of our faith. We warmly welcome all people in Bitburg.',
          ar: 'الرفق بالجيران، والنظافة، ومساعدة الناس، والحوار الطيب من صميم قيم ديننا الحنيف. نرحب بجميع أهلنا وجيراننا في بيتبورغ.',
        },
        authorI18n: { de: 'Gemeindeteam', en: 'Community Team', ar: 'فريق الجالية' },
        updatedAt: formatIsoOffset(-8),
        pinned: false,
        pdf: null,
      },
      {
        id: 'doc-satzung',
        category: 'forms',
        title: 'Vereinssatzung & Antragsformulare',
        summary: 'Zentraler Ort für offizielle Vereinsdokumente als PDF.',
        content: 'Über das Admin-Dashboard können alle PDF-Formulare hochgeladen werden.',
        author: 'Vorstand',
        titleI18n: {
          de: 'Vereinssatzung, Anmeldung & Formulare',
          en: 'Association Bylaws, Registration & Forms',
          ar: 'النظام الأساسي للجمعية ونماذج التسجيل',
        },
        summaryI18n: {
          de: 'Hier können Mitgliedsanträge, die Vereinssatzung und Schulanmeldungen als PDF bereitgestellt werden.',
          en: 'Membership applications, association bylaws, and school registration forms can be provided here as PDFs.',
          ar: 'هنا تُوفّر استمارات العضوية والنظام الأساسي للجمعية ونماذج تسجيل الأطفال بصيغة PDF.',
        },
        contentI18n: {
          de: 'Dieser Bereich bietet einen zentralen Zugriff auf:\n\n• Vereinssatzung\n• Mitgliedsantrag\n• Anmeldeformular für die Moschee-Schule\n• Einwilligungen für Veranstaltungen',
          en: 'This section provides central access to:\n\n• Association Bylaws\n• Membership Application\n• Mosque School Registration Form\n• Event Permission Forms',
          ar: 'يوفر هذا القسم وصولًا مباشرًا إلى:\n\n• النظام الأساسي للجمعية\n• طلب العضوية\n• نموذج التسجيل في مدرسة المسجد\n• موافقات الفعاليات والرحلات',
        },
        authorI18n: { de: 'Vorstand', en: 'Board', ar: 'مجلس الإدارة' },
        updatedAt: formatIsoOffset(-12),
        pinned: false,
        pdf: null,
      },
    ],
    events: [
      {
        id: 'evt-khutba',
        category: 'community',
        title: 'Freitagsgebet (Khutba & Gemeinschaftsgebet)',
        location: 'Hauptgebetsraum',
        speaker: 'Imam & Gemeindeteam',
        description: 'Wöchentliche Freitagspredigt mit anschließendem Gemeinschaftsgebet.',
        titleI18n: {
          de: 'Freitagsgebet (Khutba & Gemeinschaftsgebet)',
          en: 'Friday Prayer (Khutbah & Congregation)',
          ar: 'صلاة الجمعة (الخطبة والصلاة)',
        },
        locationI18n: {
          de: 'Hauptgebetsraum',
          en: 'Main Prayer Hall',
          ar: 'المصلى الرئيسي',
        },
        speakerI18n: {
          de: 'Imam & Gemeindeteam',
          en: 'Imam & Community Team',
          ar: 'الإمام وفريق المسجد',
        },
        descriptionI18n: {
          de: 'Wöchentliche Freitagspredigt mit anschließendem Gemeinschaftsgebet. Winterzeit: 13:00 Uhr · Sommerzeit: 14:00 Uhr.',
          en: 'Weekly Friday sermon followed by congregational prayer. Winter: 13:00 · Summer: 14:00.',
          ar: 'خطبة الجمعة الأسبوعية وتليها صلاة الجماعة. شتاءً: 13:00 · صيفًا: 14:00.',
        },
        recurringI18n: {
          de: 'Jeden Freitag',
          en: 'Every Friday',
          ar: 'كل يوم جمعة',
        },
        date: formatIsoOffset((5 - new Date().getDay() + 7) % 7),
        startTime: '13:00',
        endTime: '13:45',
        capacity: 180,
        initialRegistrations: 84,
      },
      {
        id: 'evt-schule-samstag',
        category: 'school',
        title: 'Moschee-Schule: Unterricht für Kinder',
        location: 'Unterrichtsräume',
        speaker: 'Lehrteam',
        description: 'Koranrezitation, arabische Schrift und Grundlagen des Glaubens.',
        titleI18n: {
          de: 'Moschee-Schule: Unterricht für Kinder',
          en: 'Mosque School: Classes for Children',
          ar: 'مدرسة المسجد: دروس الأطفال',
        },
        locationI18n: {
          de: 'Unterrichtsräume',
          en: 'Classrooms',
          ar: 'قاعات الدراسة',
        },
        speakerI18n: {
          de: 'Lehrteam der Kinderabteilung',
          en: 'Teaching Team',
          ar: 'طاقم التدريس',
        },
        descriptionI18n: {
          de: 'Koranrezitation, arabische Schrift und Grundlagen des Glaubens in kleinen Altersgruppen.',
          en: 'Quran recitation, Arabic script, and core Islamic values in small age groups.',
          ar: 'تلاوة القرآن الكريم، والكتابة العربية، وأساسيات الإيمان والأخلاق في مجموعات صغيرة.',
        },
        recurringI18n: {
          de: 'Samstags',
          en: 'Saturdays',
          ar: 'أيام السبت',
        },
        date: formatIsoOffset((6 - new Date().getDay() + 7) % 7 || 7),
        startTime: '10:00',
        endTime: '12:30',
        capacity: 35,
        initialRegistrations: 24,
      },
      {
        id: 'evt-gemeindeabend',
        category: 'lectures',
        title: 'Offener Gemeindeabend & Austausch',
        location: 'Gemeindesaal',
        speaker: 'Vorstand',
        description: 'Themenabend und offener Austausch bei Tee.',
        titleI18n: {
          de: 'Offener Gemeindeabend & Austausch',
          en: 'Open Community Evening & Tea',
          ar: 'أمسية مجتمعية مفتوحة ولقاء ودي',
        },
        locationI18n: {
          de: 'Gemeindesaal',
          en: 'Community Hall',
          ar: 'قاعة الجالية',
        },
        speakerI18n: {
          de: 'Vorstand & Gastreferent',
          en: 'Board & Guest Speaker',
          ar: 'مجلس الإدارة ومتحدث ضيف',
        },
        descriptionI18n: {
          de: 'Gemeinsamer Themenabend, Informationen zum neuen Jahresplan und anschließende Gesprächsrunde bei Tee.',
          en: 'Evening gathering, updates on the new annual schedule, and open discussion over tea.',
          ar: 'لقاء مسائي لعرض مستجدات الخطة السنوية وحوار مفتوح مع الضيافة والشاي.',
        },
        date: formatIsoOffset(9),
        startTime: '18:30',
        endTime: '20:00',
        capacity: 65,
        initialRegistrations: 19,
      },
    ],
    rsvps: [],
    inquiries: [],
    donationPurposes: [
      {
        id: 'allgemein',
        label: 'Allgemeiner Moscheebetrieb',
        labelI18n: {
          de: 'Allgemeiner Moscheebetrieb',
          en: 'General Mosque Operations',
          ar: 'تشغيل المسجد والمصاريف العامة',
        },
        description: 'Heizung, Strom, Reinigung und laufender Unterhalt.',
        descriptionI18n: {
          de: 'Heizung, Strom, Reinigung und laufender Unterhalt.',
          en: 'Heating, electricity, cleaning, and ongoing maintenance.',
          ar: 'التدفئة والكهرباء والنظافة والصيانة المستمرة.',
        },
      },
      {
        id: 'schule',
        label: 'Moschee-Schule & Kinder',
        labelI18n: {
          de: 'Moschee-Schule & Kinder',
          en: 'Mosque School & Children',
          ar: 'مدرسة المسجد والأطفال',
        },
        description: 'Unterrichtsmaterialien, Hefte, Bücher und Kinderprogramme.',
        descriptionI18n: {
          de: 'Unterrichtsmaterialien, Hefte, Bücher und Kinderprogramme.',
          en: 'Learning supplies, notebooks, books, and children’s programs.',
          ar: 'المستلزمات الدراسية والكتب وبرامج الأطفال.',
        },
      },
      {
        id: 'sadaqa',
        label: 'Sadaqa & Soziales',
        labelI18n: {
          de: 'Sadaqa & Soziales',
          en: 'Sadaqah & Social Aid',
          ar: 'الصدقة والعمل الاجتماعي',
        },
        description: 'Unterstützung für bedürftige Familien in Bitburg und Umgebung.',
        descriptionI18n: {
          de: 'Unterstützung für bedürftige Familien in Bitburg und Umgebung.',
          en: 'Direct support for families in need in Bitburg and the surrounding region.',
          ar: 'مساعدة الأسر المحتاجة في بيتبورغ والمناطق المجاورة.',
        },
      },
    ],
  };
}

import ramadanBanner from '../assets/images/ramadan_banner_1798832595110.jpg';
import eidFitrBanner from '../assets/images/eid_fitr_banner_1798832598191.jpg';
import eidAdhaBanner from '../assets/images/eid_adha_banner_1798832597808.jpg';
import { FestivalMode } from '../types';

export interface FestivalThemeConfig {
  id: Exclude<FestivalMode, 'none'>;
  banner: string;
  accent: string;
  accentHover: string;
  accentSoft: string;
  darkSurface: string;
  gold: string;
  goldSoft: string;
  scrimClass: string;
  ribbonBgClass: string;
  arabicCalligraphy: string;
}

export const FESTIVAL_THEMES: Record<Exclude<FestivalMode, 'none'>, FestivalThemeConfig> = {
  ramadan: {
    id: 'ramadan',
    banner: ramadanBanner,
    accent: '#0B4F4A',
    accentHover: '#083A36',
    accentSoft: '#E6F1F0',
    darkSurface: '#061A1D',
    gold: '#D8B55B',
    goldSoft: '#F9F2DF',
    scrimClass: 'bg-gradient-to-t from-[#051417]/95 via-[#061A1E]/62 to-[#051417]/40',
    ribbonBgClass: 'border-[#D8B55B]/25 bg-[#051417]/88',
    arabicCalligraphy: 'رمضان كريم · رمضان مبارك',
  },
  eid_fitr: {
    id: 'eid_fitr',
    banner: eidFitrBanner,
    accent: '#0D5C43',
    accentHover: '#094331',
    accentSoft: '#E7F3EE',
    darkSurface: '#072219',
    gold: '#DEC068',
    goldSoft: '#FAF4E3',
    scrimClass: 'bg-gradient-to-t from-[#061A13]/92 via-[#08241B]/58 to-[#061A13]/38',
    ribbonBgClass: 'border-[#DEC068]/25 bg-[#061A13]/88',
    arabicCalligraphy: 'عيد فطر مبارك',
  },
  eid_adha: {
    id: 'eid_adha',
    banner: eidAdhaBanner,
    accent: '#0E4A52',
    accentHover: '#09363C',
    accentSoft: '#E7F1F2',
    darkSurface: '#081D21',
    gold: '#D6A752',
    goldSoft: '#F8EFE0',
    scrimClass: 'bg-gradient-to-t from-[#06171B]/94 via-[#081F24]/58 to-[#06171B]/36',
    ribbonBgClass: 'border-[#D6A752]/25 bg-[#06171B]/88',
    arabicCalligraphy: 'عيد أضحى مبارك',
  },
};

export function normalizeFestivalMode(value?: string): FestivalMode {
  if (value === 'ramadan' || value === 'eid_fitr' || value === 'eid_adha') {
    return value;
  }
  return 'none';
}

import { CEFRLevel, EntryType, VocabEntry } from '../types';
import { A1_A2_ENTRIES } from './levels/a1a2';
import { B1_B2_ENTRIES } from './levels/b1b2';
import { C1_C2_ENTRIES } from './levels/c1c2';
import { A1_PACK } from './packs/a1Pack';
import { A1_PACK_2 } from './packs/a1Pack2';
import { A1_PACK_3 } from './packs/a1Pack3';
import { A1_PACK_4 } from './packs/a1Pack4';
import { A2_PACK } from './packs/a2Pack';
import { A2_PACK_2 } from './packs/a2Pack2';
import { A2_PACK_3 } from './packs/a2Pack3';
import { A2_PACK_4 } from './packs/a2Pack4';
import { B1_PACK } from './packs/b1Pack';
import { B1_PACK_2 } from './packs/b1Pack2';
import { B1_PACK_3 } from './packs/b1Pack3';
import { B1_PACK_4 } from './packs/b1Pack4';
import { B2_PACK } from './packs/b2Pack';
import { B2_PACK_2 } from './packs/b2Pack2';
import { B2_PACK_3 } from './packs/b2Pack3';
import { B2_PACK_4 } from './packs/b2Pack4';
import { C1_PACK } from './packs/c1Pack';
import { C1_PACK_2 } from './packs/c1Pack2';
import { C1_PACK_3 } from './packs/c1Pack3';
import { C1_PACK_4 } from './packs/c1Pack4';
import { C2_PACK } from './packs/c2Pack';
import { C2_PACK_2 } from './packs/c2Pack2';
import { C2_PACK_3 } from './packs/c2Pack3';
import { C2_PACK_4 } from './packs/c2Pack4';
import { ESSENTIALS_PACK } from './packs/essentialsPack';
import { A1_PACK_5 } from './packs/a1Pack5';
import { A2_PACK_5 } from './packs/a2Pack5';
import { B1_PACK_5 } from './packs/b1Pack5';
import { B2_PACK_5 } from './packs/b2Pack5';
import { EVERYDAY_PACK_6 } from './packs/everydayPack6';
import { STAGE2_HOME_PACK } from './packs/stage2HomePack';
import { STAGE2_LIFE_PACK } from './packs/stage2LifePack';
import { STAGE2_NATURE_PACK } from './packs/stage2NaturePack';
import { STAGE2_CITY_PACK } from './packs/stage2CityPack';
import { STAGE2_WORK_SOCIAL_PACK } from './packs/stage2WorkSocialPack';
import { STAGE2_EVERYDAY_PACK } from './packs/stage2EverydayPack';
import { STAGE2_DAILY_PLUS_PACK } from './packs/stage2DailyPlusPack';
import { STAGE2_EXPRESSIONS_PACK } from './packs/stage2ExpressionsPack';
import { STAGE2_TOP_UP_PACK } from './packs/stage2TopUpPack';
import { STAGE3_FOOD_PACK } from './packs/stage3FoodPack';
import { STAGE3_HEALTH_HOME_PACK } from './packs/stage3HealthHomePack';
import { STAGE3_WORK_TECH_PACK } from './packs/stage3WorkTechPack';
import { STAGE3_SOCIAL_CULTURE_PACK } from './packs/stage3SocialCulturePack';
import { STAGE3_VERBS_PHRASES_PACK } from './packs/stage3VerbsPhrasesPack';
import { STAGE3_EVERYDAY_MIX_PACK } from './packs/stage3EverydayMixPack';
import { STAGE3_CITY_TRAVEL_PACK } from './packs/stage3CityTravelPack';
import { STAGE3_DAILY_OBJECTS_PACK } from './packs/stage3DailyObjectsPack';
import { STAGE3_ANIMALS_NATURE_PACK } from './packs/stage3AnimalsNaturePack';
import { STAGE3_EVERYDAY_BOOST_PACK } from './packs/stage3EverydayBoostPack';
import { STAGE3_CRAFTS_HOBBIES_PACK } from './packs/stage3CraftsHobbiesPack';
import { STAGE3_DAILY_LIFE_PLUS_PACK } from './packs/stage3DailyLifePlusPack';
import { STAGE3_TOP_UP_PACK } from './packs/stage3TopUpPack';
import { STAGE4_HOME_FOOD_PACK } from './packs/stage4HomeFoodPack';
import { STAGE4_HEALTH_SPORT_PACK } from './packs/stage4HealthSportPack';
import { STAGE4_WORK_FINANCE_PACK } from './packs/stage4WorkFinancePack';
import { STAGE4_LAW_CIVIC_PACK } from './packs/stage4LawCivicPack';
import { STAGE4_TRAVEL_NATURE_PACK } from './packs/stage4TravelNaturePack';
import { STAGE4_CULTURE_ARTS_PACK } from './packs/stage4CultureArtsPack';
import { STAGE4_EMOTIONS_SOCIAL_PACK } from './packs/stage4EmotionsSocialPack';
import { STAGE4_PHRASES_IDIOMS_PACK } from './packs/stage4PhrasesIdiomsPack';
import { STAGE4_SCIENCE_TECH_PACK } from './packs/stage4ScienceTechPack';
import { STAGE4_KITCHEN_WORLD_PACK } from './packs/stage4KitchenWorldPack';
import { STAGE4_CITY_TRANSIT_PACK } from './packs/stage4CityTransitPack';
import { STAGE4_HOBBY_CRAFT_PACK } from './packs/stage4HobbyCraftPack';
import { STAGE4_EVERYDAY_ADJS_PACK } from './packs/stage4EverydayAdjsPack';
import { STAGE4_BOTANY_GARDEN_PACK } from './packs/stage4BotanyGardenPack';
import { STAGE4_MARINE_SPACE_PACK } from './packs/stage4MarineSpacePack';
import { STAGE4_MUSIC_DESIGN_PACK } from './packs/stage4MusicDesignPack';
import { STAGE4_HOME_TECH_PACK } from './packs/stage4HomeTechPack';
import { STAGE4_SOCIAL_HISTORY_PACK } from './packs/stage4SocialHistoryPack';
import { STAGE4_DAILY_COMPOUNDS_PACK } from './packs/stage4DailyCompoundsPack';
import { STAGE4_ZOOLOGY_WILDLIFE_PACK } from './packs/stage4ZoologyWildlifePack';
import { STAGE4_MEDICINE_ANATOMY_PACK } from './packs/stage4MedicineAnatomyPack';
import { STAGE4_MINERALS_CHEMISTRY_PACK } from './packs/stage4MineralsChemistryPack';
import { STAGE4_WORLD_CUISINE_CRAFTS_PACK } from './packs/stage4WorldCuisineCraftsPack';
import { STAGE4_CINEMA_MEDIA_PACK } from './packs/stage4CinemaMediaPack';
import { STAGE4_ARCHITECTURE_AUTO_PACK } from './packs/stage4ArchitectureAutoPack';
import { STAGE4_TEXTILES_LANGUAGES_PACK } from './packs/stage4TextilesLanguagesPack';
import { STAGE4_TOP_UP_PACK } from './packs/stage4TopUpPack';

export const BUILT_IN_ENTRIES: VocabEntry[] = [
  ...A1_A2_ENTRIES,
  ...A1_PACK,
  ...A1_PACK_2,
  ...A1_PACK_3,
  ...A1_PACK_4,
  ...A2_PACK,
  ...A2_PACK_2,
  ...A2_PACK_3,
  ...A2_PACK_4,
  ...B1_B2_ENTRIES,
  ...B1_PACK,
  ...B1_PACK_2,
  ...B1_PACK_3,
  ...B1_PACK_4,
  ...B2_PACK,
  ...B2_PACK_2,
  ...B2_PACK_3,
  ...B2_PACK_4,
  ...C1_C2_ENTRIES,
  ...C1_PACK,
  ...C1_PACK_2,
  ...C1_PACK_3,
  ...C1_PACK_4,
  ...C2_PACK,
  ...C2_PACK_2,
  ...C2_PACK_3,
  ...C2_PACK_4,
  ...ESSENTIALS_PACK,
  ...A1_PACK_5,
  ...A2_PACK_5,
  ...B1_PACK_5,
  ...B2_PACK_5,
  ...EVERYDAY_PACK_6,
  ...STAGE2_HOME_PACK,
  ...STAGE2_LIFE_PACK,
  ...STAGE2_NATURE_PACK,
  ...STAGE2_CITY_PACK,
  ...STAGE2_WORK_SOCIAL_PACK,
  ...STAGE2_EVERYDAY_PACK,
  ...STAGE2_DAILY_PLUS_PACK,
  ...STAGE2_EXPRESSIONS_PACK,
  ...STAGE2_TOP_UP_PACK,
  ...STAGE3_FOOD_PACK,
  ...STAGE3_HEALTH_HOME_PACK,
  ...STAGE3_WORK_TECH_PACK,
  ...STAGE3_SOCIAL_CULTURE_PACK,
  ...STAGE3_VERBS_PHRASES_PACK,
  ...STAGE3_EVERYDAY_MIX_PACK,
  ...STAGE3_CITY_TRAVEL_PACK,
  ...STAGE3_DAILY_OBJECTS_PACK,
  ...STAGE3_ANIMALS_NATURE_PACK,
  ...STAGE3_EVERYDAY_BOOST_PACK,
  ...STAGE3_CRAFTS_HOBBIES_PACK,
  ...STAGE3_DAILY_LIFE_PLUS_PACK,
  ...STAGE3_TOP_UP_PACK,
  ...STAGE4_HOME_FOOD_PACK,
  ...STAGE4_HEALTH_SPORT_PACK,
  ...STAGE4_WORK_FINANCE_PACK,
  ...STAGE4_LAW_CIVIC_PACK,
  ...STAGE4_TRAVEL_NATURE_PACK,
  ...STAGE4_CULTURE_ARTS_PACK,
  ...STAGE4_EMOTIONS_SOCIAL_PACK,
  ...STAGE4_PHRASES_IDIOMS_PACK,
  ...STAGE4_SCIENCE_TECH_PACK,
  ...STAGE4_KITCHEN_WORLD_PACK,
  ...STAGE4_CITY_TRANSIT_PACK,
  ...STAGE4_HOBBY_CRAFT_PACK,
  ...STAGE4_EVERYDAY_ADJS_PACK,
  ...STAGE4_BOTANY_GARDEN_PACK,
  ...STAGE4_MARINE_SPACE_PACK,
  ...STAGE4_MUSIC_DESIGN_PACK,
  ...STAGE4_HOME_TECH_PACK,
  ...STAGE4_SOCIAL_HISTORY_PACK,
  ...STAGE4_DAILY_COMPOUNDS_PACK,
  ...STAGE4_ZOOLOGY_WILDLIFE_PACK,
  ...STAGE4_MEDICINE_ANATOMY_PACK,
  ...STAGE4_MINERALS_CHEMISTRY_PACK,
  ...STAGE4_WORLD_CUISINE_CRAFTS_PACK,
  ...STAGE4_CINEMA_MEDIA_PACK,
  ...STAGE4_ARCHITECTURE_AUTO_PACK,
  ...STAGE4_TEXTILES_LANGUAGES_PACK,
  ...STAGE4_TOP_UP_PACK,
];

export const CEFR_LEVELS: CEFRLevel[] = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

export const CEFR_META: Record<CEFRLevel, { title: string; subtitle: string; code: string }> = {
  A1: { title: 'Başlangıç', subtitle: 'Temel ifadeler ve günlük kelimeler', code: 'A1' },
  A2: { title: 'Temel', subtitle: 'Sık kullanılan kalıplar ve eşdizimler', code: 'A2' },
  B1: { title: 'Orta', subtitle: 'Bağımsız iletişim ve deyimsel fiiller', code: 'B1' },
  B2: { title: 'Orta Üstü', subtitle: 'Akıcı ifade, deyimler ve nüanslar', code: 'B2' },
  C1: { title: 'İleri', subtitle: 'Akademik, profesyonel ve güçlü kalıplar', code: 'C1' },
  C2: { title: 'Yetkin', subtitle: 'Edebi derinlik ve incelikli deyimler', code: 'C2' },
};

export const ENTRY_TYPES: EntryType[] = ['kelime', 'deyim', 'collocation', 'phrasal', 'kalip'];

export const ENTRY_TYPE_LABELS: Record<EntryType, string> = {
  kelime: 'Kelime',
  deyim: 'Deyim',
  collocation: 'Eşdizim',
  phrasal: 'Deyimsel Fiil',
  kalip: 'Kalıp',
};

export const ENTRY_TYPE_ENGLISH: Record<EntryType, string> = {
  kelime: 'Vocabulary',
  deyim: 'Idiom',
  collocation: 'Collocation',
  phrasal: 'Phrasal Verb',
  kalip: 'Expression',
};

export const TOPICS = [
  'Günlük Yaşam',
  'Sosyal',
  'İş & Kariyer',
  'Akademik',
  'Seyahat',
  'Duygular',
  'Hukuk & Politika',
  'Kültür & Edebiyat',
];

/**
 * Accent-insensitive Turkish/English normalizer for instant search.
 */
export function normalizeText(value: string): string {
  return value
    .toLocaleLowerCase('tr-TR')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/[âîû]/g, (m) => ({ â: 'a', î: 'i', û: 'u' })[m] || m)
    .trim();
}

/**
 * Returns a deterministic daily featured idiom or collocation for the dashboard.
 */
export function getDailySpotlight(entries: VocabEntry[]): VocabEntry {
  const rich = entries.filter((e) => e.type === 'deyim' || e.type === 'collocation');
  const pool = rich.length > 0 ? rich : entries;
  const now = new Date();
  const daySeed = now.getFullYear() * 372 + (now.getMonth() + 1) * 31 + now.getDate();
  return pool[daySeed % pool.length];
}

/**
 * Builds a fill-in-the-blank sentence from an entry's example sentence when possible.
 * Returns null if the term cannot be cleanly masked.
 */
export function buildClozeSentence(entry: VocabEntry): { before: string; blank: string; after: string } | null {
  const cleaned = entry.term.replace(/[.!?…]+$/g, '').trim();
  if (!cleaned) return null;

  const escaped = cleaned.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const direct = new RegExp(`\\b(${escaped}\\w*)\\b`, 'i');
  const match = entry.exampleEn.match(direct);
  if (match && match.index !== undefined) {
    return {
      before: entry.exampleEn.slice(0, match.index),
      blank: match[0],
      after: entry.exampleEn.slice(match.index + match[0].length),
    };
  }

  // Try matching the root verb form for multi-word phrases (e.g. "make a decision" -> "makes a decision")
  const parts = cleaned.split(/\s+/);
  if (parts.length >= 2) {
    const tail = parts.slice(1).map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+');
    const headRoot = parts[0].replace(/[ey]$/i, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (headRoot.length >= 2) {
      const fuzzy = new RegExp(`\\b(${headRoot}\\w*\\s+${tail})\\b`, 'i');
      const m2 = entry.exampleEn.match(fuzzy);
      if (m2 && m2.index !== undefined) {
        return {
          before: entry.exampleEn.slice(0, m2.index),
          blank: m2[0],
          after: entry.exampleEn.slice(m2.index + m2[0].length),
        };
      }
    }
  }

  return null;
}

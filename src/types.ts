export type CEFRLevel = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';

export type EntryType = 'kelime' | 'deyim' | 'collocation' | 'phrasal' | 'kalip';

export type ReviewRating = 1 | 2 | 3 | 4; // 1: Tekrar, 2: Zor, 3: İyi, 4: Kolay

export type CardStatus = 'new' | 'learning' | 'review' | 'mastered';

export type CardBucket = 'to_study' | 'to_review' | 'known';

export type AppView = 'home' | 'lists' | 'favorites' | 'library' | 'settings';

export type QuizMode = 'mcq-en-tr' | 'mcq-tr-en' | 'cloze' | 'match';

export type StudyDeckMode = 'due' | 'new' | 'random' | 'favorites' | 'difficult' | 'all';

export interface VocabEntry {
  id: string;
  term: string;
  ipa: string;
  level: CEFRLevel;
  type: EntryType;
  topic: string;
  partOfSpeech: string;
  trMeaning: string;
  altMeanings?: string[];
  enDefinition: string;
  exampleEn: string;
  exampleTr: string;
  usageNote?: string;
  related?: string[];
  /** Present on user-created custom cards */
  isCustom?: boolean;
  createdAt?: number;
}

export interface CardProgress {
  entryId: string;
  status: CardStatus;
  repetition: number;
  interval: number; // in days (fractional for < 1 day learning steps)
  easeFactor: number;
  nextReview: number; // timestamp ms
  lastReviewed: number | null;
  lapses: number;
  correctCount: number;
  wrongCount: number;
  favorite: boolean;
  viewed?: boolean;
  viewedAt?: number | null;
  bucket?: CardBucket | null;
  bucketAt?: number | null;
}

export interface DailyActivity {
  date: string; // YYYY-MM-DD local
  reviewed: number;
  correct: number;
  newLearned: number;
}

export type VoiceGender = 'male' | 'female' | 'auto';
export type ThemeMode = 'light' | 'dark' | 'system';

export interface AppSettings {
  theme: ThemeMode;
  dailyGoal: number;
  accent: 'en-GB' | 'en-US';
  speechRate: number;
  voiceGender: VoiceGender;
  voiceURI?: string;
  autoPronounce: boolean;
  quizUpdatesSrs: boolean;
  randomLevels?: CEFRLevel[];
  randomTypes?: EntryType[];
  slideshowFlipDelaySec?: number;
  slideshowNextDelaySec?: number;
  slideshowSpeakExample?: boolean;
  cardViewMode?: 'flip' | 'combined';
  meaningOnlyMode?: boolean;
}

export interface ListFolder {
  id: string;
  name: string;
  parentId: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface CustomList {
  id: string;
  name: string;
  folderId: string | null;
  entryIds: string[];
  createdAt: number;
  updatedAt: number;
}

export interface BackupPayload {
  app: 'sozce';
  version: number;
  exportedAt: string;
  progress: Record<string, CardProgress>;
  customEntries: VocabEntry[];
  activity: Record<string, DailyActivity>;
  settings: AppSettings;
  listFolders?: ListFolder[];
  customLists?: CustomList[];
}

export interface SingleListExportPayload {
  app: 'sozce-list';
  version: 1;
  exportedAt: string;
  name: string;
  entryIds: string[];
  customEntries: VocabEntry[];
}

import { CardProgress, DailyActivity, ReviewRating } from '../types';

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export function createInitialProgress(entryId: string): CardProgress {
  return {
    entryId,
    status: 'new',
    repetition: 0,
    interval: 0,
    easeFactor: 2.5,
    nextReview: 0,
    lastReviewed: null,
    lapses: 0,
    correctCount: 0,
    wrongCount: 0,
    favorite: false,
    viewed: false,
    viewedAt: null,
    bucket: null,
    bucketAt: null,
  };
}

export function getTodayKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isDue(progress: CardProgress | undefined, now: number = Date.now()): boolean {
  if (!progress || progress.status === 'new') return false;
  return progress.nextReview <= now;
}

/**
 * SM-2 Spaced Repetition calculation tailored with short initial learning steps.
 */
export function calculateNextReview(
  current: CardProgress | undefined,
  entryId: string,
  rating: ReviewRating,
  now: number = Date.now()
): CardProgress {
  const base = current ? { ...current } : createInitialProgress(entryId);
  let { repetition, interval, easeFactor, lapses, correctCount, wrongCount } = base;

  if (rating === 1) {
    // Tekrar (Again)
    repetition = 0;
    interval = 1 / 1440; // ~1 minute
    easeFactor = Math.max(1.3, easeFactor - 0.2);
    lapses += base.status !== 'new' ? 1 : 0;
    wrongCount += 1;
    return {
      ...base,
      status: 'learning',
      repetition,
      interval,
      easeFactor: Number(easeFactor.toFixed(2)),
      nextReview: now + MINUTE_MS,
      lastReviewed: now,
      lapses,
      correctCount,
      wrongCount,
    };
  }

  correctCount += 1;

  if (rating === 2) {
    // Zor (Hard)
    if (repetition === 0) {
      interval = 10 / 1440; // 10 minutes
      repetition = 1;
    } else if (repetition === 1) {
      interval = 1;
      repetition = 2;
    } else {
      interval = Math.max(1, Math.round(interval * 1.2));
      repetition += 1;
    }
    easeFactor = Math.max(1.3, easeFactor - 0.15);
  } else if (rating === 3) {
    // İyi (Good)
    if (repetition === 0) {
      interval = 1;
      repetition = 1;
    } else if (repetition === 1) {
      interval = 4;
      repetition = 2;
    } else {
      interval = Math.max(2, Math.round(interval * easeFactor));
      repetition += 1;
    }
  } else {
    // Kolay (Easy)
    if (repetition === 0) {
      interval = 4;
      repetition = 2;
    } else if (repetition === 1) {
      interval = 7;
      repetition = 3;
    } else {
      interval = Math.max(4, Math.round(interval * easeFactor * 1.3));
      repetition += 1;
    }
    easeFactor = Math.min(3.0, easeFactor + 0.15);
  }

  const status = interval >= 21 ? 'mastered' : interval >= 1 ? 'review' : 'learning';

  return {
    ...base,
    status,
    repetition,
    interval,
    easeFactor: Number(easeFactor.toFixed(2)),
    nextReview: now + Math.round(interval * DAY_MS),
    lastReviewed: now,
    lapses,
    correctCount,
    wrongCount,
  };
}

export function formatInterval(days: number): string {
  if (days <= 0) return 'Şimdi';
  if (days < 1 / 24) {
    const mins = Math.max(1, Math.round(days * 1440));
    return `${mins} dk`;
  }
  if (days < 1) {
    const hrs = Math.max(1, Math.round(days * 24));
    return `${hrs} sa`;
  }
  if (days < 14) {
    return `${Math.round(days)} gün`;
  }
  if (days < 60) {
    return `${Math.round(days / 7)} hafta`;
  }
  const months = Math.round(days / 30);
  if (months < 12) {
    return `${months} ay`;
  }
  const years = (days / 365).toFixed(1).replace(/\.0$/, '');
  return `${years} yıl`;
}

export function previewIntervals(current: CardProgress | undefined, entryId: string): Record<ReviewRating, string> {
  const now = Date.now();
  return {
    1: formatInterval(calculateNextReview(current, entryId, 1, now).interval),
    2: formatInterval(calculateNextReview(current, entryId, 2, now).interval),
    3: formatInterval(calculateNextReview(current, entryId, 3, now).interval),
    4: formatInterval(calculateNextReview(current, entryId, 4, now).interval),
  };
}

export function calculateStreak(activity: Record<string, DailyActivity>): number {
  let streak = 0;
  const cursor = new Date();
  const todayKey = getTodayKey(cursor);

  // If user hasn't reviewed today yet, allow streak to continue from yesterday
  if (!activity[todayKey] || activity[todayKey].reviewed === 0) {
    cursor.setDate(cursor.getDate() - 1);
  }

  for (let i = 0; i < 365; i++) {
    const key = getTodayKey(cursor);
    const day = activity[key];
    if (day && day.reviewed > 0) {
      streak += 1;
      cursor.setDate(cursor.getDate() - 1);
    } else {
      break;
    }
  }
  return streak;
}

export function getLastNDays(n: number): { key: string; label: string }[] {
  const result: { key: string; label: string }[] = [];
  const days = ['Pz', 'Pt', 'Sa', 'Ça', 'Pe', 'Cu', 'Ct'];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    result.push({
      key: getTodayKey(d),
      label: `${d.getDate()} ${days[d.getDay()]}`,
    });
  }
  return result;
}

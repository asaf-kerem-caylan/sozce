import { VoiceGender } from '../types';

export interface SpeechOptions {
  accent?: 'en-GB' | 'en-US';
  rate?: number;
  gender?: VoiceGender;
  voiceURI?: string;
}

// Known English male voice name hints across Chrome, Edge/Windows, macOS/iOS, Android
const MALE_VOICE_HINTS = [
  'male',
  'daniel',
  'oliver',
  'arthur',
  'george',
  'ryan',
  'thomas',
  'alfie',
  'david',
  'mark',
  'guy',
  'christopher',
  'eric',
  'andrew',
  'brian',
  'steffan',
  'roger',
  'alex',
  'fred',
  'aaron',
  'nathan',
  'tom',
  'gordon',
  'lee',
  'rishi',
  'malcolm',
  'jamie',
  'evan',
  'reed',
  'eddy',
  'rocko',
  'grandpa',
];

const FEMALE_VOICE_HINTS = [
  'female',
  'serena',
  'kate',
  'martha',
  'libby',
  'sonia',
  'maisie',
  'hazel',
  'susan',
  'samantha',
  'victoria',
  'karen',
  'moira',
  'tessa',
  'fiona',
  'zira',
  'jenny',
  'aria',
  'ava',
  'emma',
  'michelle',
  'ana',
  'allison',
  'nicky',
  'sara',
  'kathy',
  'sandy',
  'shelley',
  'grandma',
];

function isVoiceMaleHint(voice: SpeechSynthesisVoice): boolean {
  const n = voice.name.toLowerCase();
  if (n.includes('female') || FEMALE_VOICE_HINTS.some((h) => h !== 'libby' && n.includes(h))) {
    // Allow explicit "male" word to win only if "female" is not present
    if (!n.includes('female') && /\bmale\b/.test(n)) return true;
    return false;
  }
  return MALE_VOICE_HINTS.some((h) => h !== 'libby' && new RegExp(`\\b${h}\\b`, 'i').test(n));
}

function isVoiceFemaleHint(voice: SpeechSynthesisVoice): boolean {
  const n = voice.name.toLowerCase();
  if (/\bmale\b/.test(n) && !n.includes('female')) return false;
  return FEMALE_VOICE_HINTS.some((h) => new RegExp(`\\b${h}\\b`, 'i').test(n));
}

export function isSpeechSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

function normalizeLangTag(lang: string): string {
  return (lang || '').toLowerCase().replace(/_/g, '-');
}

export function getEnglishVoices(): SpeechSynthesisVoice[] {
  if (!isSpeechSupported()) return [];
  try {
    return window.speechSynthesis
      .getVoices()
      .filter((v) => normalizeLangTag(v.lang).startsWith('en'));
  } catch {
    return [];
  }
}

export function pickBestVoice(
  accent: 'en-GB' | 'en-US' = 'en-GB',
  gender: VoiceGender = 'male',
  voiceURI?: string
): { voice: SpeechSynthesisVoice | null; matchedGender: boolean } {
  const enVoices = getEnglishVoices();
  if (enVoices.length === 0) return { voice: null, matchedGender: false };

  // Respect explicit user voice selection if still installed
  if (voiceURI) {
    const manual = enVoices.find((v) => v.voiceURI === voiceURI);
    if (manual) return { voice: manual, matchedGender: true };
  }

  const targetLang = normalizeLangTag(accent);

  // Filter strictly to the chosen accent first so gender preference never forces the wrong accent
  const accentMatches = enVoices.filter((v) => normalizeLangTag(v.lang) === targetLang);
  const pool = accentMatches.length > 0 ? accentMatches : enVoices;

  const scoreVoice = (v: SpeechSynthesisVoice): number => {
    let score = 0;
    const lang = normalizeLangTag(v.lang);
    const name = v.name.toLowerCase();

    if (lang === targetLang) score += 20;
    else if (lang.startsWith(targetLang.split('-')[0])) score += 5;

    // Prefer clearer neural/enhanced/Google system voices
    if (name.includes('natural') || name.includes('enhanced') || name.includes('premium')) score += 8;
    if (name.includes('google')) score += 6;
    if (v.localService) score += 2;

    if (gender === 'male') {
      if (isVoiceMaleHint(v)) score += 100;
      else if (isVoiceFemaleHint(v)) score -= 60;
    } else if (gender === 'female') {
      if (isVoiceFemaleHint(v)) score += 100;
      else if (isVoiceMaleHint(v)) score -= 60;
    }

    return score;
  };

  const ranked = [...pool].sort((a, b) => scoreVoice(b) - scoreVoice(a));
  const best = ranked[0];
  const matchedGender =
    gender === 'auto'
      ? true
      : gender === 'male'
        ? isVoiceMaleHint(best)
        : isVoiceFemaleHint(best);

  return { voice: best, matchedGender };
}

export function speakEnglish(text: string, options: SpeechOptions = {}): boolean {
  if (!isSpeechSupported()) return false;
  const accent = options.accent ?? 'en-GB';
  const rate = options.rate ?? 0.95;
  const gender = options.gender ?? 'male';

  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = accent;
    utterance.rate = Math.min(1.4, Math.max(0.6, rate));

    const { voice, matchedGender } = pickBestVoice(accent, gender, options.voiceURI);
    if (voice) {
      utterance.voice = voice;
      utterance.lang = voice.lang;
    }

    // Gentle pitch compensation if the device has no identifiable male/female voice
    if (gender === 'male' && !matchedGender) {
      utterance.pitch = 0.85;
    } else if (gender === 'female' && !matchedGender) {
      utterance.pitch = 1.12;
    } else {
      utterance.pitch = 1.0;
    }

    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

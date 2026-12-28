import { VoiceGender } from '../types';

export interface SpeechOptions {
  accent?: 'en-GB' | 'en-US';
  rate?: number;
  gender?: VoiceGender;
  voiceURI?: string;
  onStart?: () => void;
  onBoundary?: (charIndex: number, charLength?: number) => void;
  onEnd?: () => void;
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

type WebkitWindow = Window & {
  webkitAudioContext?: typeof AudioContext;
};

let audioCtx: AudioContext | null = null;
let pendingSpeakTimer: ReturnType<typeof setTimeout> | null = null;
let activeUtterance: SpeechSynthesisUtterance | null = null;
let speakSeq = 0;
let lastAudioActiveAt = 0;
let hasUnlockedSynth = false;

const COLD_IDLE_MS = 3000;
const COLD_START_DELAY_MS = 160;
const CANCEL_SETTLE_DELAY_MS = 90;

/**
 * Plays a short silent Web Audio buffer inside the user gesture to wake up
 * mobile speaker / Bluetooth audio routes before TTS emits the first phoneme.
 */
function warmUpAudioOutput(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioContextCtor =
      window.AudioContext || (window as WebkitWindow).webkitAudioContext;
    if (!AudioContextCtor) return;

    if (!audioCtx || audioCtx.state === 'closed') {
      audioCtx = new AudioContextCtor();
    }
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume();
    }

    // 0.6s of zeros keeps the hardware output open across TTS startup without any sound
    const sampleCount = Math.max(1, Math.floor(audioCtx.sampleRate * 0.6));
    const buffer = audioCtx.createBuffer(1, sampleCount, audioCtx.sampleRate);
    const source = audioCtx.createBufferSource();
    source.buffer = buffer;
    source.connect(audioCtx.destination);
    source.start(0);
  } catch {
    // Ignore audio context failures on restricted browsers
  }
}

export function stopSpeaking(): void {
  speakSeq += 1;
  if (pendingSpeakTimer !== null) {
    clearTimeout(pendingSpeakTimer);
    pendingSpeakTimer = null;
  }
  activeUtterance = null;
  if (!isSpeechSupported()) return;
  try {
    if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
      window.speechSynthesis.cancel();
    }
  } catch {
    // Ignore cancel failures
  }
}

export function speakEnglish(text: string, options: SpeechOptions = {}): boolean {
  if (!isSpeechSupported()) return false;
  const cleanText = text.trim();
  if (!cleanText) return false;

  const accent = options.accent ?? 'en-GB';
  const rate = options.rate ?? 0.95;
  const gender = options.gender ?? 'male';
  const onStart = options.onStart;
  const onBoundary = options.onBoundary;
  const onEnd = options.onEnd;
  const synth = window.speechSynthesis;
  const seq = ++speakSeq;

  if (pendingSpeakTimer !== null) {
    clearTimeout(pendingSpeakTimer);
    pendingSpeakTimer = null;
  }

  let finished = false;
  const notifyEnd = () => {
    if (finished) return;
    finished = true;
    if (seq === speakSeq) {
      onEnd?.();
    }
  };

  try {
    // Wake mobile speaker / Bluetooth DAC immediately on user gesture
    warmUpAudioOutput();

    if (synth.paused) {
      synth.resume();
    }

    const wasBusy = synth.speaking || synth.pending;
    const isCold = Date.now() - lastAudioActiveAt > COLD_IDLE_MS;

    const utterance = new SpeechSynthesisUtterance(cleanText);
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

    utterance.onstart = () => {
      lastAudioActiveAt = Date.now();
      if (seq === speakSeq) {
        onStart?.();
      }
    };
    utterance.onboundary = (event) => {
      if (seq !== speakSeq || !onBoundary) return;
      if (event.name && event.name !== 'word') return;
      const len =
        typeof event.charLength === 'number' && event.charLength > 0
          ? event.charLength
          : undefined;
      onBoundary(event.charIndex, len);
    };
    utterance.onend = () => {
      lastAudioActiveAt = Date.now();
      if (activeUtterance === utterance) {
        activeUtterance = null;
      }
      notifyEnd();
    };
    utterance.onerror = (event) => {
      lastAudioActiveAt = Date.now();
      if (activeUtterance === utterance) {
        activeUtterance = null;
      }
      if (event.error !== 'canceled' && event.error !== 'interrupted') {
        notifyEnd();
      }
    };

    const runSpeak = () => {
      if (seq !== speakSeq) return;
      try {
        if (synth.paused) {
          synth.resume();
        }
        // Keep a strong reference so mobile browsers don't GC the utterance mid-speech
        activeUtterance = utterance;
        lastAudioActiveAt = Date.now();
        synth.speak(utterance);
      } catch {
        activeUtterance = null;
      }
    };

    if (wasBusy) {
      // Only cancel when actually speaking/queued, and let mobile TTS flush before speaking
      synth.cancel();
      pendingSpeakTimer = setTimeout(() => {
        pendingSpeakTimer = null;
        runSpeak();
      }, CANCEL_SETTLE_DELAY_MS);
    } else if (isCold) {
      // Keep iOS Safari gesture activation unlocked using a silent space utterance
      if (!hasUnlockedSynth) {
        hasUnlockedSynth = true;
        const primer = new SpeechSynthesisUtterance(' ');
        primer.volume = 0;
        primer.lang = utterance.lang;
        synth.speak(primer);
      }
      pendingSpeakTimer = setTimeout(() => {
        pendingSpeakTimer = null;
        runSpeak();
      }, COLD_START_DELAY_MS);
    } else {
      hasUnlockedSynth = true;
      runSpeak();
    }

    return true;
  } catch {
    return false;
  }
}

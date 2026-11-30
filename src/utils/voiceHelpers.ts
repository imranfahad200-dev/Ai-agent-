import type { LanguageMode } from '../types/cricket';

const PREFERRED_AUDIO_MIMES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/ogg;codecs=opus',
  'audio/ogg',
];

export function stripDataUrlPrefix(input: string): string {
  const trimmed = input.trim();
  const match = trimmed.match(/^data:[^,]*;base64,(.+)$/s);
  return match ? match[1].trim() : trimmed;
}

export function normalizeTextForSpeech(text: string, maxChars = 850): string {
  const cleaned = text
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\b(?:server_extensions|src\/agent_extensions)\/[a-zA-Z0-9_./-]+\b/g, '')
    .replace(/[*_`~#]+/g, '')
    .replace(/\(\s*\)/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleaned.length <= maxChars) return cleaned;
  const sliced = cleaned.slice(0, maxChars);
  const lastStop = Math.max(
    sliced.lastIndexOf('۔'),
    sliced.lastIndexOf('.'),
    sliced.lastIndexOf('!')
  );
  if (lastStop > maxChars * 0.5) {
    return sliced.slice(0, lastStop + 1).trim();
  }
  return `${sliced.trim()}...`;
}

export function pickSupportedRecordingMimeType(
  isTypeSupported?: (mime: string) => boolean
): string {
  if (!isTypeSupported) return 'audio/webm';
  for (const mime of PREFERRED_AUDIO_MIMES) {
    try {
      if (isTypeSupported(mime)) return mime;
    } catch {
      // Ignore probe errors from strict browsers
    }
  }
  return 'audio/webm';
}

export function buildVoiceTtsStyle(language: LanguageMode): string {
  return language === 'ur'
    ? 'Clear, friendly, natural Urdu and English bilingual cricket studio assistant'
    : 'Clear, energetic, natural English cricket broadcast and scoring assistant';
}

export function formatRecordingDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

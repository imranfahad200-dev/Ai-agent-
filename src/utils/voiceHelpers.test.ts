import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildVoiceTtsStyle,
  formatRecordingDuration,
  normalizeTextForSpeech,
  pickSupportedRecordingMimeType,
  stripDataUrlPrefix,
} from './voiceHelpers';

test('stripDataUrlPrefix removes base64 data URL header cleanly', () => {
  assert.equal(
    stripDataUrlPrefix('data:audio/webm;codecs=opus;base64,SGVsbG8='),
    'SGVsbG8='
  );
  assert.equal(stripDataUrlPrefix('  SGVsbG8=  '), 'SGVsbG8=');
});

test('normalizeTextForSpeech strips markdown, file paths, and collapses whitespace', () => {
  const input =
    '**Score updated!** Added 4 runs. (server_extensions/ui_evolution_policy.ts)  Check `src/agent_extensions/ui_evolution_config.ts` now.';
  const out = normalizeTextForSpeech(input);
  assert.equal(out.includes('**'), false);
  assert.equal(out.includes('server_extensions'), false);
  assert.equal(out.includes('src/agent_extensions'), false);
  assert.ok(out.includes('Score updated! Added 4 runs.'));
});

test('normalizeTextForSpeech respects maxChars cleanly at sentence boundaries', () => {
  const longText =
    'پہلا جملہ مکمل ہو گیا۔ دوسرا جملہ بھی کافی طویل ہے اور اس کے بعد مزید تفصیل ہے۔ تیسرا جملہ بھی شامل ہے۔';
  const out = normalizeTextForSpeech(longText, 55);
  assert.ok(out.length <= 58);
});

test('pickSupportedRecordingMimeType selects the first supported audio format', () => {
  assert.equal(
    pickSupportedRecordingMimeType((m) => m === 'audio/mp4'),
    'audio/mp4'
  );
  assert.equal(
    pickSupportedRecordingMimeType((m) => m.startsWith('audio/webm')),
    'audio/webm;codecs=opus'
  );
  assert.equal(
    pickSupportedRecordingMimeType(() => false),
    'audio/webm'
  );
});

test('buildVoiceTtsStyle and formatRecordingDuration return bilingual styles and mm:ss strings', () => {
  assert.ok(buildVoiceTtsStyle('ur').includes('Urdu'));
  assert.ok(buildVoiceTtsStyle('en').includes('English'));
  assert.equal(formatRecordingDuration(5), '0:05');
  assert.equal(formatRecordingDuration(65), '1:05');
});

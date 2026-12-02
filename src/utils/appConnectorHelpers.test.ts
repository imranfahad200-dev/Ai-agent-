import test from 'node:test';
import assert from 'node:assert/strict';
import {
  deriveAppNameFromUrl,
  formatLinkedAppsSummary,
  isListLinkedAppsQuery,
  isSafeResolvedIp,
  sanitizeDisplayHref,
  validateExternalAppUrl,
} from './appConnectorHelpers';
import type { LinkedApp } from '../types/cricket';

test('validateExternalAppUrl accepts public http/https URLs and blocks private/loopback/unsafe URLs', () => {
  const valid = validateExternalAppUrl('https://www.cricbuzz.com/live-scores');
  assert.equal(valid.ok, true);

  assert.equal(validateExternalAppUrl('http://localhost:3000/api').ok, false);
  assert.equal(validateExternalAppUrl('http://127.0.0.1/test').ok, false);
  assert.equal(validateExternalAppUrl('http://169.254.169.254/latest').ok, false);
  assert.equal(validateExternalAppUrl('http://192.168.1.5/feed.json').ok, false);
  assert.equal(validateExternalAppUrl('http://10.0.0.2/feed').ok, false);
  assert.equal(validateExternalAppUrl('javascript:alert(1)').ok, false);
  assert.equal(validateExternalAppUrl('https://user:pass@example.com').ok, false);
});

test('isSafeResolvedIp rejects IPv4 private and IPv6 local addresses', () => {
  assert.equal(isSafeResolvedIp('8.8.8.8'), true);
  assert.equal(isSafeResolvedIp('127.0.0.1'), false);
  assert.equal(isSafeResolvedIp('172.16.0.5'), false);
  assert.equal(isSafeResolvedIp('::1'), false);
  assert.equal(isSafeResolvedIp('::ffff:127.0.0.1'), false);
  assert.equal(isSafeResolvedIp('fe80::1'), false);
});

test('sanitizeDisplayHref only passes safe http/https URLs', () => {
  assert.equal(
    sanitizeDisplayHref('https://cricclubs.com/'),
    'https://cricclubs.com/'
  );
  assert.equal(sanitizeDisplayHref('javascript:alert(1)'), undefined);
});

test('deriveAppNameFromUrl extracts readable app name from web or Play Store URL', () => {
  assert.equal(deriveAppNameFromUrl('https://www.cricbuzz.com/'), 'Cricbuzz');
  assert.equal(
    deriveAppNameFromUrl(
      'https://play.google.com/store/apps/details?id=com.cricheroes.app'
    ),
    'app'
  );
});

test('isListLinkedAppsQuery and formatLinkedAppsSummary behave accurately in Urdu & English', () => {
  assert.equal(isListLinkedAppsQuery('کون کون سی ایپس لنکڈ ہیں؟'), true);
  assert.equal(isListLinkedAppsQuery('Which apps are linked right now?'), true);
  assert.equal(isListLinkedAppsQuery('https://cricbuzz.com لنک کرو'), false);

  assert.ok(formatLinkedAppsSummary([], 'ur').includes('کوئی بیرونی ایپ لنکڈ نہیں'));

  const sample: LinkedApp[] = [
    {
      id: 'app_1',
      name: 'Cricbuzz',
      connectionType: 'url',
      sourceUrl: 'https://www.cricbuzz.com',
      category: 'Live Score & News',
      status: 'linked',
      understoodSummaryEn: 'Live scores and commentary.',
      understoodSummaryUr: 'لائیو اسکور اور کمنٹری۔',
      detectedFeatures: ['Live commentary'],
      gapsVsUs: ['No local TV scorebug'],
      lastSyncedAt: '2026-11-30T00:00:00Z',
    },
  ];
  const ur = formatLinkedAppsSummary(sample, 'ur');
  assert.ok(ur.includes('1 ایپس'));
  assert.ok(ur.includes('الگ والٹ'));
  assert.ok(ur.includes('Cricbuzz'));
  const en = formatLinkedAppsSummary(sample, 'en');
  assert.ok(en.includes('isolated'));
  assert.ok(en.includes('Cricbuzz'));
});

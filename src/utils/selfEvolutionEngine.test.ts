import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeedStore } from '../data/seedData';
import {
  createDefaultUiConfig,
  executeEvolvedBackendLogic,
  generateBackendExtensionSource,
  generateBackendRegistrySource,
  generateFrontendExtensionSource,
  generateFrontendRegistrySource,
  generateUiConfigFrontendSource,
  generateUiPolicyBackendSource,
  isUiEvolutionCommand,
  sanitizeSlug,
  toPascalCase,
  type FullStackUpgradeBlueprint,
} from './selfEvolutionEngine';

test('sanitizeSlug and toPascalCase produce safe TypeScript identifiers', () => {
  assert.equal(sanitizeSlug('Powerplay Strike Optimizer!'), 'powerplay_strike_optimizer');
  assert.equal(sanitizeSlug('123-bad'), 'mod_123_bad');
  assert.equal(toPascalCase('powerplay_strike'), 'PowerplayStrikeExtension');
});

test('full-stack source emitters and backend execution work coherently', () => {
  const store = createSeedStore();
  const blueprint: FullStackUpgradeBlueprint = {
    slug: 'powerplay_nrr_lab',
    title: 'Powerplay NRR Delta Lab',
    titleUr: 'پاور پلے نیٹ رن ریٹ لیب',
    summary: 'Computes net run rate delta from target pace.',
    summaryUr: 'مطلوبہ رفتار سے نیٹ رن ریٹ کی تبدیلی نکالتا ہے۔',
    promptRule: 'Factor NRR delta in tournament points analysis.',
    actionLabel: 'Run Backend Calc',
    actionLabelUr: 'حساب لگائیں',
    inputFields: [
      {
        key: 'targetRpo',
        label: 'Target Run Rate',
        labelUr: 'مطلوبہ رن ریٹ',
        type: 'number',
        defaultValue: 9.5,
      },
      {
        key: 'marginOvers',
        label: 'Margin Overs',
        labelUr: 'اضافی اوورز',
        type: 'number',
        defaultValue: 2,
      },
    ],
    computation: {
      mode: 'nrr_delta',
      metricLabel: 'NRR Shift',
      metricLabelUr: 'این آر آر تبدیلی',
      unit: 'NRR',
      multiplier: 1,
    },
  };

  const backendSrc = generateBackendExtensionSource(blueprint);
  const frontendSrc = generateFrontendExtensionSource(blueprint);
  const backendReg = generateBackendRegistrySource([blueprint.slug]);
  const frontendReg = generateFrontendRegistrySource([blueprint.slug]);

  assert.ok(backendSrc.includes('export function handleExtensionRequest'));
  assert.ok(frontendSrc.includes('export const PowerplayNrrLabExtension'));
  assert.ok(backendReg.includes("'./powerplay_nrr_lab'"));
  assert.ok(frontendReg.includes('PowerplayNrrLabExtension'));

  const output = executeEvolvedBackendLogic(
    blueprint.computation,
    store.matches[0],
    store.players,
    { targetRpo: 10.5, marginOvers: 2 }
  );
  assert.ok(output.primaryMetric.includes('NRR'));
  assert.ok(output.recommendationEn.length > 10);
  assert.ok(output.recommendationUr.length > 10);
});

test('nrr_delta handles phase run totals sensibly without treating 54 runs as 54 RPO', () => {
  const store = createSeedStore();
  const output = executeEvolvedBackendLogic(
    {
      mode: 'nrr_delta',
      metricLabel: 'NRR Shift',
      metricLabelUr: 'این آر آر تبدیلی',
      unit: 'NRR',
      multiplier: 1,
    },
    store.matches[0],
    store.players,
    { ppRuns: 54, parRuns: 48 }
  );
  assert.equal(output.primaryMetric, '+0.3 NRR');
  assert.ok(!output.recommendationEn.includes('54 RPO'));
});

test('target_chase_advisor computes realistic RRR from needed runs and remaining balls', () => {
  const store = createSeedStore();
  const output = executeEvolvedBackendLogic(
    {
      mode: 'target_chase_advisor',
      metricLabel: 'Win Edge',
      metricLabelUr: 'جیت کا امکان',
      unit: 'Win Edge',
      multiplier: 1,
    },
    store.matches[0],
    store.players,
    { runsNeeded: 48, ballsRemaining: 24 }
  );
  assert.ok(output.secondaryMetric.includes('Need 48 off 24 balls (RRR 12)'));
});

test('isUiEvolutionCommand distinguishes UI redesign commands from match scoring or cricket tools', () => {
  assert.equal(
    isUiEvolutionCommand('اپنے سسٹم میں کمانڈ کنسول کو جدید مگر یوزر کے لیے آسان ڈیزائن کرو'),
    true
  );
  assert.equal(
    isUiEvolutionCommand('Redesign the command console to be modern and simple'),
    true
  );
  assert.equal(
    isUiEvolutionCommand('Score 6 runs for Babar Azam'),
    false
  );
  assert.equal(
    isUiEvolutionCommand('خود کو اپ گریڈ کرو: نیا پاور پلے پریشر میٹر بناؤ'),
    false
  );
});

test('UI evolution source emitters generate valid TypeScript modules', () => {
  const cfg = {
    ...createDefaultUiConfig(),
    isCustomized: true,
    consoleStyle: 'modern_glass' as const,
    consoleEaseMode: 'easy_guided' as const,
  };
  const backendSrc = generateUiPolicyBackendSource(cfg);
  const frontendSrc = generateUiConfigFrontendSource(cfg);
  assert.ok(backendSrc.includes('export const activeUiPolicy'));
  assert.ok(frontendSrc.includes('export const evolvedUiConfig'));
  assert.ok(frontendSrc.includes('"consoleStyle": "modern_glass"'));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import type { ConnectedRepo, LinkedApp } from '../types/cricket';
import {
  buildIsolatedMultiAppContext,
  detectAppVaultQuery,
  ensureLinkedAppIsolation,
  extractApiFeedAppFunctions,
  extractRepoWorkingRelations,
  formatIsolatedAppVaultReply,
} from './appMemoryVault';

const appOne: LinkedApp = {
  id: 'linked_app_1',
  name: 'CricScorerAlpha',
  connectionType: 'url',
  sourceUrl: 'https://alpha.example.com',
  category: 'Live Scorer',
  status: 'linked',
  isolatedNamespace: 'app_cricscoreralpha_app1',
  understoodSummaryEn: 'Handles ball-by-ball scoring and DLS targets.',
  understoodSummaryUr: 'بال بائی بال اسکورنگ اور ڈی ایل ایس ہدف سنبھالتی ہے۔',
  detectedFeatures: ['Ball scorer', 'DLS engine'],
  appFunctions: [
    {
      id: 'fn_alpha_1',
      name: 'computeDlsPar',
      category: 'scoring',
      purposeEn: 'Computes rain-revised par score',
      purposeUr: 'بارش کے مطابق نیا ہدف نکالتا ہے',
    },
  ],
  workingRelations: [
    {
      source: 'BallInput',
      relation: 'updates',
      target: 'computeDlsPar',
      descriptionEn: 'BallInput triggers computeDlsPar on overs change',
      descriptionUr: 'اوور تبدیل ہونے پر بال ان پٹ ڈی ایل ایس کو اپڈیٹ کرتا ہے',
    },
  ],
  gapsVsUs: ['No voice commentary'],
  lastSyncedAt: '2026-12-02T05:00:00.000Z',
};

const appTwo: LinkedApp = {
  id: 'linked_app_2',
  name: 'BroadcastBetaTV',
  connectionType: 'api_feed',
  sourceUrl: 'https://beta.example.com/feed.json',
  category: 'TV Overlay',
  status: 'linked',
  isolatedNamespace: 'app_broadcastbetatv_app2',
  understoodSummaryEn: 'Renders lower-third graphics and sponsor tickers.',
  understoodSummaryUr: 'ٹی وی لوئر تھرڈ گرافکس اور ٹکر دکھاتی ہے۔',
  detectedFeatures: ['Ticker stream', 'Sponsor switcher'],
  appFunctions: [
    {
      id: 'fn_beta_1',
      name: 'renderLowerThird',
      category: 'broadcast',
      purposeEn: 'Renders live broadcast graphic bug',
      purposeUr: 'براہ راست ٹی وی گرافک دکھاتا ہے',
    },
  ],
  workingRelations: [
    {
      source: 'SponsorQueue',
      relation: 'feeds',
      target: 'renderLowerThird',
      descriptionEn: 'SponsorQueue feeds rotation cards into renderLowerThird',
      descriptionUr: 'اسپانسر قطار گرافکس کو فیڈ دیتی ہے',
    },
  ],
  gapsVsUs: ['No Urdu narration'],
  lastSyncedAt: '2026-12-02T05:05:00.000Z',
};

test('buildIsolatedMultiAppContext keeps multiple linked apps in strictly separated partitions and filters when one app is named', () => {
  const allCtx = buildIsolatedMultiAppContext(
    'Compare architecture of our tools',
    [appOne, appTwo],
    []
  );
  assert.equal(allCtx.matchedAppsCount, 2);
  assert.match(allCtx.contextBlock, /ISOLATED APP PARTITION #1.*CricScorerAlpha/s);
  assert.match(allCtx.contextBlock, /ISOLATED APP PARTITION #2.*BroadcastBetaTV/s);
  assert.match(allCtx.contextBlock, /computeDlsPar/);
  assert.match(allCtx.contextBlock, /renderLowerThird/);

  const singleCtx = buildIsolatedMultiAppContext(
    'Explain how BroadcastBetaTV works',
    [appOne, appTwo],
    []
  );
  assert.equal(singleCtx.matchedAppsCount, 1);
  assert.match(singleCtx.contextBlock, /BroadcastBetaTV/);
  assert.doesNotMatch(singleCtx.contextBlock, /computeDlsPar/);
});

test('extractRepoWorkingRelations parses imports and intra-file function call chains accurately', () => {
  const files = [
    {
      path: 'src/engine.ts',
      content: `import { calcStrikeRate } from './math';
export function processBall(runs: number, balls: number) {
  return calcStrikeRate(runs, balls);
}`,
    },
    {
      path: 'src/math.ts',
      content: `export function calcStrikeRate(runs: number, balls: number) {
  return balls > 0 ? (runs / balls) * 100 : 0;
}`,
    },
  ];
  const repo: ConnectedRepo = {
    id: 'repo_test_1',
    name: 'TestCricketRepo',
    sourceType: 'uploaded_files',
    branch: 'main',
    filesCount: 2,
    filePaths: ['src/engine.ts', 'src/math.ts'],
    functions: [
      {
        id: 'f1',
        name: 'processBall',
        kind: 'function',
        filePath: 'src/engine.ts',
        line: 2,
        params: 'runs: number, balls: number',
        exported: true,
        preview: 'export function processBall',
      },
      {
        id: 'f2',
        name: 'calcStrikeRate',
        kind: 'function',
        filePath: 'src/math.ts',
        line: 1,
        params: 'runs: number, balls: number',
        exported: true,
        preview: 'export function calcStrikeRate',
      },
    ],
    updates: [],
    lastSyncedAt: '2026-12-02T05:00:00.000Z',
  };

  const rels = extractRepoWorkingRelations(files, repo.functions);
  assert.ok(rels.some((r) => r.source === 'src/engine.ts' && r.relation === 'imports' && r.target === './math'));
  assert.ok(rels.some((r) => r.source === 'processBall()' && r.relation === 'calls' && r.target === 'calcStrikeRate()'));
});

test('extractApiFeedAppFunctions and detectAppVaultQuery isolate single-app inspection in Urdu and English', () => {
  const apiInfo = extractApiFeedAppFunctions(
    'LiveFeed',
    { matchScore: { runs: 120 }, players: ['Babar'] },
    'https://api.example.com/score.json'
  );
  assert.equal(apiInfo.appFunctions.length, 2);
  assert.equal(apiInfo.workingRelations.length, 2);

  const normalized = ensureLinkedAppIsolation({
    ...appOne,
    isolatedNamespace: undefined,
    appFunctions: undefined,
  });
  assert.ok(normalized.isolatedNamespace?.startsWith('app_cricscoreralpha'));
  assert.equal(normalized.appFunctions?.length, 2);

  const query = detectAppVaultQuery(
    'CricScorerAlpha کے فنکشنز اور ورکنگ ریلیشن بتاؤ',
    [appOne, appTwo],
    []
  );
  assert.equal(query.type, 'inspect_app');
  const replyUr = formatIsolatedAppVaultReply(query, [appOne, appTwo], [], 'ur');
  assert.match(replyUr, /CricScorerAlpha/);
  assert.match(replyUr, /computeDlsPar/);
  assert.doesNotMatch(replyUr, /BroadcastBetaTV/);
});

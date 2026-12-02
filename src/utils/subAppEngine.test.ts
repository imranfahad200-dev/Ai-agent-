import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applySyncedFeedToSubApp,
  buildSubAppFromConnectedRepo,
  buildSubAppFromLinkedApp,
  detectSubAppCommandIntent,
  evaluateSafeFormula,
  executeSubAppMutation,
} from './subAppEngine';
import type { ConnectedRepo, LinkedApp } from '../types/cricket';

test('evaluateSafeFormula evaluates arithmetic and math helpers safely without eval', () => {
  assert.equal(evaluateSafeFormula('(runs * 100) / max(1, balls)', { runs: 45, balls: 30 }), 150);
  assert.equal(evaluateSafeFormula('min(10, 4) + round(2.6) * 2', {}), 10);
  assert.equal(evaluateSafeFormula('a / 0', { a: 10 }), 0);
  assert.equal(evaluateSafeFormula('abs(-12.5) - 2.5', {}), 10);
});

test('buildSubAppFromLinkedApp and executeSubAppMutation support isolated multi-screen CRUD, formulas, and reset', () => {
  const sampleApp: LinkedApp = {
    id: 'app_1',
    name: 'ScorePulse',
    connectionType: 'api_feed',
    sourceUrl: 'https://api.example.com/live.json',
    category: 'Live Score API',
    status: 'linked',
    isolatedNamespace: 'app_scorepulse_1',
    understoodSummaryEn: 'Live score feed.',
    understoodSummaryUr: 'لائیو اسکور فیڈ۔',
    detectedFeatures: ['Ball feed', 'Player strike rates'],
    appFunctions: [
      {
        id: 'fn_1',
        name: 'read_runs',
        category: 'api_data',
        purposeEn: 'Reads runs',
        purposeUr: 'رنز پڑھتا ہے',
      },
    ],
    workingRelations: [],
    gapsVsUs: [],
    lastSyncedAt: '2026-12-01T00:00:00Z',
  };

  const subApp = buildSubAppFromLinkedApp(sampleApp);
  assert.equal(subApp.screens.length, 3);
  assert.equal(subApp.sourceId, 'app_1');
  assert.ok(subApp.actions.some((a) => a.kind === 'sync_source_api'));

  const added = executeSubAppMutation(subApp, {
    type: 'add_record',
    collectionKey: subApp.collections[0].key,
    values: {
      item: 'Over 15 Boundary',
      category: 'live',
      metric_value: 18,
      verified: true,
    },
  });
  assert.equal(added.nextSubApp.collections[0].rows.length, 2);

  const calc = executeSubAppMutation(added.nextSubApp, {
    type: 'run_action',
    actionId: 'compute_efficiency',
    inputs: { primary: 60, secondary: 40 },
  });
  const calcAct = calc.nextSubApp.actions.find((a) => a.id === 'compute_efficiency');
  assert.equal(calcAct?.lastOutput, '150 score');

  const reset = executeSubAppMutation(calc.nextSubApp, { type: 'reset_state' });
  assert.equal(reset.nextSubApp.collections[0].rows.length, 1);

  const synced = applySyncedFeedToSubApp(subApp, { score: 185, wickets: 4 });
  assert.equal(synced.collections[0].rows.length, 2);
});

test('buildSubAppFromConnectedRepo and detectSubAppCommandIntent isolate source repo and parse Urdu/English clone prompts', () => {
  const repo: ConnectedRepo = {
    id: 'repo_alpha',
    name: 'AlphaScorer',
    sourceType: 'uploaded_files',
    branch: 'main',
    filesCount: 1,
    filePaths: ['src/scorer.ts'],
    functions: [
      {
        id: 'f1',
        name: 'calcStrikeRate',
        kind: 'function',
        filePath: 'src/scorer.ts',
        line: 2,
        params: 'runs, balls',
        exported: true,
        preview: 'export function calcStrikeRate(runs, balls)',
      },
    ],
    updates: [],
    lastSyncedAt: '2026-12-01T00:00:00Z',
  };

  const repoSubApp = buildSubAppFromConnectedRepo(repo);
  assert.equal(repoSubApp.sourceKind, 'connected_repo');
  assert.equal(repoSubApp.collections[0].rows[0].values.item, 'calcStrikeRate(runs, balls)');

  const intentUr = detectSubAppCommandIntent(
    'AlphaScorer کا مکمل سٹرکچر کاپی کرکے اپنے اندر ایک ایپ کی شکل میں بنا کر چلا دو',
    [],
    [repo],
    [repoSubApp]
  );
  assert.equal(intentUr.type, 'clone_connected_repo');

  const intentList = detectSubAppCommandIntent(
    'کلون شدہ سب ایپس دکھاؤ',
    [],
    [repo],
    [repoSubApp]
  );
  assert.equal(intentList.type, 'list_subapps');
});

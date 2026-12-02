import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeedStore } from '../data/seedData';
import type { ConnectedRepo, LinkedApp } from '../types/cricket';
import {
  clearPersistedConnections,
  loadPersistedConnections,
  markAppUnlinkedInStorage,
  markRepoDisconnectedInStorage,
  mergeConnectionsOnHydrate,
  saveUploadedRepoSnapshot,
  syncPersistedFromStore,
  type StorageLike,
} from './connectionPersistence';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

const sampleApp: LinkedApp = {
  id: 'linked_101',
  name: 'Cricbuzz Live',
  connectionType: 'url',
  sourceUrl: 'https://www.cricbuzz.com/',
  category: 'Live Cricket Scorer',
  status: 'linked',
  understoodSummaryEn: 'Live cricket scorecard and commentary app.',
  understoodSummaryUr: 'لائیو کرکٹ اسکور اور کمنٹری ایپ۔',
  detectedFeatures: ['Live commentary', 'Ball-by-ball'],
  gapsVsUs: ['No Urdu AI voice'],
  lastSyncedAt: '2026-12-02T05:00:00.000Z',
};

const sampleRepo: ConnectedRepo = {
  id: 'repo_101_cricket',
  name: 'octocat/cricket-app',
  sourceType: 'github',
  repoUrl: 'https://github.com/octocat/cricket-app',
  owner: 'octocat',
  repoName: 'cricket-app',
  branch: 'main',
  filesCount: 2,
  filePaths: ['src/scorer.ts'],
  functions: [
    {
      id: 'fn_1',
      name: 'scoreRun',
      kind: 'function',
      filePath: 'src/scorer.ts',
      line: 1,
      params: 'runs: number',
      exported: true,
      preview: 'export function scoreRun(runs: number)',
    },
  ],
  updates: [],
  lastSyncedAt: '2026-12-02T05:00:00.000Z',
};

test('syncPersistedFromStore persists linkedApps and connectedRepos and restores them when fresh server seed loads', () => {
  const storage = createMemoryStorage();
  const warmStore = createSeedStore();
  warmStore.linkedApps = [sampleApp];
  warmStore.connectedRepos = [sampleRepo];

  syncPersistedFromStore(warmStore, storage);

  // Simulate server container restart / reopen returning empty linkedApps & connectedRepos
  const coldServerStore = createSeedStore();
  assert.equal(coldServerStore.linkedApps.length, 0);
  assert.equal(coldServerStore.connectedRepos.length, 0);

  const hydrated = mergeConnectionsOnHydrate(coldServerStore, storage);
  assert.equal(hydrated.needsServerRestore, true);
  assert.equal(hydrated.appsToRestore.length, 1);
  assert.equal(hydrated.reposToRestore.length, 1);
  assert.equal(hydrated.mergedStore.linkedApps[0].id, 'linked_101');
  assert.equal(hydrated.mergedStore.connectedRepos[0].id, 'repo_101_cricket');
});

test('explicit unlink and disconnect permanently remove entries and prevent zombie restore', () => {
  const storage = createMemoryStorage();
  const store = createSeedStore();
  store.linkedApps = [sampleApp];
  store.connectedRepos = [sampleRepo];

  syncPersistedFromStore(store, storage);
  markAppUnlinkedInStorage(sampleApp.id, storage);
  markRepoDisconnectedInStorage(sampleRepo.id, storage);

  const freshServer = createSeedStore();
  const hydrated = mergeConnectionsOnHydrate(freshServer, storage);
  assert.equal(hydrated.needsServerRestore, false);
  assert.equal(hydrated.mergedStore.linkedApps.length, 0);
  assert.equal(hydrated.mergedStore.connectedRepos.length, 0);
});

test('mergeConnectionsOnHydrate preserves uploaded repo file snapshots and avoids duplicating server entries', () => {
  const storage = createMemoryStorage();
  const uploadedRepo: ConnectedRepo = {
    id: 'repo_local_1',
    name: 'LocalScorer',
    sourceType: 'uploaded_files',
    branch: 'main',
    filesCount: 1,
    filePaths: ['src/calc.ts'],
    functions: [],
    updates: [],
    lastSyncedAt: '2026-12-02T05:00:00.000Z',
  };

  const warm = createSeedStore();
  warm.connectedRepos = [uploadedRepo];
  syncPersistedFromStore(warm, storage);
  saveUploadedRepoSnapshot(
    uploadedRepo.id,
    [{ path: 'src/calc.ts', content: 'export const addRuns = (a: number, b: number) => a + b;' }],
    storage
  );

  // When server already has the repo, no restore is triggered
  const warmHydrate = mergeConnectionsOnHydrate(warm, storage);
  assert.equal(warmHydrate.needsServerRestore, false);
  assert.equal(warmHydrate.mergedStore.connectedRepos.length, 1);

  // When server loses state, uploadedRepo + its source file snapshot are queued for restore
  const cold = createSeedStore();
  const coldHydrate = mergeConnectionsOnHydrate(cold, storage);
  assert.equal(coldHydrate.needsServerRestore, true);
  assert.equal(coldHydrate.reposToRestore.length, 1);
  assert.equal(
    coldHydrate.uploadedRepoFiles[uploadedRepo.id]?.[0]?.path,
    'src/calc.ts'
  );

  clearPersistedConnections(storage);
  assert.equal(loadPersistedConnections(storage).connectedRepos.length, 0);
});

test('syncPersistedFromStore preserves clonedSubApps and supports explicit deletion', () => {
  const storage = createMemoryStorage();
  const warm = createSeedStore();
  warm.clonedSubApps = [
    {
      id: 'subapp_1',
      name: 'ScorePulse Clone',
      nameUr: 'ScorePulse ایپ',
      taglineEn: 'Cloned scorer',
      taglineUr: 'کلون ایپ',
      sourceKind: 'linked_app',
      sourceId: 'linked_101',
      isolatedNamespace: 'app_scorepulse_1',
      accentColor: 'emerald',
      screens: [],
      metrics: [{ key: 'runs', labelEn: 'Runs', labelUr: 'رنز', value: 12 }],
      collections: [],
      actions: [],
      workingWorkflowSummaryEn: 'Workflow',
      workingWorkflowSummaryUr: 'ورک فلو',
      initialSnapshotJson: '{}',
      createdAt: '2026-12-02T05:00:00.000Z',
      lastRunAt: '2026-12-02T05:00:00.000Z',
    },
  ];
  syncPersistedFromStore(warm, storage);

  const cold = createSeedStore();
  const hydrated = mergeConnectionsOnHydrate(cold, storage);
  assert.equal(hydrated.needsServerRestore, true);
  assert.equal(hydrated.subAppsToRestore.length, 1);
  assert.equal(hydrated.mergedStore.clonedSubApps?.[0]?.id, 'subapp_1');
});

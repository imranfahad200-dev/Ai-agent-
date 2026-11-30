import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeedStore } from '../data/seedData';
import { autoHealStore, scanStoreIntegrity } from './selfHealEngine';

test('scanStoreIntegrity detects corrupted store state cleanly', () => {
  const store = createSeedStore();
  store.activeMatchId = 'missing_match_id';
  const inn = store.matches[0].innings[0];
  inn.nonStrikerId = inn.strikerId;
  inn.wickets = 14;
  store.broadcastConfig.tickerText = '';

  const findings = scanStoreIntegrity(store);
  const codes = findings.map((f) => f.code);
  assert.ok(codes.includes('ORPHAN_ACTIVE_MATCH'));
  assert.ok(codes.includes('STRIKER_NONSTRIKER_COLLISION'));
  assert.ok(codes.includes('INVALID_MATCH_LIMITS'));
  assert.ok(codes.includes('BROADCAST_DESYNC'));
});

test('autoHealStore repairs all integrity errors and yields 100 health score', () => {
  const store = createSeedStore();
  store.activeMatchId = 'broken_id';
  const inn = store.matches[0].innings[0];
  inn.nonStrikerId = inn.strikerId;
  inn.wickets = 15;
  store.broadcastConfig.tickerText = '';

  const { healedStore, incidentsAdded } = autoHealStore(store, 'state_integrity');
  assert.ok(incidentsAdded.length >= 3);
  assert.equal(healedStore.activeMatchId, healedStore.matches[0].id);
  assert.notEqual(
    healedStore.matches[0].innings[0].strikerId,
    healedStore.matches[0].innings[0].nonStrikerId
  );
  assert.equal(healedStore.matches[0].innings[0].wickets, 10);
  assert.ok(healedStore.broadcastConfig.tickerText.length > 0);
  assert.equal(healedStore.agentState.debugState?.healthScore, 100);

  const remaining = scanStoreIntegrity(healedStore);
  assert.equal(remaining.length, 0);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFocusedPromptContext,
  createDefaultMemoryState,
  detectMemoryIntent,
  formatMemoryStatusReply,
  normalizeMemoryState,
  recordMemoryTurn,
  setOrSwitchGoal,
  updateGoalStatus,
  upsertPinnedFact,
} from './memoryEngine';

test('setOrSwitchGoal locks one active goal and parks previous active goal without mixing', () => {
  let mem = createDefaultMemoryState();
  const first = setOrSwitchGoal(mem, 'Polish TV Broadcast Overlay', 'Emerald lower-third');
  mem = first.nextMemory;
  assert.equal(mem.goals.length, 1);
  assert.equal(mem.goals[0].status, 'active');

  const second = setOrSwitchGoal(mem, 'PSL Scoring Accuracy');
  mem = second.nextMemory;
  assert.equal(mem.goals.length, 2);
  const active = mem.goals.filter((g) => g.status === 'active');
  const parked = mem.goals.filter((g) => g.status === 'parked');
  assert.equal(active.length, 1);
  assert.equal(active[0].title, 'PSL Scoring Accuracy');
  assert.equal(parked.length, 1);
  assert.equal(parked[0].title, 'Polish TV Broadcast Overlay');
});

test('recordMemoryTurn compacts overflow turns into rollingSummary so older context is not forgotten', () => {
  let mem = createDefaultMemoryState();
  mem.contextWindowLimit = 10;

  for (let i = 1; i <= 34; i += 1) {
    mem = recordMemoryTurn(mem, {
      id: `t_${i}`,
      command: `Command number ${i}`,
      reply: `Reply number ${i}`,
      language: 'en',
      actions: [`Action_${i}`],
    });
  }

  assert.equal(mem.episodicTurns.length, 30);
  assert.equal(mem.episodicTurns[0].id, 't_5');
  assert.equal(mem.episodicTurns[29].id, 't_34');
  assert.match(mem.rollingSummary, /Command number 1/);
  assert.match(mem.rollingSummary, /Command number 4/);
  assert.ok(mem.lastCompactedAt);
});

test('buildFocusedPromptContext isolates primary goal from parked goals and creates multi-turn history', () => {
  let mem = createDefaultMemoryState();
  mem = setOrSwitchGoal(mem, 'Broadcast Ticker Upgrade').nextMemory;
  mem = setOrSwitchGoal(mem, 'Player Stats Audit', undefined, 'park').nextMemory;
  mem = upsertPinnedFact(mem, 'Always answer in concise Urdu.', 'preference').nextMemory;
  mem = recordMemoryTurn(mem, {
    command: 'ٹکر کو سبز رنگ دو',
    reply: 'ٹکر سبز کر دیا گیا۔',
    language: 'ur',
    actions: ['Updated broadcast theme'],
  });

  const ctx = buildFocusedPromptContext(mem);
  assert.match(ctx.memorySystemBlock, /PRIMARY LOCKED GOAL: "Broadcast Ticker Upgrade"/);
  assert.match(ctx.memorySystemBlock, /FOCUS DISCIPLINE \(STRICT\)/);
  assert.match(ctx.memorySystemBlock, /SEPARATE PARKED GOALS[\s\S]*Player Stats Audit/);
  assert.match(ctx.memorySystemBlock, /Always answer in concise Urdu\./);
  assert.equal(ctx.conversationHistory.length, 2);
  assert.equal(ctx.conversationHistory[0].role, 'user');
  assert.match(ctx.conversationHistory[0].parts[0].text, /Broadcast Ticker Upgrade/);
  assert.equal(ctx.conversationHistory[1].role, 'model');
});

test('detectMemoryIntent parses Urdu & English memory and goal commands', () => {
  assert.deepEqual(detectMemoryIntent('یاد رکھو کہ بابر ہمارا کپتان ہے'), {
    type: 'remember_fact',
    content: 'بابر ہمارا کپتان ہے',
  });
  assert.deepEqual(detectMemoryIntent('Remember that replies must stay brief'), {
    type: 'remember_fact',
    content: 'replies must stay brief',
  });
  assert.deepEqual(detectMemoryIntent('میرا مقصد: لائیو براڈکاسٹ بہتر بنانا'), {
    type: 'set_goal',
    title: 'لائیو براڈکاسٹ بہتر بنانا',
  });
  assert.deepEqual(detectMemoryIntent('Set goal: Fix NRR analytics'), {
    type: 'set_goal',
    title: 'Fix NRR analytics',
  });
  assert.deepEqual(detectMemoryIntent('تمہیں کیا یاد ہے اور موجودہ فوکس کیا ہے؟'), {
    type: 'inspect_memory',
  });
  assert.deepEqual(detectMemoryIntent('Score 4 runs'), { type: 'none' });
});

test('normalizeMemoryState backfills logs and updateGoalStatus completes goals cleanly', () => {
  const mem = normalizeMemoryState(undefined, [
    {
      id: 'l1',
      command: 'Score 6',
      language: 'en',
      reply: 'Scored 6.',
      executedActions: ['Scored 6'],
      timestamp: '2026-11-30T00:00:00Z',
      status: 'success',
    },
  ]);
  assert.equal(mem.episodicTurns.length, 1);
  assert.equal(mem.episodicTurns[0].command, 'Score 6');

  const withGoal = setOrSwitchGoal(mem, 'Goal A').nextMemory;
  const completed = updateGoalStatus(withGoal, withGoal.goals[0].id, 'complete');
  assert.equal(completed.goals[0].status, 'completed');
  const statusMsg = formatMemoryStatusReply(completed, 'ur');
  assert.match(statusMsg, /1\/16/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractPartialJsonReply,
  formatElapsedTime,
  getHeadlineTraceStep,
  parseSseChunks,
  upsertTraceStep,
} from './streamTraceHelpers';
import type { AgentTraceStep } from '../types/cricket';

test('formatElapsedTime formats sub-second ms and seconds cleanly', () => {
  assert.equal(formatElapsedTime(45), '45ms');
  assert.equal(formatElapsedTime(999), '999ms');
  assert.equal(formatElapsedTime(1240), '1.2s');
});

test('upsertTraceStep updates matching phases and preserves order', () => {
  const s1: AgentTraceStep = {
    id: 'step_mem',
    phase: 'memory_context',
    status: 'active',
    labelEn: 'Reading memory',
    labelUr: 'میموری پڑھی جا رہی ہے',
    elapsedMs: 5,
  };
  const s2: AgentTraceStep = {
    id: 'step_mem',
    phase: 'memory_context',
    status: 'done',
    labelEn: 'Memory loaded',
    labelUr: 'میموری لوڈ ہوگئی',
    detailEn: '10 turns',
    elapsedMs: 12,
  };
  const list = upsertTraceStep(upsertTraceStep([], s1), s2);
  assert.equal(list.length, 1);
  assert.equal(list[0].status, 'done');
  assert.equal(list[0].detailEn, '10 turns');
});

test('getHeadlineTraceStep prioritizes active step in requested language', () => {
  const steps: AgentTraceStep[] = [
    {
      id: '1',
      phase: 'memory_context',
      status: 'done',
      labelEn: 'Memory ready',
      labelUr: 'میموری تیار',
      elapsedMs: 10,
    },
    {
      id: '2',
      phase: 'match_telemetry',
      status: 'active',
      labelEn: 'Reading match stats',
      labelUr: 'میچ اسٹیٹس پڑھے جا رہے ہیں',
      detailUr: '129/1 (14.0 اوورز)',
      elapsedMs: 25,
    },
  ];
  assert.equal(
    getHeadlineTraceStep(steps, 'ur'),
    'میچ اسٹیٹس پڑھے جا رہے ہیں: 129/1 (14.0 اوورز)'
  );
  assert.equal(getHeadlineTraceStep(steps, 'en'), 'Reading match stats');
});

test('extractPartialJsonReply incrementally extracts reply text including Unicode and escapes', () => {
  const partial1 = '{"reply":"Lahore Falcons scored \\"129/1\\" in ';
  assert.equal(
    extractPartialJsonReply(partial1),
    'Lahore Falcons scored "129/1" in '
  );

  const partialUrdu = '{"actions":[],"reply":"لاہور نے 129 رنز بنائے';
  assert.equal(
    extractPartialJsonReply(partialUrdu),
    'لاہور نے 129 رنز بنائے'
  );

  const complete = '{"reply":"Done\\nNext","actions":[]}';
  assert.equal(extractPartialJsonReply(complete), 'Done\nNext');
});

test('parseSseChunks splits complete frames and preserves incomplete remainder', () => {
  const raw =
    'event: step\ndata: {"phase":"memory_context"}\n\nevent: preview\ndata: {"reply":"Hi';
  const parsed = parseSseChunks(raw);
  assert.equal(parsed.events.length, 1);
  assert.equal(parsed.events[0].event, 'step');
  assert.deepEqual(parsed.events[0].data, { phase: 'memory_context' });
  assert.equal(parsed.rest, 'event: preview\ndata: {"reply":"Hi');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeedStore } from '../data/seedData';
import { createDefaultSkills, executeAgentSkill } from './skillsEngine';

test('createDefaultSkills initializes 4 core skills cleanly', () => {
  const skills = createDefaultSkills();
  assert.equal(skills.length, 4);
  assert.ok(skills.every((s) => s.enabled && s.systemPromptRule.length > 10));
});

test('executeAgentSkill runs core and custom self-developed skills against live match state', () => {
  const store = createSeedStore();
  const match = store.matches[0];
  const skills = createDefaultSkills();

  const winOut = executeAgentSkill(skills[0], match, store.players);
  assert.ok(winOut.outputEn.includes('%'));
  assert.ok(winOut.outputUr.includes('%'));

  const customOut = executeAgentSkill(
    {
      ...skills[0],
      id: 'skill_custom_1',
      name: 'Fielding Ring Optimizer',
      nameUr: 'فیلڈنگ رنگ آپٹیمائزر',
      formulaType: 'custom_calculator',
      autoDeveloped: true,
    },
    match,
    store.players
  );
  assert.ok(customOut.outputEn.includes('Fielding Ring Optimizer'));
  assert.ok(customOut.outputUr.includes('فیلڈنگ رنگ آپٹیمائزر'));
});

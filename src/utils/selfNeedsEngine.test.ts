import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeedStore } from '../data/seedData';
import {
  analyzeAgentSelfNeeds,
  detectBrowserResearchIntent,
  extractSafeWebSourcesFromChunks,
  formatSelfNeedsSummary,
  isSelfNeedsQuery,
  parseGroundedResearchText,
} from './selfNeedsEngine';

test('analyzeAgentSelfNeeds identifies pending tools/skills and updates readiness when linked', () => {
  const store = createSeedStore();
  const initial = analyzeAgentSelfNeeds(store);

  assert.ok(initial.needs.length >= 6);
  const predictorNeed = initial.needs.find(
    (n) => n.id === 'need_projected_score_tool'
  );
  assert.equal(predictorNeed?.status, 'needed');
  assert.ok(initial.readinessScore >= 20 && initial.readinessScore < 100);

  // Install predictor upgrade + add a linked app + record a web research log
  const predictorUpgrade = store.agentState.upgrades.find(
    (u) => u.id === 'upg_run_predictor'
  );
  if (predictorUpgrade) {
    predictorUpgrade.installed = true;
    predictorUpgrade.enabled = true;
  }
  store.linkedApps.push({
    id: 'app_1',
    name: 'Cricbuzz',
    connectionType: 'url',
    sourceUrl: 'https://www.cricbuzz.com/',
    category: 'Cricket Scoreboard',
    status: 'linked',
    understoodSummaryEn: 'Live scoreboard',
    understoodSummaryUr: 'لائیو اسکور بورڈ',
    detectedFeatures: ['Live commentary'],
    gapsVsUs: [],
    lastSyncedAt: new Date().toISOString(),
  });
  initial.researchLogs.push({
    id: 'res_1',
    query: 'cricket win probability',
    summaryEn: 'Found win probability model insights.',
    summaryUr: 'ون پراببلٹی ماڈل کی معلومات ملی۔',
    keyFindings: ['Use wickets in hand and required run rate'],
    recommendedSkillsOrTools: ['Win Probability Enhancer'],
    sources: [{ title: 'Example', url: 'https://example.com/cricket' }],
    researchedAt: new Date().toISOString(),
  });

  const updated = analyzeAgentSelfNeeds(store, initial);
  assert.equal(
    updated.needs.find((n) => n.id === 'need_projected_score_tool')?.status,
    'linked'
  );
  assert.equal(
    updated.needs.find((n) => n.id === 'need_live_data_feed')?.status,
    'linked'
  );
  assert.equal(
    updated.needs.find((n) => n.id === 'need_web_tactics_research')?.status,
    'linked'
  );
  assert.ok(updated.readinessScore > initial.readinessScore);
});

test('extractSafeWebSourcesFromChunks accepts valid public URLs and blocks unsafe schemes or duplicates', () => {
  const sources = extractSafeWebSourcesFromChunks([
    { web: { uri: 'https://www.espncricinfo.com/story', title: 'ESPNcricinfo' } },
    { web: { uri: 'https://www.espncricinfo.com/story', title: 'Duplicate' } },
    { web: { uri: 'javascript:alert(1)', title: 'Bad JS' } },
    { web: { uri: 'data:text/html,<h1>x</h1>', title: 'Bad Data' } },
    { web: { uri: 'https://www.icc-cricket.com/rules', title: 'ICC Rules' } },
  ]);

  assert.equal(sources.length, 2);
  assert.equal(sources[0].url, 'https://www.espncricinfo.com/story');
  assert.equal(sources[1].title, 'ICC Rules');
});

test('isSelfNeedsQuery and detectBrowserResearchIntent match Urdu & English commands', () => {
  assert.equal(
    isSelfNeedsQuery('ایجنٹ کو مزید کیا کیا درکار ہے تاکہ وہ بہتر کام کر سکے؟'),
    true
  );
  assert.equal(isSelfNeedsQuery('What else do you need to improve?'), true);
  assert.equal(isSelfNeedsQuery('Score a 6'), false);

  const browse = detectBrowserResearchIntent(
    'براؤزر سے سرچ کرو https://www.icc-cricket.com کے نئے قوانین'
  );
  assert.equal(browse.type, 'browse_web');
  if (browse.type === 'browse_web') {
    assert.equal(browse.targetUrl, 'https://www.icc-cricket.com');
  }

  const autoLink = detectBrowserResearchIntent(
    'ضروری سکلز اور ٹولز کے ساتھ خود کو لنک کرلو'
  );
  assert.equal(autoLink.type, 'auto_link_needs');
});

test('formatSelfNeedsSummary and parseGroundedResearchText produce clean bilingual structures', () => {
  const store = createSeedStore();
  const state = analyzeAgentSelfNeeds(store);
  const urSummary = formatSelfNeedsSummary(state, 'ur');
  const enSummary = formatSelfNeedsSummary(state, 'en');

  assert.match(urSummary, /تیاری/);
  assert.match(enSummary, /Agent readiness is/);

  const parsed = parseGroundedResearchText(
    `EN_SUMMARY: Found T20 death-over economy benchmarks.
UR_SUMMARY: ڈیتھ اوورز کے بہترین اکانومی میٹرکس مل گئے ہیں۔
FINDINGS:
- Track yorker execution rate in overs 16-20
- Measure boundary percentage under pressure
TOOLS:
- Death-Over Economy Tracker
- Yorker Precision Skill`,
    'T20 death overs'
  );
  assert.match(parsed.summaryEn, /death-over/i);
  assert.match(parsed.summaryUr, /ڈیتھ اوورز/);
  assert.equal(parsed.keyFindings.length, 2);
  assert.equal(parsed.recommendedSkillsOrTools[0], 'Death-Over Economy Tracker');
});

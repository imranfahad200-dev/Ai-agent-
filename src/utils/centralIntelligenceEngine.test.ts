import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildEngineeredAppArtifactFallback,
  buildSpawnedAgentRecord,
  classifyCommandIntentAndTarget,
  createDefaultCentralCoreConfig,
  formatGeneratedCodeSnippet,
  inferChildAgentSpecialty,
  normalizeCentralCoreConfig,
} from './centralIntelligenceEngine';

test('classifyCommandIntentAndTarget detects Urdu & English child agent creation commands', () => {
  const ctx = {
    spawnedAgents: [],
    linkedAppsCount: 0,
    connectedReposCount: 0,
    personaMode: 'universal_architect' as const,
  };

  const urCreate = classifyCommandIntentAndTarget(
    'اپنے جیسا ایک نیا سکیورٹی آڈیٹر ایجنٹ بناؤ',
    ctx
  );
  assert.equal(urCreate.intentType, 'create_child_agent');

  const enCreate = classifyCommandIntentAndTarget(
    'Create a new autonomous QA engineer agent like yourself',
    ctx
  );
  assert.equal(enCreate.intentType, 'create_child_agent');
});

test('classifyCommandIntentAndTarget delegates to named active child agent when addressed', () => {
  const child = buildSpawnedAgentRecord({
    name: 'Sentinel QA',
    nameUr: 'سینٹینل آڈیٹر',
    role: 'Security Reviewer',
    specialty: 'qa_security',
    parentAgentVersion: '1.7.0',
  });

  const result = classifyCommandIntentAndTarget(
    'Ask Sentinel QA to review auth token validation',
    {
      spawnedAgents: [child],
      linkedAppsCount: 0,
      connectedReposCount: 0,
      personaMode: 'universal_architect',
    }
  );
  assert.equal(result.intentType, 'delegate_child_agent');
  assert.equal(result.targetEntity, 'Sentinel QA');
  assert.equal(result.needsLiveWorldSearch, true);
});

test('classifyCommandIntentAndTarget routes software engineering app prompts separately from live cricket scoring', () => {
  const ctx = {
    spawnedAgents: [],
    linkedAppsCount: 0,
    connectedReposCount: 0,
    personaMode: 'universal_architect' as const,
  };

  const engEn = classifyCommandIntentAndTarget(
    'Build a Smart Expense & Budget Splitter web app with categories',
    ctx
  );
  assert.equal(engEn.intentType, 'software_engineer_app');

  const engUr = classifyCommandIntentAndTarget(
    'ایک مکمل انوینٹری اور سیلز ٹریکر ویب ایپ بناؤ',
    ctx
  );
  assert.equal(engUr.intentType, 'software_engineer_app');

  const cricket = classifyCommandIntentAndTarget(
    'Score a 6 and update live broadcast ticker',
    ctx
  );
  assert.equal(cricket.intentType, 'cricket_ops');
});

test('classifyCommandIntentAndTarget routes general world knowledge in Urdu & English with live search', () => {
  const ctx = {
    spawnedAgents: [],
    linkedAppsCount: 0,
    connectedReposCount: 0,
    personaMode: 'universal_architect' as const,
  };

  const urWorld = classifyCommandIntentAndTarget(
    'کوانٹم کمپیوٹنگ کیا ہے اور یہ جدید AI کو کیسے بدل رہی ہے؟',
    ctx
  );
  assert.equal(urWorld.intentType, 'world_knowledge');
  assert.equal(urWorld.needsLiveWorldSearch, true);

  const enWorld = classifyCommandIntentAndTarget(
    'Explain how HTTP/3 QUIC works compared to TCP',
    ctx
  );
  assert.equal(enWorld.intentType, 'world_knowledge');
  assert.equal(enWorld.needsLiveWorldSearch, true);
});

test('buildSpawnedAgentRecord creates isolated namespace and defaults cleanly', () => {
  const specialty = inferChildAgentSpecialty('Security QA auditor agent');
  assert.equal(specialty, 'qa_security');
  const agent = buildSpawnedAgentRecord(
    {
      name: 'Audit Guard',
      specialty,
      parentAgentVersion: '1.7.0',
    },
    0
  );
  assert.equal(agent.status, 'active');
  assert.match(agent.isolatedNamespace, /^child-agent_/);
  assert.ok(agent.toolsEnabled.includes('google_search'));
});

test('buildEngineeredAppArtifactFallback creates valid TypeScript, Express, and React files', () => {
  const artifact = buildEngineeredAppArtifactFallback(
    'Invoice Flow',
    'Create a client invoice tracker',
    'subapp_123'
  );
  assert.equal(artifact.files.length, 3);
  assert.equal(artifact.linkedSubAppId, 'subapp_123');
  assert.ok(artifact.files.some((f) => f.path.endsWith('App.tsx')));
  assert.ok(artifact.files.some((f) => f.path.endsWith('routes.ts')));

  const cfg = normalizeCentralCoreConfig({
    ...createDefaultCentralCoreConfig(),
    reasoningDepth: 'deep',
  });
  assert.equal(cfg.reasoningDepth, 'deep');
  assert.equal(cfg.coreName, 'CricAgent Nexus Core');

  const expanded = formatGeneratedCodeSnippet(
    'export interface Member { id: string; name: string; } export interface Expense { id: string; amount: number; }'
  );
  assert.ok(expanded.split('\n').length >= 4);
});

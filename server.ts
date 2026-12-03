import 'dotenv/config';
import { execFile } from 'child_process';
import dns from 'dns';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { promisify } from 'util';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { createSeedStore } from './src/data/seedData';
import {
  formatOvers,
  scoreBall,
  undoLastBall,
  type ScoreBallInput,
} from './src/utils/cricketEngine';
import {
  autoHealStore,
  createDefaultDebugState,
  scanStoreIntegrity,
} from './src/utils/selfHealEngine';
import {
  buildEvolutionMeta,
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
  type FullStackUpgradeBlueprint,
} from './src/utils/selfEvolutionEngine';
import {
  createDefaultSkills,
  executeAgentSkill,
} from './src/utils/skillsEngine';
import {
  buildVoiceTtsStyle,
  normalizeTextForSpeech,
  stripDataUrlPrefix,
} from './src/utils/voiceHelpers';
import {
  deriveAppNameFromUrl,
  formatLinkedAppsSummary,
  isListLinkedAppsQuery,
  isSafeResolvedIp,
  validateExternalAppUrl,
} from './src/utils/appConnectorHelpers';
import {
  buildFocusedPromptContext,
  clampContextWindowLimit,
  detectMemoryIntent,
  formatMemoryStatusReply,
  getActiveGoal,
  normalizeMemoryState,
  recordMemoryTurn,
  removePinnedFact,
  setOrSwitchGoal,
  updateGoalStatus,
  upsertPinnedFact,
} from './src/utils/memoryEngine';
import {
  extractFunctionsFromSource,
  formatRepoFunctionsSummary,
  isInspectableCodeFile,
  parseGitHubRepoUrl,
  sanitizeRepoId,
  sanitizeRepoRelativePath,
  scoreRepoFilePriority,
} from './src/utils/repoEngine';
import {
  analyzeAgentSelfNeeds,
  detectBrowserResearchIntent,
  extractSafeWebSourcesFromChunks,
  formatSelfNeedsSummary,
  isSelfNeedsQuery,
  normalizeSelfNeedsState,
  parseGroundedResearchText,
} from './src/utils/selfNeedsEngine';
import { extractPartialJsonReply } from './src/utils/streamTraceHelpers';
import {
  buildIsolatedMultiAppContext,
  buildIsolatedNamespace,
  detectAppVaultQuery,
  ensureConnectedRepoIsolation,
  ensureLinkedAppIsolation,
  extractApiFeedAppFunctions,
  extractRepoWorkingRelations,
  formatIsolatedAppVaultReply,
} from './src/utils/appMemoryVault';
import {
  applySyncedFeedToSubApp,
  buildSubAppFromConnectedRepo,
  buildSubAppFromCustomPrompt,
  buildSubAppFromLinkedApp,
  detectSubAppCommandIntent,
  executeSubAppMutation,
  formatSubAppsListReply,
  type ClonedSubAppBlueprint,
  type SubAppMutationInput,
} from './src/utils/subAppEngine';
import {
  buildEngineeredAppArtifactFallback,
  buildSpawnedAgentRecord,
  classifyCommandIntentAndTarget,
  formatEngineeredAppReply,
  formatGeneratedCodeSnippet,
  inferChildAgentSpecialty,
  normalizeCentralCoreConfig,
} from './src/utils/centralIntelligenceEngine';

const execFileAsync = promisify(execFile);
import type {
  AgentCommandLog,
  AgentSelfNeed,
  AgentSkill,
  AgentTraceStep,
  AgentUpgrade,
  AppFunctionRecord,
  AppStore,
  AppWorkingRelation,
  BenchmarkApp,
  BroadcastConfig,
  BrowserResearchLog,
  BrowserResearchSource,
  CentralIntelligenceConfig,
  ChildAgentSpecialty,
  ChildAgentTool,
  ClonedSubApp,
  ConnectedRepo,
  ConsoleEaseMode,
  ConsoleThemeStyle,
  CorePersonaMode,
  CoreReasoningDepth,
  DebugIncident,
  EngineeredFileSpec,
  LanguageMode,
  LinkedApp,
  LinkedAppType,
  MatchState,
  MemoryFact,
  PlayerProfile,
  RepoComparisonReport,
  RepoFunctionInfo,
  RepoUpdateRecord,
  SoftwareBlueprintArtifact,
  SpawnedAgent,
  SubAppSourceKind,
  UiEvolutionConfig,
} from './src/types/cricket';

const PORT = 3000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'store.json');
const STORE_BACKUP_PATH = path.join(DATA_DIR, 'store.backup.json');

function normalizeStore(store: AppStore): AppStore {
  if (!store.agentState.debugState) {
    store.agentState.debugState = createDefaultDebugState();
  }
  if (!store.agentState.skills || store.agentState.skills.length === 0) {
    store.agentState.skills = createDefaultSkills();
  }
  if (!store.agentState.uiConfig) {
    store.agentState.uiConfig = createDefaultUiConfig();
  }
  if (!Array.isArray(store.linkedApps)) {
    store.linkedApps = [];
  } else {
    store.linkedApps = store.linkedApps.map(ensureLinkedAppIsolation);
  }
  if (!Array.isArray(store.connectedRepos)) {
    store.connectedRepos = [];
  } else {
    store.connectedRepos = store.connectedRepos.map(ensureConnectedRepoIsolation);
  }
  if (!Array.isArray(store.clonedSubApps)) {
    store.clonedSubApps = [];
  }
  store.agentState.memory = normalizeMemoryState(
    store.agentState.memory,
    store.agentState.commandLogs
  );
  const healCap = 'Autonomous Self-Healing Debugging & Auto-Fix System';
  if (!store.agentState.capabilities.includes(healCap)) {
    store.agentState.capabilities.push(healCap);
  }
  const voiceCap = 'Bilingual Voice Command Input & Spoken AI Replies';
  if (!store.agentState.capabilities.includes(voiceCap)) {
    store.agentState.capabilities.push(voiceCap);
  }
  const connCap = 'External App Connector (URL, Screenshot & API Feed)';
  if (!store.agentState.capabilities.includes(connCap)) {
    store.agentState.capabilities.push(connCap);
  }
  const memCap = 'Multi-Tier Context Memory & Strict Goal Focus Lock';
  if (!store.agentState.capabilities.includes(memCap)) {
    store.agentState.capabilities.push(memCap);
  }
  const repoCap = 'App Repository Connector (Direct Function Reader, Goal Updates & Comparison)';
  if (!store.agentState.capabilities.includes(repoCap)) {
    store.agentState.capabilities.push(repoCap);
  }
  const needsBrowserCap =
    'Self-Needs Discovery, Browser Research & Auto-Tool Linking';
  if (!store.agentState.capabilities.includes(needsBrowserCap)) {
    store.agentState.capabilities.push(needsBrowserCap);
  }
  const clonerCap = 'App Cloner & Dynamic Sub-App Runner';
  if (!store.agentState.capabilities.includes(clonerCap)) {
    store.agentState.capabilities.push(clonerCap);
  }
  const nexusCap =
    'Universal Central Intelligence, Software Engineer & Agent Architect';
  if (!store.agentState.capabilities.includes(nexusCap)) {
    store.agentState.capabilities.push(nexusCap);
  }
  store.agentState.centralCore = normalizeCentralCoreConfig(
    store.agentState.centralCore
  );
  if (!Array.isArray(store.agentState.spawnedAgents)) {
    store.agentState.spawnedAgents = [];
  }
  if (!Array.isArray(store.agentState.engineeredApps)) {
    store.agentState.engineeredApps = [];
  }
  store.agentState.selfNeedsState = normalizeSelfNeedsState(
    store.agentState.selfNeedsState,
    store
  );
  return store;
}

function writeJsonAtomic(filePath: string, payload: string): void {
  const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}`;
  fs.writeFileSync(tmpPath, payload, 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function loadStore(): AppStore {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(STORE_PATH)) {
    if (fs.existsSync(STORE_BACKUP_PATH)) {
      try {
        const backupRaw = fs.readFileSync(STORE_BACKUP_PATH, 'utf8');
        const recovered = normalizeStore(JSON.parse(backupRaw) as AppStore);
        writeJsonAtomic(STORE_PATH, JSON.stringify(recovered, null, 2));
        return recovered;
      } catch {
        // Fall through to seed
      }
    }
    const seed = createSeedStore();
    writeJsonAtomic(STORE_PATH, JSON.stringify(seed, null, 2));
    return seed;
  }
  try {
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    return normalizeStore(JSON.parse(raw) as AppStore);
  } catch {
    if (fs.existsSync(STORE_BACKUP_PATH)) {
      try {
        const backupRaw = fs.readFileSync(STORE_BACKUP_PATH, 'utf8');
        const recovered = normalizeStore(JSON.parse(backupRaw) as AppStore);
        writeJsonAtomic(STORE_PATH, JSON.stringify(recovered, null, 2));
        return recovered;
      } catch {
        // Fall through to seed
      }
    }
    const seed = createSeedStore();
    writeJsonAtomic(STORE_PATH, JSON.stringify(seed, null, 2));
    return seed;
  }
}

function saveStore(store: AppStore): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const serialized = JSON.stringify(store, null, 2);
  writeJsonAtomic(STORE_PATH, serialized);
  try {
    writeJsonAtomic(STORE_BACKUP_PATH, serialized);
  } catch {
    // Non-fatal if backup write fails
  }
}

function bumpMinorVersion(version: string): string {
  const parts = version.replace(/^v/i, '').split('.').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return '1.1.0';
  return `${parts[0]}.${parts[1] + 1}.0`;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Add it in Settings > Secrets to run live AI commands.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function generateWithFallback(
  ai: GoogleGenAI,
  params: Omit<Parameters<GoogleGenAI['models']['generateContent']>[0], 'model'>
) {
  const models = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'];
  let lastError: unknown;
  for (let i = 0; i < models.length; i += 1) {
    try {
      return await ai.models.generateContent({
        ...params,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          ...params.config,
        },
        model: models[i],
      });
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient =
        msg.includes('503') ||
        msg.includes('429') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('high demand');
      if (!isTransient || i === models.length - 1) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
  }
  throw lastError;
}

async function generateJsonWithFallback<T>(
  ai: GoogleGenAI,
  params: Omit<Parameters<GoogleGenAI['models']['generateContent']>[0], 'model'>
): Promise<T> {
  const models = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'];
  let lastError: unknown;
  for (let i = 0; i < models.length; i += 1) {
    try {
      const resp = await ai.models.generateContent({
        ...params,
        config: {
          maxOutputTokens: 4096,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          ...params.config,
        },
        model: models[i],
      });
      const rawText = (resp.text ?? '{}').trim();
      return JSON.parse(rawText) as T;
    } catch (err) {
      lastError = err;
      if (i === models.length - 1) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 120));
    }
  }
  throw lastError;
}

async function generateJsonStreamWithFallback<T>(
  ai: GoogleGenAI,
  params: Omit<
    Parameters<GoogleGenAI['models']['generateContentStream']>[0],
    'model'
  >,
  onPartialText?: (accumulatedText: string) => void
): Promise<T> {
  const models = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'];
  let lastError: unknown;
  for (let i = 0; i < models.length; i += 1) {
    try {
      const stream = await ai.models.generateContentStream({
        ...params,
        config: {
          maxOutputTokens: 2048,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          ...params.config,
        },
        model: models[i],
      });
      let accumulated = '';
      for await (const chunk of stream) {
        if (chunk.text) {
          accumulated += chunk.text;
          onPartialText?.(accumulated);
        }
      }
      const rawText = accumulated.trim() || '{}';
      return JSON.parse(rawText) as T;
    } catch (err) {
      lastError = err;
      if (i === models.length - 1) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 120));
    }
  }
  throw lastError;
}

function formatGeminiRouteError(
  err: unknown,
  fallbackMsg: string
): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  const trimmed = raw.trim();

  if (
    /required|valid|allowed|blocked|private|loopback|local|internal|cannot be linked|only http|public ip|embedded credentials/i.test(
      trimmed
    ) ||
    trimmed.includes('GEMINI_API_KEY is not configured')
  ) {
    return { status: 400, message: trimmed || fallbackMsg };
  }

  if (/429|RESOURCE_EXHAUSTED|quota|rate limit/i.test(trimmed)) {
    return {
      status: 429,
      message:
        'Live AI / Browser quota is currently reached (429). Please retry shortly or check GEMINI_API_KEY in Settings > Secrets. Built-in tool upgrades can still be linked right away.',
    };
  }

  if (/403|PERMISSION_DENIED|API_KEY_INVALID|API key not valid/i.test(trimmed)) {
    return {
      status: 403,
      message:
        'Gemini API access denied (403). Please verify GEMINI_API_KEY in Settings > Secrets.',
    };
  }

  if (/503|UNAVAILABLE|high demand|overloaded/i.test(trimmed)) {
    return {
      status: 503,
      message:
        'Live AI model is experiencing temporary high demand (503). Please retry in a few seconds.',
    };
  }

  return {
    status: 502,
    message: (trimmed || fallbackMsg).slice(0, 260),
  };
}

const SERVER_EXT_DIR = path.resolve(process.cwd(), 'server_extensions');
const CLIENT_EXT_DIR = path.resolve(process.cwd(), 'src/agent_extensions');

async function verifyTypeScriptClean(): Promise<boolean> {
  const tscBin = path.resolve(process.cwd(), 'node_modules/.bin/tsc');
  try {
    await execFileAsync(tscBin, ['--noEmit'], {
      cwd: process.cwd(),
      timeout: 25000,
    });
    return true;
  } catch {
    return false;
  }
}

function getAllEvolvedSlugs(store: AppStore): string[] {
  return store.agentState.upgrades
    .map((u) => u.evolution?.slug)
    .filter((s): s is string => Boolean(s));
}

async function evolveFullStackUpgrade(
  store: AppStore,
  instruction: string,
  preset?: Partial<{
    title: string;
    titleUr: string;
    summary: string;
    summaryUr: string;
    promptRule: string;
  }>
): Promise<AgentUpgrade> {
  const ai = getGeminiClient();
  const existingTitles = store.agentState.upgrades
    .map((u) => u.title)
    .join(', ');
  const activeMatch = store.matches.find((m) => m.id === store.activeMatchId);
  const activeGoal = store.agentState.memory
    ? getActiveGoal(store.agentState.memory)
    : undefined;
  const prompt = `You are the Full-Stack Self-Upgrade Architect inside CricAgent Studio (v${store.agentState.version}).
Existing upgrades: ${existingTitles}.
Active Match: ${activeMatch?.title ?? 'Live T20 Match'}.
${activeGoal ? `Locked Focus Goal (stay aligned): ${activeGoal.title}${activeGoal.scopeNotes ? ` — ${activeGoal.scopeNotes}` : ''}` : ''}
User Self-Upgrade Command: "${instruction}".

Design a real FULL-STACK upgrade module that adds BOTH:
1) A backend REST API endpoint (/api/ext/<slug>) with 2 typed inputFields and a computation mode
2) A frontend interactive React widget (src/agent_extensions/<slug>.tsx) calling that endpoint.

Pick computationMode from: "run_rate_projection", "nrr_delta", "pressure_score", "bowler_matchup", "target_chase_advisor".
Provide concise English + Urdu titles, summaries, action labels, 2 inputFields (key, label, labelUr, type: "number", defaultValue), metricLabel, metricLabelUr, unit, multiplier (number like 1.0), and promptRule.`;

  const parsed = await generateJsonWithFallback<{
    slug?: string;
    title?: string;
    titleUr?: string;
    summary?: string;
    summaryUr?: string;
    promptRule?: string;
    actionLabel?: string;
    actionLabelUr?: string;
    computationMode?: string;
    metricLabel?: string;
    metricLabelUr?: string;
    unit?: string;
    multiplier?: number;
    inputFields?: Array<{
      key: string;
      label: string;
      labelUr: string;
      defaultValue: number;
    }>;
  }>(ai, {
    contents: prompt,
    config: {
      maxOutputTokens: 4096,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          slug: { type: Type.STRING },
          title: { type: Type.STRING },
          titleUr: { type: Type.STRING },
          summary: { type: Type.STRING },
          summaryUr: { type: Type.STRING },
          promptRule: { type: Type.STRING },
          actionLabel: { type: Type.STRING },
          actionLabelUr: { type: Type.STRING },
          computationMode: { type: Type.STRING },
          metricLabel: { type: Type.STRING },
          metricLabelUr: { type: Type.STRING },
          unit: { type: Type.STRING },
          multiplier: { type: Type.NUMBER },
          inputFields: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                key: { type: Type.STRING },
                label: { type: Type.STRING },
                labelUr: { type: Type.STRING },
                defaultValue: { type: Type.NUMBER },
              },
              required: ['key', 'label', 'labelUr', 'defaultValue'],
            },
          },
        },
        required: [
          'slug',
          'title',
          'titleUr',
          'summary',
          'summaryUr',
          'promptRule',
          'actionLabel',
          'actionLabelUr',
          'computationMode',
        ],
      },
    },
  });

  const validModes = [
    'run_rate_projection',
    'nrr_delta',
    'pressure_score',
    'bowler_matchup',
    'target_chase_advisor',
  ] as const;
  const safeMode = validModes.includes(
    parsed.computationMode as (typeof validModes)[number]
  )
    ? (parsed.computationMode as (typeof validModes)[number])
    : 'run_rate_projection';

  const existingSlugs = new Set(getAllEvolvedSlugs(store));
  let baseSlug = sanitizeSlug(parsed.slug || parsed.title || 'custom_module');
  if (existingSlugs.has(baseSlug)) {
    baseSlug = sanitizeSlug(`${baseSlug}_${Date.now().toString().slice(-4)}`);
  }

  const fields =
    parsed.inputFields && parsed.inputFields.length > 0
      ? parsed.inputFields.slice(0, 3).map((f, idx) => ({
          key: sanitizeSlug(f.key || `param_${idx + 1}`),
          label: f.label || `Parameter ${idx + 1}`,
          labelUr: f.labelUr || `پیرامیٹر ${idx + 1}`,
          type: 'number' as const,
          defaultValue: Number.isFinite(Number(f.defaultValue))
            ? Number(f.defaultValue)
            : 8,
        }))
      : [
          {
            key: 'target_rpo',
            label: 'Target Run Rate',
            labelUr: 'مطلوبہ رن ریٹ',
            type: 'number' as const,
            defaultValue: 9.5,
          },
          {
            key: 'risk_factor',
            label: 'Aggression Level',
            labelUr: 'جارحیت کی سطح',
            type: 'number' as const,
            defaultValue: 5,
          },
        ];

  const blueprint: FullStackUpgradeBlueprint = {
    slug: baseSlug,
    title: preset?.title || parsed.title || 'Self-Evolved Full-Stack Module',
    titleUr:
      preset?.titleUr || parsed.titleUr || 'خودکار فل اسٹیک اپ گریڈ ماڈیول',
    summary:
      preset?.summary ||
      parsed.summary ||
      'Synthesized backend API and frontend React widget.',
    summaryUr:
      preset?.summaryUr ||
      parsed.summaryUr ||
      'ایجنٹ نے خودکار طور پر بیک اینڈ API اور فرنٹ اینڈ UI تیار کی۔',
    promptRule:
      preset?.promptRule ||
      parsed.promptRule ||
      'Use this evolved full-stack module in match decisions.',
    actionLabel: parsed.actionLabel || 'Run Backend Analysis',
    actionLabelUr: parsed.actionLabelUr || 'بیک اینڈ تجزیہ چلائیں',
    inputFields: fields,
    computation: {
      mode: safeMode,
      metricLabel: parsed.metricLabel || parsed.title || 'Tactical Metric',
      metricLabelUr: parsed.metricLabelUr || parsed.titleUr || 'حکمتِ عملی میٹرک',
      unit: parsed.unit || 'pts',
      multiplier:
        Number.isFinite(Number(parsed.multiplier)) && Number(parsed.multiplier) > 0
          ? Number(parsed.multiplier)
          : 1,
    },
  };

  const backendCode = generateBackendExtensionSource(blueprint);
  const frontendCode = generateFrontendExtensionSource(blueprint);
  const nextSlugs = [...getAllEvolvedSlugs(store), blueprint.slug];
  const nextBackendReg = generateBackendRegistrySource(nextSlugs);
  const nextFrontendReg = generateFrontendRegistrySource(nextSlugs);

  fs.mkdirSync(SERVER_EXT_DIR, { recursive: true });
  fs.mkdirSync(CLIENT_EXT_DIR, { recursive: true });

  const backendFilePath = path.join(SERVER_EXT_DIR, `${blueprint.slug}.ts`);
  const frontendFilePath = path.join(CLIENT_EXT_DIR, `${blueprint.slug}.tsx`);
  const backendRegPath = path.join(SERVER_EXT_DIR, 'registry.ts');
  const frontendRegPath = path.join(CLIENT_EXT_DIR, 'registry.ts');

  const prevBackendReg = fs.existsSync(backendRegPath)
    ? fs.readFileSync(backendRegPath, 'utf8')
    : null;
  const prevFrontendReg = fs.existsSync(frontendRegPath)
    ? fs.readFileSync(frontendRegPath, 'utf8')
    : null;

  fs.writeFileSync(backendFilePath, backendCode, 'utf8');
  fs.writeFileSync(frontendFilePath, frontendCode, 'utf8');
  fs.writeFileSync(backendRegPath, nextBackendReg, 'utf8');
  fs.writeFileSync(frontendRegPath, nextFrontendReg, 'utf8');

  const tscOk = await verifyTypeScriptClean();
  if (!tscOk) {
    // Automatic rollback if generated TypeScript fails verification
    if (fs.existsSync(backendFilePath)) fs.unlinkSync(backendFilePath);
    if (fs.existsSync(frontendFilePath)) fs.unlinkSync(frontendFilePath);
    if (prevBackendReg !== null) fs.writeFileSync(backendRegPath, prevBackendReg, 'utf8');
    if (prevFrontendReg !== null) fs.writeFileSync(frontendRegPath, prevFrontendReg, 'utf8');
    throw new Error(
      'Generated full-stack upgrade failed TypeScript verification and was safely rolled back.'
    );
  }

  const nextVersion = bumpMinorVersion(store.agentState.version);
  const upgrade: AgentUpgrade = {
    id: `upg_${Date.now()}`,
    version: nextVersion,
    title: blueprint.title,
    titleUr: blueprint.titleUr,
    summary: blueprint.summary,
    summaryUr: blueprint.summaryUr,
    widgetType: 'fullstack_module',
    promptRule: blueprint.promptRule,
    installed: true,
    enabled: true,
    installedAt: new Date().toISOString(),
    evolution: buildEvolutionMeta(
      blueprint,
      tscOk,
      backendCode,
      frontendCode
    ),
  };

  store.agentState.upgrades.unshift(upgrade);
  store.agentState.version = nextVersion;
  if (!store.agentState.capabilities.includes(upgrade.title)) {
    store.agentState.capabilities.push(upgrade.title);
  }
  return upgrade;
}

async function evolveUiDesign(
  store: AppStore,
  instruction: string
): Promise<UiEvolutionConfig> {
  const ai = getGeminiClient();
  const currentUi = store.agentState.uiConfig ?? createDefaultUiConfig();

  const prompt = `You are the UI/UX Self-Evolution Architect inside CricAgent Studio (v${store.agentState.version}).
Current UI Config: ${JSON.stringify(currentUi)}
User UI Redesign Command: "${instruction}"

Design a real, concrete UI/UX upgrade for the Command Console and Agent Hub so the user immediately sees a cleaner, more modern, and easier-to-use interface.
Choose:
- consoleStyle: "modern_glass" (sleek modern studio console with guided cards), "minimal_clean" (ultra-clean light minimal console), or "dark_pro" (high-contrast dark broadcast control room). Default to "modern_glass" if the user asks for modern + easy/simple.
- consoleEaseMode: "easy_guided" (shows 1-click friendly starter actions, simpler wording, and tidy collapsible history) or "standard". Pick "easy_guided" whenever the user asks for easy/simple/user-friendly design.
- accentColor: "emerald" | "indigo" | "amber" | "slate"
- showAdvancedPanelsByDefault: boolean (false when user asks for simple/easy/clean UI so heavy developer tools tuck into a clean toggle; true otherwise)
- compactHistory: boolean (true for easy/clean UI)
- customTitleEn, customTitleUr, customSubtitleEn, customSubtitleUr (short, inviting titles/subtitles)
- customQuickCommandsEn (3 short, easy commands), customQuickCommandsUr (3 short, easy Urdu commands)
- rationaleEn, rationaleUr (1-sentence summary of what visibly changed).`;

  const parsed = await generateJsonWithFallback<{
    consoleStyle?: string;
    consoleEaseMode?: string;
    accentColor?: string;
    showAdvancedPanelsByDefault?: boolean;
    compactHistory?: boolean;
    customTitleEn?: string;
    customTitleUr?: string;
    customSubtitleEn?: string;
    customSubtitleUr?: string;
    customQuickCommandsEn?: string[];
    customQuickCommandsUr?: string[];
    rationaleEn?: string;
    rationaleUr?: string;
  }>(ai, {
    contents: prompt,
    config: {
      maxOutputTokens: 2048,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          consoleStyle: { type: Type.STRING },
          consoleEaseMode: { type: Type.STRING },
          accentColor: { type: Type.STRING },
          showAdvancedPanelsByDefault: { type: Type.BOOLEAN },
          compactHistory: { type: Type.BOOLEAN },
          customTitleEn: { type: Type.STRING },
          customTitleUr: { type: Type.STRING },
          customSubtitleEn: { type: Type.STRING },
          customSubtitleUr: { type: Type.STRING },
          customQuickCommandsEn: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          customQuickCommandsUr: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          rationaleEn: { type: Type.STRING },
          rationaleUr: { type: Type.STRING },
        },
        required: [
          'consoleStyle',
          'consoleEaseMode',
          'showAdvancedPanelsByDefault',
          'rationaleEn',
          'rationaleUr',
        ],
      },
    },
  });

  const validStyles: ConsoleThemeStyle[] = [
    'classic',
    'modern_glass',
    'minimal_clean',
    'dark_pro',
  ];
  const safeStyle = validStyles.includes(parsed.consoleStyle as ConsoleThemeStyle)
    ? (parsed.consoleStyle as ConsoleThemeStyle)
    : /dark|سیاہ|ڈارک/i.test(instruction)
      ? 'dark_pro'
      : /minimal|سادہ/i.test(instruction)
        ? 'minimal_clean'
        : 'modern_glass';

  const safeEase: ConsoleEaseMode =
    parsed.consoleEaseMode === 'standard' || parsed.consoleEaseMode === 'easy_guided'
      ? parsed.consoleEaseMode
      : 'easy_guided';

  const validAccents = ['emerald', 'indigo', 'amber', 'slate'] as const;
  const safeAccent = validAccents.includes(
    parsed.accentColor as (typeof validAccents)[number]
  )
    ? (parsed.accentColor as (typeof validAccents)[number])
    : 'emerald';

  const nextUiConfig: UiEvolutionConfig = {
    isCustomized: true,
    consoleStyle: safeStyle,
    consoleEaseMode: safeEase,
    accentColor: safeAccent,
    showAdvancedPanelsByDefault:
      typeof parsed.showAdvancedPanelsByDefault === 'boolean'
        ? parsed.showAdvancedPanelsByDefault
        : false,
    compactHistory:
      typeof parsed.compactHistory === 'boolean' ? parsed.compactHistory : true,
    customTitleEn: parsed.customTitleEn?.trim() || 'Smart Command Studio',
    customTitleUr:
      parsed.customTitleUr?.trim() || 'اسمارٹ کمانڈ اسٹوڈیو — آسان اور جدید',
    customSubtitleEn:
      parsed.customSubtitleEn?.trim() ||
      'Pick a guided action or type any cricket instruction in plain Urdu or English.',
    customSubtitleUr:
      parsed.customSubtitleUr?.trim() ||
      'نیچے دیے گئے آسان بٹن چنیں یا سادہ اردو یا انگریزی میں کوئی بھی حکم لکھیں۔',
    customQuickCommandsEn:
      parsed.customQuickCommandsEn && parsed.customQuickCommandsEn.length > 0
        ? parsed.customQuickCommandsEn.slice(0, 4)
        : [
            'Add 4 runs and update player stats',
            'Show latest score on TV broadcast ticker',
            'Analyze Cricbuzz vs our app',
          ],
    customQuickCommandsUr:
      parsed.customQuickCommandsUr && parsed.customQuickCommandsUr.length > 0
        ? parsed.customQuickCommandsUr.slice(0, 4)
        : [
            'اسکور میں 4 رنز شامل کرو',
            'ٹی وی براڈکاسٹ پٹی اپ ڈیٹ کرو',
            'Cricbuzz ایپ کا جائزہ لو',
          ],
    rationaleEn:
      parsed.rationaleEn?.trim() ||
      `Upgraded Command Console to ${safeStyle} with ${safeEase} UX.`,
    rationaleUr:
      parsed.rationaleUr?.trim() ||
      `کمانڈ کنسول کو جدید (${safeStyle}) اور آسان گائیڈڈ ڈیزائن میں تبدیل کر دیا گیا ہے۔`,
    modifiedFiles: [
      'server_extensions/ui_evolution_policy.ts',
      'src/agent_extensions/ui_evolution_config.ts',
    ],
    updatedAt: new Date().toISOString(),
  };

  fs.mkdirSync(SERVER_EXT_DIR, { recursive: true });
  fs.mkdirSync(CLIENT_EXT_DIR, { recursive: true });

  const backendPolicyPath = path.join(SERVER_EXT_DIR, 'ui_evolution_policy.ts');
  const frontendConfigPath = path.join(CLIENT_EXT_DIR, 'ui_evolution_config.ts');
  const prevBackendPolicy = fs.existsSync(backendPolicyPath)
    ? fs.readFileSync(backendPolicyPath, 'utf8')
    : null;
  const prevFrontendConfig = fs.existsSync(frontendConfigPath)
    ? fs.readFileSync(frontendConfigPath, 'utf8')
    : null;

  fs.writeFileSync(
    backendPolicyPath,
    generateUiPolicyBackendSource(nextUiConfig),
    'utf8'
  );
  fs.writeFileSync(
    frontendConfigPath,
    generateUiConfigFrontendSource(nextUiConfig),
    'utf8'
  );

  const tscOk = await verifyTypeScriptClean();
  if (!tscOk) {
    if (prevBackendPolicy !== null) {
      fs.writeFileSync(backendPolicyPath, prevBackendPolicy, 'utf8');
    } else if (fs.existsSync(backendPolicyPath)) {
      fs.unlinkSync(backendPolicyPath);
    }
    if (prevFrontendConfig !== null) {
      fs.writeFileSync(frontendConfigPath, prevFrontendConfig, 'utf8');
    } else if (fs.existsSync(frontendConfigPath)) {
      fs.unlinkSync(frontendConfigPath);
    }
    throw new Error(
      'Generated UI evolution files failed TypeScript verification and were safely rolled back.'
    );
  }

  store.agentState.uiConfig = nextUiConfig;
  store.agentState.version = bumpMinorVersion(store.agentState.version);
  const cap = `Evolved UI: ${nextUiConfig.consoleStyle} (${nextUiConfig.consoleEaseMode})`;
  if (!store.agentState.capabilities.includes(cap)) {
    store.agentState.capabilities.push(cap);
  }
  return nextUiConfig;
}

function syncBroadcastTicker(store: AppStore): void {
  const activeMatch = store.matches.find((m) => m.id === store.activeMatchId);
  if (!activeMatch) return;
  const inn = activeMatch.innings[activeMatch.currentInningsIndex];
  if (!inn) return;
  const striker = inn.batters.find((b) => b.playerId === inn.strikerId);
  const nonStriker = inn.batters.find((b) => b.playerId === inn.nonStrikerId);
  const targetNote = activeMatch.targetScore
    ? ` · Target: ${activeMatch.targetScore}`
    : '';
  store.broadcastConfig.tickerText = `LIVE: ${inn.battingTeam} ${inn.runs}/${inn.wickets} (${formatOvers(inn.legalBalls)} ov) vs ${inn.bowlingTeam}${targetNote} · ${striker ? `${striker.name} ${striker.runs}*(${striker.balls})` : ''} · ${nonStriker ? `${nonStriker.name} ${nonStriker.runs}(${nonStriker.balls})` : ''}`;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '12mb' }));
  app.use('/api', (_req, res, next) => {
    res.setHeader(
      'Cache-Control',
      'no-store, no-cache, must-revalidate, proxy-revalidate'
    );
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    next();
  });

  let store = loadStore();

  // Read full application state
  app.get('/api/state', (_req, res) => {
    store = loadStore();
    res.json(store);
  });

  // Reset to clean seed state if needed
  app.post('/api/reset', (_req, res) => {
    store = createSeedStore();
    saveStore(store);
    res.json(store);
  });

  // Score a ball and auto-sync player career stats (with self-healing guard)
  app.post('/api/match/ball', (req, res) => {
    try {
      const { matchId, ball } = req.body as {
        matchId?: string;
        ball: ScoreBallInput;
      };
      let targetMatchId = matchId ?? store.activeMatchId;
      let idx = store.matches.findIndex((m) => m.id === targetMatchId);
      if (idx === -1 && store.agentState.debugState?.autoFixEnabled !== false) {
        const healed = autoHealStore(
          store,
          'api',
          `Active match pointer "${targetMatchId}" not found during ball scoring`
        );
        store = healed.healedStore;
        targetMatchId = store.activeMatchId;
        idx = store.matches.findIndex((m) => m.id === targetMatchId);
      }
      if (idx === -1) {
        res.status(404).json({ error: 'Active match not found' });
        return;
      }
      const result = scoreBall(store.matches[idx], ball, store.players);
      store.matches[idx] = result.nextMatch;
      store.players = result.nextPlayers;
      syncBroadcastTicker(store);
      saveStore(store);
      res.json({ store, ballEvent: result.ballEvent });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Failed to score ball';
      if (store.agentState.debugState?.autoFixEnabled !== false) {
        const healed = autoHealStore(store, 'api', errMsg);
        store = healed.healedStore;
        saveStore(store);
      }
      res.status(400).json({
        error: errMsg,
        store,
      });
    }
  });

  // Undo last ball and revert player career stats
  app.post('/api/match/undo', (req, res) => {
    const { matchId } = req.body as { matchId?: string };
    const targetMatchId = matchId ?? store.activeMatchId;
    const idx = store.matches.findIndex((m) => m.id === targetMatchId);
    if (idx === -1) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }
    const result = undoLastBall(store.matches[idx], store.players);
    store.matches[idx] = result.nextMatch;
    store.players = result.nextPlayers;
    syncBroadcastTicker(store);
    saveStore(store);
    res.json({ store, removedBall: result.removedBall });
  });

  // Swap strike
  app.post('/api/match/swap-strike', (req, res) => {
    const { matchId } = req.body as { matchId?: string };
    const idx = store.matches.findIndex(
      (m) => m.id === (matchId ?? store.activeMatchId)
    );
    if (idx === -1) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }
    const match = store.matches[idx];
    const inn = match.innings[match.currentInningsIndex];
    const tmp = inn.strikerId;
    inn.strikerId = inn.nonStrikerId;
    inn.nonStrikerId = tmp;
    saveStore(store);
    res.json({ store });
  });

  // Select active striker / non-striker / bowler
  app.post('/api/match/select-players', (req, res) => {
    const { matchId, strikerId, nonStrikerId, bowlerId } = req.body as {
      matchId?: string;
      strikerId?: string;
      nonStrikerId?: string;
      bowlerId?: string;
    };
    const idx = store.matches.findIndex(
      (m) => m.id === (matchId ?? store.activeMatchId)
    );
    if (idx === -1) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }
    const match = store.matches[idx];
    const inn = match.innings[match.currentInningsIndex];
    if (strikerId) {
      inn.strikerId = strikerId;
      if (!inn.batters.some((b) => b.playerId === strikerId)) {
        const p = store.players.find((x) => x.id === strikerId);
        inn.batters.push({
          playerId: strikerId,
          name: p?.name ?? 'Batter',
          runs: 0,
          balls: 0,
          fours: 0,
          sixes: 0,
          isOut: false,
          dismissalText: 'not out',
        });
      }
    }
    if (nonStrikerId) {
      inn.nonStrikerId = nonStrikerId;
      if (!inn.batters.some((b) => b.playerId === nonStrikerId)) {
        const p = store.players.find((x) => x.id === nonStrikerId);
        inn.batters.push({
          playerId: nonStrikerId,
          name: p?.name ?? 'Batter',
          runs: 0,
          balls: 0,
          fours: 0,
          sixes: 0,
          isOut: false,
          dismissalText: 'not out',
        });
      }
    }
    if (bowlerId) {
      inn.bowlerId = bowlerId;
      if (!inn.bowlers.some((b) => b.playerId === bowlerId)) {
        const p = store.players.find((x) => x.id === bowlerId);
        inn.bowlers.push({
          playerId: bowlerId,
          name: p?.name ?? 'Bowler',
          legalBalls: 0,
          maidens: 0,
          runsConceded: 0,
          wickets: 0,
          wides: 0,
          noBalls: 0,
        });
      }
    }
    saveStore(store);
    res.json({ store });
  });

  // Start 2nd innings
  app.post('/api/match/switch-innings', (req, res) => {
    const { matchId } = req.body as { matchId?: string };
    const idx = store.matches.findIndex(
      (m) => m.id === (matchId ?? store.activeMatchId)
    );
    if (idx === -1) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }
    const match = store.matches[idx];
    if (match.innings.length >= 2) {
      match.currentInningsIndex = 1;
      saveStore(store);
      res.json({ store });
      return;
    }
    const firstInn = match.innings[0];
    const targetScore = firstInn.runs + 1;
    const battingTeam = firstInn.bowlingTeam;
    const bowlingTeam = firstInn.battingTeam;
    const battingRoster =
      battingTeam === match.teamA ? match.teamAPlayers : match.teamBPlayers;
    const bowlingRoster =
      bowlingTeam === match.teamA ? match.teamAPlayers : match.teamBPlayers;

    const sId = battingRoster[0] ?? store.players[0]?.id ?? 'p_shaheen';
    const nsId = battingRoster[1] ?? store.players[1]?.id ?? 'p_shadab';
    const bwId = bowlingRoster[0] ?? store.players[0]?.id ?? 'p_imad';

    const sPlayer = store.players.find((p) => p.id === sId);
    const nsPlayer = store.players.find((p) => p.id === nsId);
    const bwPlayer = store.players.find((p) => p.id === bwId);

    match.targetScore = targetScore;
    match.innings.push({
      inningsNumber: 2,
      battingTeam,
      bowlingTeam,
      runs: 0,
      wickets: 0,
      legalBalls: 0,
      extras: { wides: 0, noBalls: 0, byes: 0, legByes: 0 },
      strikerId: sId,
      nonStrikerId: nsId,
      bowlerId: bwId,
      batters: [
        {
          playerId: sId,
          name: sPlayer?.name ?? 'Opener 1',
          runs: 0,
          balls: 0,
          fours: 0,
          sixes: 0,
          isOut: false,
          dismissalText: 'not out',
        },
        {
          playerId: nsId,
          name: nsPlayer?.name ?? 'Opener 2',
          runs: 0,
          balls: 0,
          fours: 0,
          sixes: 0,
          isOut: false,
          dismissalText: 'not out',
        },
      ],
      bowlers: [
        {
          playerId: bwId,
          name: bwPlayer?.name ?? 'Opening Bowler',
          legalBalls: 0,
          maidens: 0,
          runsConceded: 0,
          wickets: 0,
          wides: 0,
          noBalls: 0,
        },
      ],
      fallOfWickets: [],
      ballHistory: [],
    });
    match.currentInningsIndex = 1;
    syncBroadcastTicker(store);
    saveStore(store);
    res.json({ store });
  });

  // Create new match
  app.post('/api/match/create', (req, res) => {
    const { title, venue, format, oversLimit, teamA, teamB } = req.body as {
      title: string;
      venue: string;
      format: 'T20' | 'ODI' | 'T10';
      oversLimit?: number;
      teamA: string;
      teamB: string;
    };
    if (!teamA?.trim() || !teamB?.trim()) {
      res.status(400).json({ error: 'Both team names are required.' });
      return;
    }
    const cleanOvers =
      oversLimit ?? (format === 'ODI' ? 50 : format === 'T10' ? 10 : 20);
    const teamAPlayers = store.players
      .filter((p) => p.team.toLowerCase().includes(teamA.toLowerCase().split(' ')[0]))
      .map((p) => p.id);
    const teamBPlayers = store.players
      .filter((p) => p.team.toLowerCase().includes(teamB.toLowerCase().split(' ')[0]))
      .map((p) => p.id);

    const fallbackA =
      teamAPlayers.length >= 2
        ? teamAPlayers
        : store.players.slice(0, 5).map((p) => p.id);
    const fallbackB =
      teamBPlayers.length >= 2
        ? teamBPlayers
        : store.players.slice(5, 10).map((p) => p.id);

    const s1 = store.players.find((p) => p.id === fallbackA[0]);
    const s2 = store.players.find((p) => p.id === fallbackA[1]);
    const b1 = store.players.find((p) => p.id === fallbackB[0]);

    const newMatch: MatchState = {
      id: `match_${Date.now()}`,
      title: title?.trim() || `${teamA.trim()} vs ${teamB.trim()}`,
      venue: venue?.trim() || 'National Cricket Stadium',
      format: format || 'T20',
      oversLimit: cleanOvers,
      status: 'live',
      teamA: teamA.trim(),
      teamAShort: teamA.trim().slice(0, 3).toUpperCase(),
      teamB: teamB.trim(),
      teamBShort: teamB.trim().slice(0, 3).toUpperCase(),
      teamAPlayers: fallbackA,
      teamBPlayers: fallbackB,
      currentInningsIndex: 0,
      innings: [
        {
          inningsNumber: 1,
          battingTeam: teamA.trim(),
          bowlingTeam: teamB.trim(),
          runs: 0,
          wickets: 0,
          legalBalls: 0,
          extras: { wides: 0, noBalls: 0, byes: 0, legByes: 0 },
          strikerId: fallbackA[0],
          nonStrikerId: fallbackA[1],
          bowlerId: fallbackB[0],
          batters: [
            {
              playerId: fallbackA[0],
              name: s1?.name ?? 'Opener 1',
              runs: 0,
              balls: 0,
              fours: 0,
              sixes: 0,
              isOut: false,
              dismissalText: 'not out',
            },
            {
              playerId: fallbackA[1],
              name: s2?.name ?? 'Opener 2',
              runs: 0,
              balls: 0,
              fours: 0,
              sixes: 0,
              isOut: false,
              dismissalText: 'not out',
            },
          ],
          bowlers: [
            {
              playerId: fallbackB[0],
              name: b1?.name ?? 'Bowler 1',
              legalBalls: 0,
              maidens: 0,
              runsConceded: 0,
              wickets: 0,
              wides: 0,
              noBalls: 0,
            },
          ],
          fallOfWickets: [],
          ballHistory: [],
        },
      ],
    };

    store.matches.unshift(newMatch);
    store.activeMatchId = newMatch.id;
    syncBroadcastTicker(store);
    saveStore(store);
    res.json({ store, match: newMatch });
  });

  // Switch active match
  app.post('/api/match/select', (req, res) => {
    const { matchId } = req.body as { matchId: string };
    if (!store.matches.some((m) => m.id === matchId)) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }
    store.activeMatchId = matchId;
    syncBroadcastTicker(store);
    saveStore(store);
    res.json({ store });
  });

  // Add or update player
  app.post('/api/players', (req, res) => {
    const payload = req.body as Partial<PlayerProfile>;
    if (!payload.name?.trim() || !payload.team?.trim()) {
      res.status(400).json({ error: 'Player name and team are required.' });
      return;
    }
    if (payload.id) {
      const idx = store.players.findIndex((p) => p.id === payload.id);
      if (idx !== -1) {
        store.players[idx] = { ...store.players[idx], ...payload };
        saveStore(store);
        res.json({ store, player: store.players[idx] });
        return;
      }
    }
    const created: PlayerProfile = {
      id: `p_${Date.now()}`,
      name: payload.name.trim(),
      nameUr: payload.nameUr?.trim() || payload.name.trim(),
      team: payload.team.trim(),
      role: payload.role ?? 'All-Rounder',
      battingStyle: payload.battingStyle ?? 'Right-hand bat',
      bowlingStyle: payload.bowlingStyle ?? 'Right-arm medium',
      matches: Number(payload.matches ?? 0),
      innings: Number(payload.innings ?? 0),
      runs: Number(payload.runs ?? 0),
      ballsFaced: Number(payload.ballsFaced ?? 0),
      fours: Number(payload.fours ?? 0),
      sixes: Number(payload.sixes ?? 0),
      highScore: Number(payload.highScore ?? 0),
      notOuts: Number(payload.notOuts ?? 0),
      wickets: Number(payload.wickets ?? 0),
      ballsBowled: Number(payload.ballsBowled ?? 0),
      runsConceded: Number(payload.runsConceded ?? 0),
      bestBowlingWickets: Number(payload.bestBowlingWickets ?? 0),
      bestBowlingRuns: Number(payload.bestBowlingRuns ?? 0),
    };
    store.players.unshift(created);
    saveStore(store);
    res.json({ store, player: created });
  });

  // Update broadcast overlay config
  app.post('/api/broadcast/config', (req, res) => {
    const patch = req.body as Partial<BroadcastConfig>;
    store.broadcastConfig = { ...store.broadcastConfig, ...patch };
    saveStore(store);
    res.json({ store });
  });

  // Generate AI live commentary for the latest ball/match moment
  app.post('/api/commentary/ai', async (_req, res) => {
    try {
      const ai = getGeminiClient();
      const match = store.matches.find((m) => m.id === store.activeMatchId);
      if (!match) {
        res.status(404).json({ error: 'Active match not found' });
        return;
      }
      const inn = match.innings[match.currentInningsIndex];
      const latestBall = inn.ballHistory[inn.ballHistory.length - 1];
      const striker = inn.batters.find((b) => b.playerId === inn.strikerId);
      const bowler = inn.bowlers.find((b) => b.playerId === inn.bowlerId);

      const prompt = `Generate exciting, authentic live TV cricket broadcast commentary in BOTH English and Urdu for this exact match situation:
Match: ${match.title} (${match.format})
Batting: ${inn.battingTeam} ${inn.runs}/${inn.wickets} in ${formatOvers(inn.legalBalls)} overs
Striker: ${striker?.name ?? 'Batter'} (${striker?.runs ?? 0} off ${striker?.balls ?? 0})
Bowler: ${bowler?.name ?? 'Bowler'} (${bowler?.wickets ?? 0}-${bowler?.runsConceded ?? 0})
Last Ball: ${latestBall ? `${latestBall.label} - ${latestBall.batterName} facing ${latestBall.bowlerName}` : 'Start of play'}`;

      const response = await generateWithFallback(ai, {
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              commentaryEn: { type: Type.STRING },
              commentaryUr: { type: Type.STRING },
              broadcastHeadline: { type: Type.STRING },
            },
            required: ['commentaryEn', 'commentaryUr', 'broadcastHeadline'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim()) as {
        commentaryEn: string;
        commentaryUr: string;
        broadcastHeadline: string;
      };

      if (latestBall) {
        latestBall.commentaryEn = parsed.commentaryEn;
        latestBall.commentaryUr = parsed.commentaryUr;
      }
      store.broadcastConfig.tickerText = parsed.broadcastHeadline;
      saveStore(store);
      res.json({ store, commentary: parsed });
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error ? err.message : 'AI commentary generation failed',
      });
    }
  });

  // AI Cricket App Benchmark Review
  app.post('/api/agent/benchmark', async (req, res) => {
    try {
      const { appName } = req.body as { appName: string };
      if (!appName?.trim()) {
        res.status(400).json({ error: 'App name is required.' });
        return;
      }
      const ai = getGeminiClient();
      const response = await generateWithFallback(ai, {
        contents: `Evaluate the cricket application "${appName.trim()}" as a senior cricket product architect. Score it out of 100 on liveScoringScore, broadcastScore, analyticsScore, and statsAutomationScore, list 3 concrete strengths and 3 gaps compared to an ideal AI-powered live scoring + broadcasting + stats platform, and provide a concise verdict in both English and Urdu.`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              appName: { type: Type.STRING },
              category: { type: Type.STRING },
              liveScoringScore: { type: Type.INTEGER },
              broadcastScore: { type: Type.INTEGER },
              analyticsScore: { type: Type.INTEGER },
              statsAutomationScore: { type: Type.INTEGER },
              strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
              gaps: { type: Type.ARRAY, items: { type: Type.STRING } },
              verdictEn: { type: Type.STRING },
              verdictUr: { type: Type.STRING },
            },
            required: [
              'appName',
              'category',
              'liveScoringScore',
              'broadcastScore',
              'analyticsScore',
              'statsAutomationScore',
              'strengths',
              'gaps',
              'verdictEn',
              'verdictUr',
            ],
          },
        },
      });

      const data = JSON.parse((response.text ?? '{}').trim()) as Omit<
        BenchmarkApp,
        'id' | 'analyzedAt'
      >;
      const created: BenchmarkApp = {
        ...data,
        id: `bench_${Date.now()}`,
        analyzedAt: new Date().toISOString(),
      };
      store.benchmarks.unshift(created);
      saveStore(store);
      res.json({ store, benchmark: created });
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error ? err.message : 'App benchmark analysis failed',
      });
    }
  });

  async function resolveAndVerifyPublicHost(hostname: string): Promise<void> {
    const records = await dns.promises.lookup(hostname, { all: true });
    if (!records || records.length === 0) {
      throw new Error('Could not resolve external host.');
    }
    for (const rec of records) {
      if (!isSafeResolvedIp(rec.address)) {
        throw new Error('Blocked connection to private or local network address.');
      }
    }
  }

  async function linkAndUnderstandExternalApp(
    targetStore: AppStore,
    params: {
      name?: string;
      connectionType: LinkedAppType;
      sourceUrl?: string;
      imageBase64?: string;
      imageMimeType?: string;
    }
  ): Promise<LinkedApp> {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error(
        'GEMINI_API_KEY is not configured. Add it in Settings > Secrets to link and understand external apps.'
      );
    }

    const ai = getGeminiClient();
    const v1betaAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    let safeUrl: string | undefined;
    let derivedName = params.name?.trim() || '';
    let samplePreview: string | undefined;
    let rawContextNotes = '';

    let apiExtracted: {
      appFunctions: AppFunctionRecord[];
      workingRelations: AppWorkingRelation[];
    } = { appFunctions: [], workingRelations: [] };

    if (params.connectionType === 'url' || params.connectionType === 'api_feed') {
      const check = validateExternalAppUrl(params.sourceUrl ?? '');
      if (!check.ok) {
        throw new Error(check.error);
      }
      safeUrl = check.normalizedUrl;
      if (!derivedName) {
        derivedName = deriveAppNameFromUrl(safeUrl);
      }

      if (params.connectionType === 'api_feed') {
        await resolveAndVerifyPublicHost(check.hostname);
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        try {
          const feedRes = await fetch(safeUrl, {
            method: 'GET',
            redirect: 'manual',
            signal: controller.signal,
            headers: {
              Accept: 'application/json, text/plain;q=0.9',
              'User-Agent': 'CricAgent-Connector/1.0',
            },
          });
          if (feedRes.status >= 300 && feedRes.status < 400) {
            throw new Error(
              'Direct feed endpoint returned a redirect; please provide the final public JSON endpoint URL.'
            );
          }
          if (!feedRes.ok) {
            throw new Error(`Feed endpoint returned HTTP ${feedRes.status}`);
          }
          const rawText = await feedRes.text();
          samplePreview = rawText.slice(0, 1200);
          rawContextNotes = `Live API / JSON Feed Payload Sample from ${safeUrl}:\n${rawText.slice(0, 4000)}`;
          try {
            const parsedFeed = JSON.parse(rawText);
            apiExtracted = extractApiFeedAppFunctions(
              derivedName || 'API Feed',
              parsedFeed,
              safeUrl
            );
          } catch {
            // Non-JSON text payload still inspected via rawContextNotes
          }
        } finally {
          clearTimeout(timer);
        }
      } else {
        // URL inspection via Gemini URL Context (with Google Search fallback)
        const urlInspectPrompt = `Inspect and understand the application at ${safeUrl}${derivedName ? ` (${derivedName})` : ''}. Summarize what the app does, its main functions/modules/workflows, working relationships between components, and its gaps vs an AI-powered live cricket scoring & broadcasting platform.`;
        try {
          const urlResp = await v1betaAi.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: urlInspectPrompt,
            config: { tools: [{ urlContext: {} }] },
          });
          rawContextNotes = (urlResp.text ?? '').trim();
        } catch {
          // Fallback to Google Search grounding if urlContext cannot read the page directly
          try {
            const searchResp = await v1betaAi.models.generateContent({
              model: 'gemini-4-hydrogen',
              contents: urlInspectPrompt,
              config: { tools: [{ googleSearch: {} }] },
            });
            rawContextNotes = (searchResp.text ?? '').trim();
          } catch {
            rawContextNotes = `Target URL: ${safeUrl}. App Name: ${derivedName}.`;
          }
        }
      }
    } else if (params.connectionType === 'screenshot') {
      const cleanImg = stripDataUrlPrefix(params.imageBase64 ?? '');
      if (!cleanImg || cleanImg.length > 8 * 1024 * 1024) {
        throw new Error('A valid screenshot image (under 6MB) is required.');
      }
      const allowedImageMimes = ['image/png', 'image/jpeg', 'image/webp'];
      const safeMime = allowedImageMimes.includes(params.imageMimeType ?? '')
        ? (params.imageMimeType as string)
        : 'image/png';
      if (!derivedName) {
        derivedName = 'Uploaded App Screenshot';
      }

      const visionResp = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            { inlineData: { mimeType: safeMime, data: cleanImg } },
            {
              text: `Analyze this application screenshot (${derivedName}). Describe the app's purpose, UI layout, visible functions/actions, working relationships between panels/data, and what gaps exist compared to an AI cricket scoring & broadcasting platform.`,
            },
          ],
        },
      });
      rawContextNotes = (visionResp.text ?? '').trim();
    }

    let structured: {
      appName?: string;
      category?: string;
      understoodSummaryEn?: string;
      understoodSummaryUr?: string;
      architectureNotesEn?: string;
      architectureNotesUr?: string;
      detectedFeatures?: string[];
      appFunctions?: Array<{
        name?: string;
        category?: string;
        purposeEn?: string;
        purposeUr?: string;
        locationOrEndpoint?: string;
      }>;
      workingRelations?: Array<{
        source?: string;
        relation?: string;
        target?: string;
        descriptionEn?: string;
        descriptionUr?: string;
      }>;
      gapsVsUs?: string[];
      liveScoringScore?: number;
      broadcastScore?: number;
      analyticsScore?: number;
      statsAutomationScore?: number;
    } = {};

    try {
      structured = await generateJsonWithFallback(ai, {
        contents: `Structure what our AI Agent just understood about this linked app so it can store an isolated permanent knowledge vault for THIS app alone.
App Name Hint: "${derivedName}"
Connection Type: "${params.connectionType}"
Source URL: "${safeUrl ?? 'Uploaded Screenshot'}"
Inspection Notes:
${rawContextNotes || 'No extra inspection notes; infer carefully from app name and type.'}

Return concise JSON (keep strings crisp under 20 words each) with:
- appName (clean product name)
- category (e.g. "Live Cricket Scorer", "Sports Broadcast", "JSON Score Feed", etc.)
- understoodSummaryEn (1-2 concise sentences)
- understoodSummaryUr (1-2 concise Urdu sentences)
- architectureNotesEn (1 concise sentence on internal data flow)
- architectureNotesUr (1 concise Urdu sentence on internal data flow)
- detectedFeatures (3-5 short strings)
- appFunctions (3-5 key functions/capabilities: name, category, purposeEn, purposeUr, optional locationOrEndpoint)
- workingRelations (2-4 component relationships inside THIS app: source, relation, target, descriptionEn, descriptionUr)
- gapsVsUs (2-3 short gaps vs CricAgent Studio)
- liveScoringScore, broadcastScore, analyticsScore, statsAutomationScore (integers 40-98).`,
        config: {
          maxOutputTokens: 4096,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              appName: { type: Type.STRING },
              category: { type: Type.STRING },
              understoodSummaryEn: { type: Type.STRING },
              understoodSummaryUr: { type: Type.STRING },
              architectureNotesEn: { type: Type.STRING },
              architectureNotesUr: { type: Type.STRING },
              detectedFeatures: { type: Type.ARRAY, items: { type: Type.STRING } },
              appFunctions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    category: { type: Type.STRING },
                    purposeEn: { type: Type.STRING },
                    purposeUr: { type: Type.STRING },
                    locationOrEndpoint: { type: Type.STRING },
                  },
                  required: ['name', 'category', 'purposeEn', 'purposeUr'],
                },
              },
              workingRelations: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    source: { type: Type.STRING },
                    relation: { type: Type.STRING },
                    target: { type: Type.STRING },
                    descriptionEn: { type: Type.STRING },
                    descriptionUr: { type: Type.STRING },
                  },
                  required: ['source', 'relation', 'target', 'descriptionEn', 'descriptionUr'],
                },
              },
              gapsVsUs: { type: Type.ARRAY, items: { type: Type.STRING } },
              liveScoringScore: { type: Type.INTEGER },
              broadcastScore: { type: Type.INTEGER },
              analyticsScore: { type: Type.INTEGER },
              statsAutomationScore: { type: Type.INTEGER },
            },
            required: [
              'appName',
              'category',
              'understoodSummaryEn',
              'understoodSummaryUr',
              'detectedFeatures',
              'appFunctions',
              'workingRelations',
              'gapsVsUs',
            ],
          },
        },
      });
    } catch {
      structured = {
        appName: derivedName,
        category:
          params.connectionType === 'api_feed'
            ? 'JSON API Data Feed'
            : params.connectionType === 'screenshot'
              ? 'Visual App Screen'
              : 'External Web App',
        understoodSummaryEn:
          apiExtracted.appFunctions.length > 0
            ? `Linked ${derivedName} API feed (${apiExtracted.appFunctions.length} endpoints/fields mapped cleanly into its own vault).`
            : `Linked ${derivedName} via ${params.connectionType} and stored its inspected metadata in an isolated vault.`,
        understoodSummaryUr:
          apiExtracted.appFunctions.length > 0
            ? `${derivedName} کی API فیڈ لنک کر کے ${apiExtracted.appFunctions.length} فنکشنز الگ والٹ میں محفوظ کر لیے گئے ہیں۔`
            : `${derivedName} کو ${params.connectionType} کے ذریعے لنک کر کے الگ میموری والٹ میں محفوظ کر لیا گیا ہے۔`,
        architectureNotesEn: `${derivedName} operates via its own isolated ${params.connectionType} workflow.`,
        architectureNotesUr: `${derivedName} کا ڈیٹا فلو اور فنکشنز دوسری ایپس سے مکمل الگ محفوظ ہیں۔`,
        detectedFeatures:
          apiExtracted.appFunctions.length > 0
            ? apiExtracted.appFunctions.slice(0, 5).map((f) => f.purposeEn)
            : [`Connected via ${params.connectionType}`, 'Isolated knowledge partition'],
        appFunctions: apiExtracted.appFunctions,
        workingRelations: apiExtracted.workingRelations,
        gapsVsUs: ['Missing CricAgent bilingual AI scoring & TV overlay automation'],
      };
    }

    const finalName =
      params.name?.trim() || structured.appName?.trim() || derivedName || 'Linked App';
    const recordId = `linked_${Date.now()}`;
    const existingIdx = targetStore.linkedApps.findIndex(
      (a) =>
        (safeUrl && a.sourceUrl === safeUrl) ||
        a.name.toLowerCase() === finalName.toLowerCase()
    );
    const resolvedId =
      existingIdx !== -1 ? targetStore.linkedApps[existingIdx].id : recordId;
    const isolatedNamespace =
      (existingIdx !== -1 && targetStore.linkedApps[existingIdx].isolatedNamespace) ||
      buildIsolatedNamespace('app', finalName, resolvedId);

    const structuredFunctions: AppFunctionRecord[] = (structured.appFunctions ?? [])
      .filter((f) => f && typeof f.name === 'string' && f.name.trim())
      .slice(0, 10)
      .map((f, idx) => ({
        id: `${isolatedNamespace}_fn_${idx + 1}`,
        name: f.name!.trim().slice(0, 72),
        category: f.category?.trim().slice(0, 32) || 'core',
        purposeEn: f.purposeEn?.trim().slice(0, 220) || f.name!.trim(),
        purposeUr: f.purposeUr?.trim().slice(0, 220) || f.name!.trim(),
        ...(f.locationOrEndpoint?.trim()
          ? { locationOrEndpoint: f.locationOrEndpoint.trim().slice(0, 140) }
          : {}),
      }));

    const combinedFunctions: AppFunctionRecord[] = [...apiExtracted.appFunctions];
    for (const sf of structuredFunctions) {
      if (!combinedFunctions.some((x) => x.name.toLowerCase() === sf.name.toLowerCase())) {
        combinedFunctions.push(sf);
      }
    }

    const structuredRelations: AppWorkingRelation[] = (structured.workingRelations ?? [])
      .filter((r) => r && r.source?.trim() && r.target?.trim())
      .slice(0, 8)
      .map((r) => ({
        source: r.source!.trim().slice(0, 64),
        relation: r.relation?.trim().slice(0, 32) || 'interacts_with',
        target: r.target!.trim().slice(0, 64),
        descriptionEn:
          r.descriptionEn?.trim().slice(0, 220) ||
          `${r.source!.trim()} connects to ${r.target!.trim()}`,
        descriptionUr:
          r.descriptionUr?.trim().slice(0, 220) ||
          `${r.source!.trim()} اور ${r.target!.trim()} آپس میں منسلک ہیں`,
      }));

    const combinedRelations: AppWorkingRelation[] = [
      ...apiExtracted.workingRelations,
      ...structuredRelations,
    ].slice(0, 12);

    const linkedRecord: LinkedApp = ensureLinkedAppIsolation({
      id: resolvedId,
      name: finalName,
      connectionType: params.connectionType,
      ...(safeUrl ? { sourceUrl: safeUrl } : {}),
      category: structured.category?.trim() || 'Connected App',
      status: 'linked',
      isolatedNamespace,
      understoodSummaryEn:
        structured.understoodSummaryEn?.trim() ||
        `Linked ${finalName} via ${params.connectionType}.`,
      understoodSummaryUr:
        structured.understoodSummaryUr?.trim() ||
        `${finalName} کو کامیابی سے لنک کر کے اس کے فیچرز سمجھ لیے گئے ہیں۔`,
      ...(structured.architectureNotesEn?.trim()
        ? { architectureNotesEn: structured.architectureNotesEn.trim().slice(0, 400) }
        : {}),
      ...(structured.architectureNotesUr?.trim()
        ? { architectureNotesUr: structured.architectureNotesUr.trim().slice(0, 400) }
        : {}),
      detectedFeatures: (structured.detectedFeatures ?? []).slice(0, 6),
      appFunctions: combinedFunctions.slice(0, 12),
      workingRelations: combinedRelations,
      memoryNotes:
        existingIdx !== -1 ? targetStore.linkedApps[existingIdx].memoryNotes ?? [] : [],
      gapsVsUs: (structured.gapsVsUs ?? []).slice(0, 4),
      ...(samplePreview ? { sampleDataPreview: samplePreview } : {}),
      lastSyncedAt: new Date().toISOString(),
    });

    if (existingIdx !== -1) {
      targetStore.linkedApps[existingIdx] = linkedRecord;
    } else {
      targetStore.linkedApps.unshift(linkedRecord);
    }

    const benchEntry: BenchmarkApp = {
      id: `bench_${Date.now()}`,
      appName: finalName,
      category: `${linkedRecord.category} · Linked (${params.connectionType})`,
      liveScoringScore: Number(structured.liveScoringScore ?? 82),
      broadcastScore: Number(structured.broadcastScore ?? 75),
      analyticsScore: Number(structured.analyticsScore ?? 80),
      statsAutomationScore: Number(structured.statsAutomationScore ?? 82),
      strengths:
        linkedRecord.detectedFeatures.length > 0
          ? linkedRecord.detectedFeatures.slice(0, 3)
          : ['Linked & analyzed live'],
      gaps:
        linkedRecord.gapsVsUs.length > 0
          ? linkedRecord.gapsVsUs.slice(0, 3)
          : ['Missing bilingual AI voice & self-upgrading tools'],
      verdictEn: linkedRecord.understoodSummaryEn,
      verdictUr: linkedRecord.understoodSummaryUr,
      analyzedAt: linkedRecord.lastSyncedAt,
    };

    const benchIdx = targetStore.benchmarks.findIndex(
      (b) => b.appName.toLowerCase() === finalName.toLowerCase()
    );
    if (benchIdx !== -1) {
      targetStore.benchmarks[benchIdx] = {
        ...benchEntry,
        id: targetStore.benchmarks[benchIdx].id,
      };
    } else {
      targetStore.benchmarks.unshift(benchEntry);
    }

    return linkedRecord;
  }

  // Link & Understand an external app (URL, Screenshot, or Public JSON/API Feed)
  app.post('/api/apps/link', async (req, res) => {
    store = normalizeStore(store);
    try {
      const { name, connectionType, sourceUrl, imageBase64, imageMimeType } =
        req.body as {
          name?: string;
          connectionType?: LinkedAppType;
          sourceUrl?: string;
          imageBase64?: string;
          imageMimeType?: string;
        };

      const safeType: LinkedAppType =
        connectionType === 'screenshot' || connectionType === 'api_feed'
          ? connectionType
          : 'url';

      const linkedApp = await linkAndUnderstandExternalApp(store, {
        name,
        connectionType: safeType,
        sourceUrl,
        imageBase64,
        imageMimeType,
      });

      store.agentState.commandLogs.unshift({
        id: `log_${Date.now()}`,
        command: `Link app: ${linkedApp.name} (${linkedApp.connectionType})`,
        language: 'en',
        reply: `${linkedApp.name} linked and understood (${linkedApp.detectedFeatures.length} features detected).`,
        executedActions: [
          `Linked app: ${linkedApp.name}`,
          `Connection mode: ${linkedApp.connectionType}`,
          'Updated Linked Apps registry & Benchmark matrix',
        ],
        timestamp: new Date().toISOString(),
        status: 'success',
      });

      saveStore(store);
      res.json({ store, linkedApp });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Failed to link external app';
      const isValidation =
        msg.includes('required') ||
        msg.includes('valid') ||
        msg.includes('allowed') ||
        msg.includes('Private') ||
        msg.includes('Local') ||
        msg.includes('Blocked') ||
        msg.includes('credentials');
      res.status(isValidation ? 400 : 502).json({ error: msg });
    }
  });

  // Re-sync a linked URL or API feed app
  app.post('/api/apps/sync', async (req, res) => {
    store = normalizeStore(store);
    try {
      const { appId } = req.body as { appId?: string };
      const existing = store.linkedApps.find((a) => a.id === appId);
      if (!existing) {
        res.status(404).json({ error: 'Linked app not found.' });
        return;
      }
      if (existing.connectionType === 'screenshot') {
        existing.lastSyncedAt = new Date().toISOString();
        saveStore(store);
        res.json({ store, linkedApp: existing });
        return;
      }
      const synced = await linkAndUnderstandExternalApp(store, {
        name: existing.name,
        connectionType: existing.connectionType,
        sourceUrl: existing.sourceUrl,
      });
      saveStore(store);
      res.json({ store, linkedApp: synced });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Failed to sync linked app',
      });
    }
  });

  // Unlink an external app
  app.post('/api/apps/unlink', (req, res) => {
    store = normalizeStore(store);
    const { appId } = req.body as { appId?: string };
    const idx = store.linkedApps.findIndex((a) => a.id === appId);
    if (idx === -1) {
      res.status(404).json({ error: 'Linked app not found.' });
      return;
    }
    store.linkedApps.splice(idx, 1);
    saveStore(store);
    res.json({ store });
  });

  // Pin or remove a permanent isolated memory note inside a single LinkedApp's vault
  app.post('/api/apps/memory/note', (req, res) => {
    store = normalizeStore(store);
    const { appId, action, note, noteIndex } = req.body as {
      appId?: string;
      action?: 'add' | 'remove';
      note?: string;
      noteIndex?: number;
    };
    const appItem = store.linkedApps.find((a) => a.id === appId);
    if (!appItem) {
      res.status(404).json({ error: 'Linked app not found.' });
      return;
    }
    const notes = Array.isArray(appItem.memoryNotes)
      ? [...appItem.memoryNotes]
      : [];
    if (action === 'remove') {
      if (typeof noteIndex === 'number' && noteIndex >= 0 && noteIndex < notes.length) {
        notes.splice(noteIndex, 1);
      }
    } else {
      const clean = note?.trim().slice(0, 240);
      if (!clean) {
        res.status(400).json({ error: 'Memory note text is required.' });
        return;
      }
      if (!notes.some((n) => n.toLowerCase() === clean.toLowerCase())) {
        notes.unshift(clean);
      }
    }
    appItem.memoryNotes = notes.slice(0, 15);
    saveStore(store);
    res.json({ store, linkedApp: appItem });
  });

  // --- App Repository Connector (Confined Workspace, Direct Function Reader, Goal Updates & Comparison) ---
  const REPOS_ROOT = path.resolve(DATA_DIR, 'repos');

  function resolveRepoDir(repoId: string): string {
    const safeId = sanitizeRepoId(repoId);
    const resolved = path.resolve(REPOS_ROOT, safeId);
    if (!resolved.startsWith(REPOS_ROOT + path.sep)) {
      throw new Error('Invalid repository workspace path.');
    }
    return resolved;
  }

  function resolveRepoFilePath(repoId: string, relPath: string): {
    safeRelPath: string;
    absPath: string;
  } {
    const safeRel = sanitizeRepoRelativePath(relPath);
    if (!safeRel) {
      throw new Error('Invalid relative file path inside repository.');
    }
    const repoDir = resolveRepoDir(repoId);
    const absPath = path.resolve(repoDir, safeRel);
    if (!absPath.startsWith(repoDir + path.sep)) {
      throw new Error('Path traversal outside repository workspace is blocked.');
    }
    return { safeRelPath: safeRel, absPath };
  }

  function scanRepoWorkspace(repoId: string): {
    filePaths: string[];
    functions: RepoFunctionInfo[];
    workingRelations: AppWorkingRelation[];
  } {
    const repoDir = resolveRepoDir(repoId);
    if (!fs.existsSync(repoDir)) {
      return { filePaths: [], functions: [], workingRelations: [] };
    }
    const filePaths: string[] = [];
    const functions: RepoFunctionInfo[] = [];
    const collectedFiles: Array<{ path: string; content: string }> = [];

    const walk = (dir: string) => {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (!full.startsWith(repoDir + path.sep)) continue;
        if (entry.isDirectory()) {
          walk(full);
        } else if (entry.isFile()) {
          const rel = path.relative(repoDir, full).replace(/\\/g, '/');
          if (!isInspectableCodeFile(rel)) continue;
          filePaths.push(rel);
          const content = fs.readFileSync(full, 'utf8');
          collectedFiles.push({ path: rel, content });
          functions.push(...extractFunctionsFromSource(rel, content));
        }
      }
    };
    walk(repoDir);
    filePaths.sort();
    const workingRelations = extractRepoWorkingRelations(collectedFiles, functions);
    return { filePaths, functions, workingRelations };
  }

  async function fetchGitHubRepoToWorkspace(
    repoId: string,
    repoUrl: string,
    requestedBranch?: string
  ): Promise<{
    owner: string;
    repoName: string;
    branch: string;
    normalizedUrl: string;
    filePaths: string[];
    functions: RepoFunctionInfo[];
    workingRelations: AppWorkingRelation[];
  }> {
    const parsed = parseGitHubRepoUrl(repoUrl);
    if (!parsed.ok) {
      throw new Error(parsed.error);
    }

    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'CricAgent-RepoConnector',
    };
    if (process.env.GITHUB_TOKEN) {
      headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
    }

    let branch = requestedBranch?.trim() || parsed.branch;
    if (branch && (branch.includes('..') || !/^[a-zA-Z0-9._/-]+$/.test(branch))) {
      throw new Error('Invalid GitHub branch name.');
    }

    if (!branch) {
      const metaRes = await fetch(
        `https://api.github.com/repos/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(parsed.repo)}`,
        { headers, redirect: 'manual', signal: AbortSignal.timeout(7000) }
      );
      if (!metaRes.ok) {
        throw new Error(
          `GitHub repository lookup failed (${metaRes.status}). Make sure the repository is public.`
        );
      }
      const meta = (await metaRes.json()) as { default_branch?: string };
      branch = meta.default_branch || 'main';
    }

    const treeRes = await fetch(
      `https://api.github.com/repos/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(parsed.repo)}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
      { headers, redirect: 'manual', signal: AbortSignal.timeout(8000) }
    );
    if (!treeRes.ok) {
      throw new Error(
        `Could not read repository file tree on branch "${branch}" (${treeRes.status}).`
      );
    }

    const treeData = (await treeRes.json()) as {
      tree?: Array<{ path?: string; type?: string; size?: number }>;
    };

    const candidateFiles = (treeData.tree ?? [])
      .filter(
        (item) =>
          item.type === 'blob' &&
          typeof item.path === 'string' &&
          (item.size ?? 0) <= 150000 &&
          isInspectableCodeFile(item.path)
      )
      .sort(
        (a, b) =>
          scoreRepoFilePriority(b.path!) - scoreRepoFilePriority(a.path!)
      )
      .slice(0, 16);

    if (candidateFiles.length === 0) {
      throw new Error(
        'No supported source code files (.ts, .tsx, .js, .py, .go, etc.) were found in this repository.'
      );
    }

    const repoDir = resolveRepoDir(repoId);
    fs.mkdirSync(repoDir, { recursive: true });

    for (const item of candidateFiles) {
      const relPath = item.path!;
      const safeTarget = resolveRepoFilePath(repoId, relPath);
      const encodedPath = safeTarget.safeRelPath
        .split('/')
        .map((s) => encodeURIComponent(s))
        .join('/');
      const rawUrl = `https://raw.githubusercontent.com/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(parsed.repo)}/${encodeURIComponent(branch)}/${encodedPath}`;
      const fileRes = await fetch(rawUrl, {
        headers: { 'User-Agent': 'CricAgent-RepoConnector' },
        redirect: 'manual',
        signal: AbortSignal.timeout(6000),
      });
      if (!fileRes.ok) continue;
      const content = (await fileRes.text()).slice(0, 150000);
      fs.mkdirSync(path.dirname(safeTarget.absPath), { recursive: true });
      fs.writeFileSync(safeTarget.absPath, content, 'utf8');
    }

    const scanned = scanRepoWorkspace(repoId);
    return {
      owner: parsed.owner,
      repoName: parsed.repo,
      branch,
      normalizedUrl: parsed.normalizedUrl,
      filePaths: scanned.filePaths,
      functions: scanned.functions,
      workingRelations: scanned.workingRelations,
    };
  }

  async function runRepoGoalTask(
    targetStore: AppStore,
    repo: ConnectedRepo,
    mode: 'compare' | 'update',
    goalInput: string,
    targetFilePath?: string
  ): Promise<{
    comparison?: RepoComparisonReport;
    updateRecord?: RepoUpdateRecord;
  }> {
    const ai = getGeminiClient();
    const activeGoal = targetStore.agentState.memory
      ? getActiveGoal(targetStore.agentState.memory)
      : undefined;
    const effectiveGoal =
      goalInput.trim() ||
      activeGoal?.title ||
      (mode === 'compare'
        ? 'Compare functions and architecture against CricAgent Studio'
        : 'Add a useful helper update aligned with app quality');

    const repoDir = resolveRepoDir(repo.id);
    const chosenFiles =
      targetFilePath && repo.filePaths.includes(targetFilePath)
        ? [
            targetFilePath,
            ...repo.filePaths.filter((p) => p !== targetFilePath).slice(0, 4),
          ]
        : repo.filePaths.slice(0, 5);

    const fileSnippets = chosenFiles
      .map((rel) => {
        try {
          const { absPath } = resolveRepoFilePath(repo.id, rel);
          if (!fs.existsSync(absPath)) return '';
          const txt = fs.readFileSync(absPath, 'utf8').slice(0, 4500);
          return `--- FILE: ${rel} ---\n${txt}`;
        } catch {
          return '';
        }
      })
      .filter(Boolean)
      .join('\n\n');

    const fnCatalog = repo.functions
      .slice(0, 40)
      .map((f) => `- ${f.filePath}:${f.line} -> ${f.kind} ${f.name}(${f.params})`)
      .join('\n');

    if (mode === 'compare') {
      const prompt = `You are CricAgent Studio's Senior Code & Repository Architect (v${targetStore.agentState.version}).
Analyze the connected external repository "${repo.name}" and perform a concrete comparative review against CricAgent Studio strictly according to the user's goal.

User Command Goal: "${effectiveGoal}"
${activeGoal ? `Locked Memory Goal: "${activeGoal.title}"` : ''}

Our App (CricAgent Studio) Capabilities:
${targetStore.agentState.capabilities.join(', ')}

Connected Repository Parsed Functions (${repo.functions.length}):
${fnCatalog || 'None'}

Connected Repository Source Files:
${fileSnippets || `Workspace dir: ${repoDir}`}

Provide a structured bilingual comparison (English + Urdu) listing:
- summaryEn, summaryUr (focused directly on the user's goal)
- repoStrengths (2-4 concrete points referencing real functions/files)
- repoGaps (2-4 concrete gaps or differences vs CricAgent Studio)
- recommendedUpdates (2-4 concrete updates or improvements aligned with the goal).`;

      const parsed = await generateJsonWithFallback<{
        summaryEn?: string;
        summaryUr?: string;
        repoStrengths?: string[];
        repoGaps?: string[];
        recommendedUpdates?: string[];
      }>(ai, {
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summaryEn: { type: Type.STRING },
              summaryUr: { type: Type.STRING },
              repoStrengths: { type: Type.ARRAY, items: { type: Type.STRING } },
              repoGaps: { type: Type.ARRAY, items: { type: Type.STRING } },
              recommendedUpdates: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            required: [
              'summaryEn',
              'summaryUr',
              'repoStrengths',
              'repoGaps',
              'recommendedUpdates',
            ],
          },
        },
      });

      const report: RepoComparisonReport = {
        goal: effectiveGoal,
        summaryEn: parsed.summaryEn || `Compared ${repo.name} for goal: ${effectiveGoal}`,
        summaryUr:
          parsed.summaryUr ||
          `مقصد "${effectiveGoal}" کے مطابق ${repo.name} کا تقابلی جائزہ مکمل کر لیا گیا۔`,
        repoStrengths: parsed.repoStrengths ?? [],
        repoGaps: parsed.repoGaps ?? [],
        recommendedUpdates: parsed.recommendedUpdates ?? [],
        analyzedAt: new Date().toISOString(),
      };
      repo.lastComparison = report;
      return { comparison: report };
    }

    // mode === 'update'
    const fallbackTarget = chosenFiles[0] || 'src/agent_update.ts';
    const selectedRel =
      sanitizeRepoRelativePath(targetFilePath || fallbackTarget) || fallbackTarget;
    const { safeRelPath, absPath } = resolveRepoFilePath(repo.id, selectedRel);
    const beforeContent = fs.existsSync(absPath)
      ? fs.readFileSync(absPath, 'utf8')
      : '';

    const updatePrompt = `You are CricAgent Studio's Autonomous Repository Engineer.
The user connected the repository "${repo.name}" and gave this exact goal/command:
"${effectiveGoal}"

Target File to update (or create cleanly if new): ${safeRelPath}
Existing Functions in Repo:
${fnCatalog || 'None'}

Current Content of ${safeRelPath}:
\`\`\`
${beforeContent.slice(0, 9000)}
\`\`\`

Write the COMPLETE updated source code for ${safeRelPath} implementing the user's goal cleanly while preserving existing working exports/functions.
Return JSON with:
- targetFilePath: "${safeRelPath}" (or a clean relative file path inside the repo if a new module file is clearly required)
- updatedContent: full valid source file text (no markdown backticks)
- summaryEn: 1-2 sentence explanation of the added/updated function(s)
- summaryUr: 1-2 sentence Urdu explanation of the update.`;

    const parsed = await generateJsonWithFallback<{
      targetFilePath?: string;
      updatedContent?: string;
      summaryEn?: string;
      summaryUr?: string;
    }>(ai, {
      contents: updatePrompt,
      config: {
        maxOutputTokens: 8192,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            targetFilePath: { type: Type.STRING },
            updatedContent: { type: Type.STRING },
            summaryEn: { type: Type.STRING },
            summaryUr: { type: Type.STRING },
          },
          required: ['updatedContent', 'summaryEn', 'summaryUr'],
        },
      },
    });

    if (!parsed.updatedContent?.trim()) {
      throw new Error('AI returned empty repository update code.');
    }

    const finalTarget = resolveRepoFilePath(
      repo.id,
      parsed.targetFilePath || safeRelPath
    );
    const prevText = fs.existsSync(finalTarget.absPath)
      ? fs.readFileSync(finalTarget.absPath, 'utf8')
      : '';

    fs.mkdirSync(path.dirname(finalTarget.absPath), { recursive: true });
    fs.writeFileSync(
      finalTarget.absPath,
      parsed.updatedContent.slice(0, 150000),
      'utf8'
    );

    const rescanned = scanRepoWorkspace(repo.id);
    repo.filePaths = rescanned.filePaths;
    repo.filesCount = rescanned.filePaths.length;
    repo.functions = rescanned.functions;
    repo.workingRelations = rescanned.workingRelations;
    repo.architectureNotesEn = `${repo.name} (${rescanned.filePaths.length} code files, ${rescanned.functions.length} functions, ${rescanned.workingRelations.length} mapped working relations).`;
    repo.architectureNotesUr = `${repo.name} ریپوزٹری میں ${rescanned.filePaths.length} فائلیں، ${rescanned.functions.length} فنکشنز اور ${rescanned.workingRelations.length} ورکنگ ریلیشنز محفوظ ہیں۔`;
    repo.lastSyncedAt = new Date().toISOString();

    const updateRecord: RepoUpdateRecord = {
      id: `repoupd_${Date.now()}`,
      goal: effectiveGoal,
      filePath: finalTarget.safeRelPath,
      summaryEn:
        parsed.summaryEn || `Updated ${finalTarget.safeRelPath} for goal.`,
      summaryUr:
        parsed.summaryUr ||
        `مقصد کے مطابق ${finalTarget.safeRelPath} میں نیا اپڈیٹ شامل کر دیا گیا۔`,
      beforePreview: prevText.slice(0, 600),
      afterPreview: parsed.updatedContent.slice(0, 900),
      appliedAt: new Date().toISOString(),
    };
    repo.updates = [updateRecord, ...(repo.updates ?? [])].slice(0, 20);
    return { updateRecord };
  }

  // Connect a GitHub repository URL or uploaded/pasted local app code files
  app.post('/api/repos/connect', async (req, res) => {
    store = normalizeStore(store);
    try {
      const { name, sourceType, repoUrl, branch, files } = req.body as {
        name?: string;
        sourceType?: 'github' | 'uploaded_files';
        repoUrl?: string;
        branch?: string;
        files?: Array<{ path: string; content: string }>;
      };

      const mode = sourceType === 'uploaded_files' ? 'uploaded_files' : 'github';
      const repoId = sanitizeRepoId(
        `repo_${Date.now()}_${name || (repoUrl ? path.basename(repoUrl) : 'app')}`
      );

      let connected: ConnectedRepo;

      if (mode === 'github') {
        if (!repoUrl?.trim()) {
          res.status(400).json({ error: 'GitHub repository URL is required.' });
          return;
        }
        const synced = await fetchGitHubRepoToWorkspace(
          repoId,
          repoUrl,
          branch
        );
        const displayName = name?.trim() || `${synced.owner}/${synced.repoName}`;
        connected = ensureConnectedRepoIsolation({
          id: repoId,
          name: displayName,
          sourceType: 'github',
          repoUrl: synced.normalizedUrl,
          owner: synced.owner,
          repoName: synced.repoName,
          branch: synced.branch,
          isolatedNamespace: buildIsolatedNamespace('repo', displayName, repoId),
          filesCount: synced.filePaths.length,
          filePaths: synced.filePaths,
          functions: synced.functions,
          workingRelations: synced.workingRelations,
          architectureNotesEn: `${displayName} (${synced.filePaths.length} code files, ${synced.functions.length} functions, ${synced.workingRelations.length} mapped working relations).`,
          architectureNotesUr: `${displayName} ریپوزٹری میں ${synced.filePaths.length} فائلیں، ${synced.functions.length} فنکشنز اور ${synced.workingRelations.length} ورکنگ ریلیشنز محفوظ ہیں۔`,
          memoryNotes: [],
          updates: [],
          lastSyncedAt: new Date().toISOString(),
        });
      } else {
        if (!Array.isArray(files) || files.length === 0) {
          res.status(400).json({ error: 'At least one repository code file is required.' });
          return;
        }
        const repoDir = resolveRepoDir(repoId);
        fs.mkdirSync(repoDir, { recursive: true });
        let written = 0;

        for (const f of files.slice(0, 25)) {
          if (!f?.path || typeof f.content !== 'string') continue;
          const safeTarget = resolveRepoFilePath(repoId, f.path);
          if (!isInspectableCodeFile(safeTarget.safeRelPath)) continue;
          fs.mkdirSync(path.dirname(safeTarget.absPath), { recursive: true });
          fs.writeFileSync(
            safeTarget.absPath,
            f.content.slice(0, 150000),
            'utf8'
          );
          written += 1;
        }

        if (written === 0) {
          fs.rmSync(repoDir, { recursive: true, force: true });
          res.status(400).json({
            error:
              'No valid code files (.ts, .tsx, .js, .py, .go, etc.) were provided.',
          });
          return;
        }

        const scanned = scanRepoWorkspace(repoId);
        const localName = name?.trim() || 'Local App Repository';
        connected = ensureConnectedRepoIsolation({
          id: repoId,
          name: localName,
          sourceType: 'uploaded_files',
          branch: branch?.trim() || 'main',
          isolatedNamespace: buildIsolatedNamespace('repo', localName, repoId),
          filesCount: scanned.filePaths.length,
          filePaths: scanned.filePaths,
          functions: scanned.functions,
          workingRelations: scanned.workingRelations,
          architectureNotesEn: `${localName} (${scanned.filePaths.length} code files, ${scanned.functions.length} functions, ${scanned.workingRelations.length} mapped working relations).`,
          architectureNotesUr: `${localName} میں ${scanned.filePaths.length} فائلیں، ${scanned.functions.length} فنکشنز اور ${scanned.workingRelations.length} ورکنگ ریلیشنز محفوظ ہیں۔`,
          memoryNotes: [],
          updates: [],
          lastSyncedAt: new Date().toISOString(),
        });
      }

      store.connectedRepos = [connected, ...store.connectedRepos];
      store.agentState.commandLogs.unshift({
        id: `log_${Date.now()}`,
        command: `Connect repository: ${connected.name}`,
        language: 'en',
        reply: `Connected "${connected.name}" (${connected.filesCount} files) into isolated vault ${connected.isolatedNamespace} with ${connected.functions.length} functions & ${connected.workingRelations?.length ?? 0} working relations.`,
        executedActions: [
          `Connected repository: ${connected.name}`,
          `Parsed ${connected.functions.length} functions & ${connected.workingRelations?.length ?? 0} working relations`,
        ],
        timestamp: new Date().toISOString(),
        status: 'success',
      });
      saveStore(store);
      res.json({ store, repo: connected });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Failed to connect repository';
      const isValidation =
        msg.includes('required') ||
        msg.includes('valid') ||
        msg.includes('allowed') ||
        msg.includes('Invalid') ||
        msg.includes('supported') ||
        msg.includes('traversal');
      res.status(isValidation ? 400 : 502).json({ error: msg });
    }
  });

  // Pin or remove a permanent isolated memory note inside a single ConnectedRepo's vault
  app.post('/api/repos/memory/note', (req, res) => {
    store = normalizeStore(store);
    const { repoId, action, note, noteIndex } = req.body as {
      repoId?: string;
      action?: 'add' | 'remove';
      note?: string;
      noteIndex?: number;
    };
    const repo = store.connectedRepos.find((r) => r.id === repoId);
    if (!repo) {
      res.status(404).json({ error: 'Connected repository not found.' });
      return;
    }
    const notes = Array.isArray(repo.memoryNotes) ? [...repo.memoryNotes] : [];
    if (action === 'remove') {
      if (typeof noteIndex === 'number' && noteIndex >= 0 && noteIndex < notes.length) {
        notes.splice(noteIndex, 1);
      }
    } else {
      const clean = note?.trim().slice(0, 240);
      if (!clean) {
        res.status(400).json({ error: 'Memory note text is required.' });
        return;
      }
      if (!notes.some((n) => n.toLowerCase() === clean.toLowerCase())) {
        notes.unshift(clean);
      }
    }
    repo.memoryNotes = notes.slice(0, 15);
    saveStore(store);
    res.json({ store, repo });
  });

  // Re-sync a connected repository and re-read its functions & working relations
  app.post('/api/repos/sync', async (req, res) => {
    store = normalizeStore(store);
    try {
      const { repoId } = req.body as { repoId?: string };
      const repo = store.connectedRepos.find((r) => r.id === repoId);
      if (!repo) {
        res.status(404).json({ error: 'Connected repository not found.' });
        return;
      }

      if (repo.sourceType === 'github' && repo.repoUrl) {
        const synced = await fetchGitHubRepoToWorkspace(
          repo.id,
          repo.repoUrl,
          repo.branch
        );
        repo.filePaths = synced.filePaths;
        repo.filesCount = synced.filePaths.length;
        repo.functions = synced.functions;
        repo.workingRelations = synced.workingRelations;
      } else {
        const scanned = scanRepoWorkspace(repo.id);
        repo.filePaths = scanned.filePaths;
        repo.filesCount = scanned.filePaths.length;
        repo.functions = scanned.functions;
        repo.workingRelations = scanned.workingRelations;
      }
      repo.lastSyncedAt = new Date().toISOString();
      saveStore(store);
      res.json({ store, repo });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Failed to sync repository',
      });
    }
  });

  async function ensureRepoWorkspaceReady(repo: ConnectedRepo): Promise<void> {
    const existing = scanRepoWorkspace(repo.id);
    if (existing.filePaths.length > 0) return;
    if (repo.sourceType === 'github' && repo.repoUrl) {
      const synced = await fetchGitHubRepoToWorkspace(
        repo.id,
        repo.repoUrl,
        repo.branch
      );
      repo.filePaths = synced.filePaths;
      repo.filesCount = synced.filePaths.length;
      repo.functions = synced.functions;
      repo.workingRelations = synced.workingRelations;
      repo.lastSyncedAt = new Date().toISOString();
      saveStore(store);
    }
  }

  // Read exact source code & parsed functions of a file inside a connected repo
  app.post('/api/repos/file', async (req, res) => {
    store = normalizeStore(store);
    try {
      const { repoId, filePath } = req.body as {
        repoId?: string;
        filePath?: string;
      };
      const repo = store.connectedRepos.find((r) => r.id === repoId);
      if (!repo) {
        res.status(404).json({ error: 'Connected repository not found.' });
        return;
      }
      if (!filePath) {
        res.status(400).json({ error: 'filePath is required.' });
        return;
      }
      await ensureRepoWorkspaceReady(repo);
      const target = resolveRepoFilePath(repo.id, filePath);
      if (!fs.existsSync(target.absPath)) {
        res.status(404).json({ error: 'File not found in connected repository.' });
        return;
      }
      const content = fs.readFileSync(target.absPath, 'utf8');
      const functions = extractFunctionsFromSource(target.safeRelPath, content);
      res.json({ filePath: target.safeRelPath, content, functions });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Could not read repository file',
      });
    }
  });

  // Run goal-driven comparative review OR write/add code update in connected repository
  app.post('/api/repos/task', async (req, res) => {
    store = normalizeStore(store);
    try {
      const { repoId, mode, goal, targetFilePath } = req.body as {
        repoId?: string;
        mode?: 'compare' | 'update';
        goal?: string;
        targetFilePath?: string;
      };
      const repo = store.connectedRepos.find((r) => r.id === repoId);
      if (!repo) {
        res.status(404).json({ error: 'Connected repository not found.' });
        return;
      }
      if (!goal?.trim()) {
        res.status(400).json({ error: 'Please specify a goal or instruction.' });
        return;
      }
      await ensureRepoWorkspaceReady(repo);
      const taskMode = mode === 'update' ? 'update' : 'compare';
      const result = await runRepoGoalTask(
        store,
        repo,
        taskMode,
        goal.trim(),
        targetFilePath
      );
      const isUr = /[\u0600-\u06FF]/.test(goal);
      const reply =
        taskMode === 'update'
          ? isUr
            ? result.updateRecord?.summaryUr || 'ریپوزٹری میں نیا اپڈیٹ شامل کر دیا گیا۔'
            : result.updateRecord?.summaryEn || 'Applied goal-driven update to repository.'
          : isUr
            ? result.comparison?.summaryUr || 'ریپوزٹری کا تقابلی جائزہ مکمل ہو گیا۔'
            : result.comparison?.summaryEn || 'Completed comparative repository review.';

      store.agentState.commandLogs.unshift({
        id: `log_${Date.now()}`,
        command: `[Repo: ${repo.name}] ${goal.trim()}`,
        language: isUr ? 'ur' : 'en',
        reply,
        executedActions: [
          taskMode === 'update'
            ? `Updated repo file: ${result.updateRecord?.filePath}`
            : `Completed comparative review of ${repo.name}`,
          `Goal: ${goal.trim().slice(0, 80)}`,
        ],
        timestamp: new Date().toISOString(),
        status: 'success',
      });

      saveStore(store);
      res.json({ store, repo, ...result });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Repository task failed',
      });
    }
  });

  // Disconnect a repository and delete its confined workspace copy
  app.post('/api/repos/disconnect', (req, res) => {
    store = normalizeStore(store);
    const { repoId } = req.body as { repoId?: string };
    const idx = store.connectedRepos.findIndex((r) => r.id === repoId);
    if (idx === -1) {
      res.status(404).json({ error: 'Connected repository not found.' });
      return;
    }
    const [removed] = store.connectedRepos.splice(idx, 1);
    try {
      const repoDir = resolveRepoDir(removed.id);
      if (fs.existsSync(repoDir)) {
        fs.rmSync(repoDir, { recursive: true, force: true });
      }
    } catch {
      // ignore cleanup errors
    }
    saveStore(store);
    res.json({ store });
  });

  // Dynamic App Cloner & Sub-App Runner Synthesis Helper & Endpoints
  async function synthesizeAndStoreClonedSubApp(
    targetStore: AppStore,
    params: {
      sourceKind: SubAppSourceKind;
      sourceId?: string;
      customName?: string;
      customPrompt?: string;
    }
  ): Promise<ClonedSubApp> {
    if (!Array.isArray(targetStore.clonedSubApps)) {
      targetStore.clonedSubApps = [];
    }

    const linkedApp =
      params.sourceKind === 'linked_app'
        ? targetStore.linkedApps.find((a) => a.id === params.sourceId) ??
          targetStore.linkedApps[0]
        : undefined;
    const connectedRepo =
      params.sourceKind === 'connected_repo'
        ? targetStore.connectedRepos.find((r) => r.id === params.sourceId) ??
          targetStore.connectedRepos[0]
        : undefined;

    if (params.sourceKind === 'linked_app' && !linkedApp) {
      throw new Error('Selected linked app was not found.');
    }
    if (params.sourceKind === 'connected_repo' && !connectedRepo) {
      throw new Error('Selected connected repository was not found.');
    }

    let sourceDescription = '';
    if (linkedApp) {
      sourceDescription = [
        `Linked App Name: ${linkedApp.name}`,
        `Category: ${linkedApp.category}`,
        `Summary: ${linkedApp.understoodSummaryEn}`,
        `Features: ${linkedApp.detectedFeatures.join(', ')}`,
        `Functions: ${(linkedApp.appFunctions ?? []).map((f) => `${f.name} (${f.purposeEn})`).join('; ')}`,
        `Relations: ${(linkedApp.workingRelations ?? []).map((r) => `${r.source} -> ${r.target}`).join('; ')}`,
        linkedApp.memoryNotes?.length
          ? `Notes: ${linkedApp.memoryNotes.join('; ')}`
          : '',
        linkedApp.sampleDataPreview
          ? `Sample Payload: ${linkedApp.sampleDataPreview.slice(0, 600)}`
          : '',
      ]
        .filter(Boolean)
        .join('\n');
    } else if (connectedRepo) {
      sourceDescription = [
        `Connected Repository: ${connectedRepo.name}`,
        `Files: ${connectedRepo.filePaths.slice(0, 15).join(', ')}`,
        `Parsed Functions: ${connectedRepo.functions.slice(0, 20).map((f) => `${f.name}(${f.params}) [${f.filePath}]`).join('; ')}`,
        `Working Relations: ${(connectedRepo.workingRelations ?? []).map((r) => `${r.source} -> ${r.target}`).join('; ')}`,
        connectedRepo.memoryNotes?.length
          ? `Notes: ${connectedRepo.memoryNotes.join('; ')}`
          : '',
      ]
        .filter(Boolean)
        .join('\n');
    } else {
      sourceDescription = `Custom App Request: ${params.customPrompt || params.customName || 'Cricket Utility Tracker'}`;
    }

    let blueprint: ClonedSubAppBlueprint | undefined;
    if (process.env.GEMINI_API_KEY) {
      try {
        const ai = getGeminiClient();
        blueprint = await generateJsonWithFallback<ClonedSubAppBlueprint>(ai, {
          contents: `Synthesize a realistic, working multi-screen Sub-App Blueprint inside CricAgent Studio modeled faithfully after the inspected source below.
${sourceDescription}
${params.customName ? `Preferred Name: ${params.customName}` : ''}

Return compact JSON (short strings, valid field keys matching formula variables):
- name, nameUr
- taglineEn, taglineUr
- accentColor ("emerald" | "slate" | "amber" | "indigo")
- workingWorkflowSummaryEn, workingWorkflowSummaryUr
- metrics: 2-4 numeric KPI objects ({ key, labelEn, labelUr, value, unit? })
- collections: 1-2 structured data tables ({ key, labelEn, labelUr, fields: 3-4 fields with type "text" | "number" | "boolean", initialRows: 3-4 realistic rows keyed by those field keys })
- actions: 1-3 interactive tools ({ id, labelEn, labelUr, descriptionEn, descriptionUr, kind: "compute_formula" | "increment_metric", targetMetricKey?, delta?, formulaExpression (safe arithmetic using +, -, *, /, min, max with variable names matching inputFields keys), resultUnit?, inputFields?: [{ key, labelEn, labelUr, type: "number", defaultValue }] })`,
          config: {
            maxOutputTokens: 4096,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                nameUr: { type: Type.STRING },
                taglineEn: { type: Type.STRING },
                taglineUr: { type: Type.STRING },
                accentColor: { type: Type.STRING },
                workingWorkflowSummaryEn: { type: Type.STRING },
                workingWorkflowSummaryUr: { type: Type.STRING },
                metrics: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      key: { type: Type.STRING },
                      labelEn: { type: Type.STRING },
                      labelUr: { type: Type.STRING },
                      value: { type: Type.NUMBER },
                      unit: { type: Type.STRING },
                    },
                    required: ['key', 'labelEn', 'labelUr', 'value'],
                  },
                },
                collections: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      key: { type: Type.STRING },
                      labelEn: { type: Type.STRING },
                      labelUr: { type: Type.STRING },
                      fields: {
                        type: Type.ARRAY,
                        items: {
                          type: Type.OBJECT,
                          properties: {
                            key: { type: Type.STRING },
                            labelEn: { type: Type.STRING },
                            labelUr: { type: Type.STRING },
                            type: { type: Type.STRING },
                            defaultValue: { type: Type.STRING },
                          },
                          required: ['key', 'labelEn', 'labelUr', 'type'],
                        },
                      },
                      initialRows: {
                        type: Type.ARRAY,
                        items: { type: Type.OBJECT },
                      },
                    },
                    required: ['key', 'labelEn', 'labelUr', 'fields'],
                  },
                },
                actions: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      id: { type: Type.STRING },
                      labelEn: { type: Type.STRING },
                      labelUr: { type: Type.STRING },
                      descriptionEn: { type: Type.STRING },
                      descriptionUr: { type: Type.STRING },
                      kind: { type: Type.STRING },
                      targetMetricKey: { type: Type.STRING },
                      delta: { type: Type.NUMBER },
                      formulaExpression: { type: Type.STRING },
                      resultUnit: { type: Type.STRING },
                      inputFields: {
                        type: Type.ARRAY,
                        items: {
                          type: Type.OBJECT,
                          properties: {
                            key: { type: Type.STRING },
                            labelEn: { type: Type.STRING },
                            labelUr: { type: Type.STRING },
                            type: { type: Type.STRING },
                            defaultValue: { type: Type.NUMBER },
                          },
                          required: ['key', 'labelEn', 'labelUr', 'defaultValue'],
                        },
                      },
                    },
                    required: ['labelEn', 'labelUr', 'kind'],
                  },
                },
              },
              required: ['name', 'metrics', 'collections', 'actions'],
            },
          },
        });
      } catch {
        // Fallback gracefully to deterministic sub-app builder below
        blueprint = undefined;
      }
    }

    let createdSubApp: ClonedSubApp;
    if (linkedApp) {
      createdSubApp = buildSubAppFromLinkedApp(linkedApp, blueprint);
    } else if (connectedRepo) {
      createdSubApp = buildSubAppFromConnectedRepo(connectedRepo, blueprint);
    } else {
      createdSubApp = buildSubAppFromCustomPrompt(
        params.customPrompt || params.customName || 'Custom Mini App',
        blueprint
      );
    }

    if (params.customName?.trim()) {
      createdSubApp.name = params.customName.trim().slice(0, 64);
    }

    targetStore.clonedSubApps.unshift(createdSubApp);
    if (targetStore.clonedSubApps.length > 20) {
      targetStore.clonedSubApps = targetStore.clonedSubApps.slice(0, 20);
    }
    return createdSubApp;
  }

  // Clone a Linked App, Connected Repository, or Custom Prompt into a runnable dynamic sub-app
  app.post('/api/subapps/clone', async (req, res) => {
    store = normalizeStore(store);
    try {
      const { sourceKind, sourceId, customName, customPrompt } = req.body as {
        sourceKind?: SubAppSourceKind;
        sourceId?: string;
        customName?: string;
        customPrompt?: string;
      };
      const resolvedKind: SubAppSourceKind =
        sourceKind === 'connected_repo' || sourceKind === 'custom_prompt'
          ? sourceKind
          : 'linked_app';

      const subApp = await synthesizeAndStoreClonedSubApp(store, {
        sourceKind: resolvedKind,
        sourceId,
        customName,
        customPrompt,
      });

      store.agentState.commandLogs.unshift({
        id: `log_${Date.now()}`,
        command: `Clone & Run Sub-App (${subApp.sourceName || subApp.name})`,
        language: 'en',
        reply: `Cloned "${subApp.name}" into an interactive multi-screen sub-app (${subApp.screens.length} screens, ${subApp.collections[0]?.rows.length ?? 0} initial records, ${subApp.actions.length} tools).`,
        executedActions: [
          `Cloned sub-app: ${subApp.name}`,
          `Isolated runtime namespace: ${subApp.isolatedNamespace}`,
        ],
        timestamp: new Date().toISOString(),
        status: 'success',
      });

      saveStore(store);
      res.json({ store, subApp });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to clone sub-app',
      });
    }
  });

  // Execute live mutations, formulas, CRUD records, resets, or API sync inside a cloned sub-app
  app.post('/api/subapps/action', async (req, res) => {
    store = normalizeStore(store);
    try {
      const { subAppId, mutation, actionKind } = req.body as {
        subAppId?: string;
        mutation?: SubAppMutationInput;
        actionKind?: string;
      };

      const idx = (store.clonedSubApps ?? []).findIndex((s) => s.id === subAppId);
      if (idx === -1) {
        res.status(404).json({ error: 'Cloned sub-app not found.' });
        return;
      }

      const targetSubApp = store.clonedSubApps![idx];
      const matchedAction =
        mutation?.type === 'run_action'
          ? targetSubApp.actions.find((a) => a.id === mutation.actionId)
          : undefined;

      if (
        actionKind === 'sync_source_api' ||
        matchedAction?.kind === 'sync_source_api'
      ) {
        if (!targetSubApp.sourceUrl) {
          res.status(400).json({
            error: 'No live API source URL attached to this sub-app.',
          });
          return;
        }
        const check = validateExternalAppUrl(targetSubApp.sourceUrl);
        if (!check.ok) {
          res.status(400).json({ error: check.error });
          return;
        }
        await resolveAndVerifyPublicHost(check.hostname);
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        try {
          const feedRes = await fetch(check.normalizedUrl, {
            method: 'GET',
            redirect: 'manual',
            signal: controller.signal,
            headers: {
              Accept: 'application/json, text/plain;q=0.9',
              'User-Agent': 'CricAgent-SubAppRunner/1.0',
            },
          });
          if (feedRes.status >= 300 && feedRes.status < 400) {
            throw new Error(
              'Blocked redirect during live sub-app API sync.'
            );
          }
          if (!feedRes.ok) {
            throw new Error(`Source API returned HTTP ${feedRes.status}`);
          }
          const parsedJson = await feedRes.json();
          const syncedSubApp = applySyncedFeedToSubApp(targetSubApp, parsedJson);
          store.clonedSubApps![idx] = syncedSubApp;
          saveStore(store);
          res.json({
            store,
            subApp: syncedSubApp,
            messageEn: `Synced live records into ${syncedSubApp.name}.`,
            messageUr: `${syncedSubApp.name} میں لائیو API سے تازہ ڈیٹا سنک کر دیا گیا۔`,
          });
          return;
        } finally {
          clearTimeout(timer);
        }
      }

      if (!mutation || typeof mutation !== 'object') {
        res.status(400).json({ error: 'Valid sub-app mutation is required.' });
        return;
      }

      const result = executeSubAppMutation(targetSubApp, mutation);
      store.clonedSubApps![idx] = result.nextSubApp;
      saveStore(store);
      res.json({
        store,
        subApp: result.nextSubApp,
        messageEn: result.outputMessageEn,
        messageUr: result.outputMessageUr,
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Sub-app execution failed',
      });
    }
  });

  // Delete a cloned sub-app
  app.post('/api/subapps/delete', (req, res) => {
    store = normalizeStore(store);
    const { subAppId } = req.body as { subAppId?: string };
    const before = (store.clonedSubApps ?? []).length;
    store.clonedSubApps = (store.clonedSubApps ?? []).filter(
      (s) => s.id !== subAppId
    );
    if (store.clonedSubApps.length === before) {
      res.status(404).json({ error: 'Cloned sub-app not found.' });
      return;
    }
    saveStore(store);
    res.json({ store });
  });

  // Restore durable browser-persisted linkedApps, connectedRepos & clonedSubApps after server restart/cold-start
  app.post('/api/connections/restore', (req, res) => {
    store = normalizeStore(store);
    const { linkedApps, connectedRepos, clonedSubApps, uploadedRepoFiles } = req.body as {
      linkedApps?: LinkedApp[];
      connectedRepos?: ConnectedRepo[];
      clonedSubApps?: ClonedSubApp[];
      uploadedRepoFiles?: Record<string, Array<{ path: string; content: string }>>;
    };

    let restoredAppsCount = 0;
    let restoredReposCount = 0;
    let restoredSubAppsCount = 0;

    if (Array.isArray(linkedApps)) {
      for (const appItem of linkedApps.slice(0, 30)) {
        if (
          !appItem ||
          typeof appItem.id !== 'string' ||
          typeof appItem.name !== 'string' ||
          !appItem.name.trim()
        ) {
          continue;
        }
        const safeUrl =
          typeof appItem.sourceUrl === 'string' && appItem.sourceUrl.trim()
            ? validateExternalAppUrl(appItem.sourceUrl.trim()).ok
              ? appItem.sourceUrl.trim()
              : undefined
            : undefined;
        const alreadyExists = store.linkedApps.some(
          (existing) =>
            existing.id === appItem.id ||
            (safeUrl && existing.sourceUrl === safeUrl) ||
            (existing.name.toLowerCase() === appItem.name.trim().toLowerCase() &&
              existing.connectionType === appItem.connectionType)
        );
        if (alreadyExists) continue;

        const restoredApp: LinkedApp = ensureLinkedAppIsolation({
          id: appItem.id.slice(0, 80),
          name: appItem.name.trim().slice(0, 120),
          connectionType:
            appItem.connectionType === 'screenshot' ||
            appItem.connectionType === 'api_feed'
              ? appItem.connectionType
              : 'url',
          ...(safeUrl ? { sourceUrl: safeUrl } : {}),
          category:
            typeof appItem.category === 'string' && appItem.category.trim()
              ? appItem.category.trim().slice(0, 80)
              : 'Connected App',
          status: 'linked',
          ...(typeof appItem.isolatedNamespace === 'string'
            ? { isolatedNamespace: appItem.isolatedNamespace }
            : {}),
          understoodSummaryEn:
            typeof appItem.understoodSummaryEn === 'string'
              ? appItem.understoodSummaryEn.slice(0, 600)
              : `Linked ${appItem.name.trim()}.`,
          understoodSummaryUr:
            typeof appItem.understoodSummaryUr === 'string'
              ? appItem.understoodSummaryUr.slice(0, 600)
              : `${appItem.name.trim()} لنکڈ ہے۔`,
          ...(typeof appItem.architectureNotesEn === 'string'
            ? { architectureNotesEn: appItem.architectureNotesEn.slice(0, 400) }
            : {}),
          ...(typeof appItem.architectureNotesUr === 'string'
            ? { architectureNotesUr: appItem.architectureNotesUr.slice(0, 400) }
            : {}),
          detectedFeatures: Array.isArray(appItem.detectedFeatures)
            ? appItem.detectedFeatures
                .filter((x): x is string => typeof x === 'string')
                .slice(0, 8)
            : [],
          ...(Array.isArray(appItem.appFunctions)
            ? { appFunctions: appItem.appFunctions.slice(0, 12) }
            : {}),
          ...(Array.isArray(appItem.workingRelations)
            ? { workingRelations: appItem.workingRelations.slice(0, 12) }
            : {}),
          ...(Array.isArray(appItem.memoryNotes)
            ? {
                memoryNotes: appItem.memoryNotes
                  .filter((x): x is string => typeof x === 'string')
                  .slice(0, 15),
              }
            : {}),
          gapsVsUs: Array.isArray(appItem.gapsVsUs)
            ? appItem.gapsVsUs
                .filter((x): x is string => typeof x === 'string')
                .slice(0, 6)
            : [],
          ...(typeof appItem.sampleDataPreview === 'string'
            ? { sampleDataPreview: appItem.sampleDataPreview.slice(0, 900) }
            : {}),
          lastSyncedAt:
            typeof appItem.lastSyncedAt === 'string'
              ? appItem.lastSyncedAt
              : new Date().toISOString(),
        });
        store.linkedApps.push(restoredApp);
        restoredAppsCount += 1;
      }
    }

    if (Array.isArray(connectedRepos)) {
      for (const repoItem of connectedRepos.slice(0, 20)) {
        if (
          !repoItem ||
          typeof repoItem.id !== 'string' ||
          typeof repoItem.name !== 'string' ||
          !repoItem.name.trim()
        ) {
          continue;
        }
        const safeRepoId = sanitizeRepoId(repoItem.id);
        let safeRepoUrl: string | undefined;
        if (repoItem.sourceType === 'github' && typeof repoItem.repoUrl === 'string') {
          const parsedGh = parseGitHubRepoUrl(repoItem.repoUrl);
          if (!parsedGh.ok) continue;
          safeRepoUrl = parsedGh.normalizedUrl;
        }

        const alreadyExists = store.connectedRepos.some(
          (existing) =>
            existing.id === safeRepoId ||
            (safeRepoUrl &&
              existing.repoUrl?.toLowerCase() === safeRepoUrl.toLowerCase() &&
              existing.branch === (repoItem.branch || 'main'))
        );
        if (alreadyExists) continue;

        const restoredRepo: ConnectedRepo = ensureConnectedRepoIsolation({
          id: safeRepoId,
          name: repoItem.name.trim().slice(0, 120),
          sourceType:
            repoItem.sourceType === 'uploaded_files' ? 'uploaded_files' : 'github',
          ...(safeRepoUrl ? { repoUrl: safeRepoUrl } : {}),
          ...(typeof repoItem.owner === 'string' ? { owner: repoItem.owner } : {}),
          ...(typeof repoItem.repoName === 'string'
            ? { repoName: repoItem.repoName }
            : {}),
          branch:
            typeof repoItem.branch === 'string' && repoItem.branch.trim()
              ? repoItem.branch.trim().slice(0, 80)
              : 'main',
          ...(typeof repoItem.isolatedNamespace === 'string'
            ? { isolatedNamespace: repoItem.isolatedNamespace }
            : {}),
          filesCount: Number(repoItem.filesCount ?? 0),
          filePaths: Array.isArray(repoItem.filePaths)
            ? repoItem.filePaths
                .filter((p): p is string => typeof p === 'string')
                .slice(0, 60)
            : [],
          functions: Array.isArray(repoItem.functions)
            ? repoItem.functions.slice(0, 200)
            : [],
          ...(Array.isArray(repoItem.workingRelations)
            ? { workingRelations: repoItem.workingRelations.slice(0, 28) }
            : {}),
          ...(typeof repoItem.architectureNotesEn === 'string'
            ? { architectureNotesEn: repoItem.architectureNotesEn.slice(0, 400) }
            : {}),
          ...(typeof repoItem.architectureNotesUr === 'string'
            ? { architectureNotesUr: repoItem.architectureNotesUr.slice(0, 400) }
            : {}),
          ...(Array.isArray(repoItem.memoryNotes)
            ? {
                memoryNotes: repoItem.memoryNotes
                  .filter((x): x is string => typeof x === 'string')
                  .slice(0, 15),
              }
            : {}),
          ...(repoItem.lastComparison
            ? { lastComparison: repoItem.lastComparison }
            : {}),
          updates: Array.isArray(repoItem.updates)
            ? repoItem.updates.slice(0, 20)
            : [],
          lastSyncedAt:
            typeof repoItem.lastSyncedAt === 'string'
              ? repoItem.lastSyncedAt
              : new Date().toISOString(),
        });

        // Rehydrate uploaded files onto disk if provided
        const savedFiles =
          uploadedRepoFiles && Array.isArray(uploadedRepoFiles[repoItem.id])
            ? uploadedRepoFiles[repoItem.id]
            : undefined;
        if (restoredRepo.sourceType === 'uploaded_files' && savedFiles?.length) {
          try {
            const repoDir = resolveRepoDir(safeRepoId);
            fs.mkdirSync(repoDir, { recursive: true });
            for (const f of savedFiles.slice(0, 15)) {
              if (!f?.path || typeof f.content !== 'string') continue;
              const safeTarget = resolveRepoFilePath(safeRepoId, f.path);
              if (!isInspectableCodeFile(safeTarget.safeRelPath)) continue;
              fs.mkdirSync(path.dirname(safeTarget.absPath), { recursive: true });
              fs.writeFileSync(
                safeTarget.absPath,
                f.content.slice(0, 150000),
                'utf8'
              );
            }
            const scanned = scanRepoWorkspace(safeRepoId);
            if (scanned.filePaths.length > 0) {
              restoredRepo.filePaths = scanned.filePaths;
              restoredRepo.filesCount = scanned.filePaths.length;
              restoredRepo.functions = scanned.functions;
              restoredRepo.workingRelations = scanned.workingRelations;
            }
          } catch {
            // Keep metadata even if disk write skipped
          }
        }

        store.connectedRepos.push(restoredRepo);
        restoredReposCount += 1;
      }
    }

    if (Array.isArray(clonedSubApps)) {
      if (!Array.isArray(store.clonedSubApps)) {
        store.clonedSubApps = [];
      }
      for (const subItem of clonedSubApps.slice(0, 20)) {
        if (
          !subItem ||
          typeof subItem.id !== 'string' ||
          typeof subItem.name !== 'string' ||
          !subItem.name.trim()
        ) {
          continue;
        }
        const alreadyExists = store.clonedSubApps.some(
          (existing) => existing.id === subItem.id
        );
        if (alreadyExists) continue;
        const safeUrl =
          typeof subItem.sourceUrl === 'string' && subItem.sourceUrl.trim()
            ? validateExternalAppUrl(subItem.sourceUrl.trim()).ok
              ? subItem.sourceUrl.trim()
              : undefined
            : undefined;
        store.clonedSubApps.push({
          ...subItem,
          id: subItem.id.slice(0, 80),
          name: subItem.name.trim().slice(0, 80),
          nameUr:
            typeof subItem.nameUr === 'string' && subItem.nameUr.trim()
              ? subItem.nameUr.trim().slice(0, 80)
              : subItem.name.trim().slice(0, 80),
          ...(safeUrl ? { sourceUrl: safeUrl } : { sourceUrl: undefined }),
          metrics: Array.isArray(subItem.metrics) ? subItem.metrics.slice(0, 6) : [],
          collections: Array.isArray(subItem.collections)
            ? subItem.collections.slice(0, 4)
            : [],
          actions: Array.isArray(subItem.actions) ? subItem.actions.slice(0, 6) : [],
          screens: Array.isArray(subItem.screens) ? subItem.screens.slice(0, 5) : [],
        });
        restoredSubAppsCount += 1;
      }
    }

    if (
      restoredAppsCount > 0 ||
      restoredReposCount > 0 ||
      restoredSubAppsCount > 0
    ) {
      store.agentState.selfNeedsState = analyzeAgentSelfNeeds(
        store,
        store.agentState.selfNeedsState
      );
      saveStore(store);
    }

    res.json({
      store,
      restoredAppsCount,
      restoredReposCount,
      restoredSubAppsCount,
    });
  });

  // Self-Needs Discovery, Browser Web Research & Auto-Linking Helpers + Endpoints
  async function performAgentBrowserResearch(
    targetStore: AppStore,
    params: {
      query?: string;
      targetUrl?: string;
      needId?: string;
    }
  ): Promise<BrowserResearchLog> {
    const ai = getGeminiClient();
    const state = normalizeSelfNeedsState(
      targetStore.agentState.selfNeedsState,
      targetStore
    );
    const targetNeed = params.needId
      ? state.needs.find((n) => n.id === params.needId)
      : undefined;

    const queryText =
      params.query?.trim() ||
      targetNeed?.searchQuery ||
      'cricket AI scoring analytics win probability broadcast automation best practices';

    let safeTargetUrl: string | undefined;
    let directPageText = '';

    if (params.targetUrl?.trim()) {
      const urlCheck = validateExternalAppUrl(params.targetUrl.trim());
      if (!urlCheck.ok) {
        throw new Error(urlCheck.error);
      }
      await resolveAndVerifyPublicHost(urlCheck.hostname);
      safeTargetUrl = urlCheck.normalizedUrl;

      // Read a sanitized readable text excerpt directly from the verified public URL (no redirects)
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        const pageRes = await fetch(safeTargetUrl, {
          method: 'GET',
          redirect: 'manual',
          signal: controller.signal,
          headers: {
            Accept: 'text/html,application/json,text/plain;q=0.9',
            'User-Agent': 'CricAgent-BrowserResearch/1.0',
          },
        });
        if (pageRes.ok) {
          const raw = (await pageRes.text()).slice(0, 12000);
          directPageText = raw
            .replace(/<script[\s\S]*?<\/script>/gi, ' ')
            .replace(/<style[\s\S]*?<\/style>/gi, ' ')
            .replace(/<[^>]+>/g, ' ')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 2800);
        }
      } catch {
        // Proceed cleanly with Google Search / URL Context grounding even if host blocks plain fetch
      } finally {
        clearTimeout(timer);
      }
    }

    const activeCapabilities = targetStore.agentState.capabilities.slice(0, 12).join(', ');
    const groundingPrompt = `You are the Web Browser Research Module of CricAgent Studio (v${targetStore.agentState.version}).
Current Capabilities: ${activeCapabilities}
${targetNeed ? `Investigating Self-Need: "${targetNeed.title}" (${targetNeed.reasonEn})` : ''}
Research Query: "${queryText}"
${safeTargetUrl ? `Target Public URL: ${safeTargetUrl}` : ''}
${directPageText ? `Fetched Page Excerpt: ${directPageText}` : ''}

Use web search${safeTargetUrl ? ' and URL context' : ''} to gather accurate, actionable technical and cricket-domain insights on what skills, formulas, tools, or workflows CricAgent Studio should add to improve itself.
Format your response cleanly with these exact section headers:
EN_SUMMARY: <2 concise English sentences summarizing what was found and how it improves CricAgent Studio>
UR_SUMMARY: <2 concise Urdu sentences summarizing the web research and improvement benefit>
FINDINGS:
- <concrete takeaway 1>
- <concrete takeaway 2>
- <concrete takeaway 3>
TOOLS:
- <recommended skill or tool name 1>
- <recommended skill or tool name 2>`;

    const groundedResp = await generateWithFallback(ai, {
      contents: groundingPrompt,
      config: {
        tools: safeTargetUrl
          ? [{ urlContext: {} }, { googleSearch: {} }]
          : [{ googleSearch: {} }],
      },
    });

    const groundedText = (groundedResp.text ?? '').trim();
    const rawChunks = groundedResp.candidates?.[0]?.groundingMetadata
      ?.groundingChunks as unknown[] | undefined;
    const sources: BrowserResearchSource[] = extractSafeWebSourcesFromChunks(rawChunks);
    if (
      safeTargetUrl &&
      !sources.some((s) => s.url === safeTargetUrl)
    ) {
      sources.unshift({
        title: deriveAppNameFromUrl(safeTargetUrl),
        url: safeTargetUrl,
      });
    }

    const structured = parseGroundedResearchText(groundedText, queryText);

    const log: BrowserResearchLog = {
      id: `browse_${Date.now()}`,
      query: queryText,
      targetUrl: safeTargetUrl,
      needId: targetNeed?.id,
      summaryEn: structured.summaryEn,
      summaryUr: structured.summaryUr,
      keyFindings: structured.keyFindings,
      recommendedSkillsOrTools: structured.recommendedSkillsOrTools,
      sources,
      researchedAt: new Date().toISOString(),
    };

    state.researchLogs = [log, ...state.researchLogs].slice(0, 12);

    if (targetNeed) {
      targetNeed.researchSummaryEn = log.summaryEn;
      targetNeed.researchSummaryUr = log.summaryUr;
      targetNeed.sourceUrls = sources;
      targetNeed.updatedAt = new Date().toISOString();
    }

    targetStore.agentState.selfNeedsState = analyzeAgentSelfNeeds(
      targetStore,
      state
    );
    return log;
  }

  async function linkAgentNeed(
    targetStore: AppStore,
    params: {
      needId?: string;
      linkAs?: 'skill' | 'tool_upgrade' | 'app_url';
      customTitle?: string;
      sourceUrl?: string;
      researchLogId?: string;
    }
  ): Promise<{
    need?: AgentSelfNeed;
    linkedType: 'skill' | 'tool_upgrade' | 'app_url';
    linkedName: string;
    linkedId: string;
  }> {
    const state = normalizeSelfNeedsState(
      targetStore.agentState.selfNeedsState,
      targetStore
    );
    const need = params.needId
      ? state.needs.find((n) => n.id === params.needId)
      : state.needs.find((n) => n.status === 'needed');
    const researchLog = params.researchLogId
      ? state.researchLogs.find((r) => r.id === params.researchLogId)
      : need?.id
        ? state.researchLogs.find((r) => r.needId === need.id)
        : state.researchLogs[0];

    const effectiveTitle =
      params.customTitle?.trim() ||
      need?.title ||
      researchLog?.recommendedSkillsOrTools?.[0] ||
      'Adaptive Cricket Intelligence';
    const effectiveMode =
      params.linkAs ||
      (need?.recommendedActionType === 'tool_upgrade'
        ? 'tool_upgrade'
        : need?.recommendedActionType === 'app_link' && params.sourceUrl
          ? 'app_url'
          : 'skill');

    let linkedType: 'skill' | 'tool_upgrade' | 'app_url' = 'skill';
    let linkedName = effectiveTitle;
    let linkedId = '';

    // 1. Existing built-in upgrades shortcut
    if (
      need?.id === 'need_projected_score_tool' ||
      need?.id === 'need_super_over_tool'
    ) {
      const upgId =
        need.id === 'need_projected_score_tool'
          ? 'upg_run_predictor'
          : 'upg_super_over';
      const upg = targetStore.agentState.upgrades.find((u) => u.id === upgId);
      if (upg) {
        upg.installed = true;
        upg.enabled = true;
        upg.installedAt = new Date().toISOString();
        targetStore.agentState.version = bumpMinorVersion(
          targetStore.agentState.version
        );
        if (!targetStore.agentState.capabilities.includes(upg.title)) {
          targetStore.agentState.capabilities.push(upg.title);
        }
        linkedType = 'tool_upgrade';
        linkedName = upg.title;
        linkedId = upg.id;
      }
    }

    // 2. Link external verified URL / data feed into Linked Apps
    if (!linkedId && effectiveMode === 'app_url') {
      const candidateUrl =
        params.sourceUrl?.trim() ||
        need?.sourceUrls?.[0]?.url ||
        researchLog?.sources?.[0]?.url;
      if (candidateUrl) {
        const linkedApp = await linkAndUnderstandExternalApp(targetStore, {
          name: effectiveTitle,
          connectionType: 'url',
          sourceUrl: candidateUrl,
        });
        linkedType = 'app_url';
        linkedName = linkedApp.name;
        linkedId = linkedApp.id;
      }
    }

    // 3. Synthesize & verify a full-stack backend + frontend tool upgrade
    if (!linkedId && effectiveMode === 'tool_upgrade') {
      const instruction = `Auto-link tool for agent need "${effectiveTitle}": ${
        need?.researchSummaryEn || need?.reasonEn || researchLog?.summaryEn || effectiveTitle
      }`;
      const upgraded = await evolveFullStackUpgrade(targetStore, instruction, {
        title: effectiveTitle,
        titleUr: need?.titleUr,
      });
      linkedType = 'tool_upgrade';
      linkedName = upgraded.title;
      linkedId = upgraded.id;
    }

    // 4. Default: Develop & activate a grounded executable AgentSkill
    if (!linkedId) {
      const ai = getGeminiClient();
      const activeMatch = targetStore.matches.find(
        (m) => m.id === targetStore.activeMatchId
      );
      const researchContext =
        need?.researchSummaryEn ||
        researchLog?.summaryEn ||
        need?.reasonEn ||
        effectiveTitle;

      const parsed = await generateJsonWithFallback<{
        name: string;
        nameUr: string;
        category: string;
        description: string;
        descriptionUr: string;
        systemPromptRule: string;
        triggerKeywords?: string[];
        formulaType?: string;
      }>(ai, {
        contents: `You are CricAgent Studio's Skill Linking Architect.
Create and link a focused executable AgentSkill to satisfy this agent need:
Need Title: "${effectiveTitle}"
Browser Research & Context: "${researchContext}"
${researchLog?.keyFindings?.length ? `Key Web Findings: ${researchLog.keyFindings.join(' | ')}` : ''}

Pick category from: "scoring", "broadcast", "analytics", "coaching", "automation".
Pick formulaType from: "win_probability_pro", "partnership_pressure_index", "death_over_strike_lab", "talent_scout_matcher", "custom_calculator".`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING },
              nameUr: { type: Type.STRING },
              category: { type: Type.STRING },
              description: { type: Type.STRING },
              descriptionUr: { type: Type.STRING },
              systemPromptRule: { type: Type.STRING },
              triggerKeywords: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              formulaType: { type: Type.STRING },
            },
            required: [
              'name',
              'nameUr',
              'category',
              'description',
              'descriptionUr',
              'systemPromptRule',
            ],
          },
        },
      });

      const validCats: AgentSkill['category'][] = [
        'scoring',
        'broadcast',
        'analytics',
        'coaching',
        'automation',
      ];
      const safeCat = validCats.includes(parsed.category as AgentSkill['category'])
        ? (parsed.category as AgentSkill['category'])
        : 'analytics';
      const validFormulas: AgentSkill['formulaType'][] = [
        'win_probability_pro',
        'partnership_pressure_index',
        'death_over_strike_lab',
        'talent_scout_matcher',
        'custom_calculator',
      ];
      const safeFormula = validFormulas.includes(
        parsed.formulaType as AgentSkill['formulaType']
      )
        ? (parsed.formulaType as AgentSkill['formulaType'])
        : 'death_over_strike_lab';

      const nextVersion = bumpMinorVersion(targetStore.agentState.version);
      const slug =
        (parsed.name || effectiveTitle)
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') || `skill-${Date.now()}`;

      const newSkill: AgentSkill = {
        id: `skill_${Date.now()}`,
        slug,
        name: parsed.name || effectiveTitle,
        nameUr: parsed.nameUr || need?.titleUr || effectiveTitle,
        category: safeCat,
        version: nextVersion,
        description: parsed.description,
        descriptionUr: parsed.descriptionUr,
        systemPromptRule: parsed.systemPromptRule,
        triggerKeywords: parsed.triggerKeywords ?? [slug],
        formulaType: safeFormula,
        enabled: true,
        autoDeveloped: true,
        usageCount: 1,
        createdAt: new Date().toISOString(),
      };
      const initialRun = executeAgentSkill(
        newSkill,
        activeMatch,
        targetStore.players
      );
      newSkill.lastRunOutputEn = initialRun.outputEn;
      newSkill.lastRunOutputUr = initialRun.outputUr;

      targetStore.agentState.skills = [
        newSkill,
        ...(targetStore.agentState.skills ?? []),
      ];
      targetStore.agentState.version = nextVersion;
      if (!targetStore.agentState.capabilities.includes(`Skill: ${newSkill.name}`)) {
        targetStore.agentState.capabilities.push(`Skill: ${newSkill.name}`);
      }
      linkedType = 'skill';
      linkedName = newSkill.name;
      linkedId = newSkill.id;
    }

    if (need) {
      need.status = 'linked';
      need.linkedItemId = linkedId;
      need.linkedItemName = linkedName;
      need.updatedAt = new Date().toISOString();
    }
    if (researchLog) {
      researchLog.linkedResultLabel = linkedName;
    }

    targetStore.agentState.selfNeedsState = analyzeAgentSelfNeeds(
      targetStore,
      state
    );
    return { need, linkedType, linkedName, linkedId };
  }

  // Scan agent's own capability gaps & optionally run AI deep audit
  app.post('/api/agent/needs/scan', async (req, res) => {
    store = normalizeStore(store);
    try {
      const { deepAiAudit } = req.body as { deepAiAudit?: boolean };
      let state = analyzeAgentSelfNeeds(
        store,
        store.agentState.selfNeedsState
      );

      if (deepAiAudit) {
        const ai = getGeminiClient();
        const existingTitles = state.needs.map((n) => n.title).join(', ');
        const parsed = await generateJsonWithFallback<{
          discoveredNeeds?: Array<{
            title: string;
            titleUr: string;
            category: string;
            priority: string;
            reasonEn: string;
            reasonUr: string;
            recommendedActionType: string;
            searchQuery: string;
          }>;
        }>(ai, {
          contents: `Inspect CricAgent Studio v${store.agentState.version} and identify 2 high-value MISSING capabilities or integrations not yet in: ${existingTitles}.
Current capabilities: ${store.agentState.capabilities.join('; ')}
Linked Apps: ${store.linkedApps.length} · Connected Repos: ${store.connectedRepos.length}
Return 2 concrete, practical self-needs with bilingual English/Urdu details and web search queries so the agent can research and link them.`,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                discoveredNeeds: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      title: { type: Type.STRING },
                      titleUr: { type: Type.STRING },
                      category: { type: Type.STRING },
                      priority: { type: Type.STRING },
                      reasonEn: { type: Type.STRING },
                      reasonUr: { type: Type.STRING },
                      recommendedActionType: { type: Type.STRING },
                      searchQuery: { type: Type.STRING },
                    },
                    required: [
                      'title',
                      'titleUr',
                      'category',
                      'priority',
                      'reasonEn',
                      'reasonUr',
                      'recommendedActionType',
                      'searchQuery',
                    ],
                  },
                },
              },
              required: ['discoveredNeeds'],
            },
          },
        });

        const validCats = new Set([
          'skill',
          'tool_upgrade',
          'web_knowledge',
          'data_feed',
          'integration',
        ]);
        const validActs = new Set([
          'skill',
          'tool_upgrade',
          'web_research',
          'app_link',
        ]);
        const validPriorities = new Set(['high', 'medium', 'low']);
        const now = new Date().toISOString();

        for (const item of (parsed.discoveredNeeds ?? []).slice(0, 2)) {
          if (
            !item.title?.trim() ||
            state.needs.some(
              (n) => n.title.toLowerCase() === item.title.trim().toLowerCase()
            )
          ) {
            continue;
          }
          state.needs.unshift({
            id: `need_ai_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            title: item.title.trim(),
            titleUr: item.titleUr?.trim() || item.title.trim(),
            category: (validCats.has(item.category)
              ? item.category
              : 'skill') as AgentSelfNeed['category'],
            priority: (validPriorities.has(item.priority)
              ? item.priority
              : 'high') as AgentSelfNeed['priority'],
            status: 'needed',
            reasonEn: item.reasonEn,
            reasonUr: item.reasonUr,
            recommendedActionType: (validActs.has(item.recommendedActionType)
              ? item.recommendedActionType
              : 'skill') as AgentSelfNeed['recommendedActionType'],
            searchQuery: item.searchQuery || item.title,
            origin: 'ai',
            updatedAt: now,
          });
        }
        state = analyzeAgentSelfNeeds(store, state);
      }

      store.agentState.selfNeedsState = state;
      saveStore(store);
      res.json({ store, selfNeedsState: state });
    } catch (err) {
      const formatted = formatGeminiRouteError(
        err,
        'Failed to audit agent self-needs'
      );
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Web Browser Research Endpoint (Google Search Grounding + URL Context)
  app.post('/api/agent/browser/research', async (req, res) => {
    store = normalizeStore(store);
    try {
      const { query, targetUrl, needId, autoLink } = req.body as {
        query?: string;
        targetUrl?: string;
        needId?: string;
        autoLink?: boolean;
      };

      if (!query?.trim() && !targetUrl?.trim() && !needId) {
        res.status(400).json({
          error: 'Please enter a web research query, target URL, or needId.',
        });
        return;
      }

      const log = await performAgentBrowserResearch(store, {
        query,
        targetUrl,
        needId,
      });

      let linkedResult:
        | {
            linkedType: string;
            linkedName: string;
            linkedId: string;
          }
        | undefined;

      if (autoLink) {
        linkedResult = await linkAgentNeed(store, {
          needId,
          researchLogId: log.id,
          customTitle: log.recommendedSkillsOrTools[0],
        });
      }

      const isUr = /[\u0600-\u06FF]/.test(query ?? '');
      store.agentState.commandLogs.unshift({
        id: `log_${Date.now()}`,
        command: targetUrl ? `[Browser] ${targetUrl}` : `[Browser] ${log.query}`,
        language: isUr ? 'ur' : 'en',
        reply: isUr ? log.summaryUr : log.summaryEn,
        executedActions: [
          `Researched web via Browser Grounding (${log.sources.length} sources)`,
          ...(linkedResult
            ? [`Linked ${linkedResult.linkedType}: ${linkedResult.linkedName}`]
            : []),
        ],
        timestamp: new Date().toISOString(),
        status: 'success',
      });

      saveStore(store);
      res.json({ store, researchLog: log, linkedResult });
    } catch (err) {
      const formatted = formatGeminiRouteError(
        err,
        'Browser web research failed'
      );
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Auto-Link Agent with a Needed Skill, Full-Stack Tool, or External Feed
  app.post('/api/agent/needs/link', async (req, res) => {
    store = normalizeStore(store);
    try {
      const { needId, linkAs, customTitle, sourceUrl, researchLogId } =
        req.body as {
          needId?: string;
          linkAs?: 'skill' | 'tool_upgrade' | 'app_url';
          customTitle?: string;
          sourceUrl?: string;
          researchLogId?: string;
        };

      const linked = await linkAgentNeed(store, {
        needId,
        linkAs,
        customTitle,
        sourceUrl,
        researchLogId,
      });

      store.agentState.commandLogs.unshift({
        id: `log_${Date.now()}`,
        command: `Link needed capability: ${linked.linkedName}`,
        language: 'en',
        reply: `Linked "${linked.linkedName}" (${linked.linkedType}) to CricAgent Studio. Readiness score is now ${store.agentState.selfNeedsState?.readinessScore}%.`,
        executedActions: [
          `Linked ${linked.linkedType}: ${linked.linkedName}`,
          `Updated agent readiness to ${store.agentState.selfNeedsState?.readinessScore}%`,
        ],
        timestamp: new Date().toISOString(),
        status: 'success',
      });

      saveStore(store);
      res.json({ store, linked });
    } catch (err) {
      const formatted = formatGeminiRouteError(
        err,
        'Failed to link agent tool/skill'
      );
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Dismiss or restore a discovered agent self-need
  app.post('/api/agent/needs/dismiss', (req, res) => {
    store = normalizeStore(store);
    const { needId, status } = req.body as {
      needId?: string;
      status?: 'dismissed' | 'needed';
    };
    const state = store.agentState.selfNeedsState!;
    const target = state.needs.find((n) => n.id === needId);
    if (!target) {
      res.status(404).json({ error: 'Need item not found.' });
      return;
    }
    target.status = status === 'needed' ? 'needed' : 'dismissed';
    target.updatedAt = new Date().toISOString();
    store.agentState.selfNeedsState = analyzeAgentSelfNeeds(store, state);
    saveStore(store);
    res.json({ store });
  });

  // Self-Upgrade Endpoint: toggle/install existing upgrade OR synthesize a brand-new upgrade via Gemini
  app.post('/api/agent/upgrade', async (req, res) => {
    try {
      const { action, upgradeId, instruction } = req.body as {
        action: 'toggle' | 'install' | 'synthesize';
        upgradeId?: string;
        instruction?: string;
      };

      if (action === 'toggle' || action === 'install') {
        const upg = store.agentState.upgrades.find((u) => u.id === upgradeId);
        if (!upg) {
          res.status(404).json({ error: 'Upgrade module not found' });
          return;
        }
        if (action === 'install') {
          upg.installed = true;
          upg.enabled = true;
          upg.installedAt = new Date().toISOString();
          store.agentState.version = bumpMinorVersion(store.agentState.version);
          if (!store.agentState.capabilities.includes(upg.title)) {
            store.agentState.capabilities.push(upg.title);
          }
        } else {
          upg.enabled = !upg.enabled;
        }
        saveStore(store);
        res.json({ store, upgrade: upg });
        return;
      }

      if (isUiEvolutionCommand(instruction?.trim() || '')) {
        const evolvedUi = await evolveUiDesign(
          store,
          instruction?.trim() || 'Modernize and simplify Command Console UI'
        );
        store.agentState.commandLogs.unshift({
          id: `log_${Date.now()}`,
          command: instruction?.trim() || 'UI/Console Evolution',
          language: /[\u0600-\u06FF]/.test(instruction ?? '') ? 'ur' : 'en',
          reply: /[\u0600-\u06FF]/.test(instruction ?? '')
            ? evolvedUi.rationaleUr || 'کمانڈ کنسول کا نیا جدید اور آسان ڈیزائن لاگو کر دیا گیا ہے۔'
            : evolvedUi.rationaleEn || 'Applied evolved modern and easy Command Console UI.',
          executedActions: [
            `Updated Command Console style to ${evolvedUi.consoleStyle} (${evolvedUi.consoleEaseMode})`,
            'Generated & TS-verified backend/frontend UI config files',
            `Upgraded Agent version to v${store.agentState.version}`,
          ],
          timestamp: new Date().toISOString(),
          status: 'success',
        });
        saveStore(store);
        res.json({ store, uiConfig: evolvedUi });
        return;
      }

      // Synthesize a full-stack (Backend + Frontend) self-upgrade
      const newUpgrade = await evolveFullStackUpgrade(
        store,
        instruction?.trim() ||
          'Analyze current cricket app benchmarks and build a high-impact full-stack live scoring or broadcasting upgrade module'
      );

      store.agentState.commandLogs.unshift({
        id: `log_${Date.now()}`,
        command: instruction?.trim() || 'Full-Stack Self-Upgrade',
        language: /[\u0600-\u06FF]/.test(instruction ?? '') ? 'ur' : 'en',
        reply: `Full-stack self-upgrade v${newUpgrade.version} deployed: ${newUpgrade.title} (${newUpgrade.titleUr}).`,
        executedActions: [
          `Generated & verified backend endpoint: ${newUpgrade.evolution?.endpoint}`,
          `Generated & verified frontend component: ${newUpgrade.evolution?.frontendFile}`,
          `Upgraded Agent version to v${newUpgrade.version}`,
        ],
        timestamp: new Date().toISOString(),
        status: 'success',
      });

      saveStore(store);
      res.json({ store, upgrade: newUpgrade });
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error ? err.message : 'Self-upgrade execution failed',
      });
    }
  });

  // Dynamic Backend Extension Router: executes agent-evolved endpoints (/api/ext/:slug)
  app.post('/api/ext/:slug', (req, res) => {
    store = normalizeStore(store);
    const slug = sanitizeSlug(req.params.slug || '');
    const upgrade = store.agentState.upgrades.find(
      (u) => u.evolution?.slug === slug && u.installed && u.enabled
    );
    if (!upgrade?.evolution) {
      res.status(404).json({ error: `Extension endpoint /api/ext/${slug} not found or disabled.` });
      return;
    }
    const { inputs } = (req.body ?? {}) as {
      inputs?: Record<string, number | string>;
    };
    const activeMatch = store.matches.find((m) => m.id === store.activeMatchId);
    const result = executeEvolvedBackendLogic(
      upgrade.evolution.computation,
      activeMatch,
      store.players,
      inputs ?? {}
    );
    res.json({
      endpoint: upgrade.evolution.endpoint,
      backendFile: upgrade.evolution.backendFile,
      ...result,
    });
  });

  // Rollback an evolved full-stack module cleanly from backend & frontend
  app.post('/api/agent/evolve/rollback', (req, res) => {
    store = normalizeStore(store);
    const { upgradeId } = req.body as { upgradeId: string };
    const target = store.agentState.upgrades.find((u) => u.id === upgradeId);
    if (!target) {
      res.status(404).json({ error: 'Upgrade module not found' });
      return;
    }
    const slug = target.evolution?.slug;
    store.agentState.upgrades = store.agentState.upgrades.filter(
      (u) => u.id !== upgradeId
    );
    store.agentState.capabilities = store.agentState.capabilities.filter(
      (c) => c !== target.title
    );

    if (slug) {
      const backendFile = path.join(SERVER_EXT_DIR, `${slug}.ts`);
      const frontendFile = path.join(CLIENT_EXT_DIR, `${slug}.tsx`);
      if (fs.existsSync(backendFile)) fs.unlinkSync(backendFile);
      if (fs.existsSync(frontendFile)) fs.unlinkSync(frontendFile);
      const remainingSlugs = getAllEvolvedSlugs(store);
      fs.writeFileSync(
        path.join(SERVER_EXT_DIR, 'registry.ts'),
        generateBackendRegistrySource(remainingSlugs),
        'utf8'
      );
      fs.writeFileSync(
        path.join(CLIENT_EXT_DIR, 'registry.ts'),
        generateFrontendRegistrySource(remainingSlugs),
        'utf8'
      );
    }

    saveStore(store);
    res.json({ store });
  });

  // Reset UI / Command Console evolution back to classic default
  app.post('/api/agent/ui-config/reset', (_req, res) => {
    store = normalizeStore(store);
    const defaultUi = createDefaultUiConfig();
    store.agentState.uiConfig = defaultUi;
    const backendPolicyPath = path.join(SERVER_EXT_DIR, 'ui_evolution_policy.ts');
    const frontendConfigPath = path.join(CLIENT_EXT_DIR, 'ui_evolution_config.ts');
    if (fs.existsSync(backendPolicyPath)) fs.unlinkSync(backendPolicyPath);
    if (fs.existsSync(frontendConfigPath)) fs.unlinkSync(frontendConfigPath);
    saveStore(store);
    res.json({ store, uiConfig: defaultUi });
  });

  // Voice Input: Transcribe spoken Urdu or English command via Gemini Audio Transcription
  app.post('/api/agent/voice/transcribe', async (req, res) => {
    const { audioBase64, mimeType, language } = req.body as {
      audioBase64?: string;
      mimeType?: string;
      language?: LanguageMode;
    };

    if (!audioBase64 || !audioBase64.trim()) {
      res.status(400).json({ error: 'Audio recording payload is required.' });
      return;
    }

    const cleanBase64 = stripDataUrlPrefix(audioBase64);
    if (!cleanBase64 || cleanBase64.length > 10 * 1024 * 1024) {
      res.status(400).json({ error: 'Invalid or oversized audio recording.' });
      return;
    }

    const normalizedMime =
      typeof mimeType === 'string' && mimeType.startsWith('audio/')
        ? mimeType.split(';')[0].trim()
        : 'audio/webm';

    try {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        throw new Error(
          'GEMINI_API_KEY is not configured. Add it in Settings > Secrets to run live AI commands.'
        );
      }

      const audioPrompt =
        language === 'ur'
          ? 'Transcribe this spoken cricket command accurately in Urdu or English exactly as spoken. Return only the transcribed command text with no extra commentary.'
          : 'Transcribe this spoken cricket command accurately in English or Urdu exactly as spoken. Return only the transcribed command text with no extra commentary.';

      const transcribeAttempts = [
        { apiVersion: 'v1beta' as const, model: 'gemini-3.5-transcribe' },
        { apiVersion: 'v1alpha' as const, model: 'gemini-3.5-transcribe' },
        { apiVersion: 'v1beta' as const, model: 'gemini-4-hydrogen' },
        { apiVersion: 'v1beta' as const, model: 'gemini-3.1-flash-lite' },
      ];

      let transcript = '';
      let lastErr: unknown;

      for (const attempt of transcribeAttempts) {
        try {
          const client = new GoogleGenAI({
            apiKey,
            apiVersion: attempt.apiVersion,
            httpOptions: {
              headers: {
                'User-Agent': 'aistudio-build',
              },
            },
          });
          const response = await client.models.generateContent({
            model: attempt.model,
            contents: {
              parts: [
                {
                  inlineData: {
                    mimeType: normalizedMime,
                    data: cleanBase64,
                  },
                },
                { text: audioPrompt },
              ],
            },
          });
          const text = (response.text ?? '').trim();
          if (text) {
            transcript = text;
            break;
          }
        } catch (err) {
          lastErr = err;
        }
      }

      if (!transcript) {
        if (lastErr instanceof Error) {
          throw lastErr;
        }
        res.status(422).json({
          error:
            language === 'ur'
              ? 'آواز واضح نہیں تھی، براہِ کرم دوبارہ بولیں۔'
              : 'No clear speech detected. Please speak again.',
        });
        return;
      }

      res.json({ transcript });
    } catch (err) {
      res.status(502).json({
        error:
          err instanceof Error
            ? err.message
            : 'Voice transcription failed via Gemini.',
      });
    }
  });

  // Voice Output: Synthesize natural spoken Urdu or English reply via Gemini TTS
  app.post('/api/agent/voice/tts', async (req, res) => {
    const { text, language } = req.body as {
      text?: string;
      language?: LanguageMode;
    };

    if (!text || !text.trim()) {
      res.status(400).json({ error: 'Text is required for speech synthesis.' });
      return;
    }

    const langMode: LanguageMode =
      language === 'ur' || /[\u0600-\u06FF]/.test(text) ? 'ur' : 'en';
    const speechText = normalizeTextForSpeech(text);

    if (!speechText) {
      res.status(400).json({ error: 'No speakable text provided.' });
      return;
    }

    try {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        throw new Error(
          'GEMINI_API_KEY is not configured. Add it in Settings > Secrets to run live AI commands.'
        );
      }
      const style = buildVoiceTtsStyle(langMode);

      const attemptConfigs = [
        {
          apiVersion: 'v1beta' as const,
          model: 'gemini-3.8-flash-lite-tts',
          contents: [
            {
              role: 'user' as const,
              parts: [{ text: speechText, speechMetadata: { style } }],
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } },
            },
          },
        },
        {
          apiVersion: 'v1alpha' as const,
          model: 'gemini-3.8-flash-lite-tts',
          contents: [
            {
              role: 'user' as const,
              parts: [{ text: speechText, speechMetadata: { style } }],
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } },
            },
          },
        },
        {
          apiVersion: 'v1beta' as const,
          model: 'gemini-3.8-flash-lite-tts',
          contents: [
            {
              role: 'user' as const,
              parts: [{ text: `Read aloud naturally: ${speechText}` }],
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
          },
        },
      ];

      let base64Audio: string | undefined;
      let lastErr: unknown;

      for (const attempt of attemptConfigs) {
        try {
          const client = new GoogleGenAI({
            apiKey,
            apiVersion: attempt.apiVersion,
            httpOptions: {
              headers: {
                'User-Agent': 'aistudio-build',
              },
            },
          });
          const response = await client.models.generateContent({
            model: attempt.model,
            contents: attempt.contents,
            config: attempt.config,
          });
          const data =
            response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
          if (data) {
            base64Audio = data;
            break;
          }
        } catch (err) {
          lastErr = err;
        }
      }

      if (!base64Audio) {
        throw lastErr instanceof Error
          ? lastErr
          : new Error('Gemini TTS returned no audio data.');
      }

      res.json({
        audioBase64: base64Audio,
        mimeType: 'audio/wav',
        voiceName: 'Kore',
      });
    } catch (err) {
      res.status(502).json({
        error:
          err instanceof Error
            ? err.message
            : 'Voice synthesis failed via Gemini TTS.',
      });
    }
  });

  // Autonomous Self-Healing Debug System: Full integrity scan & auto-repair
  app.post('/api/agent/debug/scan', (_req, res) => {
    store = normalizeStore(store);
    const findings = scanStoreIntegrity(store);
    const autoFix = store.agentState.debugState?.autoFixEnabled !== false;

    if (findings.length > 0 && autoFix) {
      const healed = autoHealStore(store, 'state_integrity');
      store = healed.healedStore;
      saveStore(store);
      res.json({
        store,
        scannedCount: findings.length,
        fixedCount: healed.incidentsAdded.length,
        incidents: healed.incidentsAdded,
      });
      return;
    }

    const now = new Date().toISOString();
    if (store.agentState.debugState) {
      store.agentState.debugState.lastScanAt = now;
      store.agentState.debugState.healthScore =
        findings.length === 0 ? 100 : Math.max(40, 100 - findings.length * 15);
    }
    saveStore(store);
    res.json({
      store,
      scannedCount: findings.length,
      fixedCount: 0,
      incidents: [],
    });
  });

  // Autonomous Self-Healing Debug System: Toggle Auto-Fix Mode
  app.post('/api/agent/debug/toggle', (req, res) => {
    store = normalizeStore(store);
    const { enabled } = req.body as { enabled?: boolean };
    if (store.agentState.debugState) {
      store.agentState.debugState.autoFixEnabled =
        typeof enabled === 'boolean'
          ? enabled
          : !store.agentState.debugState.autoFixEnabled;
    }
    saveStore(store);
    res.json({ store });
  });

  // Autonomous Self-Healing Debug System: Clear resolved incident feed
  app.post('/api/agent/debug/clear', (_req, res) => {
    store = normalizeStore(store);
    if (store.agentState.debugState) {
      store.agentState.debugState.incidents = [];
    }
    saveStore(store);
    res.json({ store });
  });

  // Autonomous Self-Healing Debug System: Diagnose & Auto-Fix ANY Error
  app.post('/api/agent/debug/autofix', async (req, res) => {
    store = normalizeStore(store);
    const {
      errorMessage,
      source = 'manual',
      context,
      stack,
      simulate,
    } = req.body as {
      errorMessage?: string;
      source?: DebugIncident['source'];
      context?: string;
      stack?: string;
      simulate?: boolean;
    };

    const rawError = simulate
      ? 'StateSyncError: Duplicate striker/non-striker ID & empty broadcast ticker detected in live innings'
      : errorMessage?.trim() || '';

    if (!rawError) {
      res.status(400).json({ error: 'Error description or stack trace is required.' });
      return;
    }

    // If simulation requested, intentionally inject recoverable corruption first so real repair runs end-to-end
    if (simulate && store.matches.length > 0) {
      const m = store.matches.find((x) => x.id === store.activeMatchId) ?? store.matches[0];
      const inn = m.innings[m.currentInningsIndex];
      if (inn) {
        inn.nonStrikerId = inn.strikerId;
      }
      store.broadcastConfig.tickerText = '';
    }

    // Step 1: Immediate deterministic state integrity healing
    const deterministic = autoHealStore(store, source, rawError);
    store = deterministic.healedStore;

    // Step 2: AI Root-Cause Diagnosis + Preventive Self-Repair via Gemini
    let diagnosisEn =
      deterministic.incidentsAdded.length > 0
        ? deterministic.incidentsAdded.map((i) => i.diagnosisEn).join(' | ')
        : `Captured ${source} exception: ${rawError}`;
    let diagnosisUr =
      deterministic.incidentsAdded.length > 0
        ? deterministic.incidentsAdded.map((i) => i.diagnosisUr).join(' | ')
        : `ایجنٹ نے سسٹم میں یہ خرابی پکڑی: ${rawError}`;
    let fixAppliedEn =
      deterministic.incidentsAdded.length > 0
        ? `Auto-repaired ${deterministic.incidentsAdded.length} state integrity anomaly(ies) and synced live match & broadcast ticker.`
        : 'Validated match pointers, reset unstable client state, and verified broadcast & player invariants.';
    let fixAppliedUr =
      deterministic.incidentsAdded.length > 0
        ? `ایجنٹ نے خودکار طریقے سے ${deterministic.incidentsAdded.length} خرابیاں درست کر کے لائیو میچ اور براڈکاسٹ کو بحال کر دیا۔`
        : 'ایجنٹ نے میچ ڈیٹا، کھلاڑیوں کے ربط اور براڈکاسٹ اسٹیٹ کی جانچ کر کے خرابی خودکار طریقے سے فکس کر دی۔';

    try {
      const ai = getGeminiClient();
      const activeMatch = store.matches.find((m) => m.id === store.activeMatchId);
      const activeInn = activeMatch?.innings[activeMatch.currentInningsIndex];
      const debugPrompt = `You are the Autonomous Self-Healing Debugger inside CricAgent Studio v${store.agentState.version}.
An error occurred or was submitted for automatic resolution:
- Source: ${source}
- Error: ${rawError}
- Context: ${context ?? 'N/A'}
- Stack: ${(stack ?? '').slice(0, 600)}
- Active Match: ${activeMatch ? `${activeMatch.title} (${activeInn?.runs ?? 0}/${activeInn?.wickets ?? 0})` : 'None'}
- Integrity issues auto-repaired deterministically: ${deterministic.findings.length} (${deterministic.findings.map((f) => f.code).join(', ') || 'none'})

Diagnose the exact root cause and execute safe recovery actions if needed:
- SYNC_BROADCAST: resync live ticker & sponsor state
- REPAIR_MATCH_PLAYERS: ensure striker, non-striker, and bowler are valid and distinct
- ADD_GUARD_RULE: append a preventive self-healing rule to the agent's reasoning rules if this is a recurring logic/command failure
Return clear English and Urdu diagnosis and repair explanations.`;

      const aiResp = await generateWithFallback(ai, {
        contents: debugPrompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              severity: { type: Type.STRING },
              diagnosisEn: { type: Type.STRING },
              diagnosisUr: { type: Type.STRING },
              fixAppliedEn: { type: Type.STRING },
              fixAppliedUr: { type: Type.STRING },
              repairAction: { type: Type.STRING },
              preventionRule: { type: Type.STRING },
            },
            required: [
              'diagnosisEn',
              'diagnosisUr',
              'fixAppliedEn',
              'fixAppliedUr',
            ],
          },
        },
      });

      const parsed = JSON.parse((aiResp.text ?? '{}').trim()) as {
        severity?: string;
        diagnosisEn?: string;
        diagnosisUr?: string;
        fixAppliedEn?: string;
        fixAppliedUr?: string;
        repairAction?: string;
        preventionRule?: string;
      };

      if (parsed.diagnosisEn) diagnosisEn = parsed.diagnosisEn;
      if (parsed.diagnosisUr) diagnosisUr = parsed.diagnosisUr;
      if (parsed.fixAppliedEn) fixAppliedEn = parsed.fixAppliedEn;
      if (parsed.fixAppliedUr) fixAppliedUr = parsed.fixAppliedUr;

      if (parsed.repairAction === 'SYNC_BROADCAST') {
        syncBroadcastTicker(store);
      } else if (parsed.repairAction === 'REPAIR_MATCH_PLAYERS') {
        store = autoHealStore(store, source, rawError).healedStore;
      } else if (
        parsed.repairAction === 'ADD_GUARD_RULE' &&
        parsed.preventionRule?.trim()
      ) {
        const capText = `Auto-Guard: ${parsed.preventionRule.trim().slice(0, 90)}`;
        if (!store.agentState.capabilities.includes(capText)) {
          store.agentState.capabilities.push(capText);
        }
      }
    } catch {
      // Deterministic repair already succeeded; keep deterministic bilingual diagnosis
    }

    const incident: DebugIncident = {
      id: `inc_${Date.now()}`,
      source,
      severity:
        source === 'render' || deterministic.findings.some((f) => f.severity === 'critical')
          ? 'critical'
          : 'warning',
      errorMessage: rawError.slice(0, 240),
      context: context?.slice(0, 120),
      diagnosisEn,
      diagnosisUr,
      fixAppliedEn,
      fixAppliedUr,
      status: 'auto_fixed',
      timestamp: new Date().toISOString(),
    };

    if (!store.agentState.debugState) {
      store.agentState.debugState = createDefaultDebugState();
    }

    // Avoid double-counting if deterministic loop already pushed sub-findings for this manual/runtime trigger
    if (deterministic.incidentsAdded.length === 0) {
      store.agentState.debugState.totalAutoFixed += 1;
      store.agentState.debugState.incidents = [
        incident,
        ...store.agentState.debugState.incidents,
      ].slice(0, 25);
    } else {
      // Replace top summary incident with AI-enriched diagnosis while keeping count accurate
      store.agentState.debugState.incidents[0] = {
        ...store.agentState.debugState.incidents[0],
        diagnosisEn,
        diagnosisUr,
        fixAppliedEn,
        fixAppliedUr,
      };
    }
    store.agentState.debugState.healthScore = 100;
    store.agentState.debugState.lastScanAt = new Date().toISOString();

    saveStore(store);
    res.json({ store, incident });
  });

  // Agent Skills & Autonomous Self-Development Endpoints
  app.post('/api/agent/skills/toggle', (req, res) => {
    store = normalizeStore(store);
    const { skillId } = req.body as { skillId: string };
    const target = store.agentState.skills?.find((s) => s.id === skillId);
    if (!target) {
      res.status(404).json({ error: 'Skill not found' });
      return;
    }
    target.enabled = !target.enabled;
    saveStore(store);
    res.json({ store, skill: target });
  });

  app.post('/api/agent/skills/run', (req, res) => {
    store = normalizeStore(store);
    const { skillId } = req.body as { skillId: string };
    const target = store.agentState.skills?.find((s) => s.id === skillId);
    if (!target) {
      res.status(404).json({ error: 'Skill not found' });
      return;
    }
    const activeMatch = store.matches.find((m) => m.id === store.activeMatchId);
    const out = executeAgentSkill(target, activeMatch, store.players);
    target.usageCount += 1;
    target.lastRunOutputEn = out.outputEn;
    target.lastRunOutputUr = out.outputUr;
    saveStore(store);
    res.json({ store, skill: target });
  });

  app.post('/api/agent/skills/develop', async (req, res) => {
    store = normalizeStore(store);
    const { goal } = req.body as { goal?: string };
    try {
      const ai = getGeminiClient();
      const existingNames = (store.agentState.skills ?? [])
        .map((s) => s.name)
        .join(', ');
      const gapsSummary = store.benchmarks
        .flatMap((b) => b.gaps)
        .slice(0, 6)
        .join('; ');
      const activeMatch = store.matches.find((m) => m.id === store.activeMatchId);

      const activeGoal = store.agentState.memory
        ? getActiveGoal(store.agentState.memory)
        : undefined;
      const skillPrompt = `You are the Self-Development Architect of CricAgent Studio v${store.agentState.version}.
Existing Skills: ${existingNames}
Competitor Cricket App Gaps: ${gapsSummary}
Current Match Context: ${activeMatch?.title ?? 'Live T20 Match'}
${activeGoal ? `Primary Locked Goal (align skill if relevant): ${activeGoal.title}` : ''}
User Skill Development Goal (if empty, autonomously invent the highest-value missing cricket skill): "${goal?.trim() || 'Autonomously inspect existing skills and competitor gaps, and develop the highest-impact new cricket scoring, coaching, broadcast, or analytics skill'}".

Design a new bilingual (English + Urdu) AgentSkill.
Pick category from: "scoring", "broadcast", "analytics", "coaching", "automation".
Pick formulaType from: "win_probability_pro", "partnership_pressure_index", "death_over_strike_lab", "talent_scout_matcher", "custom_calculator".
Return concise, crisp fields.`;

      const resp = await generateWithFallback(ai, {
        contents: skillPrompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING },
              nameUr: { type: Type.STRING },
              category: { type: Type.STRING },
              description: { type: Type.STRING },
              descriptionUr: { type: Type.STRING },
              systemPromptRule: { type: Type.STRING },
              triggerKeywords: { type: Type.ARRAY, items: { type: Type.STRING } },
              formulaType: { type: Type.STRING },
            },
            required: [
              'name',
              'nameUr',
              'category',
              'description',
              'descriptionUr',
              'systemPromptRule',
            ],
          },
        },
      });

      const parsed = JSON.parse((resp.text ?? '{}').trim()) as {
        name: string;
        nameUr: string;
        category: string;
        description: string;
        descriptionUr: string;
        systemPromptRule: string;
        triggerKeywords?: string[];
        formulaType?: string;
      };

      const validCats: AgentSkill['category'][] = [
        'scoring',
        'broadcast',
        'analytics',
        'coaching',
        'automation',
      ];
      const safeCat = validCats.includes(parsed.category as AgentSkill['category'])
        ? (parsed.category as AgentSkill['category'])
        : 'analytics';

      const validFormulas: AgentSkill['formulaType'][] = [
        'win_probability_pro',
        'partnership_pressure_index',
        'death_over_strike_lab',
        'talent_scout_matcher',
        'custom_calculator',
      ];
      const safeFormula = validFormulas.includes(
        parsed.formulaType as AgentSkill['formulaType']
      )
        ? (parsed.formulaType as AgentSkill['formulaType'])
        : 'custom_calculator';

      const nextVersion = bumpMinorVersion(store.agentState.version);
      const slug = parsed.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || `skill-${Date.now()}`;

      const newSkill: AgentSkill = {
        id: `skill_${Date.now()}`,
        slug,
        name: parsed.name,
        nameUr: parsed.nameUr,
        category: safeCat,
        version: nextVersion,
        description: parsed.description,
        descriptionUr: parsed.descriptionUr,
        systemPromptRule: parsed.systemPromptRule,
        triggerKeywords: parsed.triggerKeywords ?? [slug],
        formulaType: safeFormula,
        enabled: true,
        autoDeveloped: true,
        usageCount: 1,
        createdAt: new Date().toISOString(),
      };

      const initialRun = executeAgentSkill(newSkill, activeMatch, store.players);
      newSkill.lastRunOutputEn = initialRun.outputEn;
      newSkill.lastRunOutputUr = initialRun.outputUr;

      store.agentState.skills = [newSkill, ...(store.agentState.skills ?? [])];
      store.agentState.version = nextVersion;
      if (!store.agentState.capabilities.includes(`Skill: ${newSkill.name}`)) {
        store.agentState.capabilities.push(`Skill: ${newSkill.name}`);
      }
      store.agentState.commandLogs.unshift({
        id: `log_${Date.now()}`,
        command: goal?.trim() || 'Autonomous Self-Development',
        language: /[\u0600-\u06FF]/.test(goal ?? '') ? 'ur' : 'en',
        reply: `Self-developed skill v${nextVersion}: ${newSkill.name} (${newSkill.nameUr}).`,
        executedActions: [
          `Developed new skill: ${newSkill.name}`,
          `Activated skill rule & verified live output`,
          `Upgraded Agent version to v${nextVersion}`,
        ],
        timestamp: new Date().toISOString(),
        status: 'success',
      });

      saveStore(store);
      res.json({ store, skill: newSkill });
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : 'Autonomous skill development failed',
      });
    }
  });

  // Agent Memory & Focus Lock Endpoints
  app.post('/api/agent/memory/goal', (req, res) => {
    store = normalizeStore(store);
    const memory = store.agentState.memory!;
    const { action, goalId, title, scopeNotes } = req.body as {
      action?: 'set' | 'park' | 'activate' | 'complete' | 'delete';
      goalId?: string;
      title?: string;
      scopeNotes?: string;
    };

    try {
      if (action === 'set' || action === 'park') {
        if (!title?.trim()) {
          res.status(400).json({ error: 'Goal title is required.' });
          return;
        }
        const resGoal = setOrSwitchGoal(
          memory,
          title,
          scopeNotes,
          action === 'park' ? 'park' : 'activate'
        );
        store.agentState.memory = resGoal.nextMemory;
      } else if (
        goalId &&
        (action === 'activate' || action === 'complete' || action === 'delete')
      ) {
        store.agentState.memory = updateGoalStatus(memory, goalId, action);
      } else {
        res.status(400).json({ error: 'Invalid goal action.' });
        return;
      }

      saveStore(store);
      res.json({ store });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to update goal',
      });
    }
  });

  app.post('/api/agent/memory/fact', (req, res) => {
    store = normalizeStore(store);
    const memory = store.agentState.memory!;
    const { action, factId, content, category } = req.body as {
      action?: 'add' | 'delete';
      factId?: string;
      content?: string;
      category?: MemoryFact['category'];
    };

    try {
      if (action === 'delete') {
        if (!factId) {
          res.status(400).json({ error: 'factId is required.' });
          return;
        }
        store.agentState.memory = removePinnedFact(memory, factId);
      } else {
        if (!content?.trim()) {
          res.status(400).json({ error: 'Memory fact text is required.' });
          return;
        }
        const validCategories: MemoryFact['category'][] = [
          'rule',
          'preference',
          'decision',
          'context',
        ];
        const safeCategory = validCategories.includes(
          category as MemoryFact['category']
        )
          ? (category as MemoryFact['category'])
          : 'context';
        store.agentState.memory = upsertPinnedFact(
          memory,
          content,
          safeCategory
        ).nextMemory;
      }
      saveStore(store);
      res.json({ store });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to update memory fact',
      });
    }
  });

  app.post('/api/agent/memory/settings', (req, res) => {
    store = normalizeStore(store);
    const memory = store.agentState.memory!;
    const { focusStrictness, contextWindowLimit, clearHistory } = req.body as {
      focusStrictness?: 'strict' | 'balanced';
      contextWindowLimit?: number;
      clearHistory?: boolean;
    };

    if (focusStrictness === 'strict' || focusStrictness === 'balanced') {
      memory.focusStrictness = focusStrictness;
    }
    if (contextWindowLimit !== undefined) {
      memory.contextWindowLimit = clampContextWindowLimit(contextWindowLimit);
    }
    if (clearHistory) {
      memory.episodicTurns = [];
      memory.rollingSummary = '';
      memory.lastCompactedAt = null;
    }
    saveStore(store);
    res.json({ store });
  });

  // Central Intelligence Core Helpers: Universal Knowledge, Software Engineer Studio & Child Agent Architect
  async function runCentralKnowledgeQuery(
    ai: GoogleGenAI,
    command: string,
    memorySystemBlock: string,
    conversationHistory: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }>,
    lang: LanguageMode,
    depth: 'low' | 'high',
    enableSearch: boolean,
    onPartialReply?: (text: string) => void
  ): Promise<{ reply: string; sources: BrowserResearchSource[] }> {
    const coreCfg = normalizeCentralCoreConfig(store.agentState.centralCore);
    const systemPrompt = `You are "${coreCfg.coreName}", a world-class bilingual (Urdu & English) Universal Central Intelligence & Software Engineering System inside CricAgent Studio (v${store.agentState.version}), operating at the clarity, factual precision, and reasoning rigor of Google Gemini & GPT Astra.

Your responsibilities:
1. Understand the user's true intent, goal, and target accurately across software engineering, science, technology, history, business, math, or cricket.
2. Provide accurate, well-structured, up-to-date answers directly in ${lang === 'ur' ? 'natural clear Urdu' : 'clear concise English'}.
3. Never invent fake citations, unverified versions, or fabricated URLs. Keep responses crisp, accurate, and directly useful (2-5 clear sentences or concise structured points).

${memorySystemBlock}`;

    const attempts: Array<{ model: string; useSearch: boolean; level: ThinkingLevel }> = [
      {
        model: 'gemini-4-hydrogen',
        useSearch: enableSearch,
        level: depth === 'high' ? ThinkingLevel.HIGH : ThinkingLevel.LOW,
      },
      {
        model: 'gemini-3.1-flash-lite',
        useSearch: enableSearch,
        level: ThinkingLevel.LOW,
      },
      {
        model: 'gemini-4-hydrogen',
        useSearch: false,
        level: ThinkingLevel.LOW,
      },
      {
        model: 'gemini-3.1-flash-lite',
        useSearch: false,
        level: ThinkingLevel.LOW,
      },
    ];

    let lastErr: unknown;
    for (let i = 0; i < attempts.length; i += 1) {
      const att = attempts[i];
      try {
        const stream = await ai.models.generateContentStream({
          model: att.model,
          contents: [
            ...conversationHistory.slice(-6),
            { role: 'user', parts: [{ text: command.trim() }] },
          ],
          config: {
            systemInstruction: systemPrompt,
            maxOutputTokens: 2048,
            thinkingConfig: {
              thinkingLevel: att.level,
            },
            ...(att.useSearch ? { tools: [{ googleSearch: {} }] } : {}),
          },
        });

        let accumulated = '';
        let latestChunks: unknown[] | undefined;
        for await (const chunk of stream) {
          if (chunk.text) {
            accumulated += chunk.text;
            onPartialReply?.(accumulated.trim());
          }
          const candChunks = chunk.candidates?.[0]?.groundingMetadata?.groundingChunks as
            | unknown[]
            | undefined;
          if (candChunks && candChunks.length > 0) {
            latestChunks = candChunks;
          }
        }
        const reply =
          accumulated.trim() ||
          (lang === 'ur'
            ? 'معلومات حاصل کر لی گئی ہیں، براہِ کرم سوال مزید واضح کریں۔'
            : 'Information processed. Please refine your query if you need more detail.');
        const sources = extractSafeWebSourcesFromChunks(latestChunks);
        return { reply, sources };
      } catch (err) {
        lastErr = err;
        if (i === attempts.length - 1) throw err;
        await new Promise((resolve) => setTimeout(resolve, 800));
      }
    }
    throw lastErr;
  }

  async function engineerFullAppWithBlueprint(
    targetStore: AppStore,
    params: {
      appName?: string;
      prompt: string;
      createdByAgentName?: string;
    }
  ): Promise<{ artifact: SoftwareBlueprintArtifact; subApp: ClonedSubApp }> {
    if (!Array.isArray(targetStore.agentState.engineeredApps)) {
      targetStore.agentState.engineeredApps = [];
    }
    const cleanPrompt = params.prompt.trim();
    const derivedName =
      params.appName?.trim() ||
      cleanPrompt
        .replace(/^(build|engineer|architect|create|develop|make|scaffold|ایک|نئی|نیا|ایپ|بناؤ|تیار کرو)\s+/i, '')
        .slice(0, 48) ||
      'Nexus Engineered App';

    const subAppPromise = synthesizeAndStoreClonedSubApp(targetStore, {
      sourceKind: 'custom_prompt',
      customName: params.appName?.trim() || undefined,
      customPrompt: cleanPrompt,
    });

    const aiCodePromise = process.env.GEMINI_API_KEY
      ? (async () => {
          try {
            const ai = getGeminiClient();
            return await generateJsonWithFallback<{
              appName: string;
              appNameUr: string;
              taglineEn: string;
              taglineUr: string;
              techStack: string[];
              architectureSummaryEn: string;
              architectureSummaryUr: string;
              files: Array<{
                path: string;
                language: string;
                purposeEn: string;
                purposeUr: string;
                code: string;
              }>;
            }>(ai, {
              contents: `You are CricAgent Nexus Core acting as a Principal Full-Stack Software Engineer.
Design and write clean, multi-line indented source files for this software engineering request:
App Name Hint: "${derivedName}"
Engineering Requirement: "${cleanPrompt}"

Generate exactly 3 focused files:
1. Typed domain interfaces (.ts)
2. Validated Express API routes (.ts)
3. Interactive React + Tailwind dashboard component (.tsx)

Never use eval, new Function, or dangerouslySetInnerHTML. Format code with real newlines and 2-space indentation (<35 lines per file).`,
              config: {
                maxOutputTokens: 3072,
                thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
                responseMimeType: 'application/json',
                responseSchema: {
                  type: Type.OBJECT,
                  properties: {
                    appName: { type: Type.STRING },
                    appNameUr: { type: Type.STRING },
                    taglineEn: { type: Type.STRING },
                    taglineUr: { type: Type.STRING },
                    techStack: { type: Type.ARRAY, items: { type: Type.STRING } },
                    architectureSummaryEn: { type: Type.STRING },
                    architectureSummaryUr: { type: Type.STRING },
                    files: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          path: { type: Type.STRING },
                          language: { type: Type.STRING },
                          purposeEn: { type: Type.STRING },
                          purposeUr: { type: Type.STRING },
                          code: { type: Type.STRING },
                        },
                        required: ['path', 'language', 'purposeEn', 'purposeUr', 'code'],
                      },
                    },
                  },
                  required: [
                    'appName',
                    'appNameUr',
                    'taglineEn',
                    'taglineUr',
                    'techStack',
                    'architectureSummaryEn',
                    'architectureSummaryUr',
                    'files',
                  ],
                },
              },
            });
          } catch {
            return undefined;
          }
        })()
      : Promise.resolve(undefined);

    const [subApp, aiSpec] = await Promise.all([subAppPromise, aiCodePromise]);

    const fallback = buildEngineeredAppArtifactFallback(
      params.appName?.trim() || subApp.name || derivedName,
      cleanPrompt,
      subApp.id,
      params.createdByAgentName ||
        targetStore.agentState.centralCore?.coreName ||
        'CricAgent Nexus Core'
    );

    let artifact: SoftwareBlueprintArtifact = fallback;

    if (aiSpec) {
      const validLangs = new Set(['typescript', 'tsx', 'json', 'markdown']);
      const files: EngineeredFileSpec[] = (aiSpec.files ?? [])
        .filter((f) => f.path?.trim() && f.code?.trim())
        .slice(0, 5)
        .map((f) => ({
          path: f.path.trim().replace(/^\/+/, '').slice(0, 120),
          language: (validLangs.has(f.language)
            ? f.language
            : f.path.endsWith('.tsx')
              ? 'tsx'
              : 'typescript') as EngineeredFileSpec['language'],
          purposeEn: f.purposeEn.trim(),
          purposeUr: f.purposeUr.trim(),
          code: formatGeneratedCodeSnippet(f.code),
        }));

      if (files.length > 0) {
        artifact = {
          ...fallback,
          appName: aiSpec.appName?.trim() || fallback.appName,
          appNameUr: aiSpec.appNameUr?.trim() || fallback.appNameUr,
          taglineEn: aiSpec.taglineEn?.trim() || fallback.taglineEn,
          taglineUr: aiSpec.taglineUr?.trim() || fallback.taglineUr,
          techStack:
            aiSpec.techStack?.length > 0
              ? aiSpec.techStack.slice(0, 6)
              : fallback.techStack,
          architectureSummaryEn:
            aiSpec.architectureSummaryEn?.trim() || fallback.architectureSummaryEn,
          architectureSummaryUr:
            aiSpec.architectureSummaryUr?.trim() || fallback.architectureSummaryUr,
          files,
        };
        subApp.name = artifact.appName.slice(0, 64);
        subApp.nameUr = artifact.appNameUr.slice(0, 64);
      }
    }

    targetStore.agentState.engineeredApps.unshift(artifact);
    if (targetStore.agentState.engineeredApps.length > 15) {
      targetStore.agentState.engineeredApps =
        targetStore.agentState.engineeredApps.slice(0, 15);
    }
    return { artifact, subApp };
  }

  async function createSpawnedChildAgent(
    targetStore: AppStore,
    params: {
      name?: string;
      role?: string;
      specialty?: ChildAgentSpecialty;
      instruction: string;
      toolsEnabled?: ChildAgentTool[];
    }
  ): Promise<SpawnedAgent> {
    if (!Array.isArray(targetStore.agentState.spawnedAgents)) {
      targetStore.agentState.spawnedAgents = [];
    }
    const inferredSpecialty =
      params.specialty ?? inferChildAgentSpecialty(params.instruction);
    let child = buildSpawnedAgentRecord(
      {
        name: params.name,
        role: params.role,
        specialty: inferredSpecialty,
        systemInstruction: params.instruction,
        toolsEnabled: params.toolsEnabled,
        parentAgentVersion: targetStore.agentState.version,
      },
      targetStore.agentState.spawnedAgents.length
    );

    if (process.env.GEMINI_API_KEY) {
      try {
        const ai = getGeminiClient();
        const designed = await generateJsonWithFallback<{
          name: string;
          nameUr: string;
          role: string;
          roleUr: string;
          specialty: string;
          systemInstruction: string;
          pinnedKnowledge: string[];
        }>(ai, {
          contents: `You are CricAgent Nexus Core designing a new autonomous child AI agent modeled after yourself.
Requested Agent Specification: "${params.instruction}"
${params.name ? `Preferred Name: ${params.name}` : ''}
${params.role ? `Preferred Role: ${params.role}` : ''}

Pick specialty from: "software_engineer", "research_analyst", "qa_security", "product_architect", "cricket_tactician", "custom".
Craft a crisp, actionable systemInstruction for this child agent so it understands user intent, acts autonomously, and outputs accurate bilingual (Urdu & English) work.`,
          config: {
            maxOutputTokens: 2048,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                nameUr: { type: Type.STRING },
                role: { type: Type.STRING },
                roleUr: { type: Type.STRING },
                specialty: { type: Type.STRING },
                systemInstruction: { type: Type.STRING },
                pinnedKnowledge: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: [
                'name',
                'nameUr',
                'role',
                'roleUr',
                'specialty',
                'systemInstruction',
              ],
            },
          },
        });

        const validSpec: ChildAgentSpecialty[] = [
          'software_engineer',
          'research_analyst',
          'qa_security',
          'product_architect',
          'cricket_tactician',
          'custom',
        ];
        child = buildSpawnedAgentRecord(
          {
            name: params.name?.trim() || designed.name,
            nameUr: designed.nameUr,
            role: params.role?.trim() || designed.role,
            roleUr: designed.roleUr,
            specialty: validSpec.includes(designed.specialty as ChildAgentSpecialty)
              ? (designed.specialty as ChildAgentSpecialty)
              : inferredSpecialty,
            systemInstruction: designed.systemInstruction,
            toolsEnabled: params.toolsEnabled,
            pinnedKnowledge: designed.pinnedKnowledge ?? [],
            parentAgentVersion: targetStore.agentState.version,
          },
          targetStore.agentState.spawnedAgents.length
        );
      } catch {
        // Fallback cleanly to deterministic child agent record
      }
    }

    targetStore.agentState.spawnedAgents.unshift(child);
    if (targetStore.agentState.spawnedAgents.length > 20) {
      targetStore.agentState.spawnedAgents =
        targetStore.agentState.spawnedAgents.slice(0, 20);
    }
    return child;
  }

  async function executeChildAgentPrompt(
    targetStore: AppStore,
    agentId: string,
    prompt: string,
    languageOverride?: LanguageMode
  ): Promise<{
    agent: SpawnedAgent;
    reply: string;
    sources: BrowserResearchSource[];
    createdSubAppId?: string;
  }> {
    const agent = (targetStore.agentState.spawnedAgents ?? []).find(
      (a) => a.id === agentId
    );
    if (!agent) {
      throw new Error('Child agent not found.');
    }
    if (agent.status !== 'active') {
      throw new Error(`Child agent "${agent.name}" is currently paused.`);
    }

    const isUr =
      /[\u0600-\u06FF]/.test(prompt) || languageOverride === 'ur';
    const lang: LanguageMode = isUr ? 'ur' : 'en';

    let reply = '';
    let sources: BrowserResearchSource[] = [];
    let createdSubAppId: string | undefined;

    // Check if task explicitly asks this child agent to build/engineer an app and it has app_builder capability
    const wantsAppBuild =
      agent.toolsEnabled.includes('app_builder') &&
      /(?:سافٹ\s*ویئر|ویب\s*ایپ|ایپ)\s*(?:بنا|تیار|کوڈ)|(?:build|engineer|create|architect)\s+(?:a\s+|an\s+)?(?:[a-zA-Z0-9\s-]{0,40}\s+)?(?:app|tool|dashboard|tracker)/i.test(
        prompt
      );

    if (wantsAppBuild) {
      const engineered = await engineerFullAppWithBlueprint(targetStore, {
        prompt,
        createdByAgentName: agent.name,
      });
      createdSubAppId = engineered.subApp.id;
      reply = formatEngineeredAppReply(engineered.artifact, lang);
    } else if (process.env.GEMINI_API_KEY) {
      const ai = getGeminiClient();
      const useSearch = agent.toolsEnabled.includes('google_search');
      const systemPrompt = `${agent.systemInstruction}
Agent Identity: ${agent.name} (${agent.role}) | Namespace: ${agent.isolatedNamespace}
Tools Enabled: ${agent.toolsEnabled.join(', ')}
${agent.pinnedKnowledge.length > 0 ? `Core Directives:\n${agent.pinnedKnowledge.map((k) => `- ${k}`).join('\n')}` : ''}
Reply concisely and accurately in ${lang === 'ur' ? 'Urdu' : 'English'}.`;

      const attempts: Array<{ model: string; useSearch: boolean }> = [
        { model: 'gemini-4-hydrogen', useSearch },
        { model: 'gemini-3.1-flash-lite', useSearch },
        ...(useSearch ? [{ model: 'gemini-3.1-flash-lite', useSearch: false }] : []),
      ];

      let executed = false;
      for (let i = 0; i < attempts.length; i += 1) {
        const att = attempts[i];
        try {
          const resp = await ai.models.generateContent({
            model: att.model,
            contents: prompt.trim(),
            config: {
              systemInstruction: systemPrompt,
              maxOutputTokens: 2048,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              ...(att.useSearch ? { tools: [{ googleSearch: {} }] } : {}),
            },
          });
          reply =
            (resp.text ?? '').trim() ||
            (lang === 'ur'
              ? `${agent.nameUr} نے ہدایت پر عمل مکمل کر لیا۔`
              : `${agent.name} completed the assigned task.`);
          sources = extractSafeWebSourcesFromChunks(
            resp.candidates?.[0]?.groundingMetadata?.groundingChunks as
              | unknown[]
              | undefined
          );
          executed = true;
          break;
        } catch (err) {
          if (i === attempts.length - 1) {
            throw err;
          }
          await new Promise((resolve) => setTimeout(resolve, 150));
        }
      }
      if (!executed && !reply) {
        reply =
          lang === 'ur'
            ? `${agent.nameUr} نے آپ کی ہدایت ریکارڈ کر لی۔`
            : `${agent.name} completed the task.`;
      }
    } else {
      reply =
        lang === 'ur'
          ? `${agent.nameUr} (${agent.roleUr}) نے آف لائن موڈ میں آپ کی ہدایت ریکارڈ کر لی ہے: "${prompt.trim()}"۔`
          : `${agent.name} (${agent.role}) processed your prompt offline: "${prompt.trim()}".`;
    }

    const now = new Date().toISOString();
    agent.lastRunAt = now;
    agent.runLogs.unshift({
      id: `crun_${Date.now()}`,
      prompt: prompt.trim(),
      reply,
      language: lang,
      sources: sources.length > 0 ? sources : undefined,
      createdSubAppId,
      executedAt: now,
    });
    if (agent.runLogs.length > 20) {
      agent.runLogs = agent.runLogs.slice(0, 20);
    }
    return { agent, reply, sources, createdSubAppId };
  }

  // Central Intelligence Core Config Endpoint
  app.post('/api/agent/core/config', (req, res) => {
    store = normalizeStore(store);
    const {
      coreName,
      personaMode,
      reasoningDepth,
      universalSearchGrounding,
      autoSoftwareEngineer,
    } = req.body as Partial<CentralIntelligenceConfig>;

    const current = normalizeCentralCoreConfig(store.agentState.centralCore);
    store.agentState.centralCore = normalizeCentralCoreConfig({
      ...current,
      ...(coreName !== undefined ? { coreName } : {}),
      ...(personaMode !== undefined ? { personaMode: personaMode as CorePersonaMode } : {}),
      ...(reasoningDepth !== undefined
        ? { reasoningDepth: reasoningDepth as CoreReasoningDepth }
        : {}),
      ...(universalSearchGrounding !== undefined
        ? { universalSearchGrounding: Boolean(universalSearchGrounding) }
        : {}),
      ...(autoSoftwareEngineer !== undefined
        ? { autoSoftwareEngineer: Boolean(autoSoftwareEngineer) }
        : {}),
      updatedAt: new Date().toISOString(),
    });
    saveStore(store);
    res.json({ store, centralCore: store.agentState.centralCore });
  });

  // Software Engineer Studio Endpoint (Builds Multi-File Code + Launches Live Sub-App)
  app.post('/api/agent/engineer/build', async (req, res) => {
    store = normalizeStore(store);
    try {
      const { appName, prompt } = req.body as {
        appName?: string;
        prompt?: string;
      };
      if (!prompt?.trim() && !appName?.trim()) {
        res.status(400).json({
          error: 'Please enter an app name or software specification.',
        });
        return;
      }
      const { artifact, subApp } = await engineerFullAppWithBlueprint(store, {
        appName,
        prompt: prompt?.trim() || appName?.trim() || 'Custom Engineered App',
      });
      const isUr = /[\u0600-\u06FF]/.test(prompt ?? appName ?? '');
      store.agentState.commandLogs.unshift({
        id: `log_${Date.now()}`,
        command: `[Software Engineer] ${artifact.appName}`,
        language: isUr ? 'ur' : 'en',
        reply: formatEngineeredAppReply(artifact, isUr ? 'ur' : 'en'),
        executedActions: [
          `Engineered ${artifact.files.length} source files`,
          `Launched live sub-app: ${subApp.name}`,
        ],
        intentBadge: 'software_engineer_app',
        timestamp: new Date().toISOString(),
        status: 'success',
      });
      saveStore(store);
      res.json({ store, artifact, subApp });
    } catch (err) {
      const formatted = formatGeminiRouteError(
        err,
        'Failed to engineer application blueprint'
      );
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Child Agent Architect Endpoints
  app.post('/api/agent/spawn/create', async (req, res) => {
    store = normalizeStore(store);
    try {
      const { name, role, specialty, instruction, toolsEnabled } = req.body as {
        name?: string;
        role?: string;
        specialty?: ChildAgentSpecialty;
        instruction?: string;
        toolsEnabled?: ChildAgentTool[];
      };
      if (!instruction?.trim() && !role?.trim() && !name?.trim()) {
        res.status(400).json({
          error: 'Please describe the child agent role or goal.',
        });
        return;
      }
      const agent = await createSpawnedChildAgent(store, {
        name,
        role,
        specialty,
        instruction:
          instruction?.trim() ||
          `${name?.trim() || 'Specialist Agent'} (${role?.trim() || 'Autonomous Engineer'})`,
        toolsEnabled,
      });
      const isUr = /[\u0600-\u06FF]/.test(instruction ?? role ?? name ?? '');
      store.agentState.commandLogs.unshift({
        id: `log_${Date.now()}`,
        command: `[Spawn Agent] ${agent.name}`,
        language: isUr ? 'ur' : 'en',
        reply: isUr
          ? `نیا خود مختار ایجنٹ "${agent.nameUr || agent.name}" (${agent.roleUr || agent.role}) تخلیق کر دیا گیا ہے۔`
          : `Spawned autonomous child agent "${agent.name}" (${agent.role}).`,
        executedActions: [
          `Created child agent: ${agent.name}`,
          `Isolated namespace: ${agent.isolatedNamespace}`,
        ],
        intentBadge: 'create_child_agent',
        timestamp: new Date().toISOString(),
        status: 'success',
      });
      saveStore(store);
      res.json({ store, agent });
    } catch (err) {
      const formatted = formatGeminiRouteError(
        err,
        'Failed to create autonomous child agent'
      );
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/agent/spawn/run', async (req, res) => {
    store = normalizeStore(store);
    try {
      const { agentId, prompt, language } = req.body as {
        agentId?: string;
        prompt?: string;
        language?: LanguageMode;
      };
      if (!agentId || !prompt?.trim()) {
        res.status(400).json({ error: 'agentId and prompt are required.' });
        return;
      }
      const result = await executeChildAgentPrompt(
        store,
        agentId,
        prompt,
        language
      );
      saveStore(store);
      res.json({
        store,
        agent: result.agent,
        reply: result.reply,
        sources: result.sources,
        createdSubAppId: result.createdSubAppId,
      });
    } catch (err) {
      const formatted = formatGeminiRouteError(
        err,
        'Failed to run child agent task'
      );
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/agent/spawn/toggle', (req, res) => {
    store = normalizeStore(store);
    const { agentId } = req.body as { agentId?: string };
    const agent = (store.agentState.spawnedAgents ?? []).find(
      (a) => a.id === agentId
    );
    if (!agent) {
      res.status(404).json({ error: 'Child agent not found.' });
      return;
    }
    agent.status = agent.status === 'active' ? 'paused' : 'active';
    saveStore(store);
    res.json({ store, agent });
  });

  app.post('/api/agent/spawn/delete', (req, res) => {
    store = normalizeStore(store);
    const { agentId } = req.body as { agentId?: string };
    if (!agentId) {
      res.status(400).json({ error: 'agentId is required.' });
      return;
    }
    store.agentState.spawnedAgents = (store.agentState.spawnedAgents ?? []).filter(
      (a) => a.id !== agentId
    );
    saveStore(store);
    res.json({ store });
  });

  // Central AI Agent Command Pipeline (Fast Mode + Real-Time Step & Token Streaming)
  async function executeAgentCommandPipeline(
    command: string,
    language: LanguageMode | undefined,
    callbacks?: {
      onStep?: (step: AgentTraceStep) => void;
      onPreview?: (replyPreview: string, elapsedMs: number) => void;
    }
  ): Promise<{
    store: AppStore;
    log: AgentCommandLog;
    extra: Record<string, unknown>;
  }> {
    store = normalizeStore(store);
    const startMs = Date.now();
    const isUrduInput =
      /[\u0600-\u06FF]/.test(command) || language === 'ur';
    const traceSteps: AgentTraceStep[] = [];

    const emitStep = (
      step: Omit<AgentTraceStep, 'elapsedMs'>
    ) => {
      const fullStep: AgentTraceStep = {
        ...step,
        elapsedMs: Date.now() - startMs,
      };
      const idx = traceSteps.findIndex((s) => s.phase === fullStep.phase);
      if (idx === -1) {
        traceSteps.push(fullStep);
      } else {
        traceSteps[idx] = fullStep;
      }
      callbacks?.onStep?.(fullStep);
    };

    const finalizeLog = (
      logEntry: AgentCommandLog,
      extra: Record<string, unknown> = {}
    ) => {
      const durationMs = Date.now() - startMs;
      const finalLog: AgentCommandLog = {
        ...logEntry,
        durationMs,
        traceSteps: [...traceSteps],
      };
      store.agentState.memory = recordMemoryTurn(store.agentState.memory!, {
        id: finalLog.id,
        command: finalLog.command,
        reply: finalLog.reply,
        language: finalLog.language,
        actions: finalLog.executedActions,
        timestamp: finalLog.timestamp,
      });
      store.agentState.commandLogs.unshift(finalLog);
      saveStore(store);
      return { store, log: finalLog, extra };
    };

    // Step 1: Memory & Focus Lock Context
    const currentMem = store.agentState.memory!;
    const activeGoal = getActiveGoal(currentMem);
    emitStep({
      id: 'step_memory',
      phase: 'memory_context',
      status: 'active',
      labelEn: 'Checking memory & focus lock',
      labelUr: 'میموری اور فوکس لاک چیک ہو رہا ہے',
    });
    emitStep({
      id: 'step_memory',
      phase: 'memory_context',
      status: 'done',
      labelEn: 'Memory & focus loaded',
      labelUr: 'میموری اور فوکس تیار',
      detailEn: `${currentMem.episodicTurns.length} turns · ${currentMem.pinnedFacts.length} rules${activeGoal ? ` · Focus: ${activeGoal.title}` : ''}`,
      detailUr: `${currentMem.episodicTurns.length} ٹرنز · ${currentMem.pinnedFacts.length} اصول${activeGoal ? ` · فوکس: ${activeGoal.title}` : ''}`,
    });

    const memIntent = detectMemoryIntent(command);
    if (memIntent.type !== 'none') {
      let reply = '';
      let executedActions: string[] = [];

      if (memIntent.type === 'inspect_memory') {
        reply = formatMemoryStatusReply(
          currentMem,
          isUrduInput ? 'ur' : 'en'
        );
        executedActions = [
          `Checked Agent Memory (${currentMem.episodicTurns.length} turns, ${currentMem.pinnedFacts.length} facts)`,
        ];
      } else if (memIntent.type === 'remember_fact') {
        const resFact = upsertPinnedFact(currentMem, memIntent.content, 'rule');
        store.agentState.memory = resFact.nextMemory;
        reply = isUrduInput
          ? `ٹھیک ہے، میں نے یہ اہم نکتہ مستقل میموری میں محفوظ کر لیا ہے: "${resFact.fact.content}"۔`
          : `Saved to long-term pinned memory: "${resFact.fact.content}".`;
        executedActions = [`Pinned long-term memory fact`];
      } else if (memIntent.type === 'set_goal') {
        const resGoal = setOrSwitchGoal(
          currentMem,
          memIntent.title,
          undefined,
          'activate'
        );
        store.agentState.memory = resGoal.nextMemory;
        reply = isUrduInput
          ? `فوکس لاک سیٹ کر دیا گیا ہے: "${resGoal.goal.title}"۔ اب میں دیگر مقاصد کو گڈ مڈ کیے بغیر اسی پر توجہ رکھوں گا۔`
          : `Locked primary focus goal: "${resGoal.goal.title}". Previous goals are safely parked without mixing.`;
        executedActions = [`Locked primary goal: ${resGoal.goal.title}`];
      } else if (memIntent.type === 'clear_goal') {
        if (activeGoal) {
          store.agentState.memory = updateGoalStatus(
            currentMem,
            activeGoal.id,
            'complete'
          );
          reply = isUrduInput
            ? `مقصد "${activeGoal.title}" مکمل کر دیا گیا اور فوکس صاف کر دیا گیا ہے۔`
            : `Completed goal "${activeGoal.title}" and cleared active focus lock.`;
          executedActions = [`Completed goal: ${activeGoal.title}`];
        } else {
          reply = isUrduInput
            ? 'اس وقت کوئی فعال مقصد لاک نہیں ہے۔'
            : 'There is no active locked goal right now.';
          executedActions = ['Checked active goal'];
        }
      }

      emitStep({
        id: 'step_actions',
        phase: 'action_execution',
        status: 'done',
        labelEn: 'Updated memory instantaneously',
        labelUr: 'میموری فوری طور پر اپ ڈیٹ ہوگئی',
        detailEn: executedActions[0],
        detailUr: executedActions[0],
      });

      return finalizeLog({
        id: `log_${Date.now()}`,
        command: command.trim(),
        language: isUrduInput ? 'ur' : 'en',
        reply,
        executedActions,
        timestamp: new Date().toISOString(),
        status: 'success',
      });
    }

    // Step 1b: Central Intelligence Intent & Target Classification
    const coreCfg = normalizeCentralCoreConfig(store.agentState.centralCore);
    const classifiedIntent = classifyCommandIntentAndTarget(command, {
      spawnedAgents: store.agentState.spawnedAgents ?? [],
      linkedAppsCount: store.linkedApps.length,
      connectedReposCount: store.connectedRepos.length,
      personaMode: coreCfg.personaMode,
      reasoningDepth: coreCfg.reasoningDepth,
    });
    coreCfg.lastClassifiedIntent = {
      intentType: classifiedIntent.intentType,
      targetEntity: classifiedIntent.targetEntity,
      goalSummaryEn: classifiedIntent.goalSummaryEn,
      goalSummaryUr: classifiedIntent.goalSummaryUr,
      confidence: classifiedIntent.confidence,
      classifiedAt: new Date().toISOString(),
    };
    store.agentState.centralCore = coreCfg;

    emitStep({
      id: 'step_intent',
      phase: 'intent_routing',
      status: 'done',
      labelEn: `Intent: ${classifiedIntent.intentType.replace(/_/g, ' ')}`,
      labelUr: 'مقصد اور ہدف کی شناخت مکمل',
      detailEn: `${classifiedIntent.targetEntity ?? 'Nexus Core'} · ${classifiedIntent.goalSummaryEn}`,
      detailUr: `${classifiedIntent.targetEntity ?? 'نیکسس کور'} · ${classifiedIntent.goalSummaryUr}`,
    });

    // Step 2: Gather Live Match, Players & Module Telemetry
    const activeMatch = store.matches.find((m) => m.id === store.activeMatchId);
    const activeInn = activeMatch?.innings[activeMatch.currentInningsIndex];
    const matchSnap = activeMatch && activeInn
      ? `${activeInn.battingTeam} ${activeInn.runs}/${activeInn.wickets} (${formatOvers(activeInn.legalBalls)} ov)`
      : `${store.players.length} players`;
    emitStep({
      id: 'step_match',
      phase: 'match_telemetry',
      status: 'done',
      labelEn: 'Gathered live match, skills & agents',
      labelUr: 'لائیو میچ، سکلز اور ایجنٹس اکٹھے کر لیے گئے',
      detailEn: `${matchSnap} · ${store.agentState.capabilities.length} modules · ${(store.agentState.spawnedAgents ?? []).length} child agents`,
      detailUr: `${matchSnap} · ${store.agentState.capabilities.length} ماڈیولز · ${(store.agentState.spawnedAgents ?? []).length} ذیلی ایجنٹس`,
    });

    if (
      store.linkedApps.length > 0 ||
      store.connectedRepos.length > 0 ||
      isListLinkedAppsQuery(command) ||
      isSelfNeedsQuery(command) ||
      classifiedIntent.needsLiveWorldSearch
    ) {
      emitStep({
        id: 'step_external',
        phase: 'external_sources',
        status: 'done',
        labelEn: 'Checked linked apps, repos & web grounding',
        labelUr: 'منسلک ایپس، ریپوز اور ویب گراؤنڈنگ چیک ہوئیں',
        detailEn: `${store.linkedApps.length} apps · ${store.connectedRepos.length} repos${classifiedIntent.needsLiveWorldSearch ? ' · Search ready' : ''}`,
        detailUr: `${store.linkedApps.length} ایپس · ${store.connectedRepos.length} ریپوز${classifiedIntent.needsLiveWorldSearch ? ' · ویب سرچ فعال' : ''}`,
      });
    }

    if (isUiEvolutionCommand(command)) {
      emitStep({
        id: 'step_ai',
        phase: 'ai_reasoning',
        status: 'active',
        labelEn: 'Designing UI & backend evolution',
        labelUr: 'نیا UI اور بیک اینڈ ڈیزائن تیار ہو رہا ہے',
      });
      const evolvedUi = await evolveUiDesign(store, command.trim());
      emitStep({
        id: 'step_ai',
        phase: 'ai_reasoning',
        status: 'done',
        labelEn: 'Evolved UI design & code',
        labelUr: 'نیا ڈیزائن اور کوڈ تیار ہوگیا',
        detailEn: `${evolvedUi.consoleStyle} (${evolvedUi.consoleEaseMode})`,
        detailUr: `${evolvedUi.consoleStyle} (${evolvedUi.consoleEaseMode})`,
      });
      return finalizeLog(
        {
          id: `log_${Date.now()}`,
          command: command.trim(),
          language: isUrduInput ? 'ur' : 'en',
          reply: isUrduInput
            ? `${evolvedUi.rationaleUr} فرنٹ اینڈ اور بیک اینڈ دونوں پر نئی تبدیلی لائیو لاگو کر دی گئی ہے۔`
            : `${evolvedUi.rationaleEn} Updated backend & frontend layout files and applied live.`,
          executedActions: [
            `UI Evolution applied: ${evolvedUi.consoleStyle} · ${evolvedUi.consoleEaseMode}`,
            'Updated backend policy: server_extensions/ui_evolution_policy.ts',
            'Updated frontend layout config: src/agent_extensions/ui_evolution_config.ts',
          ],
          timestamp: new Date().toISOString(),
          status: 'success',
        },
        { uiConfig: evolvedUi }
      );
    }

    const appVaultQuery = detectAppVaultQuery(
      command,
      store.linkedApps,
      store.connectedRepos
    );
    if (appVaultQuery.type !== 'none') {
      const reply = formatIsolatedAppVaultReply(
        appVaultQuery,
        store.linkedApps,
        store.connectedRepos,
        isUrduInput ? 'ur' : 'en'
      );
      return finalizeLog({
        id: `log_${Date.now()}`,
        command: command.trim(),
        language: isUrduInput ? 'ur' : 'en',
        reply,
        executedActions: [
          appVaultQuery.type === 'inspect_app'
            ? `Inspected isolated app vault: ${appVaultQuery.app.name}`
            : appVaultQuery.type === 'inspect_repo'
              ? `Inspected isolated repo vault: ${appVaultQuery.repo.name}`
              : `Listed ${store.linkedApps.length + store.connectedRepos.length} isolated app vaults`,
        ],
        timestamp: new Date().toISOString(),
        status: 'success',
      });
    }

    const subAppIntent = detectSubAppCommandIntent(
      command,
      store.linkedApps,
      store.connectedRepos,
      store.clonedSubApps ?? []
    );
    if (subAppIntent.type !== 'none') {
      if (subAppIntent.type === 'list_subapps') {
        const reply = formatSubAppsListReply(
          store.clonedSubApps ?? [],
          isUrduInput ? 'ur' : 'en'
        );
        return finalizeLog({
          id: `log_${Date.now()}`,
          command: command.trim(),
          language: isUrduInput ? 'ur' : 'en',
          reply,
          executedActions: [
            `Checked Dynamic Sub-Apps (${(store.clonedSubApps ?? []).length} active)`,
          ],
          timestamp: new Date().toISOString(),
          status: 'success',
        });
      }

      emitStep({
        id: 'step_actions',
        phase: 'action_execution',
        status: 'active',
        labelEn: 'Cloning app structure into live sub-app',
        labelUr: 'ایپ کا مکمل سٹرکچر کلون کر کے لائیو سب ایپ چلائی جا رہی ہے',
      });

      const cloned = await synthesizeAndStoreClonedSubApp(store, {
        sourceKind:
          subAppIntent.type === 'clone_linked_app'
            ? 'linked_app'
            : subAppIntent.type === 'clone_connected_repo'
              ? 'connected_repo'
              : 'custom_prompt',
        sourceId:
          subAppIntent.type === 'clone_linked_app'
            ? subAppIntent.app.id
            : subAppIntent.type === 'clone_connected_repo'
              ? subAppIntent.repo.id
              : undefined,
        customPrompt:
          subAppIntent.type === 'clone_custom' ? subAppIntent.title : undefined,
      });

      emitStep({
        id: 'step_actions',
        phase: 'action_execution',
        status: 'done',
        labelEn: `Sub-app "${cloned.name}" ready & running`,
        labelUr: `سب ایپ "${cloned.nameUr || cloned.name}" تیار اور چلنے کے لیے فعال ہے`,
      });

      const reply = isUrduInput
        ? `کامیابی! "${cloned.nameUr || cloned.name}" کو مکمل ملٹی اسکرین سب ایپ کے طور پر کلون کر کے چلا دیا گیا ہے (${cloned.screens.length} اسکرینز، ${cloned.collections[0]?.rows.length ?? 0} ریکارڈز، ${cloned.actions.length} ٹولز)۔ آپ Benchmarks / App Studio میں اسے براہِ راست چلا سکتے ہیں۔`
        : `Cloned & launched "${cloned.name}" inside CricAgent Studio (${cloned.screens.length} screens, ${cloned.collections[0]?.rows.length ?? 0} initial records, ${cloned.actions.length} interactive tools). Open Benchmarks & App Studio to run it live.`;

      return finalizeLog({
        id: `log_${Date.now()}`,
        command: command.trim(),
        language: isUrduInput ? 'ur' : 'en',
        reply,
        executedActions: [
          `Cloned sub-app: ${cloned.name}`,
          `Screens: Overview · Data & Records · Functions & Tools`,
          `Isolated namespace: ${cloned.isolatedNamespace}`,
        ],
        timestamp: new Date().toISOString(),
        status: 'success',
      });
    }

    if (isListLinkedAppsQuery(command)) {
      const reply = formatLinkedAppsSummary(
        store.linkedApps,
        isUrduInput ? 'ur' : 'en'
      );
      return finalizeLog({
        id: `log_${Date.now()}`,
        command: command.trim(),
        language: isUrduInput ? 'ur' : 'en',
        reply,
        executedActions: [
          `Checked Linked Apps registry (${store.linkedApps.length} linked)`,
        ],
        timestamp: new Date().toISOString(),
        status: 'success',
      });
    }

    if (isSelfNeedsQuery(command)) {
      const state = analyzeAgentSelfNeeds(
        store,
        store.agentState.selfNeedsState
      );
      store.agentState.selfNeedsState = state;
      const reply = formatSelfNeedsSummary(
        state,
        isUrduInput ? 'ur' : 'en'
      );
      return finalizeLog({
        id: `log_${Date.now()}`,
        command: command.trim(),
        language: isUrduInput ? 'ur' : 'en',
        reply,
        executedActions: [
          `Audited Agent Self-Needs (Readiness ${state.readinessScore}%)`,
          `Identified ${state.needs.filter((n) => n.status === 'needed').length} pending improvements`,
        ],
        timestamp: new Date().toISOString(),
        status: 'success',
      });
    }

    const browserIntent = detectBrowserResearchIntent(command);
    if (browserIntent.type === 'browse_web') {
      emitStep({
        id: 'step_ai',
        phase: 'ai_reasoning',
        status: 'active',
        labelEn: 'Browsing web sources in real time',
        labelUr: 'لائیو ویب براؤزر سے معلومات تلاش کی جا رہی ہیں',
        detailEn: browserIntent.targetUrl || browserIntent.query.slice(0, 48),
        detailUr: browserIntent.targetUrl || browserIntent.query.slice(0, 48),
      });
      const researchLog = await performAgentBrowserResearch(store, {
        query: browserIntent.query,
        targetUrl: browserIntent.targetUrl,
      });
      emitStep({
        id: 'step_ai',
        phase: 'ai_reasoning',
        status: 'done',
        labelEn: 'Web research grounded',
        labelUr: 'ویب ریسرچ مکمل ہوگئی',
        detailEn: `${researchLog.sources.length} verified web sources`,
        detailUr: `${researchLog.sources.length} تصدیق شدہ ویب ذرائع`,
      });
      return finalizeLog({
        id: `log_${Date.now()}`,
        command: command.trim(),
        language: isUrduInput ? 'ur' : 'en',
        reply: isUrduInput ? researchLog.summaryUr : researchLog.summaryEn,
        executedActions: [
          `Browser Search & Grounding (${researchLog.sources.length} verified sources)`,
          ...researchLog.recommendedSkillsOrTools
            .slice(0, 2)
            .map((rec) => `Recommended: ${rec}`),
        ],
        timestamp: new Date().toISOString(),
        status: 'success',
      });
    }

    if (browserIntent.type === 'auto_link_needs') {
      emitStep({
        id: 'step_actions',
        phase: 'action_execution',
        status: 'active',
        labelEn: 'Auto-linking needed skill or tool',
        labelUr: 'ضروری سکل یا ٹول خودکار لنک ہو رہا ہے',
      });
      const linked = await linkAgentNeed(store, {
        customTitle: browserIntent.goal,
      });
      emitStep({
        id: 'step_actions',
        phase: 'action_execution',
        status: 'done',
        labelEn: `Linked ${linked.linkedName}`,
        labelUr: `${linked.linkedName} لنک ہوگیا`,
      });
      const reply = isUrduInput
        ? `ایجنٹ نے ضرورت کے مطابق "${linked.linkedName}" (${linked.linkedType}) خود سے لنک کر لیا ہے! اب تیاری کا اسکور ${store.agentState.selfNeedsState?.readinessScore}% ہے۔`
        : `Auto-linked "${linked.linkedName}" (${linked.linkedType}) to satisfy agent need. Readiness score is now ${store.agentState.selfNeedsState?.readinessScore}%.`;
      return finalizeLog({
        id: `log_${Date.now()}`,
        command: command.trim(),
        language: isUrduInput ? 'ur' : 'en',
        reply,
        executedActions: [
          `Auto-linked ${linked.linkedType}: ${linked.linkedName}`,
          `Readiness updated to ${store.agentState.selfNeedsState?.readinessScore}%`,
        ],
        timestamp: new Date().toISOString(),
        status: 'success',
      });
    }

    const isDirectSelfUpgrade =
      /خود کو اپ\s?گریڈ|اپ\s?گریڈ کرو|upgrade yourself|self[- ]?upgrade/i.test(
        command
      );
    if (isDirectSelfUpgrade) {
      emitStep({
        id: 'step_actions',
        phase: 'action_execution',
        status: 'active',
        labelEn: 'Building & verifying full-stack upgrade',
        labelUr: 'فل اسٹیک اپ گریڈ اور TypeScript چیک جاری ہے',
      });
      const evolved = await evolveFullStackUpgrade(store, command.trim());
      emitStep({
        id: 'step_actions',
        phase: 'action_execution',
        status: 'done',
        labelEn: `Upgraded to v${evolved.version}`,
        labelUr: `ورژن v${evolved.version} پر اپ گریڈ مکمل`,
      });
      return finalizeLog(
        {
          id: `log_${Date.now()}`,
          command: command.trim(),
          language: isUrduInput ? 'ur' : 'en',
          reply: isUrduInput
            ? `ایجنٹ کامیابی سے v${evolved.version} پر اپ گریڈ ہو گیا: "${evolved.titleUr}" کے لیے بیک اینڈ API (${evolved.evolution?.endpoint}) اور فرنٹ اینڈ کمپوننٹ (${evolved.evolution?.frontendFile}) بنا کر TypeScript سے تصدیق کر دی گئی ہے۔`
            : `Agent upgraded to v${evolved.version}: generated and TypeScript-verified backend API (${evolved.evolution?.endpoint}) and frontend component (${evolved.evolution?.frontendFile}) for "${evolved.title}".`,
          executedActions: [
            `Full-Stack Self-Upgrade v${evolved.version}`,
            `Backend endpoint: ${evolved.evolution?.endpoint}`,
            `Frontend widget: ${evolved.evolution?.frontendFile}`,
          ],
          timestamp: new Date().toISOString(),
          status: 'success',
        },
        { upgrade: evolved }
      );
    }

    // Step 2b: Central Intelligence Target Routing (Child Agents, Software Engineer, Universal World Knowledge)
    if (classifiedIntent.intentType === 'create_child_agent') {
      emitStep({
        id: 'step_actions',
        phase: 'action_execution',
        status: 'active',
        labelEn: 'Architecting new autonomous child agent',
        labelUr: 'اپنے جیسا نیا خود مختار ایجنٹ تخلیق کیا جا رہا ہے',
      });
      const spawned = await createSpawnedChildAgent(store, {
        instruction: command.trim(),
      });
      emitStep({
        id: 'step_actions',
        phase: 'action_execution',
        status: 'done',
        labelEn: `Spawned "${spawned.name}"`,
        labelUr: `نیا ایجنٹ "${spawned.nameUr || spawned.name}" تیار ہوگیا`,
      });
      return finalizeLog(
        {
          id: `log_${Date.now()}`,
          command: command.trim(),
          language: isUrduInput ? 'ur' : 'en',
          reply: isUrduInput
            ? `کامیابی! میں نے اپنے جیسا نیا خود مختار ایجنٹ "${spawned.nameUr || spawned.name}" (${spawned.roleUr || spawned.role}) تخلیق کر دیا ہے۔ یہ الگ نیم اسپیس (${spawned.isolatedNamespace}) اور اپنے ٹولز (${spawned.toolsEnabled.join(', ')}) کے ساتھ کام کرے گا۔`
            : `Spawned autonomous child agent "${spawned.name}" (${spawned.role}) with isolated namespace ${spawned.isolatedNamespace} and tools [${spawned.toolsEnabled.join(', ')}].`,
          executedActions: [
            `Spawned child agent: ${spawned.name}`,
            `Specialty: ${spawned.specialty}`,
            `Namespace: ${spawned.isolatedNamespace}`,
          ],
          intentBadge: 'create_child_agent',
          timestamp: new Date().toISOString(),
          status: 'success',
        },
        { spawnedAgent: spawned }
      );
    }

    if (classifiedIntent.intentType === 'delegate_child_agent') {
      const targetChild = (store.agentState.spawnedAgents ?? []).find(
        (a) => a.status === 'active' && a.name === classifiedIntent.targetEntity
      );
      if (targetChild) {
        emitStep({
          id: 'step_ai',
          phase: 'ai_reasoning',
          status: 'active',
          labelEn: `Delegating to "${targetChild.name}"`,
          labelUr: `ذیلی ایجنٹ "${targetChild.nameUr || targetChild.name}" کام کر رہا ہے`,
        });
        const childRes = await executeChildAgentPrompt(
          store,
          targetChild.id,
          command.trim(),
          isUrduInput ? 'ur' : 'en'
        );
        emitStep({
          id: 'step_ai',
          phase: 'ai_reasoning',
          status: 'done',
          labelEn: `${targetChild.name} responded`,
          labelUr: `${targetChild.nameUr || targetChild.name} نے جواب مکمل کر لیا`,
        });
        return finalizeLog({
          id: `log_${Date.now()}`,
          command: command.trim(),
          language: isUrduInput ? 'ur' : 'en',
          reply: childRes.reply,
          executedActions: [
            `Executed via child agent: ${targetChild.name}`,
            ...(childRes.sources.length > 0
              ? [`Grounded with ${childRes.sources.length} sources`]
              : []),
            ...(childRes.createdSubAppId
              ? [`Engineered live sub-app (${childRes.createdSubAppId})`]
              : []),
          ],
          sources: childRes.sources.length > 0 ? childRes.sources : undefined,
          intentBadge: 'delegate_child_agent',
          timestamp: new Date().toISOString(),
          status: 'success',
        });
      }
    }

    if (
      classifiedIntent.intentType === 'software_engineer_app' &&
      coreCfg.autoSoftwareEngineer
    ) {
      emitStep({
        id: 'step_actions',
        phase: 'action_execution',
        status: 'active',
        labelEn: 'Engineering full-stack app code & live runner',
        labelUr: 'سافٹ ویئر انجینئر ایپ کوڈ اور لائیو سب ایپ تیار کر رہا ہے',
      });
      const { artifact, subApp } = await engineerFullAppWithBlueprint(store, {
        prompt: command.trim(),
      });
      emitStep({
        id: 'step_actions',
        phase: 'action_execution',
        status: 'done',
        labelEn: `Built "${artifact.appName}" (${artifact.files.length} files)`,
        labelUr: `ایپ "${artifact.appNameUr || artifact.appName}" (${artifact.files.length} فائلز) تیار`,
      });
      return finalizeLog(
        {
          id: `log_${Date.now()}`,
          command: command.trim(),
          language: isUrduInput ? 'ur' : 'en',
          reply: formatEngineeredAppReply(artifact, isUrduInput ? 'ur' : 'en'),
          executedActions: [
            `Software Engineer built: ${artifact.appName}`,
            `Generated ${artifact.files.length} source files (${artifact.files.map((f) => f.path).join(', ')})`,
            `Launched live sub-app: ${subApp.name}`,
          ],
          intentBadge: 'software_engineer_app',
          timestamp: new Date().toISOString(),
          status: 'success',
        },
        { artifact, subApp }
      );
    }

    const { memorySystemBlock, conversationHistory } =
      buildFocusedPromptContext(store.agentState.memory!);

    if (classifiedIntent.intentType === 'world_knowledge') {
      const ai = getGeminiClient();
      const useSearch =
        coreCfg.universalSearchGrounding &&
        classifiedIntent.needsLiveWorldSearch;
      emitStep({
        id: 'step_ai',
        phase: 'ai_reasoning',
        status: 'active',
        labelEn: useSearch
          ? 'Searching verified knowledge & reasoning'
          : 'Reasoning via Nexus Core',
        labelUr: useSearch
          ? 'درست عالمی معلومات اور ویب گراؤنڈنگ سے جواب تیار ہو رہا ہے'
          : 'نیکسس مرکزی ذہانت جواب تیار کر رہی ہے',
        detailEn: `${classifiedIntent.recommendedThinkingDepth.toUpperCase()} reasoning`,
        detailUr: `${classifiedIntent.recommendedThinkingDepth === 'high' ? 'گہرا تجزیہ' : 'تیز موڈ'}`,
      });

      const knowledgeRes = await runCentralKnowledgeQuery(
        ai,
        command.trim(),
        memorySystemBlock,
        conversationHistory,
        isUrduInput ? 'ur' : 'en',
        classifiedIntent.recommendedThinkingDepth,
        useSearch,
        (partial) => {
          callbacks?.onPreview?.(partial, Date.now() - startMs);
        }
      );

      emitStep({
        id: 'step_ai',
        phase: 'ai_reasoning',
        status: 'done',
        labelEn: 'Synthesized verified answer',
        labelUr: 'مستند جواب تیار ہوگیا',
        detailEn:
          knowledgeRes.sources.length > 0
            ? `${knowledgeRes.sources.length} verified sources`
            : 'Nexus Core synthesis',
        detailUr:
          knowledgeRes.sources.length > 0
            ? `${knowledgeRes.sources.length} مستند ذرائع`
            : 'نیکسس مرکزی ذہانت',
      });

      return finalizeLog({
        id: `log_${Date.now()}`,
        command: command.trim(),
        language: isUrduInput ? 'ur' : 'en',
        reply: knowledgeRes.reply,
        executedActions: [
          `Nexus Core intent: ${classifiedIntent.goalSummaryEn}`,
          ...(knowledgeRes.sources.length > 0
            ? [`Verified via Google Search (${knowledgeRes.sources.length} sources)`]
            : ['Answered via Central Intelligence Core']),
        ],
        sources:
          knowledgeRes.sources.length > 0 ? knowledgeRes.sources : undefined,
        intentBadge: 'world_knowledge',
        timestamp: new Date().toISOString(),
        status: 'success',
      });
    }

    // Step 3: Fast Streaming Gemini Reasoning & Planning (Cricket + Multi-Tool Studio Ops)
    const ai = getGeminiClient();
    const activeRules = store.agentState.upgrades
      .filter((u) => u.installed && u.enabled)
      .slice(0, 6)
      .map((u) => `- ${u.title}: ${u.promptRule}`)
      .join('\n');
    const activeSkillRules = (store.agentState.skills ?? [])
      .filter((s) => s.enabled)
      .slice(0, 6)
      .map((s) => `- [${s.name}] ${s.systemPromptRule}`)
      .join('\n');

    const isolatedVaults = buildIsolatedMultiAppContext(
      command,
      store.linkedApps,
      store.connectedRepos
    );

    const systemContext = `You are "${coreCfg.coreName}" inside CricAgent Studio v${store.agentState.version}, an intelligent bilingual (Urdu & English) Software Engineer & Cricket AI Agent managing live scoring, TV broadcasting, player stats, app benchmarking, app engineering, child agents, repos & self-upgrades.

Detected User Intent: ${classifiedIntent.intentType} — ${classifiedIntent.goalSummaryEn}
${memorySystemBlock}

Upgrades: ${activeRules || 'None'}
Skills: ${activeSkillRules || 'None'}
Child Agents: ${(store.agentState.spawnedAgents ?? []).slice(0, 6).map((a) => `${a.name} (${a.role})`).join(', ') || 'None'}
Match: ${activeMatch ? `${activeMatch.title} (${activeMatch.format}), ${activeInn?.battingTeam} ${activeInn?.runs}/${activeInn?.wickets} (${formatOvers(activeInn?.legalBalls ?? 0)} ov) vs ${activeInn?.bowlingTeam}` : 'None'}
Players: ${store.players.slice(0, 6).map((p) => `${p.name} (${p.runs}r, ${p.wickets}w)`).join(', ')}
Benchmarks: ${store.benchmarks.slice(0, 5).map((b) => b.appName).join(', ')}

${isolatedVaults.contextBlock}

Pending Self-Needs: ${(store.agentState.selfNeedsState?.needs ?? []).filter((n) => n.status === 'needed').slice(0, 3).map((n) => n.title).join(', ') || 'None'}

Respond in ${isUrduInput ? 'Urdu' : 'English'}.
Rules: Understand the user's goal & target cleanly. Keep "reply" crisp (1-2 sentences, <45 words) FIRST in JSON. Never claim file/UI changes without emitting EVOLVE_UI, SELF_UPGRADE, ENGINEER_APP, SPAWN_AGENT, or UPDATE_REPO. Return actions: [] for pure Q&A/analysis.
Supported action types: SCORE_BALL(runs,extraType,isWicket), UPDATE_BROADCAST(tickerText,sponsorText,theme), CREATE_MATCH(teamA,teamB,venue,format), BENCHMARK_APP(appName,category,liveScoringScore,broadcastScore,analyticsScore,statsAutomationScore,verdictEn,verdictUr), SELF_UPGRADE(upgradeTitle,upgradeTitleUr,upgradeSummary,upgradeSummaryUr,widgetType,promptRule), EVOLVE_UI, ADD_PLAYER(playerName,playerTeam,playerRole), SCAN_AND_AUTOFIX(errorMessage), DEVELOP_SKILL(skillName,skillNameUr,skillCategory,skillDescription,skillDescriptionUr,skillPromptRule), LINK_APP(sourceUrl,appName), SET_GOAL(goalTitle,goalScope), REMEMBER_FACT(factContent,factCategory), COMPLETE_GOAL, CONNECT_REPO(repoUrl,repoName), READ_REPO_FUNCTIONS(repoName), COMPARE_REPO(repoName,goal), UPDATE_REPO(repoName,goal,targetFilePath), SCAN_SELF_NEEDS, BROWSER_RESEARCH(researchQuery,sourceUrl), LINK_NEEDED_TOOL(needTitle,linkAs), CLONE_SUB_APP(sourceKind,sourceName,customPrompt), ENGINEER_APP(appName,customPrompt), SPAWN_AGENT(agentName,agentRole,agentSpecialty,agentInstruction).`;

    emitStep({
      id: 'step_ai',
      phase: 'ai_reasoning',
      status: 'active',
      labelEn: 'Thinking & streaming response',
      labelUr: 'جواب اور ایکشنز لائیو تیار کیے جا رہے ہیں',
      detailEn:
        classifiedIntent.recommendedThinkingDepth === 'high'
          ? 'Deep reasoning'
          : 'Fast mode',
      detailUr:
        classifiedIntent.recommendedThinkingDepth === 'high'
          ? 'گہرا تجزیہ'
          : 'فاسٹ موڈ',
    });

    let lastPreviewSent = '';
    const parsed = await generateJsonStreamWithFallback<{
      reply: string;
      actions: Array<Record<string, unknown>>;
    }>(
      ai,
      {
        contents: [
          ...conversationHistory.slice(-8),
          { role: 'user', parts: [{ text: command.trim() }] },
        ],
        config: {
          systemInstruction: systemContext,
          maxOutputTokens: 2048,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            propertyOrdering: ['reply', 'actions'],
            properties: {
              reply: { type: Type.STRING },
              actions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    type: { type: Type.STRING },
                    runs: { type: Type.INTEGER },
                    extraType: { type: Type.STRING },
                    isWicket: { type: Type.BOOLEAN },
                    tickerText: { type: Type.STRING },
                    sponsorText: { type: Type.STRING },
                    theme: { type: Type.STRING },
                    teamA: { type: Type.STRING },
                    teamB: { type: Type.STRING },
                    venue: { type: Type.STRING },
                    format: { type: Type.STRING },
                    appName: { type: Type.STRING },
                    category: { type: Type.STRING },
                    liveScoringScore: { type: Type.INTEGER },
                    broadcastScore: { type: Type.INTEGER },
                    analyticsScore: { type: Type.INTEGER },
                    statsAutomationScore: { type: Type.INTEGER },
                    verdictEn: { type: Type.STRING },
                    verdictUr: { type: Type.STRING },
                    upgradeTitle: { type: Type.STRING },
                    upgradeTitleUr: { type: Type.STRING },
                    upgradeSummary: { type: Type.STRING },
                    upgradeSummaryUr: { type: Type.STRING },
                    widgetType: { type: Type.STRING },
                    promptRule: { type: Type.STRING },
                    playerName: { type: Type.STRING },
                    playerTeam: { type: Type.STRING },
                    playerRole: { type: Type.STRING },
                    errorMessage: { type: Type.STRING },
                    skillName: { type: Type.STRING },
                    skillNameUr: { type: Type.STRING },
                    skillCategory: { type: Type.STRING },
                    skillDescription: { type: Type.STRING },
                    skillDescriptionUr: { type: Type.STRING },
                    skillPromptRule: { type: Type.STRING },
                    sourceUrl: { type: Type.STRING },
                    goalTitle: { type: Type.STRING },
                    goalScope: { type: Type.STRING },
                    factContent: { type: Type.STRING },
                    factCategory: { type: Type.STRING },
                    repoUrl: { type: Type.STRING },
                    repoName: { type: Type.STRING },
                    goal: { type: Type.STRING },
                    targetFilePath: { type: Type.STRING },
                    researchQuery: { type: Type.STRING },
                    needTitle: { type: Type.STRING },
                    linkAs: { type: Type.STRING },
                    sourceKind: { type: Type.STRING },
                    sourceName: { type: Type.STRING },
                    customPrompt: { type: Type.STRING },
                    agentName: { type: Type.STRING },
                    agentRole: { type: Type.STRING },
                    agentSpecialty: { type: Type.STRING },
                    agentInstruction: { type: Type.STRING },
                  },
                  required: ['type'],
                },
              },
            },
            required: ['reply', 'actions'],
          },
        },
      },
      (accumulated) => {
        const preview = extractPartialJsonReply(accumulated);
        if (preview && preview !== lastPreviewSent) {
          lastPreviewSent = preview;
          callbacks?.onPreview?.(preview, Date.now() - startMs);
        }
      }
    );

    emitStep({
      id: 'step_ai',
      phase: 'ai_reasoning',
      status: 'done',
      labelEn: 'Generated response plan',
      labelUr: 'جواب اور منصوبہ تیار ہوگیا',
      detailEn: `${(parsed.actions ?? []).length} actions`,
      detailUr: `${(parsed.actions ?? []).length} ایکشنز`,
    });

    const executedDescriptions: string[] = [];

    if ((parsed.actions ?? []).length > 0) {
      emitStep({
        id: 'step_actions',
        phase: 'action_execution',
        status: 'active',
        labelEn: 'Executing app updates',
        labelUr: 'ایپ میں تبدیلیاں لاگو کی جا رہی ہیں',
      });
    }

    for (const act of parsed.actions ?? []) {
      const type = String(act.type || '');
      if (type === 'SCORE_BALL') {
        const mIdx = store.matches.findIndex(
          (m) => m.id === store.activeMatchId
        );
        if (mIdx !== -1) {
          const resBall = scoreBall(
            store.matches[mIdx],
            {
              runs: Number(act.runs ?? 0),
              extraType: (act.extraType as ScoreBallInput['extraType']) ?? 'none',
              isWicket: Boolean(act.isWicket),
            },
            store.players
          );
          store.matches[mIdx] = resBall.nextMatch;
          store.players = resBall.nextPlayers;
          syncBroadcastTicker(store);
          executedDescriptions.push(
            `Scored ball (${resBall.ballEvent.label}) & synced player stats`
          );
        }
      } else if (type === 'UPDATE_BROADCAST') {
        if (typeof act.tickerText === 'string' && act.tickerText) {
          store.broadcastConfig.tickerText = act.tickerText;
        }
        if (typeof act.sponsorText === 'string' && act.sponsorText) {
          store.broadcastConfig.sponsorText = act.sponsorText;
        }
        if (
          act.theme === 'emerald' ||
          act.theme === 'slate' ||
          act.theme === 'amber'
        ) {
          store.broadcastConfig.theme = act.theme;
        }
        executedDescriptions.push('Updated live TV broadcast overlay');
      } else if (type === 'CREATE_MATCH' && typeof act.teamA === 'string' && typeof act.teamB === 'string') {
        const teamA = act.teamA;
        const teamB = act.teamB;
        const fallbackA = store.players.slice(0, 5).map((p) => p.id);
        const fallbackB = store.players.slice(5, 10).map((p) => p.id);
        const newMatch: MatchState = {
          id: `match_${Date.now()}`,
          title: `${teamA} vs ${teamB}`,
          venue: typeof act.venue === 'string' ? act.venue : 'National Stadium',
          format:
            act.format === 'ODI' || act.format === 'T10' ? act.format : 'T20',
          oversLimit: act.format === 'ODI' ? 50 : act.format === 'T10' ? 10 : 20,
          status: 'live',
          teamA,
          teamAShort: teamA.slice(0, 3).toUpperCase(),
          teamB,
          teamBShort: teamB.slice(0, 3).toUpperCase(),
          teamAPlayers: fallbackA,
          teamBPlayers: fallbackB,
          currentInningsIndex: 0,
          innings: [
            {
              inningsNumber: 1,
              battingTeam: teamA,
              bowlingTeam: teamB,
              runs: 0,
              wickets: 0,
              legalBalls: 0,
              extras: { wides: 0, noBalls: 0, byes: 0, legByes: 0 },
              strikerId: fallbackA[0],
              nonStrikerId: fallbackA[1],
              bowlerId: fallbackB[0],
              batters: [
                {
                  playerId: fallbackA[0],
                  name:
                    store.players.find((p) => p.id === fallbackA[0])?.name ??
                    'Batter 1',
                  runs: 0,
                  balls: 0,
                  fours: 0,
                  sixes: 0,
                  isOut: false,
                  dismissalText: 'not out',
                },
                {
                  playerId: fallbackA[1],
                  name:
                    store.players.find((p) => p.id === fallbackA[1])?.name ??
                    'Batter 2',
                  runs: 0,
                  balls: 0,
                  fours: 0,
                  sixes: 0,
                  isOut: false,
                  dismissalText: 'not out',
                },
              ],
              bowlers: [
                {
                  playerId: fallbackB[0],
                  name:
                    store.players.find((p) => p.id === fallbackB[0])?.name ??
                    'Bowler 1',
                  legalBalls: 0,
                  maidens: 0,
                  runsConceded: 0,
                  wickets: 0,
                  wides: 0,
                  noBalls: 0,
                },
              ],
              fallOfWickets: [],
              ballHistory: [],
            },
          ],
        };
        store.matches.unshift(newMatch);
        store.activeMatchId = newMatch.id;
        syncBroadcastTicker(store);
        executedDescriptions.push(`Created & activated match: ${newMatch.title}`);
      } else if (type === 'BENCHMARK_APP' && typeof act.appName === 'string') {
        const bench: BenchmarkApp = {
          id: `bench_${Date.now()}`,
          appName: act.appName,
          category:
            typeof act.category === 'string' ? act.category : 'Cricket App',
          liveScoringScore: Number(act.liveScoringScore ?? 85),
          broadcastScore: Number(act.broadcastScore ?? 78),
          analyticsScore: Number(act.analyticsScore ?? 82),
          statsAutomationScore: Number(act.statsAutomationScore ?? 84),
          strengths: ['Reviewed via AI Command Console'],
          gaps: ['Missing bilingual command & self-upgrade architecture'],
          verdictEn:
            typeof act.verdictEn === 'string'
              ? act.verdictEn
              : 'Evaluated by CricAgent.',
          verdictUr:
            typeof act.verdictUr === 'string'
              ? act.verdictUr
              : 'ایجنٹ کے ذریعے جائزہ مکمل۔',
          analyzedAt: new Date().toISOString(),
        };
        store.benchmarks.unshift(bench);
        executedDescriptions.push(`Benchmarked app: ${bench.appName}`);
      } else if (type === 'SELF_UPGRADE') {
        const evolved = await evolveFullStackUpgrade(store, command.trim(), {
          title:
            typeof act.upgradeTitle === 'string' && act.upgradeTitle
              ? act.upgradeTitle
              : undefined,
          titleUr:
            typeof act.upgradeTitleUr === 'string' && act.upgradeTitleUr
              ? act.upgradeTitleUr
              : undefined,
          summary:
            typeof act.upgradeSummary === 'string' && act.upgradeSummary
              ? act.upgradeSummary
              : undefined,
          summaryUr:
            typeof act.upgradeSummaryUr === 'string' && act.upgradeSummaryUr
              ? act.upgradeSummaryUr
              : undefined,
          promptRule:
            typeof act.promptRule === 'string' && act.promptRule
              ? act.promptRule
              : undefined,
        });
        executedDescriptions.push(
          `Full-Stack Self-Upgrade v${evolved.version}: Backend ${evolved.evolution?.endpoint} + Frontend ${evolved.evolution?.frontendFile}`
        );
      } else if (type === 'EVOLVE_UI') {
        const evolvedUi = await evolveUiDesign(store, command.trim());
        executedDescriptions.push(
          `UI Evolution applied: ${evolvedUi.consoleStyle} (${evolvedUi.consoleEaseMode})`
        );
      } else if (type === 'LINK_APP' && typeof act.sourceUrl === 'string') {
        const linked = await linkAndUnderstandExternalApp(store, {
          name: typeof act.appName === 'string' ? act.appName : undefined,
          connectionType: 'url',
          sourceUrl: act.sourceUrl,
        });
        executedDescriptions.push(
          `Linked external app: ${linked.name} (${linked.connectionType})`
        );
      } else if (type === 'ADD_PLAYER' && typeof act.playerName === 'string') {
        const created: PlayerProfile = {
          id: `p_${Date.now()}`,
          name: act.playerName,
          nameUr: act.playerName,
          team:
            typeof act.playerTeam === 'string'
              ? act.playerTeam
              : 'Lahore Falcons',
          role:
            act.playerRole === 'Bowler' ||
            act.playerRole === 'Batter' ||
            act.playerRole === 'Wicket-Keeper'
              ? act.playerRole
              : 'All-Rounder',
          battingStyle: 'Right-hand bat',
          bowlingStyle: 'Right-arm medium',
          matches: 1,
          innings: 1,
          runs: 0,
          ballsFaced: 0,
          fours: 0,
          sixes: 0,
          highScore: 0,
          notOuts: 0,
          wickets: 0,
          ballsBowled: 0,
          runsConceded: 0,
          bestBowlingWickets: 0,
          bestBowlingRuns: 0,
        };
        store.players.unshift(created);
        executedDescriptions.push(`Added player: ${created.name}`);
      } else if (type === 'SCAN_AND_AUTOFIX') {
        const healed = autoHealStore(
          store,
          'manual',
          typeof act.errorMessage === 'string' ? act.errorMessage : command.trim()
        );
        store = healed.healedStore;
        syncBroadcastTicker(store);
        executedDescriptions.push(
          healed.incidentsAdded.length > 0
            ? `Scanned & auto-fixed ${healed.incidentsAdded.length} issue(s)`
            : 'Ran full integrity scan — system 100% healthy'
        );
      } else if (type === 'DEVELOP_SKILL') {
        const nextVer = bumpMinorVersion(store.agentState.version);
        const sName =
          typeof act.skillName === 'string' && act.skillName
            ? act.skillName
            : 'AI Developed Tactical Skill';
        const sNameUr =
          typeof act.skillNameUr === 'string' && act.skillNameUr
            ? act.skillNameUr
            : 'خودکار تیار کردہ کرکٹ سکل';
        const validCats: AgentSkill['category'][] = [
          'scoring',
          'broadcast',
          'analytics',
          'coaching',
          'automation',
        ];
        const sCat = validCats.includes(act.skillCategory as AgentSkill['category'])
          ? (act.skillCategory as AgentSkill['category'])
          : 'analytics';
        const createdSkill: AgentSkill = {
          id: `skill_${Date.now()}`,
          slug: sName.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
          name: sName,
          nameUr: sNameUr,
          category: sCat,
          version: nextVer,
          description:
            typeof act.skillDescription === 'string' && act.skillDescription
              ? act.skillDescription
              : 'Autonomously developed skill via Command Console.',
          descriptionUr:
            typeof act.skillDescriptionUr === 'string' && act.skillDescriptionUr
              ? act.skillDescriptionUr
              : 'صارف کی ہدایت پر خودکار طور پر تیار کی گئی سکل۔',
          systemPromptRule:
            typeof act.skillPromptRule === 'string' && act.skillPromptRule
              ? act.skillPromptRule
              : `Apply ${sName} in match analysis.`,
          triggerKeywords: [sName.toLowerCase()],
          formulaType: 'custom_calculator',
          enabled: true,
          autoDeveloped: true,
          usageCount: 1,
          createdAt: new Date().toISOString(),
        };
        const m = store.matches.find((x) => x.id === store.activeMatchId);
        const out = executeAgentSkill(createdSkill, m, store.players);
        createdSkill.lastRunOutputEn = out.outputEn;
        createdSkill.lastRunOutputUr = out.outputUr;
        store.agentState.skills = [createdSkill, ...(store.agentState.skills ?? [])];
        store.agentState.version = nextVer;
        store.agentState.capabilities.push(`Skill: ${createdSkill.name}`);
        executedDescriptions.push(`Self-developed skill: ${createdSkill.name}`);
      } else if (type === 'SET_GOAL' && typeof act.goalTitle === 'string') {
        const resGoal = setOrSwitchGoal(
          store.agentState.memory!,
          act.goalTitle,
          typeof act.goalScope === 'string' ? act.goalScope : undefined,
          'activate'
        );
        store.agentState.memory = resGoal.nextMemory;
        executedDescriptions.push(`Locked focus goal: ${resGoal.goal.title}`);
      } else if (type === 'REMEMBER_FACT' && typeof act.factContent === 'string') {
        const validCats: MemoryFact['category'][] = [
          'rule',
          'preference',
          'decision',
          'context',
        ];
        const cat = validCats.includes(act.factCategory as MemoryFact['category'])
          ? (act.factCategory as MemoryFact['category'])
          : 'context';
        const resFact = upsertPinnedFact(
          store.agentState.memory!,
          act.factContent,
          cat
        );
        store.agentState.memory = resFact.nextMemory;
        executedDescriptions.push(`Pinned memory fact (${cat})`);
      } else if (type === 'COMPLETE_GOAL') {
        const activeG = getActiveGoal(store.agentState.memory!);
        if (activeG) {
          store.agentState.memory = updateGoalStatus(
            store.agentState.memory!,
            activeG.id,
            'complete'
          );
          executedDescriptions.push(`Completed goal: ${activeG.title}`);
        }
      } else if (type === 'CONNECT_REPO' && typeof act.repoUrl === 'string') {
        const repoId = sanitizeRepoId(
          `repo_${Date.now()}_${typeof act.repoName === 'string' ? act.repoName : 'gh'}`
        );
        const synced = await fetchGitHubRepoToWorkspace(repoId, act.repoUrl);
        const connected: ConnectedRepo = {
          id: repoId,
          name:
            typeof act.repoName === 'string' && act.repoName
              ? act.repoName
              : `${synced.owner}/${synced.repoName}`,
          sourceType: 'github',
          repoUrl: synced.normalizedUrl,
          owner: synced.owner,
          repoName: synced.repoName,
          branch: synced.branch,
          filesCount: synced.filePaths.length,
          filePaths: synced.filePaths,
          functions: synced.functions,
          updates: [],
          lastSyncedAt: new Date().toISOString(),
        };
        store.connectedRepos = [connected, ...store.connectedRepos];
        executedDescriptions.push(
          `Connected repo ${connected.name} (${connected.functions.length} functions parsed)`
        );
      } else if (type === 'READ_REPO_FUNCTIONS') {
        const targetRepo =
          (typeof act.repoName === 'string' &&
            store.connectedRepos.find((r) =>
              r.name.toLowerCase().includes(act.repoName!.toString().toLowerCase())
            )) ||
          store.connectedRepos[0];
        if (targetRepo) {
          parsed.reply = formatRepoFunctionsSummary(
            targetRepo,
            isUrduInput ? 'ur' : 'en'
          );
          executedDescriptions.push(
            `Read ${targetRepo.functions.length} functions from ${targetRepo.name}`
          );
        }
      } else if (type === 'COMPARE_REPO' || type === 'UPDATE_REPO') {
        const targetRepo =
          (typeof act.repoName === 'string' &&
            store.connectedRepos.find((r) =>
              r.name.toLowerCase().includes(act.repoName!.toString().toLowerCase())
            )) ||
          store.connectedRepos[0];
        if (targetRepo) {
          const taskGoal =
            typeof act.goal === 'string' && act.goal.trim()
              ? act.goal.trim()
              : command.trim();
          const taskRes = await runRepoGoalTask(
            store,
            targetRepo,
            type === 'UPDATE_REPO' ? 'update' : 'compare',
            taskGoal,
            typeof act.targetFilePath === 'string' ? act.targetFilePath : undefined
          );
          if (type === 'UPDATE_REPO' && taskRes.updateRecord) {
            parsed.reply = isUrduInput
              ? taskRes.updateRecord.summaryUr
              : taskRes.updateRecord.summaryEn;
            executedDescriptions.push(
              `Updated repo file ${taskRes.updateRecord.filePath} in ${targetRepo.name}`
            );
          } else if (taskRes.comparison) {
            parsed.reply = isUrduInput
              ? taskRes.comparison.summaryUr
              : taskRes.comparison.summaryEn;
            executedDescriptions.push(
              `Completed comparative review of ${targetRepo.name}`
            );
          }
        }
      } else if (type === 'SCAN_SELF_NEEDS') {
        const state = analyzeAgentSelfNeeds(
          store,
          store.agentState.selfNeedsState
        );
        store.agentState.selfNeedsState = state;
        parsed.reply = formatSelfNeedsSummary(
          state,
          isUrduInput ? 'ur' : 'en'
        );
        executedDescriptions.push(
          `Scanned self-needs (Readiness ${state.readinessScore}%)`
        );
      } else if (type === 'BROWSER_RESEARCH') {
        const q =
          (typeof act.researchQuery === 'string' && act.researchQuery.trim()) ||
          command.trim();
        const log = await performAgentBrowserResearch(store, {
          query: q,
          targetUrl: typeof act.sourceUrl === 'string' ? act.sourceUrl : undefined,
        });
        parsed.reply = isUrduInput ? log.summaryUr : log.summaryEn;
        executedDescriptions.push(
          `Browser Web Research (${log.sources.length} sources)`
        );
      } else if (type === 'LINK_NEEDED_TOOL') {
        const linkAsVal =
          act.linkAs === 'tool_upgrade' || act.linkAs === 'app_url'
            ? act.linkAs
            : 'skill';
        const linked = await linkAgentNeed(store, {
          customTitle:
            typeof act.needTitle === 'string' ? act.needTitle : undefined,
          linkAs: linkAsVal,
          sourceUrl:
            typeof act.sourceUrl === 'string' ? act.sourceUrl : undefined,
        });
        executedDescriptions.push(
          `Auto-linked ${linked.linkedType}: ${linked.linkedName}`
        );
      } else if (type === 'CLONE_SUB_APP') {
        const sName =
          typeof act.sourceName === 'string' ? act.sourceName.toLowerCase() : '';
        const matchedApp = store.linkedApps.find((a) =>
          sName ? a.name.toLowerCase().includes(sName) : false
        );
        const matchedRepo = store.connectedRepos.find((r) =>
          sName ? r.name.toLowerCase().includes(sName) : false
        );
        const sKind: SubAppSourceKind = matchedApp
          ? 'linked_app'
          : matchedRepo
            ? 'connected_repo'
            : act.sourceKind === 'connected_repo' && store.connectedRepos[0]
              ? 'connected_repo'
              : act.sourceKind === 'linked_app' && store.linkedApps[0]
                ? 'linked_app'
                : 'custom_prompt';
        const cloned = await synthesizeAndStoreClonedSubApp(store, {
          sourceKind: sKind,
          sourceId:
            sKind === 'linked_app'
              ? (matchedApp ?? store.linkedApps[0])?.id
              : sKind === 'connected_repo'
                ? (matchedRepo ?? store.connectedRepos[0])?.id
                : undefined,
          customPrompt:
            typeof act.customPrompt === 'string' && act.customPrompt.trim()
              ? act.customPrompt.trim()
              : command.trim(),
        });
        executedDescriptions.push(`Cloned & launched sub-app: ${cloned.name}`);
      } else if (type === 'ENGINEER_APP') {
        const built = await engineerFullAppWithBlueprint(store, {
          appName:
            typeof act.appName === 'string' && act.appName.trim()
              ? act.appName.trim()
              : undefined,
          prompt:
            typeof act.customPrompt === 'string' && act.customPrompt.trim()
              ? act.customPrompt.trim()
              : command.trim(),
        });
        executedDescriptions.push(
          `Engineered app "${built.artifact.appName}" (${built.artifact.files.length} files)`
        );
      } else if (type === 'SPAWN_AGENT') {
        const validSpec: ChildAgentSpecialty[] = [
          'software_engineer',
          'research_analyst',
          'qa_security',
          'product_architect',
          'cricket_tactician',
          'custom',
        ];
        const spawned = await createSpawnedChildAgent(store, {
          name: typeof act.agentName === 'string' ? act.agentName : undefined,
          role: typeof act.agentRole === 'string' ? act.agentRole : undefined,
          specialty: validSpec.includes(act.agentSpecialty as ChildAgentSpecialty)
            ? (act.agentSpecialty as ChildAgentSpecialty)
            : undefined,
          instruction:
            typeof act.agentInstruction === 'string' && act.agentInstruction.trim()
              ? act.agentInstruction.trim()
              : command.trim(),
        });
        executedDescriptions.push(`Spawned child agent: ${spawned.name}`);
      }
    }

    if ((parsed.actions ?? []).length > 0) {
      emitStep({
        id: 'step_actions',
        phase: 'action_execution',
        status: 'done',
        labelEn: 'Applied actions to live app',
        labelUr: 'تبدیلیاں لائیو ایپ میں لاگو ہوگئیں',
        detailEn: executedDescriptions.join(' · ') || 'Synced',
        detailUr: executedDescriptions.join(' · ') || 'مکمل',
      });
    }

    return finalizeLog({
      id: `log_${Date.now()}`,
      command: command.trim(),
      language: isUrduInput ? 'ur' : 'en',
      reply: parsed.reply,
      executedActions:
        executedDescriptions.length > 0
          ? executedDescriptions
          : ['Analyzed command & responded'],
      intentBadge: classifiedIntent.intentType,
      timestamp: new Date().toISOString(),
      status: 'success',
    });
  }

  // Real-time SSE Streaming Command Endpoint (Google Gemini-style live thinking/progress)
  app.post('/api/agent/command/stream', async (req, res) => {
    const { command, language } = req.body as {
      command?: string;
      language?: LanguageMode;
    };
    if (!command?.trim()) {
      res.status(400).json({ error: 'Command text is required.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const sendSse = (event: string, payload: unknown) => {
      if (res.writableEnded) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
    };

    try {
      const result = await executeAgentCommandPipeline(command, language, {
        onStep: (step) => sendSse('step', step),
        onPreview: (replyPreview, elapsedMs) =>
          sendSse('preview', { replyPreview, elapsedMs }),
      });
      sendSse('complete', {
        store: result.store,
        log: result.log,
        ...result.extra,
      });
      res.end();
    } catch (err) {
      store = normalizeStore(store);
      const isUrduInput =
        /[\u0600-\u06FF]/.test(command) || language === 'ur';
      const formatted = formatGeminiRouteError(
        err,
        'Agent command execution failed'
      );
      const errLog: AgentCommandLog = {
        id: `log_err_${Date.now()}`,
        command: command.trim(),
        language: isUrduInput ? 'ur' : 'en',
        reply: formatted.message,
        executedActions: [],
        timestamp: new Date().toISOString(),
        status: 'error',
      };
      store.agentState.commandLogs.unshift(errLog);
      saveStore(store);
      sendSse('error', {
        error: formatted.message,
        status: formatted.status,
        store,
        log: errLog,
      });
      res.end();
    }
  });

  // Central AI Agent Command Execution Console (Standard JSON POST, shares fast pipeline)
  app.post('/api/agent/command', async (req, res) => {
    const { command, language } = req.body as {
      command: string;
      language?: LanguageMode;
    };
    if (!command?.trim()) {
      res.status(400).json({ error: 'Command text is required.' });
      return;
    }
    const isUrduInput =
      /[\u0600-\u06FF]/.test(command) || language === 'ur';

    try {
      const result = await executeAgentCommandPipeline(command, language);
      res.json({ store: result.store, log: result.log, ...result.extra });
    } catch (err) {
      store = normalizeStore(store);
      const formatted = formatGeminiRouteError(
        err,
        'Agent command execution failed'
      );
      const errLog: AgentCommandLog = {
        id: `log_err_${Date.now()}`,
        command: command.trim(),
        language: isUrduInput ? 'ur' : 'en',
        reply: formatted.message,
        executedActions: [],
        timestamp: new Date().toISOString(),
        status: 'error',
      };
      store.agentState.commandLogs.unshift(errLog);
      saveStore(store);
      res.status(formatted.status).json({
        error: formatted.message,
        store,
        log: errLog,
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result) return next();
        const patched = result.code.replace(
          'const createWebSocketModuleRunnerTransport =',
          'const createWebSocketModuleRunnerTransport = () => ({ async connect({ onMessage }) { onMessage?.({ type: "custom", event: "vite:ws:connect", data: {} }); }, disconnect() {}, send() {} }); const _unusedCreateWebSocketModuleRunnerTransport ='
        );
        res.setHeader('Content-Type', 'application/javascript');
        res.send(patched);
      } catch (err) {
        next(err);
      }
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CricAgent Studio running on http://0.0.0.0:${PORT}`);
  });
}

startServer();

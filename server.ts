import 'dotenv/config';
import { execFile } from 'child_process';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { promisify } from 'util';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, Type } from '@google/genai';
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
  executeEvolvedBackendLogic,
  generateBackendExtensionSource,
  generateBackendRegistrySource,
  generateFrontendExtensionSource,
  generateFrontendRegistrySource,
  sanitizeSlug,
  type FullStackUpgradeBlueprint,
} from './src/utils/selfEvolutionEngine';
import {
  createDefaultSkills,
  executeAgentSkill,
} from './src/utils/skillsEngine';

const execFileAsync = promisify(execFile);
import type {
  AgentCommandLog,
  AgentSkill,
  AgentUpgrade,
  AppStore,
  BenchmarkApp,
  BroadcastConfig,
  DebugIncident,
  LanguageMode,
  MatchState,
  PlayerProfile,
} from './src/types/cricket';

const PORT = 3000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'store.json');

function normalizeStore(store: AppStore): AppStore {
  if (!store.agentState.debugState) {
    store.agentState.debugState = createDefaultDebugState();
  }
  if (!store.agentState.skills || store.agentState.skills.length === 0) {
    store.agentState.skills = createDefaultSkills();
  }
  const healCap = 'Autonomous Self-Healing Debugging & Auto-Fix System';
  if (!store.agentState.capabilities.includes(healCap)) {
    store.agentState.capabilities.push(healCap);
  }
  return store;
}

function loadStore(): AppStore {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(STORE_PATH)) {
    const seed = createSeedStore();
    fs.writeFileSync(STORE_PATH, JSON.stringify(seed, null, 2), 'utf8');
    return seed;
  }
  try {
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    return normalizeStore(JSON.parse(raw) as AppStore);
  } catch {
    const seed = createSeedStore();
    fs.writeFileSync(STORE_PATH, JSON.stringify(seed, null, 2), 'utf8');
    return seed;
  }
}

function saveStore(store: AppStore): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2), 'utf8');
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
      await new Promise((resolve) => setTimeout(resolve, 350));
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
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
  throw lastError;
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
  const prompt = `You are the Full-Stack Self-Upgrade Architect inside CricAgent Studio (v${store.agentState.version}).
Existing upgrades: ${existingTitles}.
Active Match: ${activeMatch?.title ?? 'Live T20 Match'}.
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
  app.use(express.json({ limit: '2mb' }));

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

      const skillPrompt = `You are the Self-Development Architect of CricAgent Studio v${store.agentState.version}.
Existing Skills: ${existingNames}
Competitor Cricket App Gaps: ${gapsSummary}
Current Match Context: ${activeMatch?.title ?? 'Live T20 Match'}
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

  // Central AI Agent Command Execution Console (Urdu & English)
  app.post('/api/agent/command', async (req, res) => {
    store = normalizeStore(store);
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
      const isDirectSelfUpgrade =
        /خود کو اپ\s?گریڈ|اپ\s?گریڈ کرو|upgrade yourself|self[- ]?upgrade/i.test(
          command
        );

      if (isDirectSelfUpgrade) {
        const evolved = await evolveFullStackUpgrade(store, command.trim());
        const logEntry: AgentCommandLog = {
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
        };
        store.agentState.commandLogs.unshift(logEntry);
        saveStore(store);
        res.json({ store, log: logEntry, upgrade: evolved });
        return;
      }

      const ai = getGeminiClient();
      const activeMatch = store.matches.find(
        (m) => m.id === store.activeMatchId
      );
      const activeInn =
        activeMatch?.innings[activeMatch.currentInningsIndex];
      const activeRules = store.agentState.upgrades
        .filter((u) => u.installed && u.enabled)
        .map((u) => `- ${u.title}: ${u.promptRule}`)
        .join('\n');
      const activeSkillRules = (store.agentState.skills ?? [])
        .filter((s) => s.enabled)
        .map((s) => `- [Skill: ${s.name}] ${s.systemPromptRule}`)
        .join('\n');

      const systemContext = `You are CricAgent Studio v${store.agentState.version}, a self-upgrading & self-developing bilingual (Urdu & English) Cricket AI Agent operating a real live scoring, TV broadcasting, player statistics, and cricket app benchmarking platform.

Active Upgrade Rules:
${activeRules || 'None'}

Active Agent Skills:
${activeSkillRules || 'None'}

Current Match: ${activeMatch ? `${activeMatch.title} (${activeMatch.format}), ${activeInn?.battingTeam} ${activeInn?.runs}/${activeInn?.wickets} (${formatOvers(activeInn?.legalBalls ?? 0)} ov) vs ${activeInn?.bowlingTeam}` : 'None'}
Top Players in DB: ${store.players.slice(0, 8).map((p) => `${p.name} (${p.runs} runs, ${p.wickets} wkts)`).join(', ')}
Benchmarked Apps: ${store.benchmarks.map((b) => b.appName).join(', ')}

Respond in ${isUrduInput ? 'Urdu (with clear cricket terms)' : 'English'} matching the user's command.
Also return concrete executable "actions" that mutate the live app whenever the user asks to:
1) score runs/wicket ("SCORE_BALL" with runs, extraType, isWicket)
2) update broadcast ticker/sponsor/theme ("UPDATE_BROADCAST" with tickerText, sponsorText, theme)
3) create a match ("CREATE_MATCH" with teamA, teamB, venue, format)
4) benchmark/review a cricket app ("BENCHMARK_APP" with appName, category, liveScoringScore, broadcastScore, analyticsScore, statsAutomationScore, verdictEn, verdictUr)
5) upgrade yourself or add a new full-stack backend+frontend capability ("SELF_UPGRADE" with upgradeTitle, upgradeTitleUr, upgradeSummary, upgradeSummaryUr, widgetType, promptRule) — ALWAYS pick SELF_UPGRADE when user says "خود کو اپ گریڈ کرو" or "upgrade yourself"
6) boost/update a player's career stat note or add a player ("ADD_PLAYER" with playerName, playerTeam, playerRole)
7) scan, debug, or auto-fix errors in the app ("SCAN_AND_AUTOFIX" with errorMessage)
8) develop & register a new reusable skill ("DEVELOP_SKILL" with skillName, skillNameUr, skillCategory, skillDescription, skillDescriptionUr, skillPromptRule)
Keep "reply" concise (1-2 crisp sentences, under 40 words) and keep all string fields short; NEVER write source code or markdown inside JSON fields (the TypeScript compiler pipeline generates the code files separately). If the command is informational/analytical, return actions: [] and give a sharp, helpful cricket answer.`;

      const parsed = await generateJsonWithFallback<{
        reply: string;
        actions: Array<Record<string, unknown>>;
      }>(ai, {
        contents: command.trim(),
        config: {
          systemInstruction: systemContext,
          maxOutputTokens: 4096,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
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
                  },
                  required: ['type'],
                },
              },
            },
            required: ['reply', 'actions'],
          },
        },
      });

      const executedDescriptions: string[] = [];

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
        }
      }

      const logEntry: AgentCommandLog = {
        id: `log_${Date.now()}`,
        command: command.trim(),
        language: isUrduInput ? 'ur' : 'en',
        reply: parsed.reply,
        executedActions:
          executedDescriptions.length > 0
            ? executedDescriptions
            : ['Analyzed command & responded'],
        timestamp: new Date().toISOString(),
        status: 'success',
      };

      store.agentState.commandLogs.unshift(logEntry);
      saveStore(store);
      res.json({ store, log: logEntry });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Agent command execution failed';
      const errLog: AgentCommandLog = {
        id: `log_err_${Date.now()}`,
        command: command.trim(),
        language: isUrduInput ? 'ur' : 'en',
        reply: msg,
        executedActions: [],
        timestamp: new Date().toISOString(),
        status: 'error',
      };
      store.agentState.commandLogs.unshift(errLog);
      saveStore(store);
      res.status(500).json({ error: msg, store, log: errLog });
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

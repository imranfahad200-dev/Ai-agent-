import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, Type } from '@google/genai';
import { createSeedStore } from './src/data/seedData';
import {
  formatOvers,
  scoreBall,
  undoLastBall,
  type ScoreBallInput,
} from './src/utils/cricketEngine';
import type {
  AgentCommandLog,
  AgentUpgrade,
  AppStore,
  BenchmarkApp,
  BroadcastConfig,
  LanguageMode,
  MatchState,
  PlayerProfile,
} from './src/types/cricket';

const PORT = 3000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'store.json');

function loadStore(): AppStore {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(STORE_PATH)) {
    const seed = createSeedStore();
    fs.writeFileSync(STORE_PATH, JSON.stringify(seed, null, 2), 'utf8');
    return seed;
  }
  try {
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    return JSON.parse(raw) as AppStore;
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

  // Score a ball and auto-sync player career stats
  app.post('/api/match/ball', (req, res) => {
    try {
      const { matchId, ball } = req.body as {
        matchId?: string;
        ball: ScoreBallInput;
      };
      const targetMatchId = matchId ?? store.activeMatchId;
      const idx = store.matches.findIndex((m) => m.id === targetMatchId);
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
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to score ball',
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

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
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
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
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

      // Synthesize a new self-upgrade with Gemini
      const ai = getGeminiClient();
      const existingTitles = store.agentState.upgrades
        .map((u) => u.title)
        .join(', ');
      const prompt = `You are the Self-Upgrade Architect inside CricAgent Studio (current version ${store.agentState.version}).
Existing upgrades: ${existingTitles}.
User upgrade request (or gap to close): "${instruction?.trim() || 'Analyze current cricket app benchmarks and propose the highest-impact new cricket scoring/broadcasting/analytics upgrade module'}".
Design a concrete, practical cricket feature upgrade module. Pick widgetType from: "dls_calculator", "super_over_sim", "run_predictor", or "custom_insight". Provide bilingual English + Urdu titles and summaries, a promptRule that upgrades the AI Agent's future reasoning, and customConfig parameters.`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              titleUr: { type: Type.STRING },
              summary: { type: Type.STRING },
              summaryUr: { type: Type.STRING },
              widgetType: { type: Type.STRING },
              promptRule: { type: Type.STRING },
              metricLabel: { type: Type.STRING },
              formulaHint: { type: Type.STRING },
              parameters: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            required: [
              'title',
              'titleUr',
              'summary',
              'summaryUr',
              'widgetType',
              'promptRule',
            ],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim()) as {
        title: string;
        titleUr: string;
        summary: string;
        summaryUr: string;
        widgetType: string;
        promptRule: string;
        metricLabel?: string;
        formulaHint?: string;
        parameters?: string[];
      };

      const validWidgetTypes = [
        'dls_calculator',
        'super_over_sim',
        'run_predictor',
        'custom_insight',
      ];
      const safeWidgetType = validWidgetTypes.includes(parsed.widgetType)
        ? (parsed.widgetType as AgentUpgrade['widgetType'])
        : 'custom_insight';

      const nextVersion = bumpMinorVersion(store.agentState.version);
      const newUpgrade: AgentUpgrade = {
        id: `upg_${Date.now()}`,
        version: nextVersion,
        title: parsed.title,
        titleUr: parsed.titleUr,
        summary: parsed.summary,
        summaryUr: parsed.summaryUr,
        widgetType: safeWidgetType,
        promptRule: parsed.promptRule,
        installed: true,
        enabled: true,
        installedAt: new Date().toISOString(),
        customConfig: {
          metricLabel: parsed.metricLabel ?? parsed.title,
          formulaHint: parsed.formulaHint ?? parsed.summary,
          parameters: parsed.parameters ?? ['Overs', 'Run Rate', 'Wickets'],
        },
      };

      store.agentState.upgrades.unshift(newUpgrade);
      store.agentState.version = nextVersion;
      store.agentState.capabilities.push(newUpgrade.title);
      store.agentState.commandLogs.unshift({
        id: `log_${Date.now()}`,
        command: instruction?.trim() || 'Self-Upgrade Synthesis',
        language: /[\u0600-\u06FF]/.test(instruction ?? '') ? 'ur' : 'en',
        reply: `Self-upgrade v${nextVersion} installed: ${newUpgrade.title} (${newUpgrade.titleUr}).`,
        executedActions: [
          `Synthesized module: ${newUpgrade.title}`,
          `Upgraded Agent version to v${nextVersion}`,
          `Injected new reasoning rule into Agent prompt`,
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

  // Central AI Agent Command Execution Console (Urdu & English)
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

      const systemContext = `You are CricAgent Studio v${store.agentState.version}, a self-upgrading bilingual (Urdu & English) Cricket AI Agent operating a real live scoring, TV broadcasting, player statistics, and cricket app benchmarking platform.

Active Upgrade Rules:
${activeRules || 'None'}

Current Match: ${activeMatch ? `${activeMatch.title} (${activeMatch.format}), ${activeInn?.battingTeam} ${activeInn?.runs}/${activeInn?.wickets} (${formatOvers(activeInn?.legalBalls ?? 0)} ov) vs ${activeInn?.bowlingTeam}` : 'None'}
Top Players in DB: ${store.players.slice(0, 8).map((p) => `${p.name} (${p.runs} runs, ${p.wickets} wkts)`).join(', ')}
Benchmarked Apps: ${store.benchmarks.map((b) => b.appName).join(', ')}

Respond in ${isUrduInput ? 'Urdu (with clear cricket terms)' : 'English'} matching the user's command.
Also return concrete executable "actions" that mutate the live app whenever the user asks to:
1) score runs/wicket ("SCORE_BALL" with runs, extraType, isWicket)
2) update broadcast ticker/sponsor/theme ("UPDATE_BROADCAST" with tickerText, sponsorText, theme)
3) create a match ("CREATE_MATCH" with teamA, teamB, venue, format)
4) benchmark/review a cricket app ("BENCHMARK_APP" with appName, category, liveScoringScore, broadcastScore, analyticsScore, statsAutomationScore, verdictEn, verdictUr)
5) upgrade yourself or add a new capability ("SELF_UPGRADE" with upgradeTitle, upgradeTitleUr, upgradeSummary, upgradeSummaryUr, widgetType, promptRule)
6) boost/update a player's career stat note or add a player ("ADD_PLAYER" with playerName, playerTeam, playerRole)
If the command is informational/analytical, return actions: [] and give a sharp, helpful cricket answer.`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: command.trim(),
        config: {
          systemInstruction: systemContext,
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
                  },
                  required: ['type'],
                },
              },
            },
            required: ['reply', 'actions'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim()) as {
        reply: string;
        actions: Array<Record<string, unknown>>;
      };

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
          const nextVer = bumpMinorVersion(store.agentState.version);
          const validW = [
            'dls_calculator',
            'super_over_sim',
            'run_predictor',
            'custom_insight',
          ];
          const wType = validW.includes(String(act.widgetType))
            ? (act.widgetType as AgentUpgrade['widgetType'])
            : 'custom_insight';
          const upg: AgentUpgrade = {
            id: `upg_${Date.now()}`,
            version: nextVer,
            title:
              typeof act.upgradeTitle === 'string'
                ? act.upgradeTitle
                : 'AI Synthesized Cricket Module',
            titleUr:
              typeof act.upgradeTitleUr === 'string'
                ? act.upgradeTitleUr
                : 'خودکار اپ گریڈ ماڈیول',
            summary:
              typeof act.upgradeSummary === 'string'
                ? act.upgradeSummary
                : 'Added via command self-upgrade.',
            summaryUr:
              typeof act.upgradeSummaryUr === 'string'
                ? act.upgradeSummaryUr
                : 'صارف کی کمانڈ سے خودکار اپ گریڈ شامل کیا گیا۔',
            widgetType: wType,
            promptRule:
              typeof act.promptRule === 'string'
                ? act.promptRule
                : 'Apply new tactical insights in all match commands.',
            installed: true,
            enabled: true,
            installedAt: new Date().toISOString(),
            customConfig: {
              metricLabel:
                typeof act.upgradeTitle === 'string'
                  ? act.upgradeTitle
                  : 'Custom Metric',
              formulaHint:
                typeof act.upgradeSummary === 'string'
                  ? act.upgradeSummary
                  : 'Live tactical calculation',
              parameters: ['Overs', 'Runs', 'Wickets'],
            },
          };
          store.agentState.upgrades.unshift(upg);
          store.agentState.version = nextVer;
          store.agentState.capabilities.push(upg.title);
          executedDescriptions.push(
            `Self-upgraded Agent to v${nextVer}: ${upg.title}`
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
      server: { middlewareMode: true },
      appType: 'spa',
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

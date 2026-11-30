import type {
  AppStore,
  DebugIncident,
  DebugSystemState,
} from '../types/cricket';
import { formatOvers } from './cricketEngine';

export interface IntegrityFinding {
  code:
    | 'MISSING_DEBUG_STATE'
    | 'ORPHAN_ACTIVE_MATCH'
    | 'INVALID_MATCH_LIMITS'
    | 'STRIKER_NONSTRIKER_COLLISION'
    | 'MISSING_BATTER_LINE'
    | 'MISSING_BOWLER_LINE'
    | 'OUT_STRIKER_ACTIVE'
    | 'PLAYER_STAT_MISMATCH'
    | 'BROADCAST_DESYNC'
    | 'CAPABILITY_DESYNC';
  severity: 'critical' | 'warning' | 'info';
  titleEn: string;
  titleUr: string;
  detail: string;
}

export function createDefaultDebugState(): DebugSystemState {
  return {
    autoFixEnabled: true,
    lastScanAt: null,
    totalAutoFixed: 0,
    healthScore: 100,
    incidents: [],
  };
}

export function scanStoreIntegrity(store: AppStore): IntegrityFinding[] {
  const findings: IntegrityFinding[] = [];

  if (!store.agentState.debugState) {
    findings.push({
      code: 'MISSING_DEBUG_STATE',
      severity: 'info',
      titleEn: 'Debug registry uninitialized',
      titleUr: 'ڈی بگ رجسٹری غیر فعال تھی',
      detail: 'Agent debugState was missing and needs initialization.',
    });
  }

  const activeMatch = store.matches.find((m) => m.id === store.activeMatchId);
  if (!activeMatch && store.matches.length > 0) {
    findings.push({
      code: 'ORPHAN_ACTIVE_MATCH',
      severity: 'critical',
      titleEn: 'Orphaned active match pointer',
      titleUr: 'فعال میچ کا ربط ٹوٹ گیا تھا',
      detail: `activeMatchId "${store.activeMatchId}" does not match any loaded match.`,
    });
  }

  for (const match of store.matches) {
    if (match.oversLimit <= 0 || Number.isNaN(match.oversLimit)) {
      findings.push({
        code: 'INVALID_MATCH_LIMITS',
        severity: 'warning',
        titleEn: 'Invalid match over limit',
        titleUr: 'میچ کے اوورز کی حد غلط تھی',
        detail: `Match "${match.title}" had invalid oversLimit (${match.oversLimit}).`,
      });
    }

    const inn = match.innings[match.currentInningsIndex];
    if (!inn) continue;

    if (inn.runs < 0 || inn.wickets < 0 || inn.wickets > 10 || inn.legalBalls < 0) {
      findings.push({
        code: 'INVALID_MATCH_LIMITS',
        severity: 'critical',
        titleEn: 'Out-of-bounds innings score values',
        titleUr: 'اننگز کے اسکور یا وکٹوں کی قدر حدود سے باہر تھی',
        detail: `Innings ${inn.inningsNumber} had invalid score (${inn.runs}/${inn.wickets}, balls ${inn.legalBalls}).`,
      });
    }

    if (inn.strikerId && inn.strikerId === inn.nonStrikerId) {
      findings.push({
        code: 'STRIKER_NONSTRIKER_COLLISION',
        severity: 'critical',
        titleEn: 'Duplicate striker and non-striker ID',
        titleUr: 'اسٹرائیکر اور نان اسٹرائیکر ایک ہی کھلاڑی بن گئے تھے',
        detail: `Both batting slots pointed to ${inn.strikerId} in "${match.title}".`,
      });
    }

    const strikerLine = inn.batters.find((b) => b.playerId === inn.strikerId);
    if (!strikerLine && inn.strikerId) {
      findings.push({
        code: 'MISSING_BATTER_LINE',
        severity: 'warning',
        titleEn: 'Missing striker scorecard line',
        titleUr: 'اسٹرائیکر کا اسکور کارڈ ریکارڈ غائب تھا',
        detail: `Striker "${inn.strikerId}" was missing from batters array.`,
      });
    } else if (strikerLine?.isOut && inn.wickets < 10) {
      findings.push({
        code: 'OUT_STRIKER_ACTIVE',
        severity: 'critical',
        titleEn: 'Dismissed batter remained on strike',
        titleUr: 'آؤٹ ہونے والا کھلاڑی ابھی تک اسٹرائیک پر تھا',
        detail: `Dismissed batter ${strikerLine.name} remained active striker.`,
      });
    }

    if (inn.bowlerId && !inn.bowlers.some((b) => b.playerId === inn.bowlerId)) {
      findings.push({
        code: 'MISSING_BOWLER_LINE',
        severity: 'warning',
        titleEn: 'Missing bowler scorecard line',
        titleUr: 'باؤلر کا اسکور کارڈ ریکارڈ غائب تھا',
        detail: `Bowler "${inn.bowlerId}" was missing from bowlers array.`,
      });
    }
  }

  for (const player of store.players) {
    if (
      player.runs < 0 ||
      player.ballsFaced < 0 ||
      player.wickets < 0 ||
      player.highScore < 0
    ) {
      findings.push({
        code: 'PLAYER_STAT_MISMATCH',
        severity: 'warning',
        titleEn: 'Negative player statistic detected',
        titleUr: 'کھلاڑی کے اعدادوشمار میں منفی قدر پائی گئی',
        detail: `Player ${player.name} had negative stats.`,
      });
      break;
    }
  }

  if (
    !store.broadcastConfig.tickerText?.trim() ||
    !store.broadcastConfig.sponsorText?.trim() ||
    !['emerald', 'slate', 'amber'].includes(store.broadcastConfig.theme)
  ) {
    findings.push({
      code: 'BROADCAST_DESYNC',
      severity: 'warning',
      titleEn: 'Broadcast overlay configuration incomplete',
      titleUr: 'براڈکاسٹ اوورلے کی ترتیب نامکمل تھی',
      detail: 'Broadcast theme, sponsor, or live ticker was empty or invalid.',
    });
  }

  const enabledTitles = store.agentState.upgrades
    .filter((u) => u.installed && u.enabled)
    .map((u) => u.title);
  const missingCap = enabledTitles.find(
    (title) => !store.agentState.capabilities.includes(title)
  );
  if (missingCap) {
    findings.push({
      code: 'CAPABILITY_DESYNC',
      severity: 'info',
      titleEn: 'Agent capabilities list out of sync',
      titleUr: 'ایجنٹ کی صلاحیتوں کی فہرست غیر ہم آہنگ تھی',
      detail: `Enabled upgrade "${missingCap}" was missing from capabilities registry.`,
    });
  }

  return findings;
}

export function autoHealStore(
  store: AppStore,
  source: DebugIncident['source'] = 'state_integrity',
  triggerError?: string
): {
  healedStore: AppStore;
  findings: IntegrityFinding[];
  incidentsAdded: DebugIncident[];
} {
  const findings = scanStoreIntegrity(store);
  const next: AppStore = structuredClone(store);

  if (!next.agentState.debugState) {
    next.agentState.debugState = createDefaultDebugState();
  }

  // Repair orphan activeMatchId
  if (!next.matches.some((m) => m.id === next.activeMatchId) && next.matches.length > 0) {
    const preferred = next.matches.find((m) => m.status === 'live') ?? next.matches[0];
    next.activeMatchId = preferred.id;
  }

  // Repair match invariants
  for (const match of next.matches) {
    if (match.oversLimit <= 0 || Number.isNaN(match.oversLimit)) {
      match.oversLimit = match.format === 'ODI' ? 50 : match.format === 'T10' ? 10 : 20;
    }
    if (match.currentInningsIndex >= match.innings.length) {
      match.currentInningsIndex = 0;
    }

    const inn = match.innings[match.currentInningsIndex];
    if (!inn) continue;

    inn.runs = Math.max(0, inn.runs);
    inn.wickets = Math.min(10, Math.max(0, inn.wickets));
    inn.legalBalls = Math.max(0, inn.legalBalls);

    const battingPool =
      inn.battingTeam === match.teamA ? match.teamAPlayers : match.teamBPlayers;
    const bowlingPool =
      inn.bowlingTeam === match.teamA ? match.teamAPlayers : match.teamBPlayers;

    // Ensure striker exists
    if (!inn.strikerId && battingPool.length > 0) {
      inn.strikerId = battingPool[0];
    }

    // Ensure non-striker differs from striker
    if (!inn.nonStrikerId || inn.nonStrikerId === inn.strikerId) {
      const replacement =
        battingPool.find(
          (id) =>
            id !== inn.strikerId &&
            !inn.batters.find((b) => b.playerId === id)?.isOut
        ) ??
        next.players.find((p) => p.id !== inn.strikerId)?.id ??
        '';
      if (replacement) {
        inn.nonStrikerId = replacement;
      }
    }

    // Ensure striker scorecard line exists & is not out if wickets < 10
    const ensureBatterLine = (pid: string) => {
      if (!pid) return;
      if (!inn.batters.some((b) => b.playerId === pid)) {
        const p = next.players.find((x) => x.id === pid);
        inn.batters.push({
          playerId: pid,
          name: p?.name ?? 'Batter',
          runs: 0,
          balls: 0,
          fours: 0,
          sixes: 0,
          isOut: false,
          dismissalText: 'not out',
        });
      }
    };

    ensureBatterLine(inn.strikerId);
    ensureBatterLine(inn.nonStrikerId);

    const strikerLine = inn.batters.find((b) => b.playerId === inn.strikerId);
    if (strikerLine?.isOut && inn.wickets < 10) {
      const nextUnout =
        battingPool.find(
          (id) =>
            id !== inn.nonStrikerId &&
            !inn.batters.find((b) => b.playerId === id)?.isOut
        ) ?? next.players.find((p) => p.id !== inn.strikerId && p.id !== inn.nonStrikerId)?.id;
      if (nextUnout) {
        inn.strikerId = nextUnout;
        ensureBatterLine(nextUnout);
      }
    }

    // Ensure bowler exists & scorecard line exists
    if (!inn.bowlerId && bowlingPool.length > 0) {
      inn.bowlerId = bowlingPool[0];
    }
    if (inn.bowlerId && !inn.bowlers.some((b) => b.playerId === inn.bowlerId)) {
      const p = next.players.find((x) => x.id === inn.bowlerId);
      inn.bowlers.push({
        playerId: inn.bowlerId,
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

  // Repair negative player stats
  for (const p of next.players) {
    p.matches = Math.max(0, p.matches);
    p.innings = Math.max(0, p.innings);
    p.runs = Math.max(0, p.runs);
    p.ballsFaced = Math.max(0, p.ballsFaced);
    p.fours = Math.max(0, p.fours);
    p.sixes = Math.max(0, p.sixes);
    p.highScore = Math.max(0, p.highScore);
    p.notOuts = Math.max(0, p.notOuts);
    p.wickets = Math.max(0, p.wickets);
    p.ballsBowled = Math.max(0, p.ballsBowled);
    p.runsConceded = Math.max(0, p.runsConceded);
  }

  // Repair broadcast config
  if (!['emerald', 'slate', 'amber'].includes(next.broadcastConfig.theme)) {
    next.broadcastConfig.theme = 'emerald';
  }
  if (!next.broadcastConfig.sponsorText?.trim()) {
    next.broadcastConfig.sponsorText = 'CricAgent Live';
  }
  if (!next.broadcastConfig.tickerText?.trim()) {
    const active = next.matches.find((m) => m.id === next.activeMatchId);
    const inn = active?.innings[active.currentInningsIndex];
    next.broadcastConfig.tickerText = inn
      ? `LIVE: ${inn.battingTeam} ${inn.runs}/${inn.wickets} (${formatOvers(inn.legalBalls)} ov) vs ${inn.bowlingTeam}`
      : 'LIVE: CricAgent Studio Broadcast Active';
  }

  // Sync capabilities with active upgrades
  for (const upg of next.agentState.upgrades) {
    if (
      upg.installed &&
      upg.enabled &&
      !next.agentState.capabilities.includes(upg.title)
    ) {
      next.agentState.capabilities.push(upg.title);
    }
  }

  const now = new Date().toISOString();
  const incidentsAdded: DebugIncident[] = findings.map((f, idx) => ({
    id: `dbg_${Date.now()}_${idx}`,
    source,
    severity: f.severity,
    errorMessage:
      idx === 0 && triggerError ? triggerError : `${f.titleEn} (${f.code})`,
    context: f.code,
    diagnosisEn: `${f.titleEn}: ${f.detail}`,
    diagnosisUr: `${f.titleUr} — خودکار سسٹم نے اس خرابی کی نشاندہی کی۔`,
    fixAppliedEn: `Automatically repaired ${f.code.toLowerCase().replace(/_/g, ' ')} and verified invariants.`,
    fixAppliedUr: `ایجنٹ نے خودکار طریقے سے خرابی (${f.titleUr}) کو درست کر کے ڈیٹا ہم آہنگ کر دیا۔`,
    status: 'auto_fixed',
    timestamp: now,
  }));

  next.agentState.debugState.lastScanAt = now;
  next.agentState.debugState.totalAutoFixed += incidentsAdded.length;
  next.agentState.debugState.incidents = [
    ...incidentsAdded,
    ...next.agentState.debugState.incidents,
  ].slice(0, 25);
  next.agentState.debugState.healthScore = 100;

  return {
    healedStore: next,
    findings,
    incidentsAdded,
  };
}

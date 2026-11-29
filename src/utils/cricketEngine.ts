import type {
  BallEvent,
  BatterMatchLine,
  BowlerMatchLine,
  DismissalType,
  ExtraType,
  InningsState,
  MatchState,
  PlayerProfile,
  PlayerStatDelta,
} from '../types/cricket';

export interface ScoreBallInput {
  runs: number; // runs off bat (or extra runs for bye/legbye/wide)
  extraType?: ExtraType;
  isWicket?: boolean;
  dismissalType?: DismissalType;
  fielderName?: string;
  nextBatterId?: string;
  commentaryEn?: string;
  commentaryUr?: string;
  shotAngleDeg?: number;
}

export interface OverSummary {
  overNumber: number;
  runs: number;
  wickets: number;
  cumulativeRuns: number;
}

export function formatOvers(legalBalls: number): string {
  const safeBalls = Math.max(0, Math.floor(legalBalls));
  const overs = Math.floor(safeBalls / 6);
  const balls = safeBalls % 6;
  return `${overs}.${balls}`;
}

export function calcStrikeRate(runs: number, balls: number): string {
  if (balls <= 0) return '0.00';
  return ((runs / balls) * 100).toFixed(2);
}

export function calcBattingAverage(
  runs: number,
  innings: number,
  notOuts: number
): string {
  const dismissals = innings - notOuts;
  if (dismissals <= 0) return runs > 0 ? runs.toFixed(2) : '0.00';
  return (runs / dismissals).toFixed(2);
}

export function calcEconomy(runsConceded: number, legalBalls: number): string {
  if (legalBalls <= 0) return '0.00';
  return ((runsConceded / legalBalls) * 6).toFixed(2);
}

export function calcCurrentRunRate(runs: number, legalBalls: number): string {
  if (legalBalls <= 0) return '0.00';
  return ((runs / legalBalls) * 6).toFixed(2);
}

export function calcRequiredRunRate(
  targetScore: number | undefined,
  currentRuns: number,
  legalBalls: number,
  oversLimit: number
): string | null {
  if (!targetScore || targetScore <= 0) return null;
  const runsNeeded = Math.max(0, targetScore - currentRuns);
  const ballsRemaining = Math.max(0, oversLimit * 6 - legalBalls);
  if (ballsRemaining === 0) return runsNeeded > 0 ? '99.99' : '0.00';
  return ((runsNeeded / ballsRemaining) * 6).toFixed(2);
}

export function calcWinProbability(match: MatchState): {
  battingPct: number;
  bowlingPct: number;
} {
  const inn = match.innings[match.currentInningsIndex];
  if (!inn) return { battingPct: 50, bowlingPct: 50 };

  const totalBalls = match.oversLimit * 6;
  const ballsUsed = Math.max(1, inn.legalBalls);
  const ballsLeft = Math.max(0, totalBalls - inn.legalBalls);
  const wicketsLeft = Math.max(0, 10 - inn.wickets);

  if (inn.inningsNumber === 1) {
    const projected = (inn.runs / ballsUsed) * totalBalls;
    const parForFormat = match.oversLimit * 8.2;
    const wicketFactor = (wicketsLeft - 5) * 2.4;
    const raw = 50 + ((projected - parForFormat) / 4.5) + wicketFactor;
    const battingPct = Math.round(Math.min(92, Math.max(8, raw)));
    return { battingPct, bowlingPct: 100 - battingPct };
  }

  const target = match.targetScore ?? 160;
  const runsNeeded = target - inn.runs;
  if (runsNeeded <= 0) return { battingPct: 100, bowlingPct: 0 };
  if (wicketsLeft === 0 || ballsLeft === 0) {
    return { battingPct: 0, bowlingPct: 100 };
  }

  const rrr = (runsNeeded / ballsLeft) * 6;
  const crr = (inn.runs / ballsUsed) * 6;
  const rateAdvantage = (crr - rrr) * 5.2;
  const wicketBonus = (wicketsLeft - 4) * 3.5;
  const raw = 52 + rateAdvantage + wicketBonus;
  const battingPct = Math.round(Math.min(96, Math.max(4, raw)));
  return { battingPct, bowlingPct: 100 - battingPct };
}

export function computeDlsTarget(
  firstInningsScore: number,
  scheduledOvers: number,
  revisedOversTeam2: number,
  wicketsLostAtStoppage = 0
): {
  revisedTarget: number;
  parScore: number;
  resourcePct: number;
} {
  const safeScheduled = Math.max(5, scheduledOvers);
  const safeRevised = Math.max(2, Math.min(safeScheduled, revisedOversTeam2));
  const wicketPenalty = Math.max(0.45, 1 - wicketsLostAtStoppage * 0.055);
  const overRatio = Math.pow(safeRevised / safeScheduled, 0.85);
  const resourcePct = Math.round(overRatio * wicketPenalty * 1000) / 10;
  const parScore = Math.round(firstInningsScore * (resourcePct / 100));
  return {
    revisedTarget: parScore + 1,
    parScore,
    resourcePct,
  };
}

export function computeOverSummaries(ballHistory: BallEvent[]): OverSummary[] {
  const map = new Map<number, { runs: number; wickets: number }>();
  for (const b of ballHistory) {
    const existing = map.get(b.overNumber) ?? { runs: 0, wickets: 0 };
    existing.runs += b.runsOffBat + b.extras;
    if (b.isWicket) existing.wickets += 1;
    map.set(b.overNumber, existing);
  }
  const sortedOvers = Array.from(map.keys()).sort((a, b) => a - b);
  let cumulative = 0;
  return sortedOvers.map((overNumber) => {
    const entry = map.get(overNumber)!;
    cumulative += entry.runs;
    return {
      overNumber,
      runs: entry.runs,
      wickets: entry.wickets,
      cumulativeRuns: cumulative,
    };
  });
}

function buildDefaultCommentary(
  batterName: string,
  bowlerName: string,
  runs: number,
  extraType: ExtraType,
  isWicket: boolean,
  dismissalType?: DismissalType
): { en: string; ur: string } {
  if (isWicket) {
    const dLabel = dismissalType ? dismissalType.replace('_', ' ') : 'out';
    return {
      en: `WICKET! ${bowlerName} strikes—${batterName} is ${dLabel}!`,
      ur: `آؤٹ! ${bowlerName} نے شاندار گیند پر ${batterName} کو پویلین کی راہ دکھا دی!`,
    };
  }
  if (extraType === 'wide') {
    return {
      en: `Wide ball from ${bowlerName}, extra run added to the total.`,
      ur: `${bowlerName} کی جانب سے وائیڈ بال، اضافی رن مل گیا۔`,
    };
  }
  if (extraType === 'noball') {
    return {
      en: `No-ball! ${bowlerName} overstepped—free hit coming up.`,
      ur: `نو بال! ${bowlerName} کا پاؤں لائن سے آگے، اگلی گیند فری ہٹ ہوگی۔`,
    };
  }
  if (runs === 6) {
    return {
      en: `SIX! ${batterName} launches ${bowlerName} deep into the stands!`,
      ur: `شاندار چھکا! ${batterName} نے ${bowlerName} کی گیند کو باؤنڈری کے باہر پہنچا دیا!`,
    };
  }
  if (runs === 4) {
    return {
      en: `FOUR! Crisp boundary by ${batterName} off ${bowlerName}.`,
      ur: `عمدہ چوکا! ${batterName} کی جانب سے ${bowlerName} کو شاندار شاٹ۔`,
    };
  }
  if (runs === 0) {
    return {
      en: `Dot ball, tight line from ${bowlerName} to ${batterName}.`,
      ur: `ڈاٹ بال، ${bowlerName} کی نپی تلی گیند۔`,
    };
  }
  return {
    en: `${batterName} works it away for ${runs} run${runs > 1 ? 's' : ''}.`,
    ur: `${batterName} نے ${runs} رن حاصل کیے۔`,
  };
}

function formatDismissalText(
  dismissalType: DismissalType | undefined,
  bowlerName: string,
  fielderName?: string
): string {
  switch (dismissalType) {
    case 'caught':
      return fielderName
        ? `c ${fielderName} b ${bowlerName}`
        : `c & b ${bowlerName}`;
    case 'lbw':
      return `lbw b ${bowlerName}`;
    case 'run_out':
      return fielderName ? `run out (${fielderName})` : 'run out';
    case 'stumped':
      return fielderName
        ? `st ${fielderName} b ${bowlerName}`
        : `st b ${bowlerName}`;
    case 'bowled':
    default:
      return `b ${bowlerName}`;
  }
}

export function scoreBall(
  match: MatchState,
  input: ScoreBallInput,
  players: PlayerProfile[]
): {
  nextMatch: MatchState;
  nextPlayers: PlayerProfile[];
  ballEvent: BallEvent;
} {
  const innings = match.innings[match.currentInningsIndex];
  if (!innings) {
    throw new Error('Active innings not found');
  }

  const extraType: ExtraType = input.extraType ?? 'none';
  const isWicket = Boolean(input.isWicket);
  const rawRuns = Math.max(0, Math.min(7, Math.floor(input.runs)));

  const isLegal = extraType !== 'wide' && extraType !== 'noball';
  const runsOffBat =
    extraType === 'none' || extraType === 'noball' ? rawRuns : 0;
  const extraRuns =
    extraType === 'wide'
      ? 1 + rawRuns
      : extraType === 'noball'
        ? 1
        : extraType === 'bye' || extraType === 'legbye'
          ? Math.max(1, rawRuns)
          : 0;
  const totalRunsOnBall = runsOffBat + extraRuns;
  const bowlerRunsDelta =
    extraType === 'bye' || extraType === 'legbye' ? 0 : totalRunsOnBall;

  const strikerLine = innings.batters.find(
    (b) => b.playerId === innings.strikerId
  );
  const bowlerLine = innings.bowlers.find(
    (b) => b.playerId === innings.bowlerId
  );
  const strikerProfile = players.find((p) => p.id === innings.strikerId);
  const bowlerProfile = players.find((p) => p.id === innings.bowlerId);

  const batterName = strikerLine?.name ?? strikerProfile?.name ?? 'Batter';
  const bowlerName = bowlerLine?.name ?? bowlerProfile?.name ?? 'Bowler';

  const prevBatterLine: BatterMatchLine = strikerLine
    ? { ...strikerLine }
    : {
        playerId: innings.strikerId,
        name: batterName,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        isOut: false,
        dismissalText: 'not out',
      };

  const prevBowlerLine: BowlerMatchLine = bowlerLine
    ? { ...bowlerLine }
    : {
        playerId: innings.bowlerId,
        name: bowlerName,
        legalBalls: 0,
        maidens: 0,
        runsConceded: 0,
        wickets: 0,
        wides: 0,
        noBalls: 0,
      };

  const batterBallsDelta = extraType === 'wide' ? 0 : 1;
  const foursDelta = runsOffBat === 4 ? 1 : 0;
  const sixesDelta = runsOffBat === 6 ? 1 : 0;
  const dismissalText = isWicket
    ? formatDismissalText(input.dismissalType, bowlerName, input.fielderName)
    : prevBatterLine.dismissalText;

  const updatedBatterLine: BatterMatchLine = {
    ...prevBatterLine,
    runs: prevBatterLine.runs + runsOffBat,
    balls: prevBatterLine.balls + batterBallsDelta,
    fours: prevBatterLine.fours + foursDelta,
    sixes: prevBatterLine.sixes + sixesDelta,
    isOut: isWicket ? true : prevBatterLine.isOut,
    dismissalText: isWicket ? dismissalText : prevBatterLine.dismissalText,
  };

  const bowlerWicketDelta =
    isWicket && input.dismissalType !== 'run_out' ? 1 : 0;

  const updatedBowlerLine: BowlerMatchLine = {
    ...prevBowlerLine,
    legalBalls: prevBowlerLine.legalBalls + (isLegal ? 1 : 0),
    runsConceded: prevBowlerLine.runsConceded + bowlerRunsDelta,
    wickets: prevBowlerLine.wickets + bowlerWicketDelta,
    wides: prevBowlerLine.wides + (extraType === 'wide' ? 1 : 0),
    noBalls: prevBowlerLine.noBalls + (extraType === 'noball' ? 1 : 0),
  };

  const overNumber = Math.floor(innings.legalBalls / 6);
  const ballInOver = (innings.legalBalls % 6) + (isLegal ? 1 : 0);
  const newLegalBalls = innings.legalBalls + (isLegal ? 1 : 0);
  const newRuns = innings.runs + totalRunsOnBall;
  const newWickets = innings.wickets + (isWicket ? 1 : 0);

  let label = String(runsOffBat);
  if (isWicket) label = 'W';
  else if (extraType === 'wide') label = extraRuns > 1 ? `${extraRuns}wd` : 'WD';
  else if (extraType === 'noball')
    label = runsOffBat > 0 ? `${runsOffBat}nb` : 'NB';
  else if (extraType === 'bye') label = `${extraRuns}b`;
  else if (extraType === 'legbye') label = `${extraRuns}lb`;

  const defaultComm = buildDefaultCommentary(
    batterName,
    bowlerName,
    runsOffBat,
    extraType,
    isWicket,
    input.dismissalType
  );

  // Sync career player stats & record exact deltas for deterministic undo
  const playerDeltas: PlayerStatDelta[] = [];
  const nextPlayers = players.map((p) => {
    if (p.id === innings.strikerId && p.id === innings.bowlerId) {
      return p;
    }
    if (p.id === innings.strikerId) {
      const nextHighScore = Math.max(p.highScore, updatedBatterLine.runs);
      playerDeltas.push({
        playerId: p.id,
        runs: runsOffBat,
        ballsFaced: batterBallsDelta,
        fours: foursDelta,
        sixes: sixesDelta,
        isOutAdded: isWicket ? 1 : 0,
        prevHighScore: p.highScore,
      });
      return {
        ...p,
        runs: p.runs + runsOffBat,
        ballsFaced: p.ballsFaced + batterBallsDelta,
        fours: p.fours + foursDelta,
        sixes: p.sixes + sixesDelta,
        highScore: nextHighScore,
        notOuts: isWicket ? Math.max(0, p.notOuts - 1) : p.notOuts,
      };
    }
    if (p.id === innings.bowlerId) {
      const nextBestWickets =
        updatedBowlerLine.wickets > p.bestBowlingWickets ||
        (updatedBowlerLine.wickets === p.bestBowlingWickets &&
          updatedBowlerLine.runsConceded < p.bestBowlingRuns)
          ? updatedBowlerLine.wickets
          : p.bestBowlingWickets;
      const nextBestRuns =
        updatedBowlerLine.wickets > p.bestBowlingWickets ||
        (updatedBowlerLine.wickets === p.bestBowlingWickets &&
          updatedBowlerLine.runsConceded < p.bestBowlingRuns)
          ? updatedBowlerLine.runsConceded
          : p.bestBowlingRuns;
      playerDeltas.push({
        playerId: p.id,
        wickets: bowlerWicketDelta,
        ballsBowled: isLegal ? 1 : 0,
        runsConceded: bowlerRunsDelta,
        prevBestWickets: p.bestBowlingWickets,
        prevBestRuns: p.bestBowlingRuns,
      });
      return {
        ...p,
        wickets: p.wickets + bowlerWicketDelta,
        ballsBowled: p.ballsBowled + (isLegal ? 1 : 0),
        runsConceded: p.runsConceded + bowlerRunsDelta,
        bestBowlingWickets: nextBestWickets,
        bestBowlingRuns: nextBestRuns,
      };
    }
    return p;
  });

  // Replace or append batter & bowler lines
  let nextBatters = innings.batters.some(
    (b) => b.playerId === innings.strikerId
  )
    ? innings.batters.map((b) =>
        b.playerId === innings.strikerId ? updatedBatterLine : b
      )
    : [...innings.batters, updatedBatterLine];

  const nextBowlers = innings.bowlers.some(
    (b) => b.playerId === innings.bowlerId
  )
    ? innings.bowlers.map((b) =>
        b.playerId === innings.bowlerId ? updatedBowlerLine : b
      )
    : [...innings.bowlers, updatedBowlerLine];

  const nextFow = isWicket
    ? [
        ...innings.fallOfWickets,
        {
          wicketNumber: newWickets,
          score: newRuns,
          overs: formatOvers(newLegalBalls),
          batterName,
          dismissalText,
        },
      ]
    : innings.fallOfWickets;

  // Determine strike & next batter if wicket fell
  let nextStrikerId = innings.strikerId;
  let nextNonStrikerId = innings.nonStrikerId;

  if (isWicket) {
    const teamRoster =
      innings.battingTeam === match.teamA
        ? match.teamAPlayers
        : match.teamBPlayers;
    const alreadyBatted = new Set(nextBatters.map((b) => b.playerId));
    const candidateId =
      input.nextBatterId && !alreadyBatted.has(input.nextBatterId)
        ? input.nextBatterId
        : teamRoster.find(
            (id) => !alreadyBatted.has(id) && id !== nextNonStrikerId
          );
    if (candidateId) {
      const candidateProfile = players.find((p) => p.id === candidateId);
      nextBatters = [
        ...nextBatters,
        {
          playerId: candidateId,
          name: candidateProfile?.name ?? 'Next Batter',
          runs: 0,
          balls: 0,
          fours: 0,
          sixes: 0,
          isOut: false,
          dismissalText: 'not out',
        },
      ];
      nextStrikerId = candidateId;
    }
  } else {
    // Rotate strike on odd runs
    const runningRuns =
      extraType === 'wide'
        ? Math.max(0, extraRuns - 1)
        : extraType === 'noball'
          ? runsOffBat
          : totalRunsOnBall;
    if (runningRuns % 2 === 1) {
      const tmp = nextStrikerId;
      nextStrikerId = nextNonStrikerId;
      nextNonStrikerId = tmp;
    }
  }

  // Rotate strike at end of legal over
  if (isLegal && newLegalBalls > 0 && newLegalBalls % 6 === 0) {
    const tmp = nextStrikerId;
    nextStrikerId = nextNonStrikerId;
    nextNonStrikerId = tmp;
  }

  const ballEvent: BallEvent = {
    id: `ball_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    overNumber,
    ballInOver,
    label,
    runsOffBat,
    extras: extraRuns,
    extraType,
    isLegal,
    isWicket,
    dismissalType: isWicket ? input.dismissalType ?? 'bowled' : undefined,
    batterId: innings.strikerId,
    batterName,
    nonStrikerId: innings.nonStrikerId,
    bowlerId: innings.bowlerId,
    bowlerName,
    commentaryEn: input.commentaryEn?.trim() || defaultComm.en,
    commentaryUr: input.commentaryUr?.trim() || defaultComm.ur,
    shotAngleDeg:
      runsOffBat > 0
        ? input.shotAngleDeg ?? ((overNumber * 53 + runsOffBat * 47) % 360)
        : undefined,
    shotDistancePct:
      runsOffBat === 6
        ? 95
        : runsOffBat === 4
          ? 86
          : runsOffBat > 0
            ? 45 + runsOffBat * 10
            : undefined,
    timestamp: new Date().toISOString(),
    prevStrikerId: innings.strikerId,
    prevNonStrikerId: innings.nonStrikerId,
    prevBowlerId: innings.bowlerId,
    prevBatterLine,
    prevBowlerLine,
    playerDeltas,
  };

  const nextInnings: InningsState = {
    ...innings,
    runs: newRuns,
    wickets: newWickets,
    legalBalls: newLegalBalls,
    extras: {
      wides: innings.extras.wides + (extraType === 'wide' ? extraRuns : 0),
      noBalls: innings.extras.noBalls + (extraType === 'noball' ? extraRuns : 0),
      byes: innings.extras.byes + (extraType === 'bye' ? extraRuns : 0),
      legByes:
        innings.extras.legByes + (extraType === 'legbye' ? extraRuns : 0),
    },
    strikerId: nextStrikerId,
    nonStrikerId: nextNonStrikerId,
    batters: nextBatters,
    bowlers: nextBowlers,
    fallOfWickets: nextFow,
    ballHistory: [...innings.ballHistory, ballEvent],
  };

  let nextStatus = match.status;
  let resultText = match.resultText;
  if (
    nextInnings.inningsNumber === 2 &&
    match.targetScore &&
    newRuns >= match.targetScore
  ) {
    nextStatus = 'completed';
    resultText = `${nextInnings.battingTeam} won by ${10 - newWickets} wickets`;
  } else if (
    nextInnings.inningsNumber === 2 &&
    (newWickets >= 10 || newLegalBalls >= match.oversLimit * 6)
  ) {
    nextStatus = 'completed';
    const margin = (match.targetScore ?? 1) - 1 - newRuns;
    resultText =
      margin === 0
        ? 'Match Tied'
        : `${nextInnings.bowlingTeam} won by ${margin} runs`;
  }

  const updatedInningsList = match.innings.map((inn, idx) =>
    idx === match.currentInningsIndex ? nextInnings : inn
  );

  return {
    nextMatch: {
      ...match,
      status: nextStatus,
      resultText,
      innings: updatedInningsList,
    },
    nextPlayers,
    ballEvent,
  };
}

export function undoLastBall(
  match: MatchState,
  players: PlayerProfile[]
): {
  nextMatch: MatchState;
  nextPlayers: PlayerProfile[];
  removedBall: BallEvent | null;
} {
  const innings = match.innings[match.currentInningsIndex];
  if (!innings || innings.ballHistory.length === 0) {
    return { nextMatch: match, nextPlayers: players, removedBall: null };
  }

  const lastBall = innings.ballHistory[innings.ballHistory.length - 1];
  const remainingHistory = innings.ballHistory.slice(0, -1);

  const deltaMap = new Map<string, PlayerStatDelta>();
  for (const d of lastBall.playerDeltas) {
    deltaMap.set(d.playerId, d);
  }

  const nextPlayers = players.map((p) => {
    const d = deltaMap.get(p.id);
    if (!d) return p;
    return {
      ...p,
      runs: Math.max(0, p.runs - (d.runs ?? 0)),
      ballsFaced: Math.max(0, p.ballsFaced - (d.ballsFaced ?? 0)),
      fours: Math.max(0, p.fours - (d.fours ?? 0)),
      sixes: Math.max(0, p.sixes - (d.sixes ?? 0)),
      highScore: d.prevHighScore ?? p.highScore,
      notOuts: p.notOuts + (d.isOutAdded ?? 0),
      wickets: Math.max(0, p.wickets - (d.wickets ?? 0)),
      ballsBowled: Math.max(0, p.ballsBowled - (d.ballsBowled ?? 0)),
      runsConceded: Math.max(0, p.runsConceded - (d.runsConceded ?? 0)),
      bestBowlingWickets: d.prevBestWickets ?? p.bestBowlingWickets,
      bestBowlingRuns: d.prevBestRuns ?? p.bestBowlingRuns,
    };
  });

  // Restore batters list (remove any newly promoted 0-ball batter if wicket was undone)
  let nextBatters = innings.batters.map((b) =>
    b.playerId === lastBall.prevBatterLine.playerId ? lastBall.prevBatterLine : b
  );
  if (lastBall.isWicket && innings.strikerId !== lastBall.prevStrikerId) {
    const promoted = nextBatters.find((b) => b.playerId === innings.strikerId);
    if (promoted && promoted.balls === 0 && promoted.runs === 0) {
      nextBatters = nextBatters.filter((b) => b.playerId !== innings.strikerId);
    }
  }

  const nextBowlers = innings.bowlers.map((b) =>
    b.playerId === lastBall.prevBowlerLine.playerId ? lastBall.prevBowlerLine : b
  );

  const nextInnings: InningsState = {
    ...innings,
    runs: Math.max(0, innings.runs - (lastBall.runsOffBat + lastBall.extras)),
    wickets: Math.max(0, innings.wickets - (lastBall.isWicket ? 1 : 0)),
    legalBalls: Math.max(0, innings.legalBalls - (lastBall.isLegal ? 1 : 0)),
    extras: {
      wides: Math.max(
        0,
        innings.extras.wides -
          (lastBall.extraType === 'wide' ? lastBall.extras : 0)
      ),
      noBalls: Math.max(
        0,
        innings.extras.noBalls -
          (lastBall.extraType === 'noball' ? lastBall.extras : 0)
      ),
      byes: Math.max(
        0,
        innings.extras.byes -
          (lastBall.extraType === 'bye' ? lastBall.extras : 0)
      ),
      legByes: Math.max(
        0,
        innings.extras.legByes -
          (lastBall.extraType === 'legbye' ? lastBall.extras : 0)
      ),
    },
    strikerId: lastBall.prevStrikerId,
    nonStrikerId: lastBall.prevNonStrikerId,
    bowlerId: lastBall.prevBowlerId,
    batters: nextBatters,
    bowlers: nextBowlers,
    fallOfWickets: lastBall.isWicket
      ? innings.fallOfWickets.slice(0, -1)
      : innings.fallOfWickets,
    ballHistory: remainingHistory,
  };

  return {
    nextMatch: {
      ...match,
      status: 'live',
      resultText: undefined,
      innings: match.innings.map((inn, idx) =>
        idx === match.currentInningsIndex ? nextInnings : inn
      ),
    },
    nextPlayers,
    removedBall: lastBall,
  };
}

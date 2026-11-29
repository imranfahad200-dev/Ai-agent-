import React, { useState } from 'react';
import {
  ArrowLeftRight,
  Mic,
  RotateCcw,
  SkipForward,
} from 'lucide-react';
import type {
  AgentUpgrade,
  DismissalType,
  LanguageMode,
  MatchState,
  PlayerProfile,
} from '../types/cricket';
import {
  calcCurrentRunRate,
  calcEconomy,
  calcRequiredRunRate,
  calcStrikeRate,
  calcWinProbability,
  computeOverSummaries,
  formatOvers,
  type ScoreBallInput,
} from '../utils/cricketEngine';
import { UpgradeWidgets } from './UpgradeWidgets';

interface LiveScorerViewProps {
  match: MatchState | undefined;
  players: PlayerProfile[];
  upgrades: AgentUpgrade[];
  language: LanguageMode;
  onScoreBall: (ball: ScoreBallInput) => Promise<void>;
  onUndoBall: () => Promise<void>;
  onSwapStrike: () => Promise<void>;
  onSelectPlayers: (payload: {
    strikerId?: string;
    nonStrikerId?: string;
    bowlerId?: string;
  }) => Promise<void>;
  onSwitchInnings: () => Promise<void>;
  onGenerateAiCommentary: () => Promise<void>;
}

export const LiveScorerView: React.FC<LiveScorerViewProps> = ({
  match,
  players,
  upgrades,
  language,
  onScoreBall,
  onUndoBall,
  onSwapStrike,
  onSelectPlayers,
  onSwitchInnings,
  onGenerateAiCommentary,
}) => {
  const [subTab, setSubTab] = useState<
    'scorecard' | 'commentary' | 'analytics' | 'tools'
  >('scorecard');
  const [busy, setBusy] = useState(false);
  const [commBusy, setCommBusy] = useState(false);
  const [commError, setCommError] = useState<string | null>(null);
  const [showWicketDialog, setShowWicketDialog] = useState(false);
  const [dismissalType, setDismissalType] = useState<DismissalType>('caught');
  const [fielderName, setFielderName] = useState('');

  if (!match) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
        No active match selected. Create a new match to begin live scoring.
      </div>
    );
  }

  const inn = match.innings[match.currentInningsIndex];
  const winProb = calcWinProbability(match);
  const crr = calcCurrentRunRate(inn.runs, inn.legalBalls);
  const rrr = calcRequiredRunRate(
    match.targetScore,
    inn.runs,
    inn.legalBalls,
    match.oversLimit
  );

  const striker = inn.batters.find((b) => b.playerId === inn.strikerId);
  const nonStriker = inn.batters.find((b) => b.playerId === inn.nonStrikerId);
  const bowler = inn.bowlers.find((b) => b.playerId === inn.bowlerId);

  const bowlingRoster = players.filter(
    (p) =>
      match.teamAPlayers.includes(p.id) ||
      match.teamBPlayers.includes(p.id) ||
      p.team === inn.bowlingTeam
  );

  const overSummaries = computeOverSummaries(inn.ballHistory);
  const maxOverRuns = Math.max(12, ...overSummaries.map((o) => o.runs));

  const triggerBall = async (ball: ScoreBallInput) => {
    if (busy) return;
    setBusy(true);
    try {
      await onScoreBall(ball);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmWicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setShowWicketDialog(false);
    await triggerBall({
      runs: 0,
      isWicket: true,
      dismissalType,
      fielderName: fielderName.trim() || undefined,
    });
    setFielderName('');
  };

  const handleAiCommentary = async () => {
    if (commBusy) return;
    setCommBusy(true);
    setCommError(null);
    try {
      await onGenerateAiCommentary();
    } catch (err) {
      setCommError(
        err instanceof Error ? err.message : 'Could not generate AI commentary'
      );
    } finally {
      setCommBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Live Scoreboard Header */}
      <section
        aria-label="Live Match Scoreboard"
        className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>
            {match.title} · {match.venue}
          </span>
          <span className="font-mono font-semibold text-emerald-700 tabular-nums">
            {inn.inningsNumber === 1 ? '1st Innings' : '2nd Innings'} ·{' '}
            {match.format}
          </span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center">
          {/* Score Block */}
          <div className="lg:col-span-5">
            <div className="text-sm font-semibold text-slate-700">
              {inn.battingTeam}
            </div>
            <div className="mt-1 flex items-baseline gap-3">
              <span
                data-testid="live-score-total"
                className="font-mono text-4xl font-bold tracking-tight text-slate-950 tabular-nums"
              >
                {inn.runs}/{inn.wickets}
              </span>
              <span
                data-testid="live-overs-total"
                className="font-mono text-lg font-medium text-slate-600 tabular-nums"
              >
                ({formatOvers(inn.legalBalls)} / {match.oversLimit} ov)
              </span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-xs text-slate-600 tabular-nums">
              <span>CRR: {crr}</span>
              {match.targetScore && <span>Target: {match.targetScore}</span>}
              {rrr && <span>RRR: {rrr}</span>}
              {match.resultText && (
                <span className="font-semibold text-emerald-700">
                  {match.resultText}
                </span>
              )}
            </div>
          </div>

          {/* Active Crease Batters & Bowler */}
          <div className="lg:col-span-4 space-y-2 border-t border-slate-100 pt-3 lg:border-t-0 lg:border-l lg:pl-6 lg:pt-0">
            <div className="flex items-center justify-between text-sm">
              <span className="font-semibold text-slate-950">
                {striker?.name ?? 'Striker'} *
              </span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {striker?.runs ?? 0} ({striker?.balls ?? 0})
              </span>
            </div>
            <div className="flex items-center justify-between text-sm text-slate-600">
              <span>{nonStriker?.name ?? 'Non-Striker'}</span>
              <span className="font-mono tabular-nums">
                {nonStriker?.runs ?? 0} ({nonStriker?.balls ?? 0})
              </span>
            </div>
            <div className="flex items-center justify-between border-t border-slate-100 pt-2 text-xs text-slate-600">
              <span>Bowler: {bowler?.name ?? 'Bowler'}</span>
              <span className="font-mono font-medium text-slate-800 tabular-nums">
                {bowler?.wickets ?? 0}-{bowler?.runsConceded ?? 0} (
                {formatOvers(bowler?.legalBalls ?? 0)})
              </span>
            </div>
          </div>

          {/* Win Probability Meter */}
          <div className="lg:col-span-3 border-t border-slate-100 pt-3 lg:border-t-0 lg:border-l lg:pl-6 lg:pt-0">
            <div className="flex items-center justify-between text-xs font-medium text-slate-600">
              <span>
                {inn.battingTeam.split(' ')[0]} {winProb.battingPct}%
              </span>
              <span>
                {inn.bowlingTeam.split(' ')[0]} {winProb.bowlingPct}%
              </span>
            </div>
            <div className="mt-2 flex h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
              <div
                className="bg-emerald-700 transition-all duration-300"
                style={{ width: `${winProb.battingPct}%` }}
              />
              <div
                className="bg-slate-600 transition-all duration-300"
                style={{ width: `${winProb.bowlingPct}%` }}
              />
            </div>
            <div className="mt-1.5 text-[11px] text-slate-500">
              Live Win Predictor · Auto-updates every ball
            </div>
          </div>
        </div>
      </section>

      {/* 1-Tap Scoring Keypad (Mobile & Desktop Ergonomic) */}
      <section
        aria-label="Ball by Ball Scoring Keypad"
        className="rounded-xl border border-slate-200 bg-white p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-base font-bold text-slate-950">
            {language === 'ur'
              ? 'لائیو بال بائی بال اسکورنگ پیڈ'
              : 'Live Scoring Keypad (Auto-Syncs Player Career Stats)'}
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="bowler-change-select" className="sr-only">
              Change Bowler
            </label>
            <select
              id="bowler-change-select"
              value={inn.bowlerId}
              onChange={(e) => onSelectPlayers({ bowlerId: e.target.value })}
              className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800"
            >
              {bowlingRoster.map((p) => (
                <option key={p.id} value={p.id}>
                  Bowler: {p.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => onSwapStrike()}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Swap Strike</span>
            </button>
            <button
              type="button"
              onClick={() => onUndoBall()}
              disabled={inn.ballHistory.length === 0}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Undo Ball</span>
            </button>
            {inn.inningsNumber === 1 && (
              <button
                type="button"
                onClick={() => onSwitchInnings()}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-emerald-700 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
              >
                <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Start 2nd Innings</span>
              </button>
            )}
          </div>
        </div>

        {/* Main Run Buttons (48px+ targets) */}
        <div className="mt-4 grid grid-cols-4 gap-2.5 sm:grid-cols-7">
          {[0, 1, 2, 3].map((run) => (
            <button
              key={run}
              type="button"
              disabled={busy}
              onClick={() => triggerBall({ runs: run })}
              className="min-h-[48px] rounded-xl border border-slate-300 bg-slate-50 font-mono text-base font-bold text-slate-900 transition-colors hover:border-slate-400 hover:bg-slate-100 active:scale-[0.98]"
            >
              {run}
            </button>
          ))}
          <button
            type="button"
            disabled={busy}
            onClick={() => triggerBall({ runs: 4 })}
            className="min-h-[48px] rounded-xl border border-emerald-700 bg-emerald-700 font-mono text-base font-bold text-white transition-colors hover:bg-emerald-800 active:scale-[0.98]"
          >
            4
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => triggerBall({ runs: 6 })}
            className="min-h-[48px] rounded-xl border border-emerald-900 bg-emerald-900 font-mono text-base font-bold text-white transition-colors hover:bg-slate-900 active:scale-[0.98]"
          >
            6
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => setShowWicketDialog(true)}
            className="col-span-2 sm:col-span-1 min-h-[48px] rounded-xl border border-red-700 bg-red-600 font-display text-sm font-bold text-white transition-colors hover:bg-red-700 active:scale-[0.98]"
          >
            Wicket
          </button>
        </div>

        {/* Extras Row */}
        <div className="mt-3 grid grid-cols-4 gap-2.5 sm:max-w-lg">
          <button
            type="button"
            disabled={busy}
            onClick={() => triggerBall({ runs: 0, extraType: 'wide' })}
            className="min-h-[44px] rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Wide (+1)
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => triggerBall({ runs: 0, extraType: 'noball' })}
            className="min-h-[44px] rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            No Ball (+1)
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => triggerBall({ runs: 1, extraType: 'bye' })}
            className="min-h-[44px] rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Bye (1)
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => triggerBall({ runs: 1, extraType: 'legbye' })}
            className="min-h-[44px] rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Leg Bye (1)
          </button>
        </div>
      </section>

      {/* Wicket Dismissal Dialog */}
      {showWicketDialog && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="wicket-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-5 shadow-xl">
            <h3
              id="wicket-dialog-title"
              className="font-display text-base font-bold text-slate-950"
            >
              Record Wicket — {striker?.name}
            </h3>
            <form onSubmit={handleConfirmWicket} className="mt-4 space-y-3">
              <div>
                <label
                  htmlFor="dismissal-type-select"
                  className="block text-xs font-medium text-slate-700"
                >
                  Dismissal Type
                </label>
                <select
                  id="dismissal-type-select"
                  value={dismissalType}
                  onChange={(e) =>
                    setDismissalType(e.target.value as DismissalType)
                  }
                  className="mt-1 w-full min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="caught">Caught</option>
                  <option value="bowled">Bowled</option>
                  <option value="lbw">LBW</option>
                  <option value="run_out">Run Out</option>
                  <option value="stumped">Stumped</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="fielder-name-input"
                  className="block text-xs font-medium text-slate-700"
                >
                  Fielder Name (optional)
                </label>
                <input
                  id="fielder-name-input"
                  type="text"
                  value={fielderName}
                  onChange={(e) => setFielderName(e.target.value)}
                  placeholder="e.g. Shadab"
                  className="mt-1 w-full min-h-[40px] rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowWicketDialog(false)}
                  className="min-h-[40px] rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] rounded-lg bg-red-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
                >
                  Confirm Wicket
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Sub-navigation Tabs for Scorecard / Commentary / Analytics / Upgrade Tools */}
      <div className="flex items-center gap-1 overflow-x-auto rounded-lg border border-slate-200 bg-slate-100 p-1 w-fit max-w-full">
        {(
          [
            { id: 'scorecard', label: 'Full Scorecard' },
            { id: 'commentary', label: 'Ball Commentary' },
            { id: 'analytics', label: 'Manhattan & Wagon Wheel' },
            { id: 'tools', label: 'Upgraded Tools' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSubTab(tab.id)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              subTab === tab.id
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {subTab === 'scorecard' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Batting Card */}
          <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="border-b border-slate-200 px-5 py-3 flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-slate-900">
                Batting — {inn.battingTeam}
              </h3>
              <span className="font-mono text-xs text-slate-500 tabular-nums">
                Extras: {inn.extras.wides + inn.extras.noBalls + inn.extras.byes + inn.extras.legByes} (wd {inn.extras.wides}, nb {inn.extras.noBalls}, b {inn.extras.byes}, lb {inn.extras.legByes})
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5">Batter</th>
                    <th className="px-3 py-2.5 text-right">R</th>
                    <th className="px-3 py-2.5 text-right">B</th>
                    <th className="px-3 py-2.5 text-right">4s</th>
                    <th className="px-3 py-2.5 text-right">6s</th>
                    <th className="px-4 py-2.5 text-right">SR</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {inn.batters.map((b) => (
                    <tr key={b.playerId} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5">
                        <div className="font-medium text-slate-900">
                          {b.name}
                          {b.playerId === inn.strikerId && !b.isOut ? ' *' : ''}
                        </div>
                        <div className="text-xs text-slate-500">
                          {b.dismissalText}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-semibold text-slate-900 tabular-nums">
                        {b.runs}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-slate-600 tabular-nums">
                        {b.balls}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-slate-600 tabular-nums">
                        {b.fours}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-slate-600 tabular-nums">
                        {b.sixes}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-slate-700 tabular-nums">
                        {calcStrikeRate(b.runs, b.balls)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Bowling & Fall of Wickets */}
          <div className="lg:col-span-5 space-y-6">
            <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="border-b border-slate-200 px-5 py-3">
                <h3 className="font-display text-sm font-bold text-slate-900">
                  Bowling — {inn.bowlingTeam}
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5">Bowler</th>
                      <th className="px-2.5 py-2.5 text-right">O</th>
                      <th className="px-2.5 py-2.5 text-right">R</th>
                      <th className="px-2.5 py-2.5 text-right">W</th>
                      <th className="px-4 py-2.5 text-right">Econ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {inn.bowlers.map((bw) => (
                      <tr key={bw.playerId}>
                        <td className="px-4 py-2.5 font-medium text-slate-900">
                          {bw.name}
                          {bw.playerId === inn.bowlerId ? ' *' : ''}
                        </td>
                        <td className="px-2.5 py-2.5 text-right font-mono text-slate-700 tabular-nums">
                          {formatOvers(bw.legalBalls)}
                        </td>
                        <td className="px-2.5 py-2.5 text-right font-mono text-slate-700 tabular-nums">
                          {bw.runsConceded}
                        </td>
                        <td className="px-2.5 py-2.5 text-right font-mono font-semibold text-slate-900 tabular-nums">
                          {bw.wickets}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-slate-600 tabular-nums">
                          {calcEconomy(bw.runsConceded, bw.legalBalls)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h3 className="font-display text-sm font-bold text-slate-900">
                Fall of Wickets
              </h3>
              {inn.fallOfWickets.length === 0 ? (
                <p className="mt-2 text-xs text-slate-500">No wickets yet.</p>
              ) : (
                <div className="mt-3 space-y-2 text-xs text-slate-700">
                  {inn.fallOfWickets.map((f) => (
                    <div
                      key={f.wicketNumber}
                      className="flex items-center justify-between border-b border-slate-100 pb-1.5"
                    >
                      <span>
                        {f.wicketNumber}. {f.batterName} ({f.dismissalText})
                      </span>
                      <span className="font-mono font-semibold tabular-nums">
                        {f.score}-{f.wicketNumber} ({f.overs} ov)
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {subTab === 'commentary' && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <h3 className="font-display text-base font-bold text-slate-950">
              Ball-by-Ball Commentary (EN / اردو)
            </h3>
            <button
              type="button"
              onClick={handleAiCommentary}
              disabled={commBusy}
              className="inline-flex min-h-[38px] items-center gap-2 rounded-lg bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              <Mic className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {commBusy ? 'Generating...' : 'Generate AI Broadcast Commentary'}
              </span>
            </button>
          </div>
          {commError && (
            <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
              {commError}
            </div>
          )}
          <div className="mt-4 divide-y divide-slate-100">
            {[...inn.ballHistory].reverse().map((b) => (
              <div key={b.id} className="flex items-start gap-4 py-3">
                <div className="shrink-0 text-center">
                  <div className="font-mono text-xs text-slate-500 tabular-nums">
                    {b.overNumber}.{b.ballInOver}
                  </div>
                  <div
                    className={`mt-1 inline-flex h-7 w-9 items-center justify-center rounded-md font-mono text-xs font-bold tabular-nums ${
                      b.isWicket
                        ? 'bg-red-100 text-red-800'
                        : b.runsOffBat === 4 || b.runsOffBat === 6
                          ? 'bg-emerald-100 text-emerald-900'
                          : 'bg-slate-100 text-slate-800'
                    }`}
                  >
                    {b.label}
                  </div>
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-sm font-medium text-slate-900">
                    {b.commentaryEn}
                  </p>
                  <p className="text-sm text-slate-600" dir="rtl">
                    {b.commentaryUr}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === 'analytics' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Manhattan Over Chart */}
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="font-display text-base font-bold text-slate-950">
              Manhattan — Runs Per Over
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Over-by-over run rate momentum &amp; wicket markers
            </p>
            <div className="mt-5 flex h-48 items-end gap-2 border-b border-slate-200 pb-2 overflow-x-auto">
              {overSummaries.length === 0 ? (
                <div className="m-auto text-xs text-slate-400">
                  Score balls to populate over chart
                </div>
              ) : (
                overSummaries.map((ov) => {
                  const pct = Math.max(8, Math.round((ov.runs / maxOverRuns) * 100));
                  return (
                    <div
                      key={ov.overNumber}
                      className="flex flex-col items-center gap-1 min-w-[28px] flex-1"
                    >
                      <span className="font-mono text-[11px] font-semibold text-slate-700 tabular-nums">
                        {ov.runs}
                      </span>
                      <div
                        className={`w-full max-w-[32px] rounded-t-md transition-all ${
                          ov.wickets > 0 ? 'bg-red-600' : 'bg-emerald-700'
                        }`}
                        style={{ height: `${pct}%` }}
                        title={`Over ${ov.overNumber + 1}: ${ov.runs} runs`}
                      />
                      <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                        Ov {ov.overNumber + 1}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Wagon Wheel SVG */}
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="font-display text-base font-bold text-slate-950">
              Wagon Wheel — Shot Distribution
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Emerald rays show boundaries (4s/6s); slate rays show running strokes
            </p>
            <div className="mt-4 flex justify-center">
              <svg
                viewBox="0 0 240 240"
                className="h-52 w-52"
                role="img"
                aria-label="Cricket Wagon Wheel Chart"
              >
                <circle
                  cx="120"
                  cy="120"
                  r="108"
                  fill="#F0FDF4"
                  stroke="#047857"
                  strokeWidth="2"
                />
                <circle
                  cx="120"
                  cy="120"
                  r="58"
                  fill="none"
                  stroke="#CBD5E1"
                  strokeDasharray="4 4"
                />
                <rect
                  x="114"
                  y="102"
                  width="12"
                  height="36"
                  rx="2"
                  fill="#E2E8F0"
                  stroke="#94A3B8"
                />
                {inn.ballHistory
                  .filter((b) => b.shotAngleDeg !== undefined)
                  .map((b) => {
                    const rad = ((b.shotAngleDeg ?? 0) * Math.PI) / 180;
                    const dist = ((b.shotDistancePct ?? 60) / 100) * 102;
                    const x2 = 120 + Math.cos(rad) * dist;
                    const y2 = 120 + Math.sin(rad) * dist;
                    const isBoundary = b.runsOffBat === 4 || b.runsOffBat === 6;
                    return (
                      <line
                        key={b.id}
                        x1="120"
                        y1="120"
                        x2={x2}
                        y2={y2}
                        stroke={
                          b.runsOffBat === 6
                            ? '#B45309'
                            : isBoundary
                              ? '#047857'
                              : '#64748B'
                        }
                        strokeWidth={isBoundary ? 2.5 : 1.4}
                        strokeLinecap="round"
                      />
                    );
                  })}
              </svg>
            </div>
          </div>
        </div>
      )}

      {subTab === 'tools' && (
        <UpgradeWidgets upgrades={upgrades} match={match} language={language} />
      )}
    </div>
  );
};

import React, { useState } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';
import type {
  BroadcastConfig,
  LanguageMode,
  MatchState,
} from '../types/cricket';
import {
  calcCurrentRunRate,
  calcRequiredRunRate,
  calcWinProbability,
  formatOvers,
} from '../utils/cricketEngine';

interface BroadcastStudioViewProps {
  match: MatchState | undefined;
  config: BroadcastConfig;
  language: LanguageMode;
  onUpdateConfig: (patch: Partial<BroadcastConfig>) => Promise<void>;
}

const STADIUM_IMG =
  '/src/assets/images/broadcast_stadium_backdrop_1795957171958.jpg';

export const BroadcastStudioView: React.FC<BroadcastStudioViewProps> = ({
  match,
  config,
  language,
  onUpdateConfig,
}) => {
  const [cleanOverlayMode, setCleanOverlayMode] = useState(false);

  if (!match) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
        No active match for broadcasting.
      </div>
    );
  }

  const inn = match.innings[match.currentInningsIndex];
  const striker = inn.batters.find((b) => b.playerId === inn.strikerId);
  const nonStriker = inn.batters.find((b) => b.playerId === inn.nonStrikerId);
  const bowler = inn.bowlers.find((b) => b.playerId === inn.bowlerId);
  const winProb = calcWinProbability(match);
  const crr = calcCurrentRunRate(inn.runs, inn.legalBalls);
  const rrr = calcRequiredRunRate(
    match.targetScore,
    inn.runs,
    inn.legalBalls,
    match.oversLimit
  );
  const latestBall = inn.ballHistory[inn.ballHistory.length - 1];

  const themeAccent =
    config.theme === 'amber'
      ? 'bg-amber-600'
      : config.theme === 'slate'
        ? 'bg-slate-700'
        : 'bg-emerald-700';

  const broadcastMonitor = (
    <div
      className={`relative flex flex-col justify-between overflow-hidden rounded-xl border border-slate-800 bg-slate-950 text-white shadow-lg ${
        cleanOverlayMode ? 'fixed inset-4 z-50' : 'aspect-video w-full'
      }`}
    >
      {/* Stadium Video Feed Simulation Layer */}
      <img
        src={STADIUM_IMG}
        alt="Live cricket stadium broadcast feed"
        referrerPolicy="no-referrer"
        className="absolute inset-0 h-full w-full object-cover opacity-85"
      />
      <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/25 to-slate-950/65" />

      {/* Top Broadcast Bug & Controls */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 p-4 sm:p-5">
        <div className="flex items-center gap-3">
          <span
            className={`rounded-md px-2.5 py-1 font-display text-xs font-bold tracking-wide text-white ${themeAccent}`}
          >
            LIVE
          </span>
          <span className="text-xs font-medium text-slate-200 drop-shadow">
            {config.sponsorText}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setCleanOverlayMode((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-slate-900/80 px-3 py-1.5 text-xs font-medium text-white backdrop-blur-sm hover:bg-slate-800"
        >
          {cleanOverlayMode ? (
            <>
              <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Exit Broadcast Fullscreen</span>
            </>
          ) : (
            <>
              <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Fullscreen Broadcast</span>
            </>
          )}
        </button>
      </div>

      {/* Middle Optional Win Probability & Commentary Callout */}
      <div className="relative z-10 mx-4 my-auto flex flex-col items-end gap-2 sm:mx-6">
        {config.showWinProbability && (
          <div className="w-56 rounded-lg border border-white/15 bg-slate-950/85 p-2.5 backdrop-blur-md">
            <div className="flex justify-between text-[11px] font-medium text-slate-300 tabular-nums">
              <span>
                {match.teamAShort} {winProb.battingPct}%
              </span>
              <span>
                {match.teamBShort} {winProb.bowlingPct}%
              </span>
            </div>
            <div className="mt-1.5 flex h-1.5 overflow-hidden rounded-full bg-slate-800">
              <div
                className={themeAccent}
                style={{ width: `${winProb.battingPct}%` }}
              />
            </div>
          </div>
        )}

        {config.showCommentaryPill && latestBall && (
          <div className="max-w-md rounded-lg border border-white/15 bg-slate-950/85 px-3.5 py-2 text-xs text-slate-100 backdrop-blur-md">
            <span className="font-mono font-bold text-amber-400 mr-2">
              {latestBall.label}
            </span>
            <span>
              {language === 'ur'
                ? latestBall.commentaryUr
                : latestBall.commentaryEn}
            </span>
          </div>
        )}
      </div>

      {/* TV Lower-Third Scorebug */}
      <div className="relative z-10 p-3 sm:p-5 space-y-2">
        <div className="grid grid-cols-1 gap-2 rounded-xl border border-white/15 bg-slate-950/92 p-3 backdrop-blur-md sm:grid-cols-12 sm:items-center">
          {/* Team & Score */}
          <div className="sm:col-span-4 flex items-center gap-3">
            <div
              className={`rounded-lg px-3 py-2 font-display text-sm font-bold text-white ${themeAccent}`}
            >
              {inn.battingTeam === match.teamA
                ? match.teamAShort
                : match.teamBShort}
            </div>
            <div>
              <div
                data-testid="broadcast-score-bug"
                className="font-mono text-2xl font-bold tracking-tight text-white tabular-nums"
              >
                {inn.runs}-{inn.wickets}
              </div>
              <div className="font-mono text-xs text-slate-300 tabular-nums">
                OV {formatOvers(inn.legalBalls)} · CRR {crr}
                {rrr ? ` · RRR ${rrr}` : ''}
              </div>
            </div>
          </div>

          {/* Batters */}
          <div className="sm:col-span-4 border-t border-white/10 pt-2 sm:border-t-0 sm:border-l sm:pl-3 sm:pt-0 text-xs space-y-1">
            <div className="flex justify-between font-medium text-white">
              <span>{striker?.name ?? 'Striker'} *</span>
              <span className="font-mono tabular-nums">
                {striker?.runs ?? 0} ({striker?.balls ?? 0})
              </span>
            </div>
            <div className="flex justify-between text-slate-300">
              <span>{nonStriker?.name ?? 'Non-Striker'}</span>
              <span className="font-mono tabular-nums">
                {nonStriker?.runs ?? 0} ({nonStriker?.balls ?? 0})
              </span>
            </div>
          </div>

          {/* Bowler & Recent 6 Balls */}
          <div className="sm:col-span-4 border-t border-white/10 pt-2 sm:border-t-0 sm:border-l sm:pl-3 sm:pt-0">
            <div className="flex items-center justify-between text-xs text-slate-200">
              <span>{bowler?.name ?? 'Bowler'}</span>
              <span className="font-mono font-semibold tabular-nums">
                {bowler?.wickets ?? 0}-{bowler?.runsConceded ?? 0} (
                {formatOvers(bowler?.legalBalls ?? 0)})
              </span>
            </div>
            {config.showLastSixBalls && (
              <div className="mt-1.5 flex items-center gap-1">
                {inn.ballHistory.slice(-6).map((b) => (
                  <span
                    key={b.id}
                    className={`inline-flex h-5 min-w-[22px] items-center justify-center rounded px-1 font-mono text-[10px] font-bold tabular-nums ${
                      b.isWicket
                        ? 'bg-red-600 text-white'
                        : b.runsOffBat === 4 || b.runsOffBat === 6
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-800 text-slate-200'
                    }`}
                  >
                    {b.label}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        {config.showTicker && (
          <div
            className="rounded-lg bg-slate-900/95 px-3 py-1.5 text-xs font-medium text-slate-200 truncate border border-white/10"
            dir="auto"
          >
            {config.tickerText}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-950">
            {language === 'ur'
              ? 'لائیو ٹی وی براڈکاسٹ اسٹوڈیو'
              : 'Live TV Broadcast Studio'}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {language === 'ur'
              ? 'لائیو اسکورنگ سے براہ راست جڑا ہوا براڈکاسٹ اوورلے، جسے آپ فل اسکرین اسٹریمنگ کے لیے استعمال کر سکتے ہیں۔'
              : 'Real-time TV scorebug overlay synced automatically with Live Scorer and player telemetry.'}
          </p>
        </div>
      </div>

      {broadcastMonitor}

      {/* Broadcast Graphics Controls */}
      <section
        aria-label="Broadcast Overlay Controls"
        className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6"
      >
        <h2 className="font-display text-base font-bold text-slate-950">
          Overlay &amp; Stream Controls
        </h2>

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
          <div>
            <label
              htmlFor="broadcast-theme-select"
              className="block text-xs font-medium text-slate-700"
            >
              Scorebug Theme
            </label>
            <select
              id="broadcast-theme-select"
              value={config.theme}
              onChange={(e) =>
                onUpdateConfig({
                  theme: e.target.value as BroadcastConfig['theme'],
                })
              }
              className="mt-1 w-full min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="emerald">Championship Emerald</option>
              <option value="slate">Midnight Broadcast Slate</option>
              <option value="amber">T20 Floodlight Amber</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="broadcast-sponsor-input"
              className="block text-xs font-medium text-slate-700"
            >
              Sponsor / Channel Banner
            </label>
            <input
              id="broadcast-sponsor-input"
              type="text"
              value={config.sponsorText}
              onChange={(e) => onUpdateConfig({ sponsorText: e.target.value })}
              className="mt-1 w-full min-h-[40px] rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label
              htmlFor="broadcast-ticker-input"
              className="block text-xs font-medium text-slate-700"
            >
              Live Bottom Ticker Text
            </label>
            <input
              id="broadcast-ticker-input"
              type="text"
              value={config.tickerText}
              onChange={(e) => onUpdateConfig({ tickerText: e.target.value })}
              dir="auto"
              className="mt-1 w-full min-h-[40px] rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-4 border-t border-slate-100 pt-4 text-xs font-medium text-slate-700">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={config.showWinProbability}
              onChange={(e) =>
                onUpdateConfig({ showWinProbability: e.target.checked })
              }
              className="h-4 w-4 accent-emerald-700"
            />
            <span>Show Win Probability</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={config.showLastSixBalls}
              onChange={(e) =>
                onUpdateConfig({ showLastSixBalls: e.target.checked })
              }
              className="h-4 w-4 accent-emerald-700"
            />
            <span>Show Recent 6 Balls</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={config.showCommentaryPill}
              onChange={(e) =>
                onUpdateConfig({ showCommentaryPill: e.target.checked })
              }
              className="h-4 w-4 accent-emerald-700"
            />
            <span>Show Ball Commentary Overlay</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={config.showTicker}
              onChange={(e) => onUpdateConfig({ showTicker: e.target.checked })}
              className="h-4 w-4 accent-emerald-700"
            />
            <span>Show Bottom Ticker</span>
          </label>
        </div>
      </section>
    </div>
  );
};

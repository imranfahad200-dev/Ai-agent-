import React, { useMemo, useState } from 'react';
import { Plus, Search, X } from 'lucide-react';
import type {
  LanguageMode,
  PlayerProfile,
  TournamentStanding,
} from '../types/cricket';
import {
  calcBattingAverage,
  calcEconomy,
  calcStrikeRate,
  formatOvers,
} from '../utils/cricketEngine';

interface PlayersStatsViewProps {
  players: PlayerProfile[];
  standings: TournamentStanding[];
  language: LanguageMode;
  onAddPlayer: (payload: Partial<PlayerProfile>) => Promise<void>;
}

export const PlayersStatsView: React.FC<PlayersStatsViewProps> = ({
  players,
  standings,
  language,
  onAddPlayer,
}) => {
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('All');
  const [selectedPlayer, setSelectedPlayer] = useState<PlayerProfile | null>(
    null
  );
  const [showAddForm, setShowAddForm] = useState(false);

  const [newName, setNewName] = useState('');
  const [newTeam, setNewTeam] = useState('Lahore Falcons');
  const [newRole, setNewRole] = useState<PlayerProfile['role']>('All-Rounder');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const topBatter = useMemo(
    () => [...players].sort((a, b) => b.runs - a.runs)[0],
    [players]
  );
  const topBowler = useMemo(
    () => [...players].sort((a, b) => b.wickets - a.wickets)[0],
    [players]
  );

  const filteredPlayers = useMemo(() => {
    return players.filter((p) => {
      const matchesRole = roleFilter === 'All' || p.role === roleFilter;
      const q = search.trim().toLowerCase();
      const matchesQuery =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.team.toLowerCase().includes(q) ||
        p.nameUr.includes(q);
      return matchesRole && matchesQuery;
    });
  }, [players, roleFilter, search]);

  const handleCreatePlayer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newTeam.trim()) {
      setFormError('Player name and team are required.');
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      await onAddPlayer({
        name: newName.trim(),
        team: newTeam.trim(),
        role: newRole,
      });
      setNewName('');
      setShowAddForm(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save player');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Header + Leaders Strip */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-950">
            {language === 'ur'
              ? 'کھلاڑیوں کے کیریئر اسٹیٹس و پوائنٹس ٹیبل'
              : 'Player Career Statistics & Standings'}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {language === 'ur'
              ? 'لائیو اسکورنگ کی ہر گیند پر کھلاڑیوں کے رنز، اسٹرائیک ریٹ، وکٹیں اور اکانومی خودکار طریقے سے اپ ڈیٹ ہوتی ہیں۔'
              : 'Every ball scored in the Live Scorer automatically updates career batting and bowling records.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowAddForm((v) => !v)}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Add Player</span>
        </button>
      </div>

      {/* Add Player Form */}
      {showAddForm && (
        <form
          onSubmit={handleCreatePlayer}
          className="rounded-xl border border-slate-200 bg-white p-5 grid grid-cols-1 gap-3 sm:grid-cols-4 sm:items-end"
        >
          <div>
            <label
              htmlFor="new-player-name"
              className="block text-xs font-medium text-slate-700"
            >
              Player Name
            </label>
            <input
              id="new-player-name"
              type="text"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. Usman Khan"
              className="mt-1 w-full min-h-[40px] rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label
              htmlFor="new-player-team"
              className="block text-xs font-medium text-slate-700"
            >
              Team
            </label>
            <input
              id="new-player-team"
              type="text"
              required
              value={newTeam}
              onChange={(e) => setNewTeam(e.target.value)}
              className="mt-1 w-full min-h-[40px] rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label
              htmlFor="new-player-role"
              className="block text-xs font-medium text-slate-700"
            >
              Role
            </label>
            <select
              id="new-player-role"
              value={newRole}
              onChange={(e) =>
                setNewRole(e.target.value as PlayerProfile['role'])
              }
              className="mt-1 w-full min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="Batter">Batter</option>
              <option value="Bowler">Bowler</option>
              <option value="All-Rounder">All-Rounder</option>
              <option value="Wicket-Keeper">Wicket-Keeper</option>
            </select>
          </div>
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={saving}
              className="flex-1 min-h-[40px] rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              {saving ? 'Saving...' : 'Save Player'}
            </button>
          </div>
          {formError && (
            <p className="sm:col-span-4 text-xs text-red-700">{formError}</p>
          )}
        </form>
      )}

      {/* Leaders Row */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {topBatter && (
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="text-xs font-medium text-emerald-700">
              Leading Run Scorer · {topBatter.team}
            </div>
            <div className="mt-1 flex items-baseline justify-between">
              <h2 className="font-display text-xl font-bold text-slate-950">
                {topBatter.name}
              </h2>
              <span className="font-mono text-2xl font-bold text-slate-950 tabular-nums">
                {topBatter.runs} runs
              </span>
            </div>
            <div className="mt-2 flex gap-4 font-mono text-xs text-slate-600 tabular-nums">
              <span>
                Avg {calcBattingAverage(topBatter.runs, topBatter.innings, topBatter.notOuts)}
              </span>
              <span>SR {calcStrikeRate(topBatter.runs, topBatter.ballsFaced)}</span>
              <span>HS {topBatter.highScore}</span>
            </div>
          </div>
        )}

        {topBowler && (
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="text-xs font-medium text-amber-700">
              Leading Wicket Taker · {topBowler.team}
            </div>
            <div className="mt-1 flex items-baseline justify-between">
              <h2 className="font-display text-xl font-bold text-slate-950">
                {topBowler.name}
              </h2>
              <span className="font-mono text-2xl font-bold text-slate-950 tabular-nums">
                {topBowler.wickets} wkts
              </span>
            </div>
            <div className="mt-2 flex gap-4 font-mono text-xs text-slate-600 tabular-nums">
              <span>
                Econ {calcEconomy(topBowler.runsConceded, topBowler.ballsBowled)}
              </span>
              <span>
                Overs {formatOvers(topBowler.ballsBowled)}
              </span>
              <span>
                Best {topBowler.bestBowlingWickets}-{topBowler.bestBowlingRuns}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Filter & Search Bar + Career Stats Table */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 max-w-sm">
            <Search
              className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400"
              aria-hidden="true"
            />
            <label htmlFor="player-search-input" className="sr-only">
              Search players
            </label>
            <input
              id="player-search-input"
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search player or team..."
              className="w-full min-h-[38px] rounded-lg border border-slate-300 bg-slate-50 pl-9 pr-3 py-1.5 text-sm focus:border-emerald-700 focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1 overflow-x-auto rounded-lg bg-slate-100 p-1">
            {['All', 'Batter', 'Bowler', 'All-Rounder', 'Wicket-Keeper'].map(
              (r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRoleFilter(r)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                    roleFilter === r
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {r}
                </button>
              )
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
              <tr>
                <th className="px-4 py-3">Player</th>
                <th className="px-3 py-3 text-right">Mat</th>
                <th className="px-3 py-3 text-right">Runs</th>
                <th className="px-3 py-3 text-right">Avg</th>
                <th className="px-3 py-3 text-right">SR</th>
                <th className="px-3 py-3 text-right">4s / 6s</th>
                <th className="px-3 py-3 text-right">Wkts</th>
                <th className="px-4 py-3 text-right">Econ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredPlayers.map((p) => (
                <tr
                  key={p.id}
                  className="hover:bg-slate-50 transition-colors"
                >
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => setSelectedPlayer(p)}
                      className="text-left hover:text-emerald-800"
                    >
                      <div className="font-semibold text-slate-900">
                        {language === 'ur' ? p.nameUr : p.name}
                      </div>
                      <div className="text-xs text-slate-500">
                        {p.team} · {p.role}
                      </div>
                    </button>
                  </td>
                  <td className="px-3 py-3 text-right font-mono text-slate-700 tabular-nums">
                    {p.matches}
                  </td>
                  <td
                    data-testid={`player-runs-${p.id}`}
                    className="px-3 py-3 text-right font-mono font-semibold text-slate-950 tabular-nums"
                  >
                    {p.runs}
                  </td>
                  <td className="px-3 py-3 text-right font-mono text-slate-700 tabular-nums">
                    {calcBattingAverage(p.runs, p.innings, p.notOuts)}
                  </td>
                  <td className="px-3 py-3 text-right font-mono text-slate-700 tabular-nums">
                    {calcStrikeRate(p.runs, p.ballsFaced)}
                  </td>
                  <td className="px-3 py-3 text-right font-mono text-slate-600 tabular-nums">
                    {p.fours}/{p.sixes}
                  </td>
                  <td className="px-3 py-3 text-right font-mono font-semibold text-slate-950 tabular-nums">
                    {p.wickets}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-slate-700 tabular-nums">
                    {calcEconomy(p.runsConceded, p.ballsBowled)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Tournament Points Table */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="border-b border-slate-200 px-5 py-3.5">
          <h2 className="font-display text-base font-bold text-slate-950">
            Tournament Points Table
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Team</th>
                <th className="px-3 py-2.5 text-right">P</th>
                <th className="px-3 py-2.5 text-right">W</th>
                <th className="px-3 py-2.5 text-right">L</th>
                <th className="px-3 py-2.5 text-right">NRR</th>
                <th className="px-4 py-2.5 text-right">Pts</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {standings.map((row) => (
                <tr key={row.shortName}>
                  <td className="px-4 py-2.5 font-medium text-slate-900">
                    {row.team}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                    {row.played}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                    {row.won}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                    {row.lost}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                    {row.nrr >= 0 ? `+${row.nrr.toFixed(2)}` : row.nrr.toFixed(2)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono font-bold text-slate-950 tabular-nums">
                    {row.points}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Player Profile Modal */}
      {selectedPlayer && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="player-modal-name"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between">
              <div>
                <h3
                  id="player-modal-name"
                  className="font-display text-xl font-bold text-slate-950"
                >
                  {selectedPlayer.name} ({selectedPlayer.nameUr})
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  {selectedPlayer.team} · {selectedPlayer.role} ·{' '}
                  {selectedPlayer.battingStyle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPlayer(null)}
                aria-label="Close player profile"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 grid grid-cols-3 gap-4 border-t border-slate-100 pt-4 font-mono">
              <div>
                <div className="text-[11px] text-slate-500">Runs</div>
                <div className="text-lg font-bold text-slate-950 tabular-nums">
                  {selectedPlayer.runs}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">High Score</div>
                <div className="text-lg font-bold text-slate-950 tabular-nums">
                  {selectedPlayer.highScore}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Strike Rate</div>
                <div className="text-lg font-bold text-slate-950 tabular-nums">
                  {calcStrikeRate(selectedPlayer.runs, selectedPlayer.ballsFaced)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Wickets</div>
                <div className="text-lg font-bold text-emerald-700 tabular-nums">
                  {selectedPlayer.wickets}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Economy</div>
                <div className="text-lg font-bold text-slate-950 tabular-nums">
                  {calcEconomy(
                    selectedPlayer.runsConceded,
                    selectedPlayer.ballsBowled
                  )}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Best Bowling</div>
                <div className="text-lg font-bold text-slate-950 tabular-nums">
                  {selectedPlayer.bestBowlingWickets}-
                  {selectedPlayer.bestBowlingRuns}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

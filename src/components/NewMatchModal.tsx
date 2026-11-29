import React, { useState } from 'react';
import { X } from 'lucide-react';

interface NewMatchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreateMatch: (payload: {
    title: string;
    venue: string;
    format: 'T20' | 'ODI' | 'T10';
    teamA: string;
    teamB: string;
  }) => Promise<void>;
}

export const NewMatchModal: React.FC<NewMatchModalProps> = ({
  isOpen,
  onClose,
  onCreateMatch,
}) => {
  const [title, setTitle] = useState('');
  const [venue, setVenue] = useState('National Stadium, Karachi');
  const [format, setFormat] = useState<'T20' | 'ODI' | 'T10'>('T20');
  const [teamA, setTeamA] = useState('Islamabad Titans');
  const [teamB, setTeamB] = useState('Peshawar Hawks');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teamA.trim() || !teamB.trim()) {
      setError('Both team names are required.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onCreateMatch({
        title: title.trim() || `${teamA.trim()} vs ${teamB.trim()}`,
        venue: venue.trim() || 'National Stadium',
        format,
        teamA: teamA.trim(),
        teamB: teamB.trim(),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create match');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-match-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
    >
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between">
          <h2
            id="new-match-title"
            className="font-display text-lg font-bold text-slate-950"
          >
            Create Live Match
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close new match modal"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          <div>
            <label
              htmlFor="match-title-input"
              className="block text-xs font-medium text-slate-700"
            >
              Match Title
            </label>
            <input
              id="match-title-input"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Champions Cup — Eliminator"
              className="mt-1 w-full min-h-[40px] rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="team-a-input"
                className="block text-xs font-medium text-slate-700"
              >
                Batting First (Team A)
              </label>
              <input
                id="team-a-input"
                type="text"
                required
                value={teamA}
                onChange={(e) => setTeamA(e.target.value)}
                className="mt-1 w-full min-h-[40px] rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
              />
            </div>
            <div>
              <label
                htmlFor="team-b-input"
                className="block text-xs font-medium text-slate-700"
              >
                Bowling First (Team B)
              </label>
              <input
                id="team-b-input"
                type="text"
                required
                value={teamB}
                onChange={(e) => setTeamB(e.target.value)}
                className="mt-1 w-full min-h-[40px] rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="match-format-select"
                className="block text-xs font-medium text-slate-700"
              >
                Format
              </label>
              <select
                id="match-format-select"
                value={format}
                onChange={(e) =>
                  setFormat(e.target.value as 'T20' | 'ODI' | 'T10')
                }
                className="mt-1 w-full min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
              >
                <option value="T20">T20 (20 Overs)</option>
                <option value="T10">T10 (10 Overs)</option>
                <option value="ODI">ODI (50 Overs)</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="match-venue-input"
                className="block text-xs font-medium text-slate-700"
              >
                Venue
              </label>
              <input
                id="match-venue-input"
                type="text"
                value={venue}
                onChange={(e) => setVenue(e.target.value)}
                className="mt-1 w-full min-h-[40px] rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
              />
            </div>
          </div>

          {error && (
            <p className="text-xs font-medium text-red-700" role="alert">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[40px] rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              {submitting ? 'Creating...' : 'Start Match'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

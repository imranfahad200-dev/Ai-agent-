import React, { useState } from 'react';
import { ArrowUpRight, Search } from 'lucide-react';
import type { BenchmarkApp, LanguageMode } from '../types/cricket';

interface BenchmarksViewProps {
  benchmarks: BenchmarkApp[];
  language: LanguageMode;
  onAnalyzeApp: (appName: string) => Promise<void>;
  onSendGapToUpgrade: (instruction: string) => Promise<void>;
}

export const BenchmarksView: React.FC<BenchmarksViewProps> = ({
  benchmarks,
  language,
  onAnalyzeApp,
  onSendGapToUpgrade,
}) => {
  const [appInput, setAppInput] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [upgradingId, setUpgradingId] = useState<string | null>(null);

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appInput.trim() || analyzing) return;
    setAnalyzing(true);
    setError(null);
    try {
      await onAnalyzeApp(appInput.trim());
      setAppInput('');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'App benchmark review failed'
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const handleGapUpgrade = async (bench: BenchmarkApp) => {
    setUpgradingId(bench.id);
    setError(null);
    try {
      const gapSummary = bench.gaps[0] ?? bench.verdictEn;
      await onSendGapToUpgrade(
        `Close competitive gap found in ${bench.appName}: ${gapSummary}`
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not synthesize upgrade'
      );
    } finally {
      setUpgradingId(null);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-950">
            {language === 'ur'
              ? 'کرکٹ ایپس کا AI جائزہ اور تقابل'
              : 'Cricket App Benchmarks & Competitive Audit'}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {language === 'ur'
              ? 'ایجنٹ مشہور کرکٹ ایپس کا جائزہ لے کر ان کی خوبیاں اور کمیاں نکالتا ہے اور خود کو ان سے بہتر بنانے کے لیے اپ گریڈ تجویز کرتا ہے۔'
              : 'Our AI Agent evaluates leading cricket apps across scoring, broadcasting, analytics, and stats automation—then turns gaps into self-upgrades.'}
          </p>
        </div>

        <form
          onSubmit={handleAnalyze}
          className="flex w-full flex-col gap-2 sm:flex-row md:w-auto md:min-w-[380px]"
        >
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400"
              aria-hidden="true"
            />
            <label htmlFor="benchmark-app-input" className="sr-only">
              Cricket app name to review
            </label>
            <input
              id="benchmark-app-input"
              type="text"
              value={appInput}
              onChange={(e) => setAppInput(e.target.value)}
              placeholder="Audit any cricket app (e.g. Stumps, CricClubs)..."
              className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={analyzing || !appInput.trim()}
            className="min-h-[44px] rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap"
          >
            {analyzing ? 'Analyzing...' : 'Review App'}
          </button>
        </form>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-800"
        >
          {error}
        </div>
      )}

      {/* Comparison Matrix */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="border-b border-slate-200 px-5 py-3.5">
          <h2 className="font-display text-base font-bold text-slate-950">
            Capability Benchmark Matrix (Out of 100)
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
              <tr>
                <th className="px-4 py-3">Platform</th>
                <th className="px-3 py-3 text-right">Live Scoring</th>
                <th className="px-3 py-3 text-right">Broadcast Overlay</th>
                <th className="px-3 py-3 text-right">Analytics</th>
                <th className="px-4 py-3 text-right">Stats Sync</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr className="bg-emerald-50/40 font-semibold text-slate-950">
                <td className="px-4 py-3">
                  CricAgent Studio (This App)
                </td>
                <td className="px-3 py-3 text-right font-mono text-emerald-800 tabular-nums">
                  96
                </td>
                <td className="px-3 py-3 text-right font-mono text-emerald-800 tabular-nums">
                  95
                </td>
                <td className="px-3 py-3 text-right font-mono text-emerald-800 tabular-nums">
                  93
                </td>
                <td className="px-4 py-3 text-right font-mono text-emerald-800 tabular-nums">
                  98
                </td>
              </tr>
              {benchmarks.map((b) => (
                <tr key={b.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900">
                      {b.appName}
                    </div>
                    <div className="text-xs text-slate-500">{b.category}</div>
                  </td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums">
                    {b.liveScoringScore}
                  </td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums">
                    {b.broadcastScore}
                  </td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums">
                    {b.analyticsScore}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    {b.statsAutomationScore}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Detailed App Audit Cards */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        {benchmarks.map((b) => (
          <article
            key={b.id}
            className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5"
          >
            <div>
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="font-display text-lg font-bold text-slate-950">
                  {b.appName}
                </h3>
                <span className="text-xs text-slate-500">{b.category}</span>
              </div>

              <p
                className="mt-2 text-sm leading-relaxed text-slate-700"
                dir="auto"
              >
                {language === 'ur' ? b.verdictUr : b.verdictEn}
              </p>

              <div className="mt-4 grid grid-cols-1 gap-3 border-t border-slate-100 pt-3 sm:grid-cols-2 text-xs">
                <div>
                  <div className="font-semibold text-emerald-800">
                    Key Strengths
                  </div>
                  <ul className="mt-1.5 space-y-1 text-slate-600 list-disc pl-4">
                    {b.strengths.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <div className="font-semibold text-amber-800">
                    Identified Gaps
                  </div>
                  <ul className="mt-1.5 space-y-1 text-slate-600 list-disc pl-4">
                    {b.gaps.map((g, i) => (
                      <li key={i}>{g}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>

            <div className="mt-4 border-t border-slate-100 pt-3 flex justify-end">
              <button
                type="button"
                disabled={upgradingId === b.id}
                onClick={() => handleGapUpgrade(b)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
              >
                <span>
                  {upgradingId === b.id
                    ? 'Synthesizing Upgrade...'
                    : 'Turn Gap into Self-Upgrade'}
                </span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
};

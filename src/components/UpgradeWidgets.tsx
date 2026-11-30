import React, { useState } from 'react';
import { Code2, Play, RotateCcw, Server } from 'lucide-react';
import type { AgentUpgrade, LanguageMode, MatchState } from '../types/cricket';
import {
  calcCurrentRunRate,
  computeDlsTarget,
} from '../utils/cricketEngine';

interface UpgradeWidgetsProps {
  upgrades: AgentUpgrade[];
  match: MatchState | undefined;
  language: LanguageMode;
  onRollbackUpgrade?: (upgradeId: string) => Promise<void>;
}

interface EvolvedApiResult {
  primaryMetric: string;
  secondaryMetric: string;
  recommendationEn: string;
  recommendationUr: string;
  computedAt: string;
}

const EvolvedModuleCard: React.FC<{
  upg: AgentUpgrade;
  language: LanguageMode;
  onRollbackUpgrade?: (upgradeId: string) => Promise<void>;
}> = ({ upg, language, onRollbackUpgrade }) => {
  const evo = upg.evolution!;
  const [inputs, setInputs] = useState<Record<string, number | string>>(() =>
    Object.fromEntries(evo.inputFields.map((f) => [f.key, f.defaultValue]))
  );
  const [running, setRunning] = useState(false);
  const [rollingBack, setRollingBack] = useState(false);
  const [showCode, setShowCode] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<EvolvedApiResult | null>(null);

  const runBackend = async () => {
    setRunning(true);
    setError(null);
    try {
      const res = await fetch(evo.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ inputs }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Extension execution failed');
      }
      setResult(data as EvolvedApiResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Backend call failed');
    } finally {
      setRunning(false);
    }
  };

  const handleRollback = async () => {
    if (!onRollbackUpgrade || rollingBack) return;
    setRollingBack(true);
    setError(null);
    try {
      await onRollbackUpgrade(upg.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Rollback failed');
      setRollingBack(false);
    }
  };

  return (
    <section
      aria-label={upg.title}
      className="rounded-xl border border-emerald-200 bg-white p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h4 className="font-display text-base font-semibold text-slate-900">
            {language === 'ur' ? upg.titleUr : upg.title}
          </h4>
          <p className="mt-1 text-xs text-slate-500">
            {language === 'ur' ? upg.summaryUr : upg.summary}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-800">
            {evo.tscVerified ? 'Full-Stack · TS Verified' : 'Full-Stack'}
          </span>
          <span className="font-mono text-xs text-emerald-700 tabular-nums">
            v{upg.version}
          </span>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-2 text-[11px] font-mono text-slate-600">
        <span className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5">
          <Server className="h-3 w-3 text-emerald-700" aria-hidden="true" />
          POST {evo.endpoint}
        </span>
        <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5">
          {evo.frontendFile}
        </span>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {evo.inputFields.map((field) => {
          const inputId = `evo-${upg.id}-${field.key}`;
          return (
            <div key={field.key}>
              <label
                htmlFor={inputId}
                className="block text-xs font-medium text-slate-600"
              >
                {language === 'ur' ? field.labelUr : field.label}
              </label>
              <input
                id={inputId}
                type={field.type === 'number' ? 'number' : 'text'}
                step="any"
                value={inputs[field.key] ?? ''}
                onChange={(e) =>
                  setInputs((prev) => ({
                    ...prev,
                    [field.key]:
                      field.type === 'number'
                        ? Number(e.target.value)
                        : e.target.value,
                  }))
                }
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-sm tabular-nums focus:border-emerald-700 focus:outline-none"
              />
            </div>
          );
        })}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={runBackend}
          disabled={running}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-50"
        >
          <Play className="h-3.5 w-3.5" aria-hidden="true" />
          <span>
            {running
              ? language === 'ur'
                ? 'چل رہا ہے...'
                : 'Running...'
              : language === 'ur'
                ? evo.actionLabelUr
                : evo.actionLabel}
          </span>
        </button>

        <button
          type="button"
          aria-expanded={showCode}
          onClick={() => setShowCode((v) => !v)}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100"
        >
          <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>
            {language === 'ur' ? 'تبدیل شدہ فائلز دیکھیں' : 'Inspect Modified Files'}
          </span>
        </button>

        {onRollbackUpgrade && (
          <button
            type="button"
            onClick={handleRollback}
            disabled={rollingBack}
            aria-label={`Rollback ${upg.title}`}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 transition-colors hover:bg-red-100 disabled:opacity-50"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {rollingBack
                ? language === 'ur'
                  ? 'واپس ہو رہا ہے...'
                  : 'Rolling back...'
                : language === 'ur'
                  ? 'رول بیک'
                  : 'Rollback'}
            </span>
          </button>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
        >
          {error}
        </div>
      )}

      {result && (
        <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50/60 p-3.5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="font-mono text-lg font-bold text-emerald-900 tabular-nums">
              {result.primaryMetric}
            </span>
            <span className="font-mono text-xs text-slate-700 tabular-nums">
              {result.secondaryMetric}
            </span>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-800" dir="auto">
            {language === 'ur'
              ? result.recommendationUr
              : result.recommendationEn}
          </p>
        </div>
      )}

      {showCode && (
        <div className="mt-4 space-y-3 border-t border-slate-200 pt-3">
          <div>
            <div className="font-mono text-[11px] font-semibold text-slate-600">
              Backend: {evo.backendFile}
            </div>
            <pre className="mt-1 max-h-40 overflow-auto rounded-lg bg-slate-900 p-2.5 font-mono text-[11px] text-slate-100">
              {evo.backendCodePreview || `// ${evo.backendFile}`}
            </pre>
          </div>
          <div>
            <div className="font-mono text-[11px] font-semibold text-slate-600">
              Frontend: {evo.frontendFile}
            </div>
            <pre className="mt-1 max-h-40 overflow-auto rounded-lg bg-slate-900 p-2.5 font-mono text-[11px] text-slate-100">
              {evo.frontendCodePreview || `// ${evo.frontendFile}`}
            </pre>
          </div>
        </div>
      )}
    </section>
  );
};

export const UpgradeWidgets: React.FC<UpgradeWidgetsProps> = ({
  upgrades,
  match,
  language,
  onRollbackUpgrade,
}) => {
  const activeUpgrades = upgrades.filter((u) => u.installed && u.enabled);

  // DLS state
  const inn = match?.innings[match.currentInningsIndex];
  const [team1Score, setTeam1Score] = useState(184);
  const [scheduledOvers, setScheduledOvers] = useState(match?.oversLimit ?? 20);
  const [revisedOvers, setRevisedOvers] = useState(12);
  const [wicketsLost, setWicketsLost] = useState(2);

  // Super Over simulator state
  const [soBalls, setSoBalls] = useState<string[]>(['4', '1', '6', '2', 'W', '4']);

  if (activeUpgrades.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
        {language === 'ur'
          ? 'ابھی کوئی اپ گریڈ ماڈیول فعال نہیں ہے۔ نیچے دیے گئے فہرست سے کوئی ماڈیول انسٹال یا فعال کریں۔'
          : 'No upgrade modules are currently active. Install or enable a module below to unlock live tactical tools.'}
      </div>
    );
  }

  const dlsResult = computeDlsTarget(
    team1Score,
    scheduledOvers,
    revisedOvers,
    wicketsLost
  );

  const currentRuns = inn?.runs ?? 129;
  const legalBalls = inn?.legalBalls ?? 84;
  const totalBalls = (match?.oversLimit ?? 20) * 6;
  const ballsLeft = Math.max(0, totalBalls - legalBalls);
  const crr = Number(calcCurrentRunRate(currentRuns, legalBalls));

  const simulateSuperOver = () => {
    const outcomes = ['0', '1', '2', '4', '6', 'W'];
    const next = Array.from({ length: 6 }, () => {
      return outcomes[Math.floor(Math.random() * outcomes.length)];
    });
    setSoBalls(next);
  };

  const superOverTotal = soBalls.reduce(
    (sum, b) => sum + (b === 'W' ? 0 : Number(b)),
    0
  );
  const superOverWickets = soBalls.filter((b) => b === 'W').length;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {activeUpgrades.map((upg) => {
        if (upg.widgetType === 'fullstack_module' && upg.evolution) {
          return (
            <EvolvedModuleCard
              key={upg.id}
              upg={upg}
              language={language}
              onRollbackUpgrade={onRollbackUpgrade}
            />
          );
        }

        if (upg.widgetType === 'dls_calculator') {
          return (
            <section
              key={upg.id}
              aria-label={upg.title}
              className="rounded-xl border border-slate-200 bg-white p-5"
            >
              <div className="flex items-baseline justify-between gap-2">
                <h4 className="font-display text-base font-semibold text-slate-900">
                  {language === 'ur' ? upg.titleUr : upg.title}
                </h4>
                <span className="font-mono text-xs text-emerald-700 tabular-nums">
                  v{upg.version}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {language === 'ur' ? upg.summaryUr : upg.summary}
              </p>

              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div>
                  <label
                    htmlFor="dls-t1"
                    className="block text-xs font-medium text-slate-600"
                  >
                    1st Inn Score
                  </label>
                  <input
                    id="dls-t1"
                    type="number"
                    min={20}
                    max={500}
                    value={team1Score}
                    onChange={(e) => setTeam1Score(Number(e.target.value) || 0)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-sm tabular-nums focus:border-emerald-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="dls-sched"
                    className="block text-xs font-medium text-slate-600"
                  >
                    Match Overs
                  </label>
                  <input
                    id="dls-sched"
                    type="number"
                    min={5}
                    max={50}
                    value={scheduledOvers}
                    onChange={(e) =>
                      setScheduledOvers(Number(e.target.value) || 20)
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-sm tabular-nums focus:border-emerald-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="dls-rev"
                    className="block text-xs font-medium text-slate-600"
                  >
                    Revised Overs
                  </label>
                  <input
                    id="dls-rev"
                    type="number"
                    min={2}
                    max={50}
                    value={revisedOvers}
                    onChange={(e) =>
                      setRevisedOvers(Number(e.target.value) || 10)
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-sm tabular-nums focus:border-emerald-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="dls-wkts"
                    className="block text-xs font-medium text-slate-600"
                  >
                    Wickets Lost
                  </label>
                  <input
                    id="dls-wkts"
                    type="number"
                    min={0}
                    max={9}
                    value={wicketsLost}
                    onChange={(e) =>
                      setWicketsLost(
                        Math.min(9, Math.max(0, Number(e.target.value) || 0))
                      )
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-sm tabular-nums focus:border-emerald-700 focus:outline-none"
                  />
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-6 border-t border-slate-100 pt-3 text-sm">
                <div>
                  <span className="text-xs text-slate-500">DLS Par</span>
                  <div className="font-mono text-lg font-bold text-slate-900 tabular-nums">
                    {dlsResult.parScore}
                  </div>
                </div>
                <div>
                  <span className="text-xs text-slate-500">Revised Target</span>
                  <div className="font-mono text-lg font-bold text-emerald-700 tabular-nums">
                    {dlsResult.revisedTarget}
                  </div>
                </div>
                <div>
                  <span className="text-xs text-slate-500">Resources Left</span>
                  <div className="font-mono text-lg font-semibold text-slate-700 tabular-nums">
                    {dlsResult.resourcePct}%
                  </div>
                </div>
              </div>
            </section>
          );
        }

        if (upg.widgetType === 'run_predictor') {
          const bands = [
            { label: `Current (${crr.toFixed(1)} RPO)`, rpo: crr },
            { label: 'Steady (+1.5 RPO)', rpo: crr + 1.5 },
            { label: 'Acceleration (10.5 RPO)', rpo: 10.5 },
            { label: 'Death Surge (12.5 RPO)', rpo: 12.5 },
          ];
          return (
            <section
              key={upg.id}
              aria-label={upg.title}
              className="rounded-xl border border-slate-200 bg-white p-5"
            >
              <div className="flex items-baseline justify-between gap-2">
                <h4 className="font-display text-base font-semibold text-slate-900">
                  {language === 'ur' ? upg.titleUr : upg.title}
                </h4>
                <span className="font-mono text-xs text-emerald-700 tabular-nums">
                  v{upg.version}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {language === 'ur' ? upg.summaryUr : upg.summary}
              </p>

              <div className="mt-4 grid grid-cols-2 gap-3">
                {bands.map((b) => {
                  const projected = Math.round(
                    currentRuns + (b.rpo * ballsLeft) / 6
                  );
                  return (
                    <div
                      key={b.label}
                      className="border-b border-slate-100 pb-2"
                    >
                      <div className="text-xs text-slate-500">{b.label}</div>
                      <div className="font-mono text-lg font-bold text-slate-900 tabular-nums">
                        {projected}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        }

        if (upg.widgetType === 'super_over_sim') {
          return (
            <section
              key={upg.id}
              aria-label={upg.title}
              className="rounded-xl border border-slate-200 bg-white p-5"
            >
              <div className="flex items-baseline justify-between gap-2">
                <h4 className="font-display text-base font-semibold text-slate-900">
                  {language === 'ur' ? upg.titleUr : upg.title}
                </h4>
                <span className="font-mono text-xs text-emerald-700 tabular-nums">
                  v{upg.version}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {language === 'ur' ? upg.summaryUr : upg.summary}
              </p>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  {soBalls.map((b, i) => (
                    <span
                      key={i}
                      className={`inline-flex h-8 w-8 items-center justify-center rounded-md font-mono text-xs font-semibold tabular-nums ${
                        b === 'W'
                          ? 'bg-red-100 text-red-800'
                          : b === '6' || b === '4'
                            ? 'bg-emerald-100 text-emerald-900'
                            : 'bg-slate-100 text-slate-800'
                      }`}
                    >
                      {b}
                    </span>
                  ))}
                </div>
                <div className="font-mono text-base font-bold text-slate-900 tabular-nums">
                  {superOverTotal}/{superOverWickets}
                </div>
              </div>

              <button
                type="button"
                onClick={simulateSuperOver}
                className="mt-4 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 transition-colors"
              >
                Simulate 6-Ball Super Over
              </button>
            </section>
          );
        }

        return (
          <section
            key={upg.id}
            aria-label={upg.title}
            className="rounded-xl border border-slate-200 bg-white p-5"
          >
            <div className="flex items-baseline justify-between gap-2">
              <h4 className="font-display text-base font-semibold text-slate-900">
                {language === 'ur' ? upg.titleUr : upg.title}
              </h4>
              <span className="font-mono text-xs text-emerald-700 tabular-nums">
                v{upg.version}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {language === 'ur' ? upg.summaryUr : upg.summary}
            </p>
            <div className="mt-3 border-t border-slate-100 pt-3 text-xs text-slate-600">
              <div className="font-medium text-slate-800">
                Active Reasoning Rule:
              </div>
              <p className="mt-1 leading-relaxed">{upg.promptRule}</p>
            </div>
          </section>
        );
      })}
    </div>
  );
};

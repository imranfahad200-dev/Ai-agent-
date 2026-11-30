import React, { useState } from 'react';
import {
  Bug,
  CheckCircle2,
  FlaskConical,
  ScanSearch,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { DebugSystemState, LanguageMode } from '../types/cricket';

interface SelfHealingDebugPanelProps {
  debugState: DebugSystemState | undefined;
  language: LanguageMode;
  onScanAndFix: () => Promise<void>;
  onAutoFixError: (payload: {
    errorMessage?: string;
    simulate?: boolean;
  }) => Promise<void>;
  onToggleAutoFix: (enabled: boolean) => Promise<void>;
  onClearIncidents: () => Promise<void>;
}

export const SelfHealingDebugPanel: React.FC<SelfHealingDebugPanelProps> = ({
  debugState,
  language,
  onScanAndFix,
  onAutoFixError,
  onToggleAutoFix,
  onClearIncidents,
}) => {
  const [errorInput, setErrorInput] = useState('');
  const [busyAction, setBusyAction] = useState<
    'scan' | 'autofix' | 'simulate' | null
  >(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const autoFixEnabled = debugState?.autoFixEnabled ?? true;
  const healthScore = debugState?.healthScore ?? 100;
  const totalFixed = debugState?.totalAutoFixed ?? 0;
  const incidents = debugState?.incidents ?? [];

  const handleScan = async () => {
    if (busyAction) return;
    setBusyAction('scan');
    setFeedback(null);
    try {
      await onScanAndFix();
      setFeedback(
        language === 'ur'
          ? 'مکمل سسٹم اسکین اور خودکار ریپیئر مکمل ہو گیا۔'
          : 'Full state integrity scan and auto-repair completed.'
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Scan failed');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSimulate = async () => {
    if (busyAction) return;
    setBusyAction('simulate');
    setFeedback(null);
    try {
      await onAutoFixError({ simulate: true });
      setFeedback(
        language === 'ur'
          ? 'ٹیسٹ ایرر پیدا کر کے ایجنٹ نے خودکار طریقے سے فکس کر دیا۔'
          : 'Simulated state corruption caught and auto-fixed cleanly.'
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Simulation failed');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSubmitError = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!errorInput.trim() || busyAction) return;
    setBusyAction('autofix');
    setFeedback(null);
    try {
      await onAutoFixError({ errorMessage: errorInput.trim() });
      setErrorInput('');
      setFeedback(
        language === 'ur'
          ? 'ایجنٹ نے ایرر کی تشخیص کر کے خودکار اصلاح نافذ کر دی۔'
          : 'Error diagnosed and self-healing repair applied.'
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Auto-fix failed');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <section
      aria-label={
        language === 'ur'
          ? 'خودکار ڈی بگنگ اور ریپیئر سسٹم'
          : 'Autonomous Self-Healing Debug System'
      }
      className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6"
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-medium text-emerald-700">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            <span>
              {language === 'ur'
                ? 'خودکار ڈی بگنگ اور ایرر ریپیئر'
                : 'Autonomous Self-Healing Debugger'}
            </span>
          </div>
          <h2 className="font-display text-xl font-bold text-slate-950">
            {language === 'ur'
              ? 'سیلف ہیلنگ ڈی بگ سسٹم'
              : 'Self-Healing Debug & Auto-Fix Engine'}
          </h2>
          <p className="text-sm text-slate-600 max-w-2xl" dir="auto">
            {language === 'ur'
              ? 'ایجنٹ رن ٹائم ایررز، API مسائل اور میچ اسٹیٹ کی خرابیوں کو خود پکڑ کر خودکار طریقے سے درست کرتا ہے۔'
              : 'Continuously monitors runtime exceptions, API failures, and live cricket state invariants—diagnosing and repairing errors automatically.'}
          </p>
        </div>

        {/* Summary Metrics & Auto-Fix Shield Toggle */}
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-center">
            <div className="text-[11px] font-medium text-slate-500">
              {language === 'ur' ? 'صحت اسکور' : 'Integrity'}
            </div>
            <div className="font-mono text-base font-bold text-emerald-700 tabular-nums">
              {healthScore}%
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-center">
            <div className="text-[11px] font-medium text-slate-500">
              {language === 'ur' ? 'فکس شدہ ایررز' : 'Auto-Fixed'}
            </div>
            <div className="font-mono text-base font-bold text-slate-900 tabular-nums">
              {totalFixed}
            </div>
          </div>
          <button
            type="button"
            onClick={() => onToggleAutoFix(!autoFixEnabled)}
            aria-pressed={autoFixEnabled}
            className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              autoFixEnabled
                ? 'border-emerald-700 bg-emerald-700 text-white hover:bg-emerald-800'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            <span>
              {autoFixEnabled
                ? language === 'ur'
                  ? 'آٹو فکس فعال ہے'
                  : 'Auto-Fix ON'
                : language === 'ur'
                  ? 'آٹو فکس بند ہے'
                  : 'Auto-Fix OFF'}
            </span>
          </button>
        </div>
      </div>

      {/* Interactive Troubleshooter + Scan & Simulate Controls */}
      <div className="mt-5 flex flex-col gap-3 lg:flex-row lg:items-center">
        <form onSubmit={handleSubmitError} className="flex flex-1 flex-col gap-2 sm:flex-row">
          <label htmlFor="debug-error-input" className="sr-only">
            Error message or stack trace to auto-fix
          </label>
          <div className="relative flex-1">
            <Bug
              className={`pointer-events-none absolute top-3 h-4 w-4 text-slate-400 ${
                language === 'ur' ? 'right-3' : 'left-3'
              }`}
              aria-hidden="true"
            />
            <input
              id="debug-error-input"
              type="text"
              value={errorInput}
              onChange={(e) => setErrorInput(e.target.value)}
              placeholder={
                language === 'ur'
                  ? 'ایرر لکھیں یا پیسٹ کریں...'
                  : 'Paste error or bug to auto-fix...'
              }
              dir={language === 'ur' ? 'rtl' : 'ltr'}
              className={`w-full min-h-[44px] rounded-lg border border-slate-300 bg-slate-50 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:bg-white focus:outline-none ${
                language === 'ur' ? 'pr-9 pl-3' : 'pl-9 pr-3'
              }`}
            />
          </div>
          <button
            type="submit"
            disabled={busyAction !== null || !errorInput.trim()}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <span>
              {busyAction === 'autofix'
                ? language === 'ur'
                  ? 'فکس ہو رہا ہے...'
                  : 'Fixing...'
                : language === 'ur'
                  ? 'تشخیص اور فکس'
                  : 'Diagnose & Fix'}
            </span>
          </button>
        </form>

        <div className="flex flex-wrap gap-2 shrink-0">
          <button
            type="button"
            onClick={handleScan}
            disabled={busyAction !== null}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
          >
            <ScanSearch className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {busyAction === 'scan'
                ? language === 'ur'
                  ? 'اسکین جاری...'
                  : 'Scanning...'
                : language === 'ur'
                  ? 'اسکین اور فکس'
                  : 'Scan & Auto-Fix'}
            </span>
          </button>
          <button
            type="button"
            onClick={handleSimulate}
            disabled={busyAction !== null}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-900 transition-colors hover:bg-emerald-100 disabled:opacity-50 whitespace-nowrap"
          >
            <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {busyAction === 'simulate'
                ? language === 'ur'
                  ? 'ٹیسٹ جاری...'
                  : 'Testing...'
                : language === 'ur'
                  ? 'ٹیسٹ ایرر فکس کریں'
                  : 'Simulate & Auto-Fix'}
            </span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-900"
          dir="auto"
        >
          {feedback}
        </div>
      )}

      {/* Auto-Fixed Incident History */}
      <div className="mt-5 border-t border-slate-200 pt-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            {language === 'ur'
              ? 'خودکار طریقے سے حل شدہ مسائل'
              : 'Auto-Resolved Incidents'}
          </h3>
          {incidents.length > 0 && (
            <button
              type="button"
              onClick={onClearIncidents}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900"
            >
              <Trash2 className="h-3 w-3" aria-hidden="true" />
              <span>{language === 'ur' ? 'صاف کریں' : 'Clear'}</span>
            </button>
          )}
        </div>

        {incidents.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500" dir="auto">
            {language === 'ur'
              ? 'سسٹم بالکل صحت مند ہے — ابھی تک کوئی خرابی سامنے نہیں آئی۔ جانچ کے لیے "Simulate & Auto-Fix" دبائیں۔'
              : 'System healthy — zero unresolved exceptions. Click "Simulate & Auto-Fix" or paste an error to test autonomous recovery.'}
          </p>
        ) : (
          <div className="mt-3 divide-y divide-slate-100">
            {incidents.slice(0, 4).map((inc) => (
              <div key={inc.id} className="py-3 first:pt-0 last:pb-0 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <CheckCircle2
                      className="h-4 w-4 shrink-0 text-emerald-700"
                      aria-hidden="true"
                    />
                    <span className="font-mono text-xs font-semibold text-slate-900 truncate">
                      {inc.errorMessage}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] font-medium text-emerald-800 shrink-0">
                    {language === 'ur' ? 'خودکار فکس' : 'Auto-Fixed'} ·{' '}
                    {new Date(inc.timestamp).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed" dir="auto">
                  {language === 'ur' ? inc.diagnosisUr : inc.diagnosisEn}
                </p>
                <p
                  className="text-xs font-medium text-emerald-800 leading-relaxed"
                  dir="auto"
                >
                  {language === 'ur' ? inc.fixAppliedUr : inc.fixAppliedEn}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};

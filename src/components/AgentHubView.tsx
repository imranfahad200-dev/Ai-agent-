import React, { useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Power,
  Send,
  Terminal,
  Wrench,
} from 'lucide-react';
import type {
  AgentState,
  LanguageMode,
  MatchState,
} from '../types/cricket';
import { calcCurrentRunRate, formatOvers } from '../utils/cricketEngine';
import { UI_COPY } from '../utils/i18n';
import { SelfHealingDebugPanel } from './SelfHealingDebugPanel';
import { SkillsStudioPanel } from './SkillsStudioPanel';
import { UpgradeWidgets } from './UpgradeWidgets';

interface AgentHubViewProps {
  agentState: AgentState;
  activeMatch: MatchState | undefined;
  language: LanguageMode;
  onExecuteCommand: (command: string) => Promise<void>;
  onInstallOrToggleUpgrade: (
    action: 'install' | 'toggle',
    upgradeId: string
  ) => Promise<void>;
  onSynthesizeUpgrade: (instruction: string) => Promise<void>;
  onRollbackUpgrade: (upgradeId: string) => Promise<void>;
  onScanAndFixDebug: () => Promise<void>;
  onAutoFixDebugError: (payload: {
    errorMessage?: string;
    simulate?: boolean;
  }) => Promise<void>;
  onToggleAutoFixDebug: (enabled: boolean) => Promise<void>;
  onClearDebugIncidents: () => Promise<void>;
  onDevelopSkill: (goal?: string) => Promise<void>;
  onToggleSkill: (skillId: string) => Promise<void>;
  onRunSkill: (skillId: string) => Promise<void>;
  onNavigateTab: (tab: 'scorer' | 'broadcast' | 'players' | 'benchmarks') => void;
}

export const AgentHubView: React.FC<AgentHubViewProps> = ({
  agentState,
  activeMatch,
  language,
  onExecuteCommand,
  onInstallOrToggleUpgrade,
  onSynthesizeUpgrade,
  onRollbackUpgrade,
  onScanAndFixDebug,
  onAutoFixDebugError,
  onToggleAutoFixDebug,
  onClearDebugIncidents,
  onDevelopSkill,
  onToggleSkill,
  onRunSkill,
  onNavigateTab,
}) => {
  const copy = UI_COPY[language];
  const [commandInput, setCommandInput] = useState('');
  const [isRunningCommand, setIsRunningCommand] = useState(false);
  const [commandError, setCommandError] = useState<string | null>(null);

  const [upgradePrompt, setUpgradePrompt] = useState('');
  const [isUpgrading, setIsUpgrading] = useState(false);
  const [upgradeError, setUpgradeError] = useState<string | null>(null);

  const activeInn =
    activeMatch?.innings[activeMatch.currentInningsIndex];

  const quickCommands =
    language === 'ur'
      ? [
          'اسکور میں 4 رنز کا اضافہ کرو اور بابر اعظم کے اسٹیٹس اپ ڈیٹ کرو',
          'لائیو براڈکاسٹ ٹکر کو اردو اور انگلش میں اپ ڈیٹ کرو',
          'CricClubs ایپ کا جائزہ لو اور بتاؤ اس میں کیا کمی ہے',
          'خود کو اپ گریڈ کرو: بیک اینڈ API اور فرنٹ اینڈ UI کے ساتھ نیا پاور پلے پریشر میٹر بناؤ',
        ]
      : [
          'Score a 6 and update live broadcast ticker with milestone alert',
          'Review Stumps cricket app and compare with our broadcast tools',
          'Create a T20 match between Islamabad Titans and Peshawar Hawks',
          'Upgrade yourself: add a backend API and frontend UI for Powerplay NRR Delta Lab',
        ];

  const handleSubmitCommand = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commandInput.trim() || isRunningCommand) return;
    setIsRunningCommand(true);
    setCommandError(null);
    try {
      await onExecuteCommand(commandInput.trim());
      setCommandInput('');
    } catch (err) {
      setCommandError(
        err instanceof Error ? err.message : 'Command execution failed'
      );
    } finally {
      setIsRunningCommand(false);
    }
  };

  const handleSynthesizeUpgrade = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isUpgrading) return;
    setIsUpgrading(true);
    setUpgradeError(null);
    try {
      await onSynthesizeUpgrade(
        upgradePrompt.trim() ||
          'Analyze competitor cricket app gaps and synthesize the highest-value live scoring or broadcasting upgrade'
      );
      setUpgradePrompt('');
    } catch (err) {
      setUpgradeError(
        err instanceof Error ? err.message : 'Self-upgrade failed'
      );
    } finally {
      setIsUpgrading(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Live Match Snapshot + Agent Command Console */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Left 7 cols: Command Console */}
        <section
          aria-label="Agent Command Console"
          className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-5 sm:p-6"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h1
                className="font-display text-2xl font-bold tracking-tight text-slate-950"
                style={{ textWrap: 'balance' }}
              >
                {language === 'ur'
                  ? 'کمانڈ کنسول — کرکٹ AI ایجنٹ'
                  : 'Command Console — Cricket AI Agent'}
              </h1>
              <p className="mt-1 text-sm text-slate-600">
                {language === 'ur'
                  ? 'اردو یا انگریزی میں ہدایت دیں۔ ایجنٹ اسکورنگ، براڈکاسٹنگ، کھلاڑیوں کے اسٹیٹس اور خودکار اپ گریڈ خود انجام دیتا ہے۔'
                  : 'Issue instructions in Urdu or English. The agent executes scoring updates, broadcast changes, app audits, and self-upgrades directly.'}
              </p>
            </div>
            <div className="font-mono text-xs text-slate-500 tabular-nums">
              v{agentState.version} · {agentState.capabilities.length} modules
            </div>
          </div>

          <form onSubmit={handleSubmitCommand} className="mt-5 space-y-3">
            <label htmlFor="agent-command-input" className="sr-only">
              Agent Command
            </label>
            <div className="flex flex-col gap-2.5 sm:flex-row">
              <div className="relative flex-1">
                <Terminal
                  className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  id="agent-command-input"
                  type="text"
                  value={commandInput}
                  onChange={(e) => setCommandInput(e.target.value)}
                  placeholder={copy.commandPlaceholder}
                  dir="auto"
                  className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-slate-50 pl-9 pr-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:bg-white focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={isRunningCommand || !commandInput.trim()}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-emerald-700 px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                <span>{isRunningCommand ? 'Running...' : copy.runCommand}</span>
              </button>
            </div>
          </form>

          {commandError && (
            <div
              role="alert"
              className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800"
            >
              {commandError}
            </div>
          )}

          {/* Quick Command Prompts */}
          <div className="mt-4">
            <div className="text-xs font-medium text-slate-500">
              {language === 'ur' ? 'فوری کمانڈز:' : 'Quick Commands:'}
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              {quickCommands.map((qc) => (
                <button
                  key={qc}
                  type="button"
                  onClick={() => setCommandInput(qc)}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-left text-xs text-slate-700 transition-colors hover:border-emerald-600 hover:bg-emerald-50/40"
                  dir="auto"
                >
                  {qc}
                </button>
              ))}
            </div>
          </div>

          {/* Recent Agent Execution Logs */}
          <div className="mt-6 border-t border-slate-200 pt-4">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              {language === 'ur'
                ? 'حالیہ کمانڈ ریکارڈ'
                : 'Recent Executed Commands'}
            </h2>
            <div className="mt-3 divide-y divide-slate-100">
              {agentState.commandLogs.slice(0, 4).map((log) => (
                <div key={log.id} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex items-start justify-between gap-3">
                    <p
                      className="text-xs font-semibold text-slate-900"
                      dir="auto"
                    >
                      {log.command}
                    </p>
                    <span className="font-mono text-[11px] text-slate-400 tabular-nums shrink-0">
                      {new Date(log.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <p
                    className={`mt-1.5 text-sm leading-relaxed ${
                      log.status === 'error' ? 'text-red-700' : 'text-slate-700'
                    }`}
                    dir="auto"
                  >
                    {log.reply}
                  </p>
                  {log.executedActions.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-emerald-800">
                      {log.executedActions.map((act, idx) => (
                        <span key={idx} className="inline-flex items-center gap-1">
                          <Check className="h-3 w-3" aria-hidden="true" />
                          <span>{act}</span>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Right 5 cols: Active Match Summary & Quick Launch */}
        <aside className="lg:col-span-5 space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
              <span>{activeMatch?.format ?? 'T20'} · {activeMatch?.venue}</span>
              <span className="font-semibold text-emerald-700">
                {activeMatch?.status === 'live' ? 'LIVE' : activeMatch?.status?.toUpperCase()}
              </span>
            </div>

            <h2 className="mt-2 font-display text-lg font-bold text-slate-950">
              {activeMatch?.title ?? 'No Active Match'}
            </h2>

            {activeInn && (
              <div className="mt-4 border-t border-slate-100 pt-4">
                <div className="flex items-baseline justify-between">
                  <div>
                    <div className="text-xs font-medium text-slate-500">
                      {activeInn.battingTeam}
                    </div>
                    <div className="mt-0.5 font-mono text-3xl font-bold text-slate-950 tabular-nums">
                      {activeInn.runs}/{activeInn.wickets}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono text-sm font-semibold text-slate-800 tabular-nums">
                      {formatOvers(activeInn.legalBalls)} / {activeMatch?.oversLimit} ov
                    </div>
                    <div className="mt-0.5 font-mono text-xs text-slate-500 tabular-nums">
                      CRR {calcCurrentRunRate(activeInn.runs, activeInn.legalBalls)}
                    </div>
                  </div>
                </div>

                {activeInn.ballHistory.length > 0 && (
                  <div className="mt-4 flex items-center gap-1.5 overflow-x-auto pb-1">
                    <span className="text-xs text-slate-500 mr-1 shrink-0">
                      Recent:
                    </span>
                    {activeInn.ballHistory.slice(-6).map((b) => (
                      <span
                        key={b.id}
                        className={`inline-flex h-7 min-w-[28px] items-center justify-center rounded-md px-1.5 font-mono text-xs font-semibold tabular-nums ${
                          b.isWicket
                            ? 'bg-red-100 text-red-800'
                            : b.runsOffBat === 4 || b.runsOffBat === 6
                              ? 'bg-emerald-100 text-emerald-900'
                              : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {b.label}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="mt-5 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => onNavigateTab('scorer')}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800"
              >
                <span>Open Live Scorer</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab('broadcast')}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50"
              >
                <span>Broadcast Studio</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Core Capabilities List */}
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Agent Capabilities · v{agentState.version}
            </h3>
            <ul className="mt-3 space-y-2 text-sm text-slate-700">
              {agentState.capabilities.map((cap, i) => (
                <li key={i} className="flex items-start gap-2">
                  <Check
                    className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700"
                    aria-hidden="true"
                  />
                  <span>{cap}</span>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </div>

      {/* Autonomous Self-Healing Debugging & Auto-Fix System */}
      <SelfHealingDebugPanel
        debugState={agentState.debugState}
        language={language}
        onScanAndFix={onScanAndFixDebug}
        onAutoFixError={onAutoFixDebugError}
        onToggleAutoFix={onToggleAutoFixDebug}
        onClearIncidents={onClearDebugIncidents}
      />

      {/* Agent Skills & Autonomous Self-Development System */}
      <SkillsStudioPanel
        skills={agentState.skills ?? []}
        agentVersion={agentState.version}
        language={language}
        onDevelopSkill={onDevelopSkill}
        onToggleSkill={onToggleSkill}
        onRunSkill={onRunSkill}
      />

      {/* Self-Upgrade Engine */}
      <section
        aria-label={copy.selfUpgradeTitle}
        className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6"
      >
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-emerald-700">
              <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Agent Evolution · Current Version v{agentState.version}</span>
            </div>
            <h2 className="mt-1 font-display text-xl font-bold text-slate-950">
              {copy.selfUpgradeTitle}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {copy.selfUpgradeSubtitle}
            </p>
          </div>

          <form
            onSubmit={handleSynthesizeUpgrade}
            className="flex w-full flex-col gap-2 sm:flex-row md:w-auto md:min-w-[440px]"
          >
            <label htmlFor="self-upgrade-input" className="sr-only">
              Custom Upgrade Instruction
            </label>
            <input
              id="self-upgrade-input"
              type="text"
              value={upgradePrompt}
              onChange={(e) => setUpgradePrompt(e.target.value)}
              placeholder={
                language === 'ur'
                  ? 'نیا فیچر لکھیں (مثلاً: پارٹنرشپ پریشر میٹر)'
                  : 'Describe new capability to add...'
              }
              dir="auto"
              className="flex-1 min-h-[44px] rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              disabled={isUpgrading}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <span>{isUpgrading ? 'Upgrading...' : copy.proposeUpgrade}</span>
            </button>
          </form>
        </div>

        {upgradeError && (
          <div
            role="alert"
            className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800"
          >
            {upgradeError}
          </div>
        )}

        {/* Available & Installed Upgrade Modules */}
        <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
          {agentState.upgrades.map((upg) => (
            <div
              key={upg.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50 p-4"
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-semibold text-slate-600 tabular-nums">
                      v{upg.version}
                    </span>
                    {upg.evolution && (
                      <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-800">
                        Backend + Frontend
                      </span>
                    )}
                  </div>
                  <span
                    className={`font-medium ${
                      upg.installed && upg.enabled
                        ? 'text-emerald-700'
                        : upg.installed
                          ? 'text-amber-700'
                          : 'text-slate-500'
                    }`}
                  >
                    {upg.installed
                      ? upg.enabled
                        ? 'Active'
                        : 'Paused'
                      : 'Available'}
                  </span>
                </div>
                <h3 className="mt-2 font-display text-base font-semibold text-slate-900">
                  {language === 'ur' ? upg.titleUr : upg.title}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  {language === 'ur' ? upg.summaryUr : upg.summary}
                </p>
                {upg.evolution && (
                  <div className="mt-2 font-mono text-[11px] text-emerald-800 truncate">
                    {upg.evolution.endpoint} · {upg.evolution.frontendFile}
                  </div>
                )}
              </div>

              <div className="mt-4 pt-3 border-t border-slate-200/80">
                {!upg.installed ? (
                  <button
                    type="button"
                    onClick={() => onInstallOrToggleUpgrade('install', upg.id)}
                    className="w-full min-h-[40px] rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-800"
                  >
                    Install &amp; Upgrade Agent
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onInstallOrToggleUpgrade('toggle', upg.id)}
                    className={`inline-flex w-full min-h-[40px] items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                      upg.enabled
                        ? 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100'
                        : 'border-emerald-700 bg-emerald-700 text-white hover:bg-emerald-800'
                    }`}
                  >
                    <Power className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{upg.enabled ? 'Disable Module' : 'Enable Module'}</span>
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Live Working Widgets Unlocked by Self-Upgrades */}
      <div className="space-y-3">
        <h3 className="font-display text-lg font-bold text-slate-950">
          {copy.installedModules}
        </h3>
        <UpgradeWidgets
          upgrades={agentState.upgrades}
          match={activeMatch}
          language={language}
          onRollbackUpgrade={onRollbackUpgrade}
        />
      </div>
    </div>
  );
};

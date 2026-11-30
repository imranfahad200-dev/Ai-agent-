import React, { useState } from 'react';
import {
  BookmarkPlus,
  Brain,
  CheckCircle2,
  Crosshair,
  Lock,
  PauseCircle,
  PlayCircle,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type {
  AgentMemoryState,
  FocusStrictness,
  LanguageMode,
  MemoryFact,
} from '../types/cricket';
import { createDefaultMemoryState, getActiveGoal } from '../utils/memoryEngine';

interface AgentMemoryPanelProps {
  memory: AgentMemoryState | undefined;
  language: LanguageMode;
  onUpdateGoal: (payload: {
    action: 'set' | 'park' | 'activate' | 'complete' | 'delete';
    goalId?: string;
    title?: string;
    scopeNotes?: string;
  }) => Promise<void>;
  onUpdateFact: (payload: {
    action: 'add' | 'delete';
    factId?: string;
    content?: string;
    category?: MemoryFact['category'];
  }) => Promise<void>;
  onUpdateMemorySettings: (payload: {
    focusStrictness?: FocusStrictness;
    contextWindowLimit?: number;
    clearHistory?: boolean;
  }) => Promise<void>;
}

export const AgentMemoryPanel: React.FC<AgentMemoryPanelProps> = ({
  memory,
  language,
  onUpdateGoal,
  onUpdateFact,
  onUpdateMemorySettings,
}) => {
  const mem = memory ?? createDefaultMemoryState();
  const activeGoal = getActiveGoal(mem);
  const parkedGoals = mem.goals.filter((g) => g.status === 'parked');
  const completedGoals = mem.goals.filter((g) => g.status === 'completed');

  const [goalTitle, setGoalTitle] = useState('');
  const [goalScope, setGoalScope] = useState('');
  const [factContent, setFactContent] = useState('');
  const [factCategory, setFactCategory] =
    useState<MemoryFact['category']>('rule');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const runAction = async (key: string, fn: () => Promise<void>) => {
    if (busyKey) return;
    setBusyKey(key);
    setErrorMsg(null);
    try {
      await fn();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Memory update failed'
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleLockGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!goalTitle.trim()) return;
    await runAction('lock_goal', async () => {
      await onUpdateGoal({
        action: 'set',
        title: goalTitle.trim(),
        scopeNotes: goalScope.trim() || undefined,
      });
      setGoalTitle('');
      setGoalScope('');
    });
  };

  const handleParkGoal = async () => {
    if (!goalTitle.trim()) return;
    await runAction('park_goal', async () => {
      await onUpdateGoal({
        action: 'park',
        title: goalTitle.trim(),
        scopeNotes: goalScope.trim() || undefined,
      });
      setGoalTitle('');
      setGoalScope('');
    });
  };

  const handleAddFact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!factContent.trim()) return;
    await runAction('add_fact', async () => {
      await onUpdateFact({
        action: 'add',
        content: factContent.trim(),
        category: factCategory,
      });
      setFactContent('');
    });
  };

  const isUr = language === 'ur';

  return (
    <section
      id="agent-memory-focus-panel"
      aria-label={
        isUr
          ? 'ایجنٹ میموری اور فوکس لاک'
          : 'Agent Memory & Goal Focus Lock'
      }
      className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6"
    >
      {/* Header Row */}
      <div className="flex flex-col gap-4 border-b border-slate-100 pb-5 md:flex-row md:items-center md:justify-between">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700">
            <Brain className="h-4 w-4" aria-hidden="true" />
            <span>
              {isUr
                ? 'توسیع شدہ کثیر سطحی میموری اور فوکس انجن'
                : 'Expanded Multi-Tier Memory & Focus Engine'}
            </span>
          </div>
          <h2 className="mt-1 font-display text-xl font-bold text-slate-950">
            {isUr
              ? 'ایجنٹ میموری اور گول فوکس لاک'
              : 'Context Memory & Goal Focus Control'}
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            {isUr
              ? 'ایجنٹ حالیہ گفتگو، مستقل اصول اور بنیادی مقصد علیحدہ محفوظ رکھتا ہے تاکہ کانٹیکسٹ نہ بھولے اور مقاصد گڈ مڈ نہ ہوں۔'
              : 'Keeps multi-turn conversation context, pinned user rules, and separate goals isolated so the agent stays focused and never forgets.'}
          </p>
        </div>

        {/* Strict Focus & Window Controls */}
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={busyKey !== null}
            aria-pressed={mem.focusStrictness === 'strict'}
            onClick={() =>
              runAction('toggle_strict', () =>
                onUpdateMemorySettings({
                  focusStrictness:
                    mem.focusStrictness === 'strict' ? 'balanced' : 'strict',
                })
              )
            }
            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
              mem.focusStrictness === 'strict'
                ? 'border-emerald-700 bg-emerald-50 text-emerald-900'
                : 'border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {mem.focusStrictness === 'strict'
                ? isUr
                  ? 'سخت فوکس: آن (مقاصد الگ رہیں گے)'
                  : 'Strict Focus: ON'
                : isUr
                  ? 'فوکس موڈ: متوازن'
                  : 'Focus Mode: Balanced'}
            </span>
          </button>

          <label className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700">
            <span>{isUr ? 'میموری گنجائش:' : 'Window:'}</span>
            <select
              aria-label={isUr ? 'میموری ونڈو سائز' : 'Context window limit'}
              value={mem.contextWindowLimit}
              disabled={busyKey !== null}
              onChange={(e) =>
                runAction('window_size', () =>
                  onUpdateMemorySettings({
                    contextWindowLimit: Number(e.target.value),
                  })
                )
              }
              className="rounded bg-white px-1.5 py-0.5 font-mono text-xs font-semibold text-slate-900 border border-slate-200 focus:outline-none"
            >
              <option value={10}>10 turns</option>
              <option value={16}>16 turns</option>
              <option value={24}>24 turns</option>
            </select>
          </label>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800"
        >
          {errorMsg}
        </div>
      )}

      {/* 2-Column Workspace: Left = Goal Focus Lock & Isolation | Right = Long-Term Pinned Memory & Context */}
      <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left 6 cols: Primary Focus Lock + Parked Goals */}
        <div className="lg:col-span-6 space-y-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-700">
                <Crosshair className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                <span>
                  {isUr ? 'موجودہ لاک شدہ مقصد' : 'Primary Locked Focus Goal'}
                </span>
              </div>
              <span className="font-mono text-[11px] text-slate-500">
                {activeGoal
                  ? isUr
                    ? 'فوکس لاک فعال'
                    : 'LOCKED'
                  : isUr
                    ? 'کوئی لاک نہیں'
                    : 'GENERAL'}
              </span>
            </div>

            {activeGoal ? (
              <div className="mt-3 rounded-lg border border-emerald-300 bg-white p-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-sm font-bold text-slate-950">
                      <Lock className="h-3.5 w-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                      <span dir="auto">{activeGoal.title}</span>
                    </div>
                    {activeGoal.scopeNotes && (
                      <p className="mt-1 text-xs text-slate-600" dir="auto">
                        {activeGoal.scopeNotes}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() =>
                        runAction(`park_active_${activeGoal.id}`, () =>
                          onUpdateGoal({
                            action: 'park',
                            goalId: activeGoal.id,
                          })
                        )
                      }
                      aria-label={`Park goal ${activeGoal.title}`}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      <PauseCircle className="h-3 w-3" aria-hidden="true" />
                      <span>{isUr ? 'پارک کریں' : 'Park'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() =>
                        runAction(`complete_${activeGoal.id}`, () =>
                          onUpdateGoal({
                            action: 'complete',
                            goalId: activeGoal.id,
                          })
                        )
                      }
                      aria-label={`Complete goal ${activeGoal.title}`}
                      className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-800"
                    >
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      <span>{isUr ? 'مکمل' : 'Complete'}</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <p className="mt-2.5 text-xs leading-relaxed text-slate-500">
                {isUr
                  ? 'ابھی کوئی مخصوص مقصد لاک نہیں ہے۔ نیچے کوئی مقصد لاک کریں تاکہ ایجنٹ صرف اسی پر فوکس رکھے۔'
                  : 'No primary goal is locked right now. Lock a goal below so the agent keeps every action focused on one objective.'}
              </p>
            )}

            {/* Add / Lock or Park Goal Form */}
            <form onSubmit={handleLockGoal} className="mt-4 space-y-2.5">
              <div>
                <label
                  htmlFor="memory-goal-title"
                  className="block text-xs font-medium text-slate-700"
                >
                  {isUr
                    ? 'نیا مقصد لاک کریں یا علیحدہ محفوظ کریں'
                    : 'Set Primary Focus Goal or Park Separate Objective'}
                </label>
                <input
                  id="memory-goal-title"
                  type="text"
                  value={goalTitle}
                  onChange={(e) => setGoalTitle(e.target.value)}
                  placeholder={
                    isUr
                      ? 'مثلاً: صرف ٹی وی براڈکاسٹ اوورلے بہتر بنانا'
                      : 'e.g. Polish TV broadcast overlay without changing scoring'
                  }
                  dir="auto"
                  className="mt-1 w-full min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                />
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  id="memory-goal-scope"
                  type="text"
                  value={goalScope}
                  onChange={(e) => setGoalScope(e.target.value)}
                  aria-label={isUr ? 'مقصد کی حدود' : 'Goal scope notes'}
                  placeholder={
                    isUr
                      ? 'حدود / نوٹس (اختیاری)'
                      : 'Scope boundary notes (optional)'
                  }
                  dir="auto"
                  className="flex-1 min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs text-slate-900 focus:border-emerald-700 focus:outline-none"
                />
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="submit"
                    disabled={busyKey !== null || !goalTitle.trim()}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{isUr ? 'فوکس لاک کریں' : 'Lock Goal'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleParkGoal}
                    disabled={busyKey !== null || !goalTitle.trim()}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                  >
                    <PauseCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{isUr ? 'الگ پارک کریں' : 'Park'}</span>
                  </button>
                </div>
              </div>
            </form>
          </div>

          {/* Parked / Queued Separate Goals */}
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between gap-2 text-xs font-semibold uppercase tracking-wide text-slate-600">
              <span>
                {isUr
                  ? `علیحدہ محفوظ مقاصد (${parkedGoals.length})`
                  : `Parked Goals — Kept Separate (${parkedGoals.length})`}
              </span>
              {completedGoals.length > 0 && (
                <span className="font-mono text-[11px] font-normal text-slate-400">
                  {completedGoals.length} completed
                </span>
              )}
            </div>
            {parkedGoals.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">
                {isUr
                  ? 'کوئی اضافی مقصد پارک نہیں ہے۔ جب آپ نیا مقصد لاک کرتے ہیں تو پرانا مقصد گڈ مڈ ہونے کے بجائے یہاں محفوظ ہو جاتا ہے۔'
                  : 'No parked goals. When you switch focus, previous goals stay parked separately here instead of mixing.'}
              </p>
            ) : (
              <ul className="mt-2.5 space-y-2">
                {parkedGoals.map((g) => (
                  <li
                    key={g.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 truncate" dir="auto">
                        {g.title}
                      </div>
                      {g.scopeNotes && (
                        <div className="text-[11px] text-slate-500 truncate" dir="auto">
                          {g.scopeNotes}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={busyKey !== null}
                        onClick={() =>
                          runAction(`activate_${g.id}`, () =>
                            onUpdateGoal({ action: 'activate', goalId: g.id })
                          )
                        }
                        aria-label={`Switch focus to ${g.title}`}
                        className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                      >
                        <PlayCircle className="h-3 w-3" aria-hidden="true" />
                        <span>{isUr ? 'فوکس کریں' : 'Focus'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyKey !== null}
                        onClick={() =>
                          runAction(`delete_goal_${g.id}`, () =>
                            onUpdateGoal({ action: 'delete', goalId: g.id })
                          )
                        }
                        aria-label={`Delete goal ${g.title}`}
                        className="rounded border border-slate-200 bg-white p-1 text-slate-500 hover:text-red-600"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* Right 6 cols: Pinned Facts + Episodic Window & Rolling Summary */}
        <div className="lg:col-span-6 space-y-4">
          {/* Pinned Long-Term Facts */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-700">
                <BookmarkPlus className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                <span>
                  {isUr
                    ? `مستقل یادداشت اور اصول (${mem.pinnedFacts.length})`
                    : `Long-Term Pinned Facts & Rules (${mem.pinnedFacts.length})`}
                </span>
              </div>
            </div>

            <form onSubmit={handleAddFact} className="mt-3 flex flex-col gap-2 sm:flex-row">
              <label htmlFor="memory-fact-input" className="sr-only">
                {isUr ? 'یادداشت شامل کریں' : 'Add memory fact or rule'}
              </label>
              <input
                id="memory-fact-input"
                type="text"
                value={factContent}
                onChange={(e) => setFactContent(e.target.value)}
                placeholder={
                  isUr
                    ? 'کوئی مستقل اصول یا بات یاد کروائیں (مثلاً: ہمیشہ اردو میں مختصر جواب دو)'
                    : 'Pin a rule or fact (e.g. Always include PSL ticker tip in Urdu)'
                }
                dir="auto"
                className="flex-1 min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-emerald-700 focus:outline-none"
              />
              <div className="flex items-center gap-2 shrink-0">
                <select
                  aria-label={isUr ? 'یادداشت کی قسم' : 'Fact category'}
                  value={factCategory}
                  onChange={(e) =>
                    setFactCategory(e.target.value as MemoryFact['category'])
                  }
                  className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-800 focus:outline-none"
                >
                  <option value="rule">{isUr ? 'اصول' : 'Rule'}</option>
                  <option value="preference">{isUr ? 'ترجیح' : 'Preference'}</option>
                  <option value="decision">{isUr ? 'فیصلہ' : 'Decision'}</option>
                  <option value="context">{isUr ? 'کانٹیکسٹ' : 'Context'}</option>
                </select>
                <button
                  type="submit"
                  disabled={busyKey !== null || !factContent.trim()}
                  className="min-h-[38px] rounded-lg bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                >
                  {isUr ? 'محفوظ کریں' : 'Pin Fact'}
                </button>
              </div>
            </form>

            <ul className="mt-3 max-h-44 space-y-1.5 overflow-y-auto pr-1">
              {mem.pinnedFacts.map((fact) => (
                <li
                  key={fact.id}
                  className="flex items-start justify-between gap-2 rounded-lg border border-slate-200/80 bg-white px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <span className="mr-1.5 inline-block rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-slate-600">
                      {fact.category}
                    </span>
                    <span className="text-slate-800" dir="auto">
                      {fact.content}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={busyKey !== null}
                    onClick={() =>
                      runAction(`del_fact_${fact.id}`, () =>
                        onUpdateFact({ action: 'delete', factId: fact.id })
                      )
                    }
                    aria-label={`Remove memory fact ${fact.content}`}
                    className="shrink-0 rounded p-1 text-slate-400 hover:text-red-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* Episodic Memory Buffer & Rolling Summary */}
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                {isUr
                  ? `حالیہ کانٹیکسٹ ونڈو (${mem.episodicTurns.length} / ${mem.contextWindowLimit} ٹرنز)`
                  : `Active Context Memory (${mem.episodicTurns.length} / ${mem.contextWindowLimit} turns)`}
              </div>
              {mem.episodicTurns.length > 0 && (
                <button
                  type="button"
                  disabled={busyKey !== null}
                  onClick={() =>
                    runAction('clear_history', () =>
                      onUpdateMemorySettings({ clearHistory: true })
                    )
                  }
                  className="text-[11px] font-semibold text-slate-500 hover:text-red-700"
                >
                  {isUr ? 'گفتگو بفر صاف کریں' : 'Clear Turn Buffer'}
                </button>
              )}
            </div>

            {mem.rollingSummary ? (
              <div className="mt-2.5 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-700">
                <div className="font-semibold text-slate-900">
                  {isUr ? 'خلاصہ شدہ پچھلی میموری:' : 'Compacted Long-Term Summary:'}
                </div>
                <p className="mt-1 whitespace-pre-line font-mono text-[11px] leading-relaxed text-slate-600">
                  {mem.rollingSummary.slice(-360)}
                </p>
              </div>
            ) : (
              <p className="mt-2 text-xs text-slate-500">
                {isUr
                  ? 'ہر نئی کمانڈ خودکار طور پر یہاں محفوظ ہوتی ہے اور ونڈو بھرنے پر پرانی باتوں کا خلاصہ بن جاتا ہے۔'
                  : 'Every command and reply is remembered here automatically; older turns compact into a rolling summary once the window fills.'}
              </p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};

import React, { useEffect, useMemo, useState } from 'react';
import {
  Calculator,
  Database,
  FolderGit2,
  Globe,
  Layers,
  LayoutGrid,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Wrench,
} from 'lucide-react';
import type {
  ClonedSubApp,
  ConnectedRepo,
  LanguageMode,
  LinkedApp,
  SubAppActionSpec,
  SubAppScreenLayout,
  SubAppSourceKind,
} from '../types/cricket';
import { sanitizeDisplayHref } from '../utils/appConnectorHelpers';
import type { SubAppMutationInput } from '../utils/subAppEngine';

interface SubAppRunnerSectionProps {
  clonedSubApps: ClonedSubApp[];
  linkedApps: LinkedApp[];
  connectedRepos: ConnectedRepo[];
  language: LanguageMode;
  selectedSubAppId: string | null;
  onSelectSubApp: (subAppId: string | null) => void;
  onCloneSubApp: (payload: {
    sourceKind: SubAppSourceKind;
    sourceId?: string;
    customName?: string;
    customPrompt?: string;
  }) => Promise<ClonedSubApp | undefined>;
  onRunSubAppAction: (payload: {
    subAppId: string;
    mutation?: SubAppMutationInput;
    actionKind?: string;
  }) => Promise<{ messageEn?: string; messageUr?: string }>;
  onDeleteSubApp: (subAppId: string) => Promise<void>;
}

const ACCENT_BORDER_MAP: Record<ClonedSubApp['accentColor'], string> = {
  emerald: 'border-l-emerald-700',
  slate: 'border-l-slate-800',
  amber: 'border-l-amber-600',
  indigo: 'border-l-indigo-700',
};

export const SubAppRunnerSection: React.FC<SubAppRunnerSectionProps> = ({
  clonedSubApps,
  linkedApps,
  connectedRepos,
  language,
  selectedSubAppId,
  onSelectSubApp,
  onCloneSubApp,
  onRunSubAppAction,
  onDeleteSubApp,
}) => {
  const isUr = language === 'ur';

  const [sourceKind, setSourceKind] = useState<SubAppSourceKind>('linked_app');
  const [selectedSourceId, setSelectedSourceId] = useState<string>('');
  const [customName, setCustomName] = useState('');
  const [customPrompt, setCustomPrompt] = useState('');
  const [cloning, setCloning] = useState(false);
  const [cloneError, setCloneError] = useState<string | null>(null);

  const activeSubApp =
    clonedSubApps.find((s) => s.id === selectedSubAppId) ?? clonedSubApps[0];

  const [activeScreen, setActiveScreen] =
    useState<SubAppScreenLayout>('overview');
  const [recordFilter, setRecordFilter] = useState('');
  const [newRowDraft, setNewRowDraft] = useState<
    Record<string, string | number | boolean>
  >({});
  const [formulaInputs, setFormulaInputs] = useState<
    Record<string, Record<string, number>>
  >({});
  const [runningBusy, setRunningBusy] = useState<string | null>(null);
  const [runnerError, setRunnerError] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (sourceKind === 'linked_app') {
      if (
        linkedApps.length > 0 &&
        !linkedApps.some((a) => a.id === selectedSourceId)
      ) {
        setSelectedSourceId(linkedApps[0].id);
      }
    } else if (sourceKind === 'connected_repo') {
      if (
        connectedRepos.length > 0 &&
        !connectedRepos.some((r) => r.id === selectedSourceId)
      ) {
        setSelectedSourceId(connectedRepos[0].id);
      }
    }
  }, [sourceKind, linkedApps, connectedRepos, selectedSourceId]);

  const primaryCollection = activeSubApp?.collections[0];

  useEffect(() => {
    if (!primaryCollection) {
      setNewRowDraft({});
      return;
    }
    const defaults: Record<string, string | number | boolean> = {};
    for (const f of primaryCollection.fields) {
      defaults[f.key] = f.defaultValue ?? (f.type === 'number' ? 0 : f.type === 'boolean' ? false : '');
    }
    setNewRowDraft(defaults);
    setRecordFilter('');
  }, [activeSubApp?.id, primaryCollection?.key]);

  useEffect(() => {
    if (!activeSubApp) return;
    const init: Record<string, Record<string, number>> = {};
    for (const act of activeSubApp.actions) {
      if (act.kind === 'compute_formula' && act.inputFields?.length) {
        const vals: Record<string, number> = {};
        for (const f of act.inputFields) {
          vals[f.key] = Number(f.defaultValue) || 0;
        }
        init[act.id] = vals;
      }
    }
    setFormulaInputs(init);
    setActionFeedback(null);
    setRunnerError(null);
  }, [activeSubApp?.id]);

  const filteredRows = useMemo(() => {
    if (!primaryCollection) return [];
    const q = recordFilter.trim().toLowerCase();
    if (!q) return primaryCollection.rows;
    return primaryCollection.rows.filter((row) =>
      Object.values(row.values).some((val) =>
        String(val).toLowerCase().includes(q)
      )
    );
  }, [primaryCollection, recordFilter]);

  const handleCloneSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cloning) return;
    setCloneError(null);

    if (sourceKind === 'linked_app' && linkedApps.length === 0) {
      setCloneError(
        isUr
          ? 'کلون کرنے کے لیے پہلے نیچے کوئی ایپ لنک کریں، یا کسٹم ایپ پرامپٹ منتخب کریں۔'
          : 'Link an external app below first, or switch to Custom App Prompt.'
      );
      return;
    }
    if (sourceKind === 'connected_repo' && connectedRepos.length === 0) {
      setCloneError(
        isUr
          ? 'کلون کرنے کے لیے پہلے کوئی ریپوزٹری کنیکٹ کریں، یا کسٹم ایپ پرامپٹ منتخب کریں۔'
          : 'Connect a code repository first, or switch to Custom App Prompt.'
      );
      return;
    }
    if (sourceKind === 'custom_prompt' && !customPrompt.trim() && !customName.trim()) {
      setCloneError(
        isUr
          ? 'براہِ کرم نئی منی ایپ کا نام یا تفصیل لکھیں۔'
          : 'Please enter a sub-app prompt or name.'
      );
      return;
    }

    setCloning(true);
    try {
      const created = await onCloneSubApp({
        sourceKind,
        sourceId:
          sourceKind === 'custom_prompt' ? undefined : selectedSourceId || undefined,
        customName: customName.trim() || undefined,
        customPrompt:
          sourceKind === 'custom_prompt' ? customPrompt.trim() : undefined,
      });
      if (created?.id) {
        onSelectSubApp(created.id);
        setActiveScreen('overview');
      }
      setCustomName('');
      setCustomPrompt('');
    } catch (err) {
      setCloneError(
        err instanceof Error ? err.message : 'Failed to clone sub-app'
      );
    } finally {
      setCloning(false);
    }
  };

  const runMutation = async (
    busyKey: string,
    mutation?: SubAppMutationInput,
    actionKind?: string
  ) => {
    if (!activeSubApp || runningBusy) return;
    setRunningBusy(busyKey);
    setRunnerError(null);
    try {
      const res = await onRunSubAppAction({
        subAppId: activeSubApp.id,
        mutation,
        actionKind,
      });
      const msg = isUr ? res.messageUr : res.messageEn;
      if (msg) setActionFeedback(msg);
    } catch (err) {
      setRunnerError(
        err instanceof Error ? err.message : 'Sub-app action failed'
      );
    } finally {
      setRunningBusy(null);
    }
  };

  const handleAddRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSubApp || !primaryCollection) return;
    const firstTextField = primaryCollection.fields.find((f) => f.type === 'text');
    if (
      firstTextField &&
      !String(newRowDraft[firstTextField.key] ?? '').trim()
    ) {
      setRunnerError(
        isUr
          ? `براہِ کرم "${firstTextField.labelUr}" درج کریں۔`
          : `Please enter "${firstTextField.labelEn}".`
      );
      return;
    }
    await runMutation('add_record', {
      type: 'add_record',
      collectionKey: primaryCollection.key,
      values: newRowDraft,
    });
    const resetValues: Record<string, string | number | boolean> = {};
    for (const f of primaryCollection.fields) {
      resetValues[f.key] =
        f.type === 'text' ? '' : f.defaultValue ?? (f.type === 'number' ? 0 : false);
    }
    setNewRowDraft(resetValues);
  };

  const handleRunToolAction = async (act: SubAppActionSpec) => {
    if (act.kind === 'sync_source_api') {
      await runMutation(act.id, { type: 'run_action', actionId: act.id }, 'sync_source_api');
      return;
    }
    await runMutation(act.id, {
      type: 'run_action',
      actionId: act.id,
      inputs: formulaInputs[act.id] ?? {},
    });
  };

  return (
    <section
      id="subapp-runner-section"
      aria-label={
        isUr
          ? 'ایپ کلونر اور ڈائنامک سب ایپ رنر'
          : 'App Cloner & Dynamic Sub-App Runner'
      }
      className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-6"
    >
      {/* Header */}
      <div className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700">
            <Layers className="h-4 w-4" aria-hidden="true" />
            <span>
              {isUr
                ? `ایپ کلونر اور سب ایپ رنر · ${clonedSubApps.length} فعال ایپس`
                : `App Cloner & Dynamic Sub-App Runner · ${clonedSubApps.length} Active`}
            </span>
          </div>
          <h2 className="mt-1 font-display text-2xl font-bold text-slate-950">
            {isUr
              ? 'لنکڈ ایپ یا ریپوزٹری کو کلون کر کے ایپ کے اندر چلائیں'
              : 'Clone & Run Linked Apps or Repositories Inside CricAgent'}
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            {isUr
              ? 'کسی بھی لنکڈ ایپ، کوڈ ریپوزٹری یا نئی ہدایت کا مکمل سٹرکچر کلون کریں اور اس کی الگ اسکرینز، لائیو ڈیٹا ریکارڈز اور ٹولز یہیں چلائیں۔'
              : 'Synthesize any linked app, connected repository, or custom specification into a multi-screen runnable sub-app with live records, formula tools, and API sync.'}
          </p>
        </div>
      </div>

      {/* Source Kind Mode Switcher + Clone Form */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-4">
        <div
          role="group"
          aria-label="Sub-App Source Type"
          className="inline-flex flex-wrap gap-1.5 rounded-lg border border-slate-200 bg-white p-1"
        >
          {(
            [
              {
                id: 'linked_app',
                labelEn: `From Linked App (${linkedApps.length})`,
                labelUr: `لنکڈ ایپ سے (${linkedApps.length})`,
                icon: Globe,
              },
              {
                id: 'connected_repo',
                labelEn: `From Repository (${connectedRepos.length})`,
                labelUr: `ریپوزٹری سے (${connectedRepos.length})`,
                icon: FolderGit2,
              },
              {
                id: 'custom_prompt',
                labelEn: 'From Custom Prompt',
                labelUr: 'نئے کسٹم پرامپٹ سے',
                icon: Sparkles,
              },
            ] as const
          ).map((mode) => {
            const Icon = mode.icon;
            const active = sourceKind === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setSourceKind(mode.id);
                  setCloneError(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-emerald-700 text-white'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isUr ? mode.labelUr : mode.labelEn}</span>
              </button>
            );
          })}
        </div>

        <form
          onSubmit={handleCloneSubmit}
          className="grid grid-cols-1 gap-3 md:grid-cols-12 items-end"
        >
          {sourceKind === 'linked_app' && (
            <div className="md:col-span-5">
              <label
                htmlFor="cloner-linked-app-select"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                {isUr ? 'لنکڈ ایپ منتخب کریں' : 'Select Linked App'}
              </label>
              <select
                id="cloner-linked-app-select"
                value={selectedSourceId}
                onChange={(e) => setSelectedSourceId(e.target.value)}
                disabled={linkedApps.length === 0}
                className="w-full min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none disabled:opacity-60"
              >
                {linkedApps.length === 0 ? (
                  <option value="">
                    {isUr
                      ? 'پہلے کوئی ایپ لنک کریں...'
                      : 'Link an external app first...'}
                  </option>
                ) : (
                  linkedApps.map((app) => (
                    <option key={app.id} value={app.id}>
                      {app.name} ({app.appFunctions?.length ?? app.detectedFeatures.length} fns)
                    </option>
                  ))
                )}
              </select>
            </div>
          )}

          {sourceKind === 'connected_repo' && (
            <div className="md:col-span-5">
              <label
                htmlFor="cloner-repo-select"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                {isUr ? 'ریپوزٹری منتخب کریں' : 'Select Connected Repository'}
              </label>
              <select
                id="cloner-repo-select"
                value={selectedSourceId}
                onChange={(e) => setSelectedSourceId(e.target.value)}
                disabled={connectedRepos.length === 0}
                className="w-full min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none disabled:opacity-60"
              >
                {connectedRepos.length === 0 ? (
                  <option value="">
                    {isUr
                      ? 'پہلے کوئی ریپوزٹری کنیکٹ کریں...'
                      : 'Connect a repository first...'}
                  </option>
                ) : (
                  connectedRepos.map((repo) => (
                    <option key={repo.id} value={repo.id}>
                      {repo.name} ({repo.functions.length} fns · {repo.filesCount} files)
                    </option>
                  ))
                )}
              </select>
            </div>
          )}

          {sourceKind === 'custom_prompt' && (
            <div className="md:col-span-5">
              <label
                htmlFor="cloner-custom-prompt"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                {isUr ? 'منی ایپ کی تفصیل / فیچرز' : 'Sub-App Specification / Features'}
              </label>
              <input
                id="cloner-custom-prompt"
                type="text"
                value={customPrompt}
                onChange={(e) => setCustomPrompt(e.target.value)}
                placeholder={
                  isUr
                    ? 'مثلاً: ٹورنامنٹ پوائنٹس ٹیبل اور نیٹ رن ریٹ کیلکولیٹر'
                    : 'e.g. Tournament Points Table & NRR Calculator'
                }
                dir="auto"
                className="w-full min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              />
            </div>
          )}

          <div className="md:col-span-4">
            <label
              htmlFor="cloner-custom-name"
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              {isUr ? 'سب ایپ کا نام (اختیاری)' : 'Sub-App Title (Optional)'}
            </label>
            <input
              id="cloner-custom-name"
              type="text"
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              placeholder={
                isUr ? 'مثلاً: AlphaScorer Lite' : 'e.g. AlphaScorer Lite'
              }
              dir="auto"
              className="w-full min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
            />
          </div>

          <div className="md:col-span-3">
            <button
              type="submit"
              disabled={cloning}
              className="inline-flex w-full min-h-[42px] items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {cloning
                  ? isUr
                    ? 'کلون اور تیاری جاری...'
                    : 'Cloning & Launching...'
                  : isUr
                    ? 'کلون کر کے چلائیں'
                    : 'Clone & Run App'}
              </span>
            </button>
          </div>
        </form>

        {cloneError && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-medium text-red-800"
          >
            {cloneError}
          </div>
        )}
      </div>

      {/* Active Sub-App Switcher & Multi-Screen Runtime */}
      {clonedSubApps.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-5 py-8 text-center">
          <p className="text-sm font-medium text-slate-700">
            {isUr
              ? 'ابھی کوئی کلون شدہ سب ایپ نہیں چل رہی۔'
              : 'No cloned sub-apps are running yet.'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {isUr
              ? 'اوپر فارم سے یا کسی بھی لنکڈ ایپ / ریپوزٹری کارڈ پر "Clone & Run" دبا کر اسے براہِ راست ایجنٹ کے اندر چلائیں۔'
              : 'Use the launcher above or click "Clone & Run" on any linked app or repository card to build and execute an interactive sub-app inside CricAgent.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Sub-Apps Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {clonedSubApps.map((sub) => {
                const isSelected = activeSubApp?.id === sub.id;
                const rowCount = sub.collections[0]?.rows.length ?? 0;
                return (
                  <button
                    key={sub.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => onSelectSubApp(sub.id)}
                    className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                      isSelected
                        ? 'border-emerald-700 bg-emerald-50 text-emerald-950'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                    <span dir="auto">{isUr ? sub.nameUr || sub.name : sub.name}</span>
                    <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                      {rowCount}
                    </span>
                  </button>
                );
              })}
            </div>

            {activeSubApp && (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={runningBusy !== null}
                  onClick={() => runMutation('reset', { type: 'reset_state' })}
                  aria-label={`Reset ${activeSubApp.name}`}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isUr ? 'ری سیٹ' : 'Reset'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteSubApp(activeSubApp.id)}
                  aria-label={`Delete ${activeSubApp.name}`}
                  className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isUr ? 'حذف کریں' : 'Delete'}</span>
                </button>
              </div>
            )}
          </div>

          {activeSubApp && (
            <div
              data-testid="active-subapp-runtime"
              className={`rounded-xl border border-slate-200 border-l-4 ${
                ACCENT_BORDER_MAP[activeSubApp.accentColor] || 'border-l-emerald-700'
              } bg-white p-4 sm:p-5 space-y-5`}
            >
              {/* Sub-App Runtime Top Bar & Screen Tabs */}
              <div className="flex flex-col gap-3 border-b border-slate-200 pb-4 md:flex-row md:items-center md:justify-between">
                <div className="min-w-0">
                  <h3
                    className="font-display text-lg font-bold text-slate-950 truncate"
                    dir="auto"
                  >
                    {isUr
                      ? activeSubApp.nameUr || activeSubApp.name
                      : activeSubApp.name}
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-600" dir="auto">
                    {isUr ? activeSubApp.taglineUr : activeSubApp.taglineEn}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-[11px] text-slate-500">
                    <span>
                      {isUr ? 'ماخذ:' : 'Source:'}{' '}
                      {activeSubApp.sourceName || activeSubApp.sourceKind}
                    </span>
                    <span>·</span>
                    <span>Vault: {activeSubApp.isolatedNamespace}</span>
                    <span>·</span>
                    <span className="tabular-nums">
                      {new Date(activeSubApp.lastRunAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                </div>

                {/* Multi-Screen Switcher */}
                <div
                  role="tablist"
                  aria-label="Sub-App Screens"
                  className="inline-flex flex-wrap gap-1.5 rounded-lg border border-slate-200 bg-slate-50 p-1 shrink-0"
                >
                  {(
                    [
                      {
                        id: 'overview',
                        labelEn: 'Overview',
                        labelUr: 'جائزہ',
                        icon: LayoutGrid,
                      },
                      {
                        id: 'records',
                        labelEn: 'Data & Records',
                        labelUr: 'ریکارڈز و ڈیٹا',
                        icon: Database,
                      },
                      {
                        id: 'tools',
                        labelEn: 'Functions & Tools',
                        labelUr: 'فنکشنز اور ٹولز',
                        icon: Wrench,
                      },
                    ] as const
                  ).map((scr) => {
                    const Icon = scr.icon;
                    const active = activeScreen === scr.id;
                    return (
                      <button
                        key={scr.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setActiveScreen(scr.id)}
                        className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-slate-900 text-white'
                            : 'text-slate-700 hover:bg-white'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{isUr ? scr.labelUr : scr.labelEn}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {(runnerError || actionFeedback) && (
                <div
                  role={runnerError ? 'alert' : 'status'}
                  dir="auto"
                  className={`rounded-lg border px-3.5 py-2 text-xs font-medium ${
                    runnerError
                      ? 'border-red-200 bg-red-50 text-red-800'
                      : 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  }`}
                >
                  {runnerError || actionFeedback}
                </div>
              )}

              {/* SCREEN 1: OVERVIEW */}
              {activeScreen === 'overview' && (
                <div className="space-y-5">
                  <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                    {activeSubApp.metrics.map((m) => (
                      <div
                        key={m.key}
                        className="rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-3"
                      >
                        <div className="text-[11px] font-medium text-slate-500">
                          {isUr ? m.labelUr : m.labelEn}
                        </div>
                        <div className="mt-1 font-mono text-2xl font-bold text-slate-950 tabular-nums">
                          {m.value}
                          {m.unit ? (
                            <span className="ml-1 text-xs font-medium text-slate-500">
                              {m.unit}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="rounded-lg border border-slate-200 bg-slate-50/50 px-4 py-3">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      {isUr ? 'ورک فلو خلاصہ' : 'Cloned Workflow Architecture'}
                    </div>
                    <p
                      className="mt-1 text-sm leading-relaxed text-slate-700"
                      dir="auto"
                    >
                      {isUr
                        ? activeSubApp.workingWorkflowSummaryUr
                        : activeSubApp.workingWorkflowSummaryEn}
                    </p>
                  </div>

                  {/* Quick Actions Strip */}
                  {activeSubApp.actions.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2">
                      {activeSubApp.actions.map((act) => (
                        <button
                          key={act.id}
                          type="button"
                          disabled={runningBusy !== null}
                          onClick={() =>
                            act.kind === 'compute_formula'
                              ? setActiveScreen('tools')
                              : void handleRunToolAction(act)
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                        >
                          {act.kind === 'sync_source_api' ? (
                            <RefreshCw
                              className={`h-3.5 w-3.5 ${
                                runningBusy === act.id ? 'animate-spin' : ''
                              }`}
                              aria-hidden="true"
                            />
                          ) : act.kind === 'compute_formula' ? (
                            <Calculator className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          <span>{isUr ? act.labelUr : act.labelEn}</span>
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setActiveScreen('records')}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                      >
                        <Database className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          {isUr ? 'ڈیٹا ریکارڈز کھولیں' : 'Manage Records'}
                        </span>
                      </button>
                    </div>
                  )}

                  {/* Top Preview Rows */}
                  {primaryCollection && (
                    <div className="overflow-x-auto rounded-lg border border-slate-200">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                          <tr>
                            {primaryCollection.fields.map((f) => (
                              <th
                                key={f.key}
                                className={`px-3 py-2.5 ${
                                  f.type === 'number' ? 'text-right' : 'text-left'
                                }`}
                              >
                                {isUr ? f.labelUr : f.labelEn}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {primaryCollection.rows.slice(0, 4).map((row) => (
                            <tr key={row.id} className="hover:bg-slate-50/70">
                              {primaryCollection.fields.map((f) => (
                                <td
                                  key={f.key}
                                  className={`px-3 py-2 text-slate-800 ${
                                    f.type === 'number'
                                      ? 'text-right font-mono tabular-nums'
                                      : ''
                                  }`}
                                >
                                  {f.type === 'boolean'
                                    ? Boolean(row.values[f.key])
                                      ? isUr
                                        ? 'ہاں'
                                        : 'Yes'
                                      : isUr
                                        ? 'نہیں'
                                        : 'No'
                                    : String(row.values[f.key] ?? '—')}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* SCREEN 2: DATA & RECORDS CRUD */}
              {activeScreen === 'records' && primaryCollection && (
                <div className="space-y-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="text-sm font-semibold text-slate-900">
                      {isUr
                        ? `${primaryCollection.labelUr} (${filteredRows.length})`
                        : `${primaryCollection.labelEn} (${filteredRows.length})`}
                    </div>
                    <div className="relative w-full sm:w-64">
                      <Search
                        className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400"
                        aria-hidden="true"
                      />
                      <label htmlFor="subapp-record-filter" className="sr-only">
                        Filter sub-app records
                      </label>
                      <input
                        id="subapp-record-filter"
                        type="text"
                        value={recordFilter}
                        onChange={(e) => setRecordFilter(e.target.value)}
                        placeholder={isUr ? 'ریکارڈ تلاش کریں...' : 'Filter records...'}
                        dir="auto"
                        className="w-full rounded-lg border border-slate-300 bg-slate-50 pl-8 pr-3 py-1.5 text-xs text-slate-900 focus:border-emerald-700 focus:bg-white focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Add Record Form */}
                  <form
                    onSubmit={handleAddRecord}
                    className="grid grid-cols-1 gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-12 items-end"
                  >
                    {primaryCollection.fields.map((f) => {
                      const colSpan =
                        f.type === 'boolean'
                          ? 'sm:col-span-2'
                          : f.type === 'number'
                            ? 'sm:col-span-2'
                            : 'sm:col-span-3';
                      return (
                        <div key={f.key} className={colSpan}>
                          <label
                            htmlFor={`subapp-field-${f.key}`}
                            className="block text-[11px] font-medium text-slate-600 mb-1"
                          >
                            {isUr ? f.labelUr : f.labelEn}
                          </label>
                          {f.type === 'boolean' ? (
                            <label className="inline-flex min-h-[36px] items-center gap-2 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-800 cursor-pointer">
                              <input
                                id={`subapp-field-${f.key}`}
                                type="checkbox"
                                checked={Boolean(newRowDraft[f.key])}
                                onChange={(e) =>
                                  setNewRowDraft((prev) => ({
                                    ...prev,
                                    [f.key]: e.target.checked,
                                  }))
                                }
                              />
                              <span>{isUr ? 'فعال' : 'Active'}</span>
                            </label>
                          ) : (
                            <input
                              id={`subapp-field-${f.key}`}
                              type={f.type === 'number' ? 'number' : 'text'}
                              value={String(newRowDraft[f.key] ?? '')}
                              onChange={(e) =>
                                setNewRowDraft((prev) => ({
                                  ...prev,
                                  [f.key]:
                                    f.type === 'number'
                                      ? e.target.value === ''
                                        ? 0
                                        : Number(e.target.value)
                                      : e.target.value,
                                }))
                              }
                              dir="auto"
                              className="w-full min-h-[36px] rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900 focus:border-emerald-700 focus:outline-none"
                            />
                          )}
                        </div>
                      );
                    })}
                    <div className="sm:col-span-2">
                      <button
                        type="submit"
                        disabled={runningBusy !== null}
                        className="inline-flex w-full min-h-[36px] items-center justify-center gap-1 rounded-md bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{isUr ? 'شامل کریں' : 'Add Row'}</span>
                      </button>
                    </div>
                  </form>

                  {/* Records Table */}
                  {filteredRows.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-slate-300 px-4 py-6 text-center text-xs text-slate-500">
                      {isUr
                        ? 'اس تلاش کے مطابق کوئی ریکارڈ نہیں ملا۔'
                        : 'No records match your current filter.'}
                    </div>
                  ) : (
                    <div className="overflow-x-auto rounded-lg border border-slate-200">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                          <tr>
                            {primaryCollection.fields.map((f) => (
                              <th
                                key={f.key}
                                className={`px-3 py-2.5 ${
                                  f.type === 'number' ? 'text-right' : 'text-left'
                                }`}
                              >
                                {isUr ? f.labelUr : f.labelEn}
                              </th>
                            ))}
                            <th className="px-3 py-2.5 text-right">
                              {isUr ? 'عمل' : 'Actions'}
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {filteredRows.map((row) => (
                            <tr key={row.id} className="hover:bg-slate-50/70">
                              {primaryCollection.fields.map((f) => (
                                <td
                                  key={f.key}
                                  className={`px-3 py-2 text-slate-800 ${
                                    f.type === 'number'
                                      ? 'text-right font-mono tabular-nums'
                                      : ''
                                  }`}
                                >
                                  {f.type === 'boolean' ? (
                                    <button
                                      type="button"
                                      role="switch"
                                      aria-checked={Boolean(row.values[f.key])}
                                      aria-label={`Toggle ${f.labelEn} for row`}
                                      onClick={() =>
                                        runMutation(`toggle_${row.id}`, {
                                          type: 'toggle_record',
                                          collectionKey: primaryCollection.key,
                                          recordId: row.id,
                                          fieldKey: f.key,
                                        })
                                      }
                                      className={`rounded border px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                                        Boolean(row.values[f.key])
                                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                          : 'border-slate-200 bg-slate-100 text-slate-600'
                                      }`}
                                    >
                                      {Boolean(row.values[f.key])
                                        ? isUr
                                          ? 'ہاں'
                                          : 'Yes'
                                        : isUr
                                          ? 'نہیں'
                                          : 'No'}
                                    </button>
                                  ) : (
                                    <span dir="auto">
                                      {String(row.values[f.key] ?? '—')}
                                    </span>
                                  )}
                                </td>
                              ))}
                              <td className="px-3 py-2 text-right">
                                <button
                                  type="button"
                                  aria-label={`Remove record ${row.id}`}
                                  onClick={() =>
                                    runMutation(`del_${row.id}`, {
                                      type: 'delete_record',
                                      collectionKey: primaryCollection.key,
                                      recordId: row.id,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 rounded border border-red-200 px-2 py-0.5 text-[11px] font-semibold text-red-700 hover:bg-red-50"
                                >
                                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                                  <span>{isUr ? 'حذف' : 'Delete'}</span>
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* SCREEN 3: FUNCTIONS & TOOLS */}
              {activeScreen === 'tools' && (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {activeSubApp.actions.map((act) => {
                    const currentInputs = formulaInputs[act.id] ?? {};
                    const safeFeedHref =
                      act.kind === 'sync_source_api'
                        ? sanitizeDisplayHref(activeSubApp.sourceUrl)
                        : undefined;
                    return (
                      <div
                        key={act.id}
                        className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3"
                      >
                        <div className="space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <h4
                              className="font-display text-sm font-bold text-slate-950"
                              dir="auto"
                            >
                              {isUr ? act.labelUr : act.labelEn}
                            </h4>
                            <span className="font-mono text-[10px] text-slate-500 shrink-0">
                              {act.kind}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600" dir="auto">
                            {isUr ? act.descriptionUr : act.descriptionEn}
                          </p>
                          {safeFeedHref && (
                            <div className="font-mono text-[11px] text-emerald-800 truncate">
                              {safeFeedHref}
                            </div>
                          )}

                          {act.kind === 'compute_formula' &&
                            act.inputFields &&
                            act.inputFields.length > 0 && (
                              <div className="grid grid-cols-2 gap-2 pt-1">
                                {act.inputFields.map((field) => (
                                  <div key={field.key}>
                                    <label
                                      htmlFor={`tool-${act.id}-${field.key}`}
                                      className="block text-[11px] font-medium text-slate-600 mb-1"
                                    >
                                      {isUr ? field.labelUr : field.labelEn}
                                    </label>
                                    <input
                                      id={`tool-${act.id}-${field.key}`}
                                      type="number"
                                      value={
                                        currentInputs[field.key] ??
                                        Number(field.defaultValue) ??
                                        0
                                      }
                                      onChange={(e) =>
                                        setFormulaInputs((prev) => ({
                                          ...prev,
                                          [act.id]: {
                                            ...(prev[act.id] ?? {}),
                                            [field.key]: Number(e.target.value),
                                          },
                                        }))
                                      }
                                      className="w-full min-h-[36px] rounded-md border border-slate-300 bg-white px-2.5 py-1 font-mono text-xs text-slate-900 tabular-nums focus:border-emerald-700 focus:outline-none"
                                    />
                                  </div>
                                ))}
                              </div>
                            )}

                          {act.lastOutput && (
                            <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-1.5 font-mono text-xs font-semibold text-emerald-950 tabular-nums">
                              {isUr ? 'نتیجہ:' : 'Output:'} {act.lastOutput}
                            </div>
                          )}
                        </div>

                        <button
                          type="button"
                          disabled={runningBusy !== null}
                          onClick={() => handleRunToolAction(act)}
                          className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                        >
                          {act.kind === 'sync_source_api' ? (
                            <RefreshCw
                              className={`h-3.5 w-3.5 ${
                                runningBusy === act.id ? 'animate-spin' : ''
                              }`}
                              aria-hidden="true"
                            />
                          ) : (
                            <Play className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          <span>
                            {runningBusy === act.id
                              ? isUr
                                ? 'چل رہا ہے...'
                                : 'Running...'
                              : isUr
                                ? 'چلائیں'
                                : 'Run Tool'}
                          </span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
};

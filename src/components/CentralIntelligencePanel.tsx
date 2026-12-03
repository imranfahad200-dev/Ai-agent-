import React, { useEffect, useState } from 'react';
import {
  Bot,
  Check,
  Code2,
  Copy,
  Cpu,
  ExternalLink,
  Globe,
  Play,
  Plus,
  Power,
  Rocket,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  CentralIntelligenceConfig,
  ChildAgentSpecialty,
  CorePersonaMode,
  CoreReasoningDepth,
  LanguageMode,
  SoftwareBlueprintArtifact,
  SpawnedAgent,
} from '../types/cricket';
import { sanitizeDisplayHref } from '../utils/appConnectorHelpers';
import { createDefaultCentralCoreConfig } from '../utils/centralIntelligenceEngine';

interface CentralIntelligencePanelProps {
  centralCore?: CentralIntelligenceConfig;
  spawnedAgents: SpawnedAgent[];
  engineeredApps: SoftwareBlueprintArtifact[];
  language: LanguageMode;
  onUpdateCoreConfig: (
    patch: Partial<CentralIntelligenceConfig>
  ) => Promise<void>;
  onEngineerApp: (payload: {
    appName?: string;
    prompt: string;
  }) => Promise<void>;
  onCreateChildAgent: (payload: {
    name?: string;
    role?: string;
    specialty?: ChildAgentSpecialty;
    instruction: string;
  }) => Promise<void>;
  onRunChildAgent: (payload: {
    agentId: string;
    prompt: string;
    language?: LanguageMode;
  }) => Promise<void>;
  onToggleChildAgent: (agentId: string) => Promise<void>;
  onDeleteChildAgent: (agentId: string) => Promise<void>;
  onOpenLiveRunner: () => void;
}

export const CentralIntelligencePanel: React.FC<
  CentralIntelligencePanelProps
> = ({
  centralCore,
  spawnedAgents,
  engineeredApps,
  language,
  onUpdateCoreConfig,
  onEngineerApp,
  onCreateChildAgent,
  onRunChildAgent,
  onToggleChildAgent,
  onDeleteChildAgent,
  onOpenLiveRunner,
}) => {
  const core = centralCore ?? createDefaultCentralCoreConfig();
  const isUr = language === 'ur';

  const [studioTab, setStudioTab] = useState<'engineer' | 'agents'>('engineer');

  // Software Engineer Studio State
  const [appTitleInput, setAppTitleInput] = useState('');
  const [appSpecInput, setAppSpecInput] = useState('');
  const [isEngineering, setIsEngineering] = useState(false);
  const [engineerError, setEngineerError] = useState<string | null>(null);
  const [selectedArtifactId, setSelectedArtifactId] = useState<string>('');
  const [selectedFileIndex, setSelectedFileIndex] = useState<number>(0);
  const [copiedFilePath, setCopiedFilePath] = useState<string | null>(null);

  // Child Agent Architect State
  const [childNameInput, setChildNameInput] = useState('');
  const [childSpecialty, setChildSpecialty] =
    useState<ChildAgentSpecialty>('software_engineer');
  const [childGoalInput, setChildGoalInput] = useState('');
  const [isSpawning, setIsSpawning] = useState(false);
  const [spawnError, setSpawnError] = useState<string | null>(null);
  const [selectedAgentId, setSelectedAgentId] = useState<string>('');
  const [agentTaskPrompt, setAgentTaskPrompt] = useState('');
  const [isRunningChild, setIsRunningChild] = useState(false);
  const [childRunError, setChildRunError] = useState<string | null>(null);

  useEffect(() => {
    if (
      engineeredApps.length > 0 &&
      !engineeredApps.some((a) => a.id === selectedArtifactId)
    ) {
      setSelectedArtifactId(engineeredApps[0].id);
      setSelectedFileIndex(0);
    }
  }, [engineeredApps, selectedArtifactId]);

  useEffect(() => {
    if (
      spawnedAgents.length > 0 &&
      !spawnedAgents.some((a) => a.id === selectedAgentId)
    ) {
      setSelectedAgentId(spawnedAgents[0].id);
    }
  }, [spawnedAgents, selectedAgentId]);

  const activeArtifact =
    engineeredApps.find((a) => a.id === selectedArtifactId) ??
    engineeredApps[0];
  const activeFile =
    activeArtifact?.files[selectedFileIndex] ?? activeArtifact?.files[0];

  const activeChildAgent =
    spawnedAgents.find((a) => a.id === selectedAgentId) ?? spawnedAgents[0];

  const handleBuildApp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appSpecInput.trim() && !appTitleInput.trim()) return;
    setIsEngineering(true);
    setEngineerError(null);
    try {
      await onEngineerApp({
        appName: appTitleInput.trim() || undefined,
        prompt: appSpecInput.trim() || appTitleInput.trim(),
      });
      setAppTitleInput('');
      setAppSpecInput('');
      setSelectedFileIndex(0);
    } catch (err) {
      setEngineerError(
        err instanceof Error ? err.message : 'Failed to engineer app'
      );
    } finally {
      setIsEngineering(false);
    }
  };

  const handleSpawnAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!childGoalInput.trim() && !childNameInput.trim()) return;
    setIsSpawning(true);
    setSpawnError(null);
    try {
      await onCreateChildAgent({
        name: childNameInput.trim() || undefined,
        specialty: childSpecialty,
        instruction: childGoalInput.trim() || childNameInput.trim(),
      });
      setChildNameInput('');
      setChildGoalInput('');
    } catch (err) {
      setSpawnError(
        err instanceof Error ? err.message : 'Failed to spawn child agent'
      );
    } finally {
      setIsSpawning(false);
    }
  };

  const handleRunAgentTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChildAgent || !agentTaskPrompt.trim()) return;
    setIsRunningChild(true);
    setChildRunError(null);
    try {
      await onRunChildAgent({
        agentId: activeChildAgent.id,
        prompt: agentTaskPrompt.trim(),
        language,
      });
      setAgentTaskPrompt('');
    } catch (err) {
      setChildRunError(
        err instanceof Error ? err.message : 'Failed to run child agent task'
      );
    } finally {
      setIsRunningChild(false);
    }
  };

  const handleCopyCode = async (path: string, code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedFilePath(path);
      window.setTimeout(() => setCopiedFilePath(null), 1600);
    } catch {
      // Clipboard unavailable in restricted context
    }
  };

  return (
    <section
      aria-label={
        isUr
          ? 'مرکزی ذہانت سسٹم اور سافٹ ویئر انجینئر اسٹوڈیو'
          : 'Central Intelligence Core & Software Engineer Studio'
      }
      className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5"
    >
      {/* Top Header + Live Core Parameters */}
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-5 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700">
            <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {core.coreName} ·{' '}
              {isUr
                ? 'مرکزی ذہانت، سافٹ ویئر انجینئر اور ایجنٹ آرکیٹیکٹ'
                : 'Central Intelligence, Software Engineer & Agent Architect'}
            </span>
          </div>
          <h2 className="mt-1 font-display text-xl font-bold text-slate-950">
            {isUr
              ? 'یونیورسل مرکزی ذہانت اور ایجنٹ فیکٹری'
              : 'Universal Central Intelligence & Agent Studio'}
          </h2>
          <p className="mt-1 text-sm text-slate-600" dir="auto">
            {isUr
              ? 'کمانڈ کا اصل مقصد اور ہدف سمجھ کر عالمی معلومات فراہم کرتا ہے، مکمل سافٹ ویئر ایپس تیار کرتا ہے اور اپنے جیسے مزید خود مختار ایجنٹس بناتا ہے۔'
              : 'Understands command intent and target across world knowledge, architects full-stack applications with runnable Sub-Apps, and spawns specialized child agents modeled after itself.'}
          </p>
        </div>

        {/* Core Tuning Controls */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 lg:min-w-[460px]">
          <div>
            <label
              htmlFor="nexus-persona-select"
              className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500"
            >
              {isUr ? 'ذہانت موڈ' : 'Persona Mode'}
            </label>
            <select
              id="nexus-persona-select"
              value={core.personaMode}
              onChange={(e) =>
                void onUpdateCoreConfig({
                  personaMode: e.target.value as CorePersonaMode,
                })
              }
              className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-2 text-xs font-medium text-slate-900 focus:border-emerald-700 focus:bg-white focus:outline-none"
            >
              <option value="universal_architect">
                {isUr ? 'یونیورسل آرکیٹیکٹ' : 'Universal Architect'}
              </option>
              <option value="software_engineer">
                {isUr ? 'سافٹ ویئر انجینئر' : 'Software Engineer'}
              </option>
              <option value="cricket_specialist">
                {isUr ? 'کرکٹ اسپیشلسٹ' : 'Cricket Specialist'}
              </option>
            </select>
          </div>

          <div>
            <label
              htmlFor="nexus-depth-select"
              className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500"
            >
              {isUr ? 'غور و فکر کی گہرائی' : 'Reasoning Depth'}
            </label>
            <select
              id="nexus-depth-select"
              value={core.reasoningDepth}
              onChange={(e) =>
                void onUpdateCoreConfig({
                  reasoningDepth: e.target.value as CoreReasoningDepth,
                })
              }
              className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-2 text-xs font-medium text-slate-900 focus:border-emerald-700 focus:bg-white focus:outline-none"
            >
              <option value="adaptive">
                {isUr ? 'خودکار (Adaptive)' : 'Adaptive (Auto)'}
              </option>
              <option value="fast">
                {isUr ? 'تیز رفتار (Fast)' : 'Fast Mode'}
              </option>
              <option value="deep">
                {isUr ? 'گہرا تجزیہ (Deep)' : 'Deep Reasoning'}
              </option>
            </select>
          </div>

          <div className="flex flex-col justify-end">
            <button
              type="button"
              onClick={() =>
                void onUpdateCoreConfig({
                  universalSearchGrounding: !core.universalSearchGrounding,
                })
              }
              aria-pressed={core.universalSearchGrounding}
              className={`inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                core.universalSearchGrounding
                  ? 'border-emerald-700 bg-emerald-50 text-emerald-800'
                  : 'border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Globe className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {core.universalSearchGrounding
                  ? isUr
                    ? 'ویب گراؤنڈنگ: فعال'
                    : 'Web Search: On'
                  : isUr
                    ? 'ویب گراؤنڈنگ: بند'
                    : 'Web Search: Off'}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Latest Analyzed Intent & Target Strip */}
      {core.lastClassifiedIntent && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs">
          <div className="flex items-center gap-2 min-w-0" dir="auto">
            <Sparkles
              className="h-3.5 w-3.5 shrink-0 text-emerald-700"
              aria-hidden="true"
            />
            <span className="font-semibold text-slate-900">
              {isUr ? 'آخری سمجھا گیا مقصد:' : 'Last Classified Intent:'}
            </span>
            <span className="font-mono text-[11px] font-semibold text-emerald-800">
              {core.lastClassifiedIntent.intentType}
            </span>
            <span className="text-slate-600 truncate">
              —{' '}
              {isUr
                ? core.lastClassifiedIntent.goalSummaryUr
                : core.lastClassifiedIntent.goalSummaryEn}
            </span>
          </div>
          <span className="font-mono text-[11px] text-slate-500 tabular-nums shrink-0">
            {core.lastClassifiedIntent.targetEntity ?? 'Nexus Core'} ·{' '}
            {Math.round(core.lastClassifiedIntent.confidence * 100)}%
          </span>
        </div>
      )}

      {/* Segmented Switcher: Software Engineer Studio vs Child Agents Fleet */}
      <div
        role="tablist"
        aria-label={isUr ? 'نیکسس ورک بینچ موڈ' : 'Nexus Workbench Mode'}
        className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={studioTab === 'engineer'}
          onClick={() => setStudioTab('engineer')}
          className={`inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors ${
            studioTab === 'engineer'
              ? 'bg-white text-slate-950 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>
            {isUr
              ? `سافٹ ویئر انجینئر اسٹوڈیو (${engineeredApps.length})`
              : `Software Engineer Studio (${engineeredApps.length})`}
          </span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={studioTab === 'agents'}
          onClick={() => setStudioTab('agents')}
          className={`inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors ${
            studioTab === 'agents'
              ? 'bg-white text-slate-950 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Bot className="h-3.5 w-3.5" aria-hidden="true" />
          <span>
            {isUr
              ? `تخلیق کردہ ایجنٹس (${spawnedAgents.length})`
              : `Child Agents Fleet (${spawnedAgents.length})`}
          </span>
        </button>
      </div>

      {/* Tab 1: Software Engineer Studio */}
      {studioTab === 'engineer' && (
        <div className="space-y-4">
          <form
            onSubmit={handleBuildApp}
            className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 md:grid-cols-12"
          >
            <div className="md:col-span-3">
              <label
                htmlFor="engineer-app-title"
                className="block text-xs font-semibold text-slate-700"
              >
                {isUr ? 'ایپ کا نام (اختیاری)' : 'App Title (Optional)'}
              </label>
              <input
                id="engineer-app-title"
                type="text"
                value={appTitleInput}
                onChange={(e) => setAppTitleInput(e.target.value)}
                placeholder={
                  isUr ? 'مثلاً: اسمارٹ بجٹ ایپ' : 'e.g. Smart Expense Splitter'
                }
                dir="auto"
                className="mt-1 w-full min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              />
            </div>

            <div className="md:col-span-6">
              <label
                htmlFor="engineer-app-spec"
                className="block text-xs font-semibold text-slate-700"
              >
                {isUr
                  ? 'ایپ کی تفصیل اور فیچرز'
                  : 'Engineering Specification & Features'}
              </label>
              <input
                id="engineer-app-spec"
                type="text"
                value={appSpecInput}
                onChange={(e) => setAppSpecInput(e.target.value)}
                placeholder={
                  isUr
                    ? 'بتائیں آپ کیسی مکمل ایپ بنوانا چاہتے ہیں...'
                    : 'Describe the full-stack app, metrics, API & UI you want engineered...'
                }
                dir="auto"
                className="mt-1 w-full min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              />
            </div>

            <div className="md:col-span-3 flex items-end">
              <button
                type="submit"
                disabled={isEngineering}
                className="inline-flex w-full min-h-[42px] items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50"
              >
                <Rocket className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {isEngineering
                    ? isUr
                      ? 'تیاری جاری ہے...'
                      : 'Engineering...'
                    : isUr
                      ? 'ایپ بنائیں اور چلائیں'
                      : 'Engineer & Launch App'}
                </span>
              </button>
            </div>
          </form>

          {engineerError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800"
            >
              {engineerError}
            </div>
          )}

          {engineeredApps.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center text-sm text-slate-600">
              {isUr
                ? 'ابھی کوئی ایپ انجینئر نہیں کی گئی۔ اوپر تفصیل لکھیں یا کمانڈ کنسول میں کہیں: "ایک مکمل انوینٹری ویب ایپ بناؤ"۔'
                : 'No engineered applications yet. Enter a specification above or instruct the agent via Command Console to build any full-stack app.'}
            </div>
          ) : (
            <div className="space-y-4">
              {/* App Selector Bar */}
              <div className="flex flex-wrap items-center gap-2">
                {engineeredApps.map((app) => (
                  <button
                    key={app.id}
                    type="button"
                    onClick={() => {
                      setSelectedArtifactId(app.id);
                      setSelectedFileIndex(0);
                    }}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                      activeArtifact?.id === app.id
                        ? 'border-emerald-700 bg-emerald-700 text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    {isUr ? app.appNameUr || app.appName : app.appName}
                  </button>
                ))}
              </div>

              {activeArtifact && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono">
                          {activeArtifact.techStack.join(' · ')}
                        </span>
                        <span>·</span>
                        <span>
                          {isUr ? 'تیار کردہ:' : 'Built by'}{' '}
                          {activeArtifact.createdByAgentName}
                        </span>
                      </div>
                      <h3 className="mt-1 font-display text-base font-bold text-slate-950">
                        {isUr
                          ? activeArtifact.appNameUr || activeArtifact.appName
                          : activeArtifact.appName}
                      </h3>
                      <p className="mt-1 text-xs text-slate-600" dir="auto">
                        {isUr
                          ? activeArtifact.architectureSummaryUr
                          : activeArtifact.architectureSummaryEn}
                      </p>
                    </div>

                    {activeArtifact.linkedSubAppId && (
                      <button
                        type="button"
                        onClick={onOpenLiveRunner}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 shrink-0"
                      >
                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          {isUr ? 'لائیو ایپ چلائیں' : 'Run Live App →'}
                        </span>
                      </button>
                    )}
                  </div>

                  {/* Multi-File Source Code Explorer */}
                  {activeArtifact.files.length > 0 && (
                    <div className="overflow-hidden rounded-lg border border-slate-800 bg-slate-950">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900 px-3 py-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {activeArtifact.files.map((file, idx) => (
                            <button
                              key={file.path}
                              type="button"
                              onClick={() => setSelectedFileIndex(idx)}
                              className={`rounded px-2.5 py-1 font-mono text-[11px] font-medium transition-colors ${
                                activeFile?.path === file.path
                                  ? 'bg-emerald-700 text-white'
                                  : 'text-slate-300 hover:bg-slate-800'
                              }`}
                            >
                              {file.path}
                            </button>
                          ))}
                        </div>
                        {activeFile && (
                          <button
                            type="button"
                            onClick={() =>
                              void handleCopyCode(
                                activeFile.path,
                                activeFile.code
                              )
                            }
                            aria-label={`Copy source code of ${activeFile.path}`}
                            className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] font-medium text-slate-200 hover:border-emerald-500"
                          >
                            {copiedFilePath === activeFile.path ? (
                              <Check
                                className="h-3 w-3 text-emerald-400"
                                aria-hidden="true"
                              />
                            ) : (
                              <Copy className="h-3 w-3" aria-hidden="true" />
                            )}
                            <span>
                              {copiedFilePath === activeFile.path
                                ? isUr
                                  ? 'کاپی ہوگیا'
                                  : 'Copied'
                                : isUr
                                  ? 'کاپی کوڈ'
                                  : 'Copy Code'}
                            </span>
                          </button>
                        )}
                      </div>
                      {activeFile && (
                        <div>
                          <div className="border-b border-slate-800/80 bg-slate-900/60 px-3 py-1.5 text-[11px] text-slate-400">
                            {isUr ? activeFile.purposeUr : activeFile.purposeEn}
                          </div>
                          <pre className="max-h-72 overflow-auto p-3.5 font-mono text-xs leading-relaxed text-slate-100">
                            <code>{activeFile.code}</code>
                          </pre>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Autonomous Child Agents Fleet */}
      {studioTab === 'agents' && (
        <div className="space-y-4">
          <form
            onSubmit={handleSpawnAgent}
            className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 md:grid-cols-12"
          >
            <div className="md:col-span-3">
              <label
                htmlFor="child-agent-name"
                className="block text-xs font-semibold text-slate-700"
              >
                {isUr ? 'ایجنٹ کا نام (اختیاری)' : 'Agent Name (Optional)'}
              </label>
              <input
                id="child-agent-name"
                type="text"
                value={childNameInput}
                onChange={(e) => setChildNameInput(e.target.value)}
                placeholder={
                  isUr ? 'مثلاً: سکیورٹی آڈیٹر' : 'e.g. Sentinel QA Agent'
                }
                dir="auto"
                className="mt-1 w-full min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              />
            </div>

            <div className="md:col-span-3">
              <label
                htmlFor="child-agent-specialty"
                className="block text-xs font-semibold text-slate-700"
              >
                {isUr ? 'مہارت / شعبہ' : 'Agent Specialty'}
              </label>
              <select
                id="child-agent-specialty"
                value={childSpecialty}
                onChange={(e) =>
                  setChildSpecialty(e.target.value as ChildAgentSpecialty)
                }
                className="mt-1 w-full min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              >
                <option value="software_engineer">
                  {isUr ? 'سافٹ ویئر انجینئر' : 'Software Engineer'}
                </option>
                <option value="research_analyst">
                  {isUr ? 'ویب ریسرچ اینالسٹ' : 'Web Research Analyst'}
                </option>
                <option value="qa_security">
                  {isUr ? 'کوالٹی اور سکیورٹی آڈیٹر' : 'QA & Security Auditor'}
                </option>
                <option value="product_architect">
                  {isUr ? 'پروڈکٹ آرکیٹیکٹ' : 'Product Architect'}
                </option>
                <option value="cricket_tactician">
                  {isUr ? 'کرکٹ اسٹریٹجی ماہر' : 'Cricket Tactician'}
                </option>
                <option value="custom">
                  {isUr ? 'مخصوص خود مختار' : 'Custom Specialist'}
                </option>
              </select>
            </div>

            <div className="md:col-span-4">
              <label
                htmlFor="child-agent-goal"
                className="block text-xs font-semibold text-slate-700"
              >
                {isUr ? 'ذمہ داری اور ہدایات' : 'Role, Capabilities & Goal'}
              </label>
              <input
                id="child-agent-goal"
                type="text"
                value={childGoalInput}
                onChange={(e) => setChildGoalInput(e.target.value)}
                placeholder={
                  isUr
                    ? 'بتائیں نیا ایجنٹ کیا کام کرے گا...'
                    : 'Describe what this autonomous agent should specialize in...'
                }
                dir="auto"
                className="mt-1 w-full min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              />
            </div>

            <div className="md:col-span-2 flex items-end">
              <button
                type="submit"
                disabled={isSpawning}
                className="inline-flex w-full min-h-[42px] items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {isSpawning
                    ? isUr
                      ? 'تخلیق جاری...'
                      : 'Spawning...'
                    : isUr
                      ? 'ایجنٹ بنائیں'
                      : 'Create Agent'}
                </span>
              </button>
            </div>
          </form>

          {spawnError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800"
            >
              {spawnError}
            </div>
          )}

          {spawnedAgents.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center text-sm text-slate-600">
              {isUr
                ? 'ابھی کوئی ذیلی ایجنٹ موجود نہیں۔ اوپر نیا ایجنٹ بنائیں یا کمانڈ دیں: "اپنے جیسا ایک نیا سکیورٹی آڈیٹر ایجنٹ بناؤ"۔'
                : 'No child agents spawned yet. Create one above or tell CricAgent to spawn a specialist agent modeled after itself.'}
            </div>
          ) : (
            <div className="space-y-4">
              {/* Child Agent Selector */}
              <div className="flex flex-wrap items-center gap-2">
                {spawnedAgents.map((ag) => (
                  <button
                    key={ag.id}
                    type="button"
                    onClick={() => setSelectedAgentId(ag.id)}
                    className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                      activeChildAgent?.id === ag.id
                        ? 'border-emerald-700 bg-emerald-700 text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <span>{isUr ? ag.nameUr || ag.name : ag.name}</span>
                    <span className="font-mono text-[10px] opacity-80">
                      {ag.status === 'active' ? 'ON' : 'PAUSED'}
                    </span>
                  </button>
                ))}
              </div>

              {activeChildAgent && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono">
                          {activeChildAgent.isolatedNamespace}
                        </span>
                        <span>·</span>
                        <span>{activeChildAgent.toolsEnabled.join(', ')}</span>
                      </div>
                      <h3 className="mt-1 font-display text-base font-bold text-slate-950">
                        {isUr
                          ? activeChildAgent.nameUr || activeChildAgent.name
                          : activeChildAgent.name}
                      </h3>
                      <p className="text-xs font-medium text-emerald-800">
                        {isUr
                          ? activeChildAgent.roleUr || activeChildAgent.role
                          : activeChildAgent.role}
                      </p>
                      <p className="mt-1.5 text-xs text-slate-600" dir="auto">
                        {activeChildAgent.systemInstruction}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          void onToggleChildAgent(activeChildAgent.id)
                        }
                        aria-label={`${
                          activeChildAgent.status === 'active'
                            ? 'Pause'
                            : 'Activate'
                        } ${activeChildAgent.name}`}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                      >
                        <Power className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          {activeChildAgent.status === 'active'
                            ? isUr
                              ? 'روکیں'
                              : 'Pause'
                            : isUr
                              ? 'فعال کریں'
                              : 'Activate'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void onDeleteChildAgent(activeChildAgent.id)
                        }
                        aria-label={`Delete child agent ${activeChildAgent.name}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{isUr ? 'حذف' : 'Delete'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Direct Task Runner for Selected Child Agent */}
                  <form
                    onSubmit={handleRunAgentTask}
                    className="flex flex-col gap-2 sm:flex-row"
                  >
                    <label htmlFor="child-agent-task-input" className="sr-only">
                      Task prompt for {activeChildAgent.name}
                    </label>
                    <input
                      id="child-agent-task-input"
                      type="text"
                      value={agentTaskPrompt}
                      onChange={(e) => setAgentTaskPrompt(e.target.value)}
                      disabled={activeChildAgent.status !== 'active'}
                      placeholder={
                        isUr
                          ? `${activeChildAgent.nameUr || activeChildAgent.name} کو براہِ راست ٹاسک یا سوال دیں...`
                          : `Assign a task directly to ${activeChildAgent.name}...`
                      }
                      dir="auto"
                      className="flex-1 min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none disabled:opacity-50"
                    />
                    <button
                      type="submit"
                      disabled={
                        isRunningChild || activeChildAgent.status !== 'active'
                      }
                      className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-50 shrink-0"
                    >
                      <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {isRunningChild
                          ? isUr
                            ? 'جاری ہے...'
                            : 'Running...'
                          : isUr
                            ? 'ٹاسک چلائیں'
                            : 'Run Task'}
                      </span>
                    </button>
                  </form>

                  {childRunError && (
                    <div
                      role="alert"
                      className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800"
                    >
                      {childRunError}
                    </div>
                  )}

                  {/* Child Agent Run History */}
                  {activeChildAgent.runLogs.length > 0 && (
                    <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white px-3.5 py-2">
                      {activeChildAgent.runLogs.slice(0, 4).map((run) => (
                        <div key={run.id} className="py-2.5 first:pt-1 last:pb-1">
                          <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-900">
                            <span dir="auto">{run.prompt}</span>
                            <span className="font-mono text-[11px] text-slate-400 tabular-nums shrink-0">
                              {new Date(run.executedAt).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>
                          <p
                            className="mt-1 text-xs leading-relaxed text-slate-700 whitespace-pre-line"
                            dir="auto"
                          >
                            {run.reply}
                          </p>
                          {run.sources && run.sources.length > 0 && (
                            <div className="mt-1.5 flex flex-wrap gap-2">
                              {run.sources.map((src, idx) => {
                                const safeHref = sanitizeDisplayHref(src.url);
                                if (!safeHref) return null;
                                return (
                                  <a
                                    key={`${run.id}_s_${idx}`}
                                    href={safeHref}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800 hover:border-emerald-600"
                                  >
                                    <span>{src.title}</span>
                                    <ExternalLink
                                      className="h-3 w-3"
                                      aria-hidden="true"
                                    />
                                  </a>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
};

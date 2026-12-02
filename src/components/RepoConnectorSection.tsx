import React, { useState } from 'react';
import {
  BookmarkPlus,
  Code2,
  ExternalLink,
  FileCode2,
  FolderGit2,
  GitBranch,
  GitCompare,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  ConnectedRepo,
  LanguageMode,
  RepoSourceType,
} from '../types/cricket';
import { sanitizeDisplayHref } from '../utils/appConnectorHelpers';

interface RepoConnectorSectionProps {
  connectedRepos: ConnectedRepo[];
  language: LanguageMode;
  onConnectRepo: (payload: {
    name?: string;
    sourceType: RepoSourceType;
    repoUrl?: string;
    branch?: string;
    files?: Array<{ path: string; content: string }>;
  }) => Promise<void>;
  onSyncRepo: (repoId: string) => Promise<void>;
  onDisconnectRepo: (repoId: string) => Promise<void>;
  onUpdateRepoMemoryNote: (payload: {
    repoId: string;
    action: 'add' | 'remove';
    note?: string;
    noteIndex?: number;
  }) => Promise<void>;
  onRunRepoTask: (payload: {
    repoId: string;
    mode: 'compare' | 'update';
    goal: string;
    targetFilePath?: string;
  }) => Promise<void>;
  onCloneRepoAsSubApp?: (repoId: string) => Promise<void>;
  onSendGapToUpgrade: (instruction: string) => Promise<void>;
}

export const RepoConnectorSection: React.FC<RepoConnectorSectionProps> = ({
  connectedRepos,
  language,
  onConnectRepo,
  onSyncRepo,
  onDisconnectRepo,
  onUpdateRepoMemoryNote,
  onRunRepoTask,
  onCloneRepoAsSubApp,
  onSendGapToUpgrade,
}) => {
  const isUr = language === 'ur';

  const [sourceType, setSourceType] = useState<RepoSourceType>('github');
  const [repoName, setRepoName] = useState('');
  const [repoUrl, setRepoUrl] = useState('');
  const [branch, setBranch] = useState('');
  const [manualFilePath, setManualFilePath] = useState('src/app_logic.ts');
  const [manualFileCode, setManualFileCode] = useState('');
  const [uploadedFiles, setUploadedFiles] = useState<
    Array<{ path: string; content: string }>
  >([]);

  const [connecting, setConnecting] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);

  const [selectedRepoId, setSelectedRepoId] = useState<string | null>(null);
  const activeRepo =
    connectedRepos.find((r) => r.id === selectedRepoId) ?? connectedRepos[0];

  const [fnFilter, setFnFilter] = useState('');
  const [syncingId, setSyncingId] = useState<string | null>(null);

  const [inspectedFile, setInspectedFile] = useState<{
    repoId: string;
    filePath: string;
    content: string;
  } | null>(null);
  const [loadingFile, setLoadingFile] = useState(false);

  const [taskGoal, setTaskGoal] = useState('');
  const [targetFilePath, setTargetFilePath] = useState('');
  const [runningTaskMode, setRunningTaskMode] = useState<
    'compare' | 'update' | null
  >(null);
  const [taskError, setTaskError] = useState<string | null>(null);
  const [repoNoteDrafts, setRepoNoteDrafts] = useState<Record<string, string>>(
    {}
  );
  const [savingRepoNote, setSavingRepoNote] = useState(false);
  const [cloningRepoId, setCloningRepoId] = useState<string | null>(null);

  const handleFilesSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    const collected: Array<{ path: string; content: string }> = [];
    for (const file of Array.from(fileList).slice(0, 20)) {
      if (file.size > 150000) continue;
      const text = await file.text();
      const relPath =
        (file as File & { webkitRelativePath?: string }).webkitRelativePath ||
        file.name;
      collected.push({ path: relPath, content: text });
    }
    setUploadedFiles(collected);
    if (!repoName && collected[0]?.path.includes('/')) {
      setRepoName(collected[0].path.split('/')[0]);
    }
  };

  const handleConnectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (connecting) return;
    setConnectError(null);

    if (sourceType === 'github') {
      if (!repoUrl.trim()) {
        setConnectError(
          isUr
            ? 'براہِ کرم GitHub ریپوزٹری کا URL درج کریں۔'
            : 'Please enter a GitHub repository URL.'
        );
        return;
      }
    } else {
      const filesToSend = [...uploadedFiles];
      if (manualFilePath.trim() && manualFileCode.trim()) {
        filesToSend.push({
          path: manualFilePath.trim(),
          content: manualFileCode,
        });
      }
      if (filesToSend.length === 0) {
        setConnectError(
          isUr
            ? 'براہِ کرم ریپوزٹری کی کم از کم ایک کوڈ فائل منتخب کریں یا پیسٹ کریں۔'
            : 'Please select code files or paste a code file to import.'
        );
        return;
      }
      setConnecting(true);
      try {
        await onConnectRepo({
          name: repoName.trim() || undefined,
          sourceType: 'uploaded_files',
          branch: branch.trim() || undefined,
          files: filesToSend,
        });
        setRepoName('');
        setManualFileCode('');
        setUploadedFiles([]);
      } catch (err) {
        setConnectError(
          err instanceof Error ? err.message : 'Failed to connect repository'
        );
      } finally {
        setConnecting(false);
      }
      return;
    }

    setConnecting(true);
    try {
      await onConnectRepo({
        name: repoName.trim() || undefined,
        sourceType: 'github',
        repoUrl: repoUrl.trim(),
        branch: branch.trim() || undefined,
      });
      setRepoName('');
      setRepoUrl('');
      setBranch('');
    } catch (err) {
      setConnectError(
        err instanceof Error ? err.message : 'Failed to connect repository'
      );
    } finally {
      setConnecting(false);
    }
  };

  const handleInspectFile = async (repoId: string, filePath: string) => {
    setLoadingFile(true);
    setTaskError(null);
    try {
      const res = await fetch('/api/repos/file', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ repoId, filePath }),
      });
      const data = (await res.json()) as {
        filePath?: string;
        content?: string;
        error?: string;
      };
      if (!res.ok || typeof data.content !== 'string') {
        throw new Error(data.error || 'Could not load repository file');
      }
      setInspectedFile({
        repoId,
        filePath: data.filePath || filePath,
        content: data.content,
      });
    } catch (err) {
      setTaskError(
        err instanceof Error ? err.message : 'Could not read repository file'
      );
    } finally {
      setLoadingFile(false);
    }
  };

  const handleRunTask = async (mode: 'compare' | 'update') => {
    if (!activeRepo || runningTaskMode) return;
    if (!taskGoal.trim()) {
      setTaskError(
        isUr
          ? 'براہِ کرم کمانڈ یا مقصد درج کریں (مثلاً: نئے فنکشن کا اپڈیٹ شامل کریں یا تقابلی جائزہ لیں)۔'
          : 'Please enter a command goal before running review or update.'
      );
      return;
    }
    setRunningTaskMode(mode);
    setTaskError(null);
    try {
      await onRunRepoTask({
        repoId: activeRepo.id,
        mode,
        goal: taskGoal.trim(),
        targetFilePath: targetFilePath || undefined,
      });
      if (mode === 'update' && inspectedFile?.repoId === activeRepo.id) {
        await handleInspectFile(activeRepo.id, inspectedFile.filePath);
      }
    } catch (err) {
      setTaskError(
        err instanceof Error ? err.message : 'Repository task failed'
      );
    } finally {
      setRunningTaskMode(null);
    }
  };

  const filteredFunctions = activeRepo
    ? activeRepo.functions.filter((f) => {
        const q = fnFilter.trim().toLowerCase();
        if (!q) return true;
        return (
          f.name.toLowerCase().includes(q) ||
          f.filePath.toLowerCase().includes(q)
        );
      })
    : [];

  return (
    <section
      id="repo-connector-section"
      aria-label={
        isUr
          ? 'ایپ ریپوزٹری کنیکٹر اور فنکشن انسپکٹر'
          : 'App Repository Connector & Function Inspector'
      }
      className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-6"
    >
      {/* Header */}
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700">
            <FolderGit2 className="h-4 w-4" aria-hidden="true" />
            <span>
              {isUr
                ? `ریپوزٹری کنیکٹر · ${connectedRepos.length} منسلک ریپوزٹریز`
                : `Repository Connector · ${connectedRepos.length} Connected Repos`}
            </span>
          </div>
          <h2 className="mt-1 font-display text-2xl font-bold text-slate-950">
            {isUr
              ? 'نئی ایپ ریپوزٹری کنیکٹ کریں — فنکشنز پڑھیں، تقابل کریں اور اپڈیٹس شامل کریں'
              : 'Connect App Repository — Read Functions, Compare & Apply Goal Updates'}
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            {isUr
              ? 'کسی بھی عوامی GitHub ریپوزٹری یا لوکل کوڈ فائلز کو جوڑیں تاکہ ایجنٹ براہِ راست فنکشنز پڑھے اور آپ کے دیے گئے مقصد کے مطابق تقابلی جائزہ لے یا نئے اپڈیٹس شامل کرے۔'
              : 'Connect a public GitHub repository or import local app source files so the agent parses functions directly, runs goal-based comparative reviews, and writes updates.'}
          </p>
        </div>
      </div>

      {/* Mode Switcher */}
      <div
        role="group"
        aria-label="Repository Source Type"
        className="inline-flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-slate-50 p-1.5"
      >
        <button
          type="button"
          aria-pressed={sourceType === 'github'}
          onClick={() => {
            setSourceType('github');
            setConnectError(null);
          }}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
            sourceType === 'github'
              ? 'bg-emerald-700 text-white shadow-sm'
              : 'text-slate-700 hover:bg-white'
          }`}
        >
          <FolderGit2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{isUr ? 'GitHub ریپوزٹری URL' : 'GitHub Repository URL'}</span>
        </button>
        <button
          type="button"
          aria-pressed={sourceType === 'uploaded_files'}
          onClick={() => {
            setSourceType('uploaded_files');
            setConnectError(null);
          }}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
            sourceType === 'uploaded_files'
              ? 'bg-emerald-700 text-white shadow-sm'
              : 'text-slate-700 hover:bg-white'
          }`}
        >
          <Upload className="h-3.5 w-3.5" aria-hidden="true" />
          <span>
            {isUr ? 'کوڈ فائلز اپ لوڈ / پیسٹ کریں' : 'Upload or Paste App Code'}
          </span>
        </button>
      </div>

      {/* Connect Form */}
      <form onSubmit={handleConnectSubmit} className="space-y-3">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12 items-end">
          <div className="md:col-span-3">
            <label
              htmlFor="repo-connect-name"
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              {isUr ? 'ریپوزٹری کا نام (اختیاری)' : 'Repository Name (Optional)'}
            </label>
            <input
              id="repo-connect-name"
              type="text"
              value={repoName}
              onChange={(e) => setRepoName(e.target.value)}
              placeholder={isUr ? 'مثلاً: CricScorer Repo' : 'e.g. CricScorer Repo'}
              dir="auto"
              className="w-full min-h-[42px] rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:bg-white focus:outline-none"
            />
          </div>

          {sourceType === 'github' ? (
            <>
              <div key="repo-url-field" className="md:col-span-5">
                <label
                  htmlFor="repo-connect-url"
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  {isUr ? 'GitHub ریپوزٹری لنک' : 'GitHub Repository URL'}
                </label>
                <input
                  id="repo-connect-url"
                  type="url"
                  value={repoUrl}
                  onChange={(e) => setRepoUrl(e.target.value)}
                  placeholder="https://github.com/owner/repository"
                  className="w-full min-h-[42px] rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:bg-white focus:outline-none"
                />
              </div>
              <div key="repo-branch-field" className="md:col-span-2">
                <label
                  htmlFor="repo-connect-branch"
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  {isUr ? 'برانچ (اختیاری)' : 'Branch (Optional)'}
                </label>
                <input
                  id="repo-connect-branch"
                  type="text"
                  value={branch}
                  onChange={(e) => setBranch(e.target.value)}
                  placeholder="main"
                  className="w-full min-h-[42px] rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:bg-white focus:outline-none"
                />
              </div>
            </>
          ) : (
            <>
              <div key="repo-upload-field" className="md:col-span-4">
                <label
                  htmlFor="repo-upload-files"
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  {isUr
                    ? 'کوڈ فائلز منتخب کریں (.ts, .js, .py...)'
                    : 'Select Code Files (.ts, .tsx, .js, .py...)'}
                </label>
                <input
                  id="repo-upload-files"
                  type="file"
                  multiple
                  accept=".ts,.tsx,.js,.jsx,.mjs,.py,.go,.java,.kt,.dart,.rb"
                  onChange={handleFilesSelected}
                  className="block w-full min-h-[42px] rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs text-slate-700 file:mr-2.5 file:rounded-md file:border-0 file:bg-emerald-700 file:px-2.5 file:py-1 file:text-xs file:font-semibold file:text-white"
                />
              </div>
              <div key="repo-path-field" className="md:col-span-3">
                <label
                  htmlFor="repo-manual-path"
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  {isUr ? 'یا فائل کا راستہ لکھیں' : 'Or Target File Path'}
                </label>
                <input
                  id="repo-manual-path"
                  type="text"
                  value={manualFilePath}
                  onChange={(e) => setManualFilePath(e.target.value)}
                  placeholder="src/scorer.ts"
                  className="w-full min-h-[42px] rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900 focus:border-emerald-700 focus:bg-white focus:outline-none"
                />
              </div>
            </>
          )}

          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={connecting}
              className="inline-flex w-full min-h-[42px] items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50"
            >
              <Code2 className="h-4 w-4" aria-hidden="true" />
              <span>
                {connecting
                  ? isUr
                    ? 'کنیکٹ جاری...'
                    : 'Connecting...'
                  : isUr
                    ? 'ریپوزٹری جوڑیں'
                    : 'Connect Repo'}
              </span>
            </button>
          </div>
        </div>

        {sourceType === 'uploaded_files' && (
          <div>
            <label
              htmlFor="repo-manual-code"
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              {isUr
                ? 'کوڈ براہِ راست پیسٹ کریں (اختیاری اگر فائل اپ لوڈ کی ہو)'
                : 'Paste Source Code Directly (Optional if files selected)'}
            </label>
            <textarea
              id="repo-manual-code"
              rows={4}
              value={manualFileCode}
              onChange={(e) => setManualFileCode(e.target.value)}
              placeholder="export function calculateRunRate(runs: number, balls: number) { return balls > 0 ? (runs * 6) / balls : 0; }"
              className="w-full rounded-lg border border-slate-300 bg-slate-50 p-3 font-mono text-xs text-slate-900 focus:border-emerald-700 focus:bg-white focus:outline-none"
            />
            {uploadedFiles.length > 0 && (
              <p className="mt-1 text-xs font-medium text-emerald-700">
                {uploadedFiles.length} file(s) staged for import
              </p>
            )}
          </div>
        )}
      </form>

      {connectError && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-800"
        >
          {connectError}
        </div>
      )}

      {/* Connected Repos Selector & Direct Inspector */}
      <div className="border-t border-slate-200 pt-5 space-y-5">
        {connectedRepos.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-4 py-6 text-center text-sm text-slate-500">
            {isUr
              ? 'ابھی کوئی ایپ ریپوزٹری کنیکٹ نہیں ہے۔ اوپر GitHub لنک یا کوڈ فائلز شامل کر کے ایجنٹ کو فنکشنز پڑھنے دیں۔'
              : 'No app repository connected yet. Connect a GitHub repository URL or upload/paste code files above to inspect functions and run updates.'}
          </div>
        ) : (
          <>
            {/* Repo Tabs */}
            <div className="flex flex-wrap items-center gap-2">
              {connectedRepos.map((repo) => {
                const isSelected = activeRepo?.id === repo.id;
                return (
                  <button
                    key={repo.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => {
                      setSelectedRepoId(repo.id);
                      setInspectedFile(null);
                      setTargetFilePath(repo.filePaths[0] || '');
                    }}
                    className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                      isSelected
                        ? 'border-emerald-700 bg-emerald-50 text-emerald-950'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <FolderGit2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{repo.name}</span>
                    <span className="font-mono text-[11px] text-slate-500">
                      {repo.functions.length} fns
                    </span>
                  </button>
                );
              })}
            </div>

            {activeRepo && (
              <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 sm:p-5 space-y-5">
                {/* Active Repo Summary Header */}
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display text-lg font-bold text-slate-950">
                        {activeRepo.name}
                      </h3>
                      <span className="rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-800">
                        {activeRepo.sourceType === 'github' ? 'GitHub' : 'Code Repo'} ·{' '}
                        {activeRepo.branch}
                      </span>
                    </div>
                      <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-600">
                      <span>
                        {activeRepo.filesCount}{' '}
                        {isUr ? 'فائلیں' : 'files'} · {activeRepo.functions.length}{' '}
                        {isUr ? 'پڑھے گئے فنکشنز' : 'parsed functions'} ·{' '}
                        {activeRepo.workingRelations?.length ?? 0}{' '}
                        {isUr ? 'ورکنگ ریلیشنز' : 'working relations'}
                      </span>
                      {activeRepo.isolatedNamespace && (
                        <span className="inline-flex items-center gap-1 font-mono text-[11px] text-emerald-800">
                          <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                          <span>Vault: {activeRepo.isolatedNamespace}</span>
                        </span>
                      )}
                      {sanitizeDisplayHref(activeRepo.repoUrl) && (
                        <a
                          href={sanitizeDisplayHref(activeRepo.repoUrl)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-mono text-emerald-800 hover:underline"
                        >
                          <span>{activeRepo.repoUrl}</span>
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>
                      )}
                    </div>
                    {(activeRepo.architectureNotesUr ||
                      activeRepo.architectureNotesEn) && (
                      <p className="mt-1.5 text-xs text-slate-600" dir="auto">
                        {isUr
                          ? activeRepo.architectureNotesUr ||
                            activeRepo.architectureNotesEn
                          : activeRepo.architectureNotesEn ||
                            activeRepo.architectureNotesUr}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {onCloneRepoAsSubApp && (
                      <button
                        type="button"
                        disabled={cloningRepoId === activeRepo.id}
                        onClick={async () => {
                          setCloningRepoId(activeRepo.id);
                          try {
                            await onCloneRepoAsSubApp(activeRepo.id);
                          } finally {
                            setCloningRepoId(null);
                          }
                        }}
                        aria-label={`Clone repository ${activeRepo.name} as sub-app`}
                        className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                      >
                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          {cloningRepoId === activeRepo.id
                            ? '...'
                            : isUr
                              ? 'بطور ایپ چلائیں'
                              : 'Clone as App'}
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={syncingId === activeRepo.id}
                      onClick={async () => {
                        setSyncingId(activeRepo.id);
                        try {
                          await onSyncRepo(activeRepo.id);
                        } finally {
                          setSyncingId(null);
                        }
                      }}
                      aria-label={`Sync repository ${activeRepo.name}`}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${
                          syncingId === activeRepo.id ? 'animate-spin' : ''
                        }`}
                        aria-hidden="true"
                      />
                      <span>{isUr ? 'ری سنک' : 'Re-Sync'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setInspectedFile(null);
                        setTargetFilePath('');
                        onDisconnectRepo(activeRepo.id);
                      }}
                      aria-label={`Disconnect repository ${activeRepo.name}`}
                      className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{isUr ? 'منقطع کریں' : 'Disconnect'}</span>
                    </button>
                  </div>
                </div>

                {/* Goal-Driven Repository Action Bar */}
                <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                  <div className="text-xs font-semibold uppercase tracking-wide text-emerald-800">
                    {isUr
                      ? 'کمانڈ / مقصد کے مطابق تقابلی جائزہ یا نیا اپڈیٹ'
                      : 'Goal-Driven Comparative Review or Code Update'}
                  </div>
                  <div className="grid grid-cols-1 gap-2.5 md:grid-cols-12">
                    <div className="md:col-span-6">
                      <label htmlFor="repo-task-goal" className="sr-only">
                        Repository Command Goal
                      </label>
                      <input
                        id="repo-task-goal"
                        type="text"
                        value={taskGoal}
                        onChange={(e) => setTaskGoal(e.target.value)}
                        placeholder={
                          isUr
                            ? 'مقصد لکھیں (نیا اپڈیٹ یا تقابلی جائزہ)...'
                            : 'Goal (e.g. Add boundary rate fn or compare)...'
                        }
                        dir="auto"
                        className="w-full min-h-[42px] rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:bg-white focus:outline-none"
                      />
                    </div>
                    <div className="md:col-span-3">
                      <select
                        aria-label={isUr ? 'ٹارگٹ فائل' : 'Target repository file'}
                        value={targetFilePath || activeRepo.filePaths[0] || ''}
                        onChange={(e) => setTargetFilePath(e.target.value)}
                        className="w-full min-h-[42px] rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-2 font-mono text-xs text-slate-800 focus:outline-none"
                      >
                        {activeRepo.filePaths.map((fp) => (
                          <option key={fp} value={fp}>
                            {fp}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="md:col-span-3 flex items-center gap-2">
                      <button
                        type="button"
                        disabled={runningTaskMode !== null}
                        onClick={() => handleRunTask('compare')}
                        className="inline-flex flex-1 min-h-[42px] items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
                      >
                        <GitCompare className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          {runningTaskMode === 'compare'
                            ? '...'
                            : isUr
                              ? 'تقابلی جائزہ'
                              : 'Compare'}
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={runningTaskMode !== null}
                        onClick={() => handleRunTask('update')}
                        className="inline-flex flex-1 min-h-[42px] items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                      >
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          {runningTaskMode === 'update'
                            ? '...'
                            : isUr
                              ? 'اپڈیٹ شامل کریں'
                              : 'Add Update'}
                        </span>
                      </button>
                    </div>
                  </div>
                  {taskError && (
                    <div
                      role="alert"
                      className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800"
                    >
                      {taskError}
                    </div>
                  )}
                </div>

                {/* Direct Functions & Source File Viewer */}
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                  {/* Parsed Functions List */}
                  <div className="lg:col-span-6 rounded-xl border border-slate-200 bg-white p-4">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-700">
                        {isUr
                          ? `براہِ راست پڑھے گئے فنکشنز (${filteredFunctions.length})`
                          : `Directly Read Functions (${filteredFunctions.length})`}
                      </h4>
                      <input
                        type="text"
                        value={fnFilter}
                        onChange={(e) => setFnFilter(e.target.value)}
                        aria-label="Filter functions"
                        placeholder={isUr ? 'تلاش کریں...' : 'Filter...'}
                        className="w-32 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs focus:border-emerald-700 focus:outline-none"
                      />
                    </div>
                    {filteredFunctions.length === 0 ? (
                      <p className="mt-3 text-xs text-slate-500">
                        {isUr
                          ? 'کوئی فنکشن نہیں ملا۔'
                          : 'No matching functions found.'}
                      </p>
                    ) : (
                      <ul className="mt-3 max-h-64 space-y-1.5 overflow-y-auto pr-1">
                        {filteredFunctions.slice(0, 40).map((fn) => (
                          <li key={fn.id}>
                            <button
                              type="button"
                              onClick={() =>
                                handleInspectFile(activeRepo.id, fn.filePath)
                              }
                              className="w-full rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-left transition-colors hover:border-emerald-400 hover:bg-emerald-50/40"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono text-xs font-semibold text-slate-900 truncate">
                                  {fn.name}({fn.params})
                                </span>
                                <span className="rounded bg-slate-200/70 px-1.5 py-0.5 font-mono text-[10px] text-slate-700 shrink-0">
                                  {fn.kind}
                                </span>
                              </div>
                              <div className="mt-0.5 font-mono text-[11px] text-slate-500 truncate">
                                {fn.filePath}:{fn.line}
                              </div>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  {/* Files & Live Code Viewer */}
                  <div className="lg:col-span-6 rounded-xl border border-slate-200 bg-white p-4">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-700">
                        {inspectedFile
                          ? inspectedFile.filePath
                          : isUr
                            ? `ریپوزٹری فائلیں (${activeRepo.filePaths.length})`
                            : `Repository Files (${activeRepo.filePaths.length})`}
                      </h4>
                      {inspectedFile && (
                        <button
                          type="button"
                          onClick={() => setInspectedFile(null)}
                          className="text-[11px] font-semibold text-emerald-800 hover:underline"
                        >
                          {isUr ? 'تمام فائلیں' : 'All Files'}
                        </button>
                      )}
                    </div>

                    {loadingFile ? (
                      <p className="mt-3 text-xs text-slate-500">Loading source...</p>
                    ) : inspectedFile ? (
                      <pre className="mt-3 max-h-64 overflow-auto rounded-lg bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-emerald-100">
                        {inspectedFile.content}
                      </pre>
                    ) : (
                      <ul className="mt-3 max-h-64 space-y-1.5 overflow-y-auto pr-1">
                        {activeRepo.filePaths.map((fp) => (
                          <li key={fp}>
                            <button
                              type="button"
                              onClick={() => handleInspectFile(activeRepo.id, fp)}
                              className="flex w-full items-center gap-2 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-left font-mono text-xs text-slate-800 hover:border-emerald-400 hover:bg-emerald-50/40"
                            >
                              <FileCode2
                                className="h-3.5 w-3.5 text-emerald-700 shrink-0"
                                aria-hidden="true"
                              />
                              <span className="truncate">{fp}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>

                {/* Isolated Working Relations & Per-Repo Persistent Memory Notes */}
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                  {/* Working Relations */}
                  <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-4">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-700">
                        <GitBranch
                          className="h-3.5 w-3.5 text-emerald-700"
                          aria-hidden="true"
                        />
                        <span>
                          {isUr
                            ? `الگ ورکنگ ریلیشنز (${activeRepo.workingRelations?.length ?? 0})`
                            : `Isolated Working Relations (${activeRepo.workingRelations?.length ?? 0})`}
                        </span>
                      </h4>
                      <span className="font-mono text-[10px] text-slate-500">
                        {activeRepo.name} only
                      </span>
                    </div>
                    {(activeRepo.workingRelations?.length ?? 0) === 0 ? (
                      <p className="mt-3 text-xs text-slate-500">
                        {isUr
                          ? 'فائلیں اور فنکشنز اس ریپوزٹری کے الگ والٹ میں محفوظ ہیں۔'
                          : 'Files and functions are stored independently inside this repository vault.'}
                      </p>
                    ) : (
                      <ul className="mt-3 max-h-56 space-y-1.5 overflow-y-auto pr-1">
                        {activeRepo.workingRelations!.map((rel, idx) => (
                          <li
                            key={`${rel.source}_${rel.target}_${idx}`}
                            className="rounded-lg border border-emerald-100 bg-emerald-50/40 px-3 py-2 text-xs"
                          >
                            <div className="font-mono font-semibold text-emerald-950 break-words">
                              {rel.source} ──[{rel.relation}]──▶ {rel.target}
                            </div>
                            <div className="mt-0.5 text-[11px] text-slate-600" dir="auto">
                              {isUr ? rel.descriptionUr : rel.descriptionEn}
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  {/* Per-Repo Isolated Memory Notes */}
                  <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-4 flex flex-col justify-between gap-3">
                    <div>
                      <h4 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-700">
                        <ShieldCheck
                          className="h-3.5 w-3.5 text-emerald-700"
                          aria-hidden="true"
                        />
                        <span>
                          {isUr
                            ? `ریپوزٹری کی الگ یادداشت (${activeRepo.memoryNotes?.length ?? 0})`
                            : `Repo-Scoped Memory Notes (${activeRepo.memoryNotes?.length ?? 0})`}
                        </span>
                      </h4>
                      {(activeRepo.memoryNotes?.length ?? 0) === 0 ? (
                        <p className="mt-2.5 text-xs text-slate-500">
                          {isUr
                            ? 'اس ریپوزٹری کی ورکنگ سمجھنے کے لیے الگ نوٹ محفوظ کریں (دوسری ایپس سے الگ رہے گا)۔'
                            : 'Pin permanent notes strictly for this repo without mixing with other apps.'}
                        </p>
                      ) : (
                        <ul className="mt-2.5 max-h-40 space-y-1.5 overflow-y-auto pr-1">
                          {activeRepo.memoryNotes!.map((noteItem, nIdx) => (
                            <li
                              key={`${nIdx}_${noteItem.slice(0, 12)}`}
                              className="flex items-start justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-800"
                            >
                              <span dir="auto" className="break-words">
                                {noteItem}
                              </span>
                              <button
                                type="button"
                                aria-label={`Remove repo note ${nIdx + 1}`}
                                disabled={savingRepoNote}
                                onClick={async () => {
                                  setSavingRepoNote(true);
                                  setTaskError(null);
                                  try {
                                    await onUpdateRepoMemoryNote({
                                      repoId: activeRepo.id,
                                      action: 'remove',
                                      noteIndex: nIdx,
                                    });
                                  } catch (err) {
                                    setTaskError(
                                      err instanceof Error
                                        ? err.message
                                        : 'Failed to remove repository note'
                                    );
                                  } finally {
                                    setSavingRepoNote(false);
                                  }
                                }}
                                className="text-slate-400 hover:text-red-700 shrink-0"
                              >
                                <X className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="flex items-center gap-2 border-t border-slate-100 pt-2.5">
                      <label
                        htmlFor={`repo-note-${activeRepo.id}`}
                        className="sr-only"
                      >
                        Isolated memory note for {activeRepo.name}
                      </label>
                      <input
                        id={`repo-note-${activeRepo.id}`}
                        type="text"
                        value={repoNoteDrafts[activeRepo.id] ?? ''}
                        onChange={(e) =>
                          setRepoNoteDrafts((prev) => ({
                            ...prev,
                            [activeRepo.id]: e.target.value,
                          }))
                        }
                        placeholder={
                          isUr
                            ? `${activeRepo.name} کا الگ اصول یا نوٹ...`
                            : `Pin rule for ${activeRepo.name}...`
                        }
                        dir="auto"
                        className="flex-1 min-h-[38px] rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-700 focus:bg-white focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={
                          savingRepoNote ||
                          !(repoNoteDrafts[activeRepo.id] ?? '').trim()
                        }
                        onClick={async () => {
                          const draft = (repoNoteDrafts[activeRepo.id] ?? '').trim();
                          if (!draft) return;
                          setSavingRepoNote(true);
                          setTaskError(null);
                          try {
                            await onUpdateRepoMemoryNote({
                              repoId: activeRepo.id,
                              action: 'add',
                              note: draft,
                            });
                            setRepoNoteDrafts((prev) => ({
                              ...prev,
                              [activeRepo.id]: '',
                            }));
                          } catch (err) {
                            setTaskError(
                              err instanceof Error
                                ? err.message
                                : 'Failed to save repository note'
                            );
                          } finally {
                            setSavingRepoNote(false);
                          }
                        }}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40 shrink-0"
                      >
                        <BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{isUr ? 'محفوظ' : 'Save'}</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Latest Goal-Driven Comparative Review */}
                {activeRepo.lastComparison && (
                  <div className="rounded-xl border border-emerald-200 bg-white p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs font-semibold uppercase tracking-wide text-emerald-800">
                        {isUr ? 'تقابلی جائزہ رپورٹ' : 'Comparative Review Report'}
                      </div>
                      <span className="text-[11px] text-slate-500" dir="auto">
                        Goal: {activeRepo.lastComparison.goal}
                      </span>
                    </div>
                    <p className="text-sm text-slate-800" dir="auto">
                      {isUr
                        ? activeRepo.lastComparison.summaryUr
                        : activeRepo.lastComparison.summaryEn}
                    </p>
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-3 text-xs">
                      <div className="rounded-lg bg-slate-50 p-3">
                        <div className="font-semibold text-emerald-800">
                          {isUr ? 'ریپوزٹری کی خوبیاں' : 'Repo Strengths'}
                        </div>
                        <ul className="mt-1 list-disc pl-4 space-y-1 text-slate-700">
                          {activeRepo.lastComparison.repoStrengths.map((s, i) => (
                            <li key={i}>{s}</li>
                          ))}
                        </ul>
                      </div>
                      <div className="rounded-lg bg-slate-50 p-3">
                        <div className="font-semibold text-amber-800">
                          {isUr ? 'نشاندہی شدہ کمیاں' : 'Gaps vs CricAgent'}
                        </div>
                        <ul className="mt-1 list-disc pl-4 space-y-1 text-slate-700">
                          {activeRepo.lastComparison.repoGaps.map((g, i) => (
                            <li key={i}>{g}</li>
                          ))}
                        </ul>
                      </div>
                      <div className="rounded-lg bg-slate-50 p-3">
                        <div className="font-semibold text-slate-900">
                          {isUr ? 'تجویز کردہ اپڈیٹس' : 'Recommended Updates'}
                        </div>
                        <ul className="mt-1 list-disc pl-4 space-y-1 text-slate-700">
                          {activeRepo.lastComparison.recommendedUpdates.map((u, i) => (
                            <li key={i}>{u}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                    {activeRepo.lastComparison.recommendedUpdates[0] && (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() =>
                            onSendGapToUpgrade(
                              `Adopt or upgrade feature compared from repo ${activeRepo.name}: ${activeRepo.lastComparison!.recommendedUpdates[0]}`
                            )
                          }
                          className="text-xs font-semibold text-emerald-800 hover:underline"
                        >
                          {isUr
                            ? 'اسے ہماری ایپ کے اپ گریڈ میں بدلیں →'
                            : 'Adopt into CricAgent Self-Upgrade →'}
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Applied Repository Code Updates */}
                {activeRepo.updates.length > 0 && (
                  <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                    <div className="text-xs font-semibold uppercase tracking-wide text-slate-700">
                      {isUr
                        ? `شامل کردہ کوڈ اپڈیٹس (${activeRepo.updates.length})`
                        : `Applied Repository Updates (${activeRepo.updates.length})`}
                    </div>
                    <div className="space-y-3">
                      {activeRepo.updates.slice(0, 4).map((upd) => (
                        <div
                          key={upd.id}
                          className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs space-y-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono font-semibold text-emerald-900">
                              {upd.filePath}
                            </span>
                            <span className="text-slate-500" dir="auto">
                              Goal: {upd.goal}
                            </span>
                          </div>
                          <p className="text-slate-800" dir="auto">
                            {isUr ? upd.summaryUr : upd.summaryEn}
                          </p>
                          <pre className="max-h-40 overflow-auto rounded bg-slate-950 p-2.5 font-mono text-[11px] text-emerald-100">
                            {upd.afterPreview}
                          </pre>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
};

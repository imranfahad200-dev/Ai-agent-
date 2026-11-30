import React, { useState } from 'react';
import {
  ArrowUpRight,
  Database,
  ExternalLink,
  Globe,
  ImagePlus,
  Link2,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import type {
  BenchmarkApp,
  ConnectedRepo,
  LanguageMode,
  LinkedApp,
  LinkedAppType,
  RepoSourceType,
} from '../types/cricket';
import { sanitizeDisplayHref } from '../utils/appConnectorHelpers';
import { RepoConnectorSection } from './RepoConnectorSection';

interface BenchmarksViewProps {
  benchmarks: BenchmarkApp[];
  linkedApps: LinkedApp[];
  connectedRepos: ConnectedRepo[];
  language: LanguageMode;
  onAnalyzeApp: (appName: string) => Promise<void>;
  onLinkApp: (payload: {
    name?: string;
    connectionType: LinkedAppType;
    sourceUrl?: string;
    imageBase64?: string;
    imageMimeType?: string;
  }) => Promise<void>;
  onSyncLinkedApp: (appId: string) => Promise<void>;
  onUnlinkApp: (appId: string) => Promise<void>;
  onConnectRepo: (payload: {
    name?: string;
    sourceType: RepoSourceType;
    repoUrl?: string;
    branch?: string;
    files?: Array<{ path: string; content: string }>;
  }) => Promise<void>;
  onSyncRepo: (repoId: string) => Promise<void>;
  onDisconnectRepo: (repoId: string) => Promise<void>;
  onRunRepoTask: (payload: {
    repoId: string;
    mode: 'compare' | 'update';
    goal: string;
    targetFilePath?: string;
  }) => Promise<void>;
  onSendGapToUpgrade: (instruction: string) => Promise<void>;
}

export const BenchmarksView: React.FC<BenchmarksViewProps> = ({
  benchmarks,
  linkedApps,
  connectedRepos,
  language,
  onAnalyzeApp,
  onLinkApp,
  onSyncLinkedApp,
  onUnlinkApp,
  onConnectRepo,
  onSyncRepo,
  onDisconnectRepo,
  onRunRepoTask,
  onSendGapToUpgrade,
}) => {
  const [appInput, setAppInput] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [upgradingId, setUpgradingId] = useState<string | null>(null);

  const [connType, setConnType] = useState<LinkedAppType>('url');
  const [linkName, setLinkName] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [imageMimeType, setImageMimeType] = useState<string>('image/png');
  const [imageFileName, setImageFileName] = useState<string>('');
  const [linkingApp, setLinkingApp] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [syncingId, setSyncingId] = useState<string | null>(null);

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

  const handleScreenshotChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setLinkError(
        language === 'ur'
          ? 'اسکرین شاٹ 5MB سے کم ہونا چاہیے۔'
          : 'Screenshot file must be smaller than 5MB.'
      );
      return;
    }
    setLinkError(null);
    setImageFileName(file.name);
    setImageMimeType(file.type || 'image/png');
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        setImageBase64(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleLinkSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (linkingApp) return;

    if (connType !== 'screenshot' && !linkUrl.trim()) {
      setLinkError(
        language === 'ur'
          ? 'براہِ کرم ایپ کا درست URL درج کریں۔'
          : 'Please enter a valid app or API URL.'
      );
      return;
    }

    if (connType === 'screenshot' && !imageBase64) {
      setLinkError(
        language === 'ur'
          ? 'براہِ کرم ایپ کا اسکرین شاٹ منتخب کریں۔'
          : 'Please choose an app screenshot image first.'
      );
      return;
    }

    setLinkingApp(true);
    setLinkError(null);
    try {
      await onLinkApp({
        name: linkName.trim() || undefined,
        connectionType: connType,
        sourceUrl: connType !== 'screenshot' ? linkUrl.trim() : undefined,
        imageBase64: connType === 'screenshot' ? imageBase64 ?? undefined : undefined,
        imageMimeType: connType === 'screenshot' ? imageMimeType : undefined,
      });
      setLinkName('');
      setLinkUrl('');
      setImageBase64(null);
      setImageFileName('');
    } catch (err) {
      setLinkError(
        err instanceof Error ? err.message : 'Failed to link external app'
      );
    } finally {
      setLinkingApp(false);
    }
  };

  const handleSync = async (appId: string) => {
    setSyncingId(appId);
    setLinkError(null);
    try {
      await onSyncLinkedApp(appId);
    } catch (err) {
      setLinkError(
        err instanceof Error ? err.message : 'Could not sync linked app'
      );
    } finally {
      setSyncingId(null);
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
      {/* App Repository Connector (Read Functions, Compare & Add Goal Updates) */}
      <RepoConnectorSection
        connectedRepos={connectedRepos}
        language={language}
        onConnectRepo={onConnectRepo}
        onSyncRepo={onSyncRepo}
        onDisconnectRepo={onDisconnectRepo}
        onRunRepoTask={onRunRepoTask}
        onSendGapToUpgrade={onSendGapToUpgrade}
      />

      {/* External App Connector & Linked Apps Registry */}
      <section
        aria-label="External App Connector"
        className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-6"
      >
        <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700">
              <Link2 className="h-4 w-4" aria-hidden="true" />
              <span>
                {language === 'ur'
                  ? `ایپ کنیکٹر · ${linkedApps.length} لنکڈ ایپس`
                  : `App Connector · ${linkedApps.length} Linked Apps`}
              </span>
            </div>
            <h1 className="mt-1 font-display text-2xl font-bold text-slate-950">
              {language === 'ur'
                ? 'کسی بھی ایپ کو لنک کریں اور سمجھیں'
                : 'Link & Understand Any External App'}
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              {language === 'ur'
                ? 'کسی بھی ویب ایپ، پلے اسٹور لنک، اسکرین شاٹ یا لائیو JSON API فیڈ کو ایجنٹ سے جوڑیں تاکہ وہ اس کے فیچرز سمجھ کر یہاں لنکڈ ایپس دکھائے۔'
                : 'Connect any web app URL, app store page, UI screenshot, or public JSON API feed so the agent inspects it and keeps track of all linked apps.'}
            </p>
          </div>
        </div>

        {/* Mode Selector Tabs */}
        <div
          role="group"
          aria-label="Connection Mode"
          className="inline-flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-slate-50 p-1.5"
        >
          {(
            [
              {
                id: 'url',
                labelEn: 'App / Web URL',
                labelUr: 'ایپ / ویب URL',
                icon: Globe,
              },
              {
                id: 'screenshot',
                labelEn: 'App Screenshot',
                labelUr: 'اسکرین شاٹ اپ لوڈ',
                icon: ImagePlus,
              },
              {
                id: 'api_feed',
                labelEn: 'JSON / API Feed',
                labelUr: 'لائیو API / JSON فیڈ',
                icon: Database,
              },
            ] as const
          ).map((mode) => {
            const Icon = mode.icon;
            const active = connType === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setConnType(mode.id);
                  setLinkError(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-emerald-700 text-white shadow-sm'
                    : 'text-slate-700 hover:bg-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{language === 'ur' ? mode.labelUr : mode.labelEn}</span>
              </button>
            );
          })}
        </div>

        {/* Connector Form */}
        <form
          onSubmit={handleLinkSubmit}
          className="grid grid-cols-1 gap-3 md:grid-cols-12 items-end"
        >
          <div className="md:col-span-3">
            <label
              htmlFor="link-app-name"
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              {language === 'ur' ? 'ایپ کا نام (اختیاری)' : 'App Name (Optional)'}
            </label>
            <input
              id="link-app-name"
              type="text"
              value={linkName}
              onChange={(e) => setLinkName(e.target.value)}
              placeholder={
                language === 'ur' ? 'مثلاً: Cricbuzz' : 'e.g. Cricbuzz'
              }
              dir="auto"
              className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:bg-white focus:outline-none"
            />
          </div>

          {connType !== 'screenshot' ? (
            <div className="md:col-span-6">
              <label
                htmlFor="link-app-url"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                {connType === 'api_feed'
                  ? language === 'ur'
                    ? 'پبلک JSON / API فیڈ لنک'
                    : 'Public JSON / API Endpoint URL'
                  : language === 'ur'
                    ? 'ایپ ویب سائٹ یا پلے اسٹور لنک (URL)'
                    : 'App Website or Play Store URL'}
              </label>
              <input
                id="link-app-url"
                type="url"
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                placeholder={
                  connType === 'api_feed'
                    ? 'https://api.example.com/cricket/live.json'
                    : 'https://www.cricbuzz.com/'
                }
                className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:bg-white focus:outline-none"
              />
            </div>
          ) : (
            <div className="md:col-span-6">
              <label
                htmlFor="link-app-screenshot"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                {language === 'ur'
                  ? 'ایپ اسکرین شاٹ (PNG / JPG / WebP)'
                  : 'App Screenshot Image (PNG / JPG / WebP)'}
              </label>
              <input
                id="link-app-screenshot"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleScreenshotChange}
                className="block w-full min-h-[44px] rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-700 file:mr-3 file:rounded-md file:border-0 file:bg-emerald-700 file:px-3 file:py-1 file:text-xs file:font-semibold file:text-white"
              />
              {imageFileName && (
                <p className="mt-1 text-[11px] text-emerald-700">
                  {imageFileName}
                </p>
              )}
            </div>
          )}

          <div className="md:col-span-3">
            <button
              type="submit"
              disabled={linkingApp}
              className="inline-flex w-full min-h-[44px] items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-50"
            >
              <Link2 className="h-4 w-4" aria-hidden="true" />
              <span>
                {linkingApp
                  ? language === 'ur'
                    ? 'لنک اور تجزیہ جاری...'
                    : 'Linking & Analyzing...'
                  : language === 'ur'
                    ? 'ایپ لنک اور سمجھیں'
                    : 'Link & Understand App'}
              </span>
            </button>
          </div>
        </form>

        {linkError && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-800"
          >
            {linkError}
          </div>
        )}

        {/* Linked Apps List */}
        <div className="border-t border-slate-200 pt-5">
          <h2 className="font-display text-base font-bold text-slate-950">
            {language === 'ur'
              ? `لنکڈ ایپس کی فہرست (${linkedApps.length})`
              : `Currently Linked Apps (${linkedApps.length})`}
          </h2>

          {linkedApps.length === 0 ? (
            <div className="mt-3 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-4 py-6 text-center text-sm text-slate-500">
              {language === 'ur'
                ? 'ابھی کوئی ایپ لنک نہیں کی گئی۔ اوپر کسی بھی ایپ کا URL، اسکرین شاٹ یا API فیڈ ڈال کر لنک کریں۔'
                : 'No external apps are linked yet. Connect an app URL, screenshot, or JSON API feed above to inspect and track it here.'}
            </div>
          ) : (
            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
              {linkedApps.map((app) => {
                const safeHref = sanitizeDisplayHref(app.sourceUrl);
                return (
                  <article
                    key={app.id}
                    aria-label={`Linked App: ${app.name}`}
                    className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/60 p-4"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-display text-base font-bold text-slate-950">
                              {app.name}
                            </h3>
                            <span className="rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-800">
                              {app.connectionType} · Linked
                            </span>
                          </div>
                          <div className="mt-0.5 text-xs text-slate-500">
                            {app.category}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {app.connectionType !== 'screenshot' && (
                            <button
                              type="button"
                              onClick={() => handleSync(app.id)}
                              disabled={syncingId === app.id}
                              aria-label={`Sync ${app.name}`}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                            >
                              <RefreshCw
                                className={`h-3 w-3 ${
                                  syncingId === app.id ? 'animate-spin' : ''
                                }`}
                                aria-hidden="true"
                              />
                              <span>{language === 'ur' ? 'سنک' : 'Sync'}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onUnlinkApp(app.id)}
                            aria-label={`Unlink ${app.name}`}
                            className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-2 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50"
                          >
                            <Trash2 className="h-3 w-3" aria-hidden="true" />
                            <span>
                              {language === 'ur' ? 'ختم کریں' : 'Unlink'}
                            </span>
                          </button>
                        </div>
                      </div>

                      {safeHref && (
                        <a
                          href={safeHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-2 inline-flex max-w-full items-center gap-1 text-xs font-mono text-emerald-800 hover:underline truncate"
                        >
                          <span className="truncate">{safeHref}</span>
                          <ExternalLink
                            className="h-3 w-3 shrink-0"
                            aria-hidden="true"
                          />
                        </a>
                      )}

                      <p
                        className="mt-2.5 text-sm leading-relaxed text-slate-700"
                        dir="auto"
                      >
                        {language === 'ur'
                          ? app.understoodSummaryUr
                          : app.understoodSummaryEn}
                      </p>

                      {app.detectedFeatures.length > 0 && (
                        <div className="mt-3">
                          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                            {language === 'ur'
                              ? 'سمجھے گئے فیچرز:'
                              : 'Understood Features:'}
                          </div>
                          <ul className="mt-1 list-disc pl-4 text-xs text-slate-700 space-y-0.5">
                            {app.detectedFeatures.map((feat, idx) => (
                              <li key={idx}>{feat}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>

                    <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-200/80 pt-2.5 text-[11px] text-slate-500">
                      <span>
                        {language === 'ur' ? 'آخری سنک:' : 'Last synced:'}{' '}
                        {new Date(app.lastSyncedAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                      {app.gapsVsUs[0] && (
                        <button
                          type="button"
                          onClick={() =>
                            onSendGapToUpgrade(
                              `Adopt or outperform feature gap from linked app ${app.name}: ${app.gapsVsUs[0]}`
                            )
                          }
                          className="font-semibold text-emerald-800 hover:underline"
                        >
                          {language === 'ur'
                            ? 'اسے اپ گریڈ میں بدلیں →'
                            : 'Turn Gap into Upgrade →'}
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Quick Name-Based Benchmark Review */}
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-950">
            {language === 'ur'
              ? 'کرکٹ ایپس کا AI جائزہ اور تقابل'
              : 'Cricket App Benchmarks & Competitive Audit'}
          </h2>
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

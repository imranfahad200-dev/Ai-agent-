import React, { useState } from 'react';
import {
  CheckCircle2,
  Compass,
  ExternalLink,
  Globe,
  Link2,
  RefreshCw,
  Search,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import type {
  AgentSelfNeedsState,
  LanguageMode,
} from '../types/cricket';
import { sanitizeDisplayHref } from '../utils/appConnectorHelpers';

interface AgentSelfNeedsPanelProps {
  selfNeedsState: AgentSelfNeedsState | undefined;
  language: LanguageMode;
  onScanNeeds: (deepAiAudit?: boolean) => Promise<void>;
  onBrowserResearch: (payload: {
    query?: string;
    targetUrl?: string;
    needId?: string;
    autoLink?: boolean;
  }) => Promise<void>;
  onLinkNeed: (payload: {
    needId?: string;
    linkAs?: 'skill' | 'tool_upgrade' | 'app_url';
    customTitle?: string;
    sourceUrl?: string;
    researchLogId?: string;
  }) => Promise<void>;
  onDismissNeed: (
    needId: string,
    status: 'dismissed' | 'needed'
  ) => Promise<void>;
}

const priorityBadgeClass = (priority: 'high' | 'medium' | 'low'): string => {
  if (priority === 'high') {
    return 'border-amber-300 bg-amber-50 text-amber-900';
  }
  if (priority === 'medium') {
    return 'border-sky-200 bg-sky-50 text-sky-900';
  }
  return 'border-slate-200 bg-slate-100 text-slate-700';
};

export const AgentSelfNeedsPanel: React.FC<AgentSelfNeedsPanelProps> = ({
  selfNeedsState,
  language,
  onScanNeeds,
  onBrowserResearch,
  onLinkNeed,
  onDismissNeed,
}) => {
  const isUr = language === 'ur';
  const needs = selfNeedsState?.needs ?? [];
  const researchLogs = selfNeedsState?.researchLogs ?? [];
  const readinessScore = selfNeedsState?.readinessScore ?? 50;

  const [filterTab, setFilterTab] = useState<'all' | 'needed' | 'linked'>('all');
  const [browserQuery, setBrowserQuery] = useState('');
  const [browserUrl, setBrowserUrl] = useState('');

  const [scanning, setScanning] = useState<'quick' | 'deep' | null>(null);
  const [researchingKey, setResearchingKey] = useState<string | null>(null);
  const [linkingKey, setLinkingKey] = useState<string | null>(null);
  const [panelError, setPanelError] = useState<string | null>(null);
  const [panelNotice, setPanelNotice] = useState<string | null>(null);

  const visibleNeeds = needs.filter((n) => {
    if (n.status === 'dismissed') return false;
    if (filterTab === 'needed') return n.status === 'needed';
    if (filterTab === 'linked') return n.status === 'linked';
    return true;
  });

  const pendingCount = needs.filter((n) => n.status === 'needed').length;
  const linkedCount = needs.filter((n) => n.status === 'linked').length;

  const handleScan = async (deepAiAudit: boolean) => {
    if (scanning) return;
    setScanning(deepAiAudit ? 'deep' : 'quick');
    setPanelError(null);
    setPanelNotice(null);
    try {
      await onScanNeeds(deepAiAudit);
      setPanelNotice(
        isUr
          ? deepAiAudit
            ? 'AI نے ایجنٹ کی نئی ضروریات اور بہتری کے مواقع دریافت کر لیے ہیں۔'
            : 'ایجنٹ کی ضروریات کا اسٹیٹس تازہ کر دیا گیا ہے۔'
          : deepAiAudit
            ? 'Deep AI self-audit completed and added new improvement needs.'
            : 'Refreshed agent self-needs readiness status.'
      );
    } catch (err) {
      setPanelError(
        err instanceof Error ? err.message : 'Self-needs scan failed'
      );
    } finally {
      setScanning(null);
    }
  };

  const handleRunBrowser = async (
    payload: {
      query?: string;
      targetUrl?: string;
      needId?: string;
      autoLink?: boolean;
    },
    busyKey: string
  ) => {
    if (researchingKey || linkingKey) return;
    setResearchingKey(busyKey);
    setPanelError(null);
    setPanelNotice(null);
    try {
      await onBrowserResearch(payload);
      if (busyKey === 'main_form' || busyKey === 'main_autolink') {
        setBrowserQuery('');
        setBrowserUrl('');
      }
      setPanelNotice(
        isUr
          ? payload.autoLink
            ? 'براؤزر سے معلومات حاصل کر کے ضروری سکل/ٹول خودکار طور پر لنک کر دیا گیا۔'
            : 'براؤزر کے ذریعے تازہ معلومات اور ویب لنکس حاصل کر لیے گئے۔'
          : payload.autoLink
            ? 'Researched via live browser and auto-linked recommended capability.'
            : 'Browser research completed with verified web sources.'
      );
    } catch (err) {
      setPanelError(
        err instanceof Error ? err.message : 'Browser web research failed'
      );
    } finally {
      setResearchingKey(null);
    }
  };

  const handleLink = async (
    payload: {
      needId?: string;
      linkAs?: 'skill' | 'tool_upgrade' | 'app_url';
      customTitle?: string;
      sourceUrl?: string;
      researchLogId?: string;
    },
    busyKey: string
  ) => {
    if (linkingKey || researchingKey) return;
    setLinkingKey(busyKey);
    setPanelError(null);
    setPanelNotice(null);
    try {
      await onLinkNeed(payload);
      setPanelNotice(
        isUr
          ? 'ضروری سکل یا ٹول کامیابی سے ایجنٹ کے ساتھ لنک کر دیا گیا!'
          : 'Successfully linked needed skill/tool to the agent!'
      );
    } catch (err) {
      setPanelError(
        err instanceof Error ? err.message : 'Failed to link capability'
      );
    } finally {
      setLinkingKey(null);
    }
  };

  return (
    <section
      id="agent-self-needs-panel"
      aria-label={
        isUr
          ? 'ایجنٹ کی ضروریات، ویب براؤزر رسائی اور ٹول لنکنگ'
          : 'Agent Self-Needs, Browser Research & Tool Linking'
      }
      className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-6"
    >
      {/* Header & Readiness Metrics */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="space-y-1 max-w-2xl">
          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700">
            <Compass className="h-4 w-4" aria-hidden="true" />
            <span>
              {isUr
                ? 'خودکار ضروریات کا نظام · ویب براؤزر فعال'
                : 'Self-Needs & Web Browser Engine · Live Web Access Ready'}
            </span>
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-950">
            {isUr
              ? 'ایجنٹ کو مزید کیا درکار ہے؟ براؤزر ریسرچ اور ٹول لنکنگ'
              : 'What the Agent Needs Next — Browser Research & Self-Linking'}
          </h2>
          <p className="text-sm text-slate-600" dir="auto">
            {isUr
              ? 'ایجنٹ خود پہچانتا ہے کہ اسے مزید بہتر کام کرنے کے لیے کون سی سکلز، ٹولز یا معلومات درکار ہیں، براؤزر پر آن لائن ریسرچ کرتا ہے اور ضروری سکلز یا ٹولز کے ساتھ خود کو لنک کرتا ہے۔'
              : 'Tracks missing skills, tools, and live feeds the agent needs to perform better, researches documentation and insights on the web via browser grounding, and links itself with needed skills or tools.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2 text-center">
            <div className="text-[11px] font-medium text-emerald-800">
              {isUr ? 'تیاری کا اسکور' : 'Readiness'}
            </div>
            <div className="font-mono text-lg font-bold text-emerald-800 tabular-nums">
              {readinessScore}%
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-center">
            <div className="text-[11px] font-medium text-slate-500">
              {isUr ? 'درکار' : 'Needed'}
            </div>
            <div className="font-mono text-lg font-bold text-amber-700 tabular-nums">
              {pendingCount}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-center">
            <div className="text-[11px] font-medium text-slate-500">
              {isUr ? 'منسلک' : 'Linked'}
            </div>
            <div className="font-mono text-lg font-bold text-slate-900 tabular-nums">
              {linkedCount}
            </div>
          </div>
        </div>
      </div>

      {/* Browser Research Bar */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-emerald-800">
            <Globe className="h-4 w-4" aria-hidden="true" />
            <span>
              {isUr
                ? 'ایجنٹ ویب براؤزر رسائی (آن لائن سرچ اور صفحہ ریڈر)'
                : 'Agent Web Browser Access (Live Web Search & Page Reader)'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={scanning !== null}
              onClick={() => handleScan(false)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${scanning === 'quick' ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{isUr ? 'اسکین کریں' : 'Refresh Needs'}</span>
            </button>
            <button
              type="button"
              disabled={scanning !== null}
              onClick={() => handleScan(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {scanning === 'deep'
                  ? isUr
                    ? 'تجزیہ جاری...'
                    : 'Auditing...'
                  : isUr
                    ? 'AI ڈیپ سیلف آڈٹ'
                    : 'AI Deep Self-Audit'}
              </span>
            </button>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleRunBrowser(
              {
                query: browserQuery.trim() || undefined,
                targetUrl: browserUrl.trim() || undefined,
                autoLink: false,
              },
              'main_form'
            );
          }}
          className="grid grid-cols-1 gap-2.5 lg:grid-cols-12"
        >
          <div className="lg:col-span-5">
            <label htmlFor="agent-browser-query" className="sr-only">
              Browser research query
            </label>
            <input
              id="agent-browser-query"
              type="text"
              value={browserQuery}
              onChange={(e) => setBrowserQuery(e.target.value)}
              placeholder={
                isUr
                  ? 'ویب سے کیا معلومات تلاش کرنی ہیں؟ (مثلاً: ڈیتھ اوور کرکٹ ماڈلز)'
                  : 'Ask browser to research improvements (e.g. T20 death-over win models)...'
              }
              dir="auto"
              className="w-full min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
            />
          </div>
          <div className="lg:col-span-3">
            <label htmlFor="agent-browser-url" className="sr-only">
              Optional target webpage URL
            </label>
            <input
              id="agent-browser-url"
              type="url"
              value={browserUrl}
              onChange={(e) => setBrowserUrl(e.target.value)}
              placeholder="https://... (optional URL)"
              className="w-full min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-emerald-700 focus:outline-none"
            />
          </div>
          <div className="lg:col-span-4 flex flex-wrap sm:flex-nowrap items-center gap-2">
            <button
              type="submit"
              disabled={
                Boolean(researchingKey || linkingKey) ||
                (!browserQuery.trim() && !browserUrl.trim())
              }
              className="inline-flex flex-1 min-h-[42px] items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap"
            >
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {researchingKey === 'main_form'
                  ? isUr
                    ? 'تلاش جاری...'
                    : 'Browsing...'
                  : isUr
                    ? 'براؤز اور ریسرچ'
                    : 'Browse Web'}
              </span>
            </button>
            <button
              type="button"
              disabled={
                Boolean(researchingKey || linkingKey) ||
                (!browserQuery.trim() && !browserUrl.trim())
              }
              onClick={() =>
                void handleRunBrowser(
                  {
                    query: browserQuery.trim() || undefined,
                    targetUrl: browserUrl.trim() || undefined,
                    autoLink: true,
                  },
                  'main_autolink'
                )
              }
              className="inline-flex flex-1 min-h-[42px] items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap"
            >
              <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {researchingKey === 'main_autolink'
                  ? isUr
                    ? 'لنک جاری...'
                    : 'Linking...'
                  : isUr
                    ? 'ریسرچ اور لنک'
                    : 'Research & Link'}
              </span>
            </button>
          </div>
        </form>
      </div>

      {panelError && (
        <div
          role="alert"
          dir="auto"
          className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-medium text-red-800 break-words"
        >
          {panelError}
        </div>
      )}
      {panelNotice && (
        <div
          role="status"
          className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-900"
          dir="auto"
        >
          {panelNotice}
        </div>
      )}

      {/* Filter Bar for Discovered Self-Needs */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
          {isUr
            ? `شناخت شدہ ضروریات اور سکل/ٹول لنکس (${visibleNeeds.length})`
            : `Identified Needs & Self-Link Actions (${visibleNeeds.length})`}
        </h3>
        <div
          role="group"
          aria-label="Filter agent needs"
          className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1 text-xs"
        >
          {(
            [
              { id: 'all', labelEn: 'All', labelUr: 'سب' },
              {
                id: 'needed',
                labelEn: `Needed (${pendingCount})`,
                labelUr: `درکار (${pendingCount})`,
              },
              {
                id: 'linked',
                labelEn: `Linked (${linkedCount})`,
                labelUr: `منسلک (${linkedCount})`,
              },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              aria-pressed={filterTab === tab.id}
              onClick={() => setFilterTab(tab.id)}
              className={`rounded-md px-2.5 py-1 font-semibold transition-colors ${
                filterTab === tab.id
                  ? 'bg-emerald-700 text-white'
                  : 'text-slate-600 hover:bg-white'
              }`}
            >
              {isUr ? tab.labelUr : tab.labelEn}
            </button>
          ))}
        </div>
      </div>

      {/* Needs Cards Grid */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {visibleNeeds.map((need) => {
          const isLinked = need.status === 'linked';
          const isResearchingThis = researchingKey === `need_${need.id}`;
          const isLinkingThis = linkingKey === `link_${need.id}`;
          return (
            <article
              key={need.id}
              className={`flex flex-col justify-between rounded-xl border p-4 space-y-3 ${
                isLinked
                  ? 'border-emerald-200 bg-emerald-50/30'
                  : 'border-slate-200 bg-slate-50/70'
              }`}
            >
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${priorityBadgeClass(
                        need.priority
                      )}`}
                    >
                      {need.priority}
                    </span>
                    <span className="rounded border border-slate-200 bg-white px-2 py-0.5 font-mono text-[10px] font-medium text-slate-600">
                      {need.category}
                    </span>
                    {need.origin === 'ai' && (
                      <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                        AI Audit
                      </span>
                    )}
                  </div>

                  {isLinked ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{isUr ? 'منسلک' : 'Linked'}</span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void onDismissNeed(need.id, 'dismissed')}
                      aria-label={`Dismiss need ${need.title}`}
                      className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>

                <h4
                  className="font-display text-base font-semibold text-slate-950"
                  dir="auto"
                >
                  {isUr ? need.titleUr : need.title}
                </h4>
                <p
                  className="text-xs leading-relaxed text-slate-600"
                  dir="auto"
                >
                  {isUr ? need.reasonUr : need.reasonEn}
                </p>

                {need.linkedItemName && (
                  <div className="rounded-lg border border-emerald-200 bg-white px-3 py-1.5 text-xs font-medium text-emerald-900">
                    <span className="font-semibold">
                      {isUr ? 'لنک شدہ ٹول/سکل: ' : 'Linked to: '}
                    </span>
                    <span dir="auto">{need.linkedItemName}</span>
                  </div>
                )}

                {(need.researchSummaryEn || need.researchSummaryUr) && (
                  <div className="rounded-lg border border-slate-200 bg-white p-2.5 text-xs text-slate-700 space-y-1.5">
                    <div className="font-semibold text-emerald-800">
                      {isUr ? 'براؤزر ریسرچ کا خلاصہ:' : 'Browser Research Insight:'}
                    </div>
                    <p dir="auto">
                      {isUr
                        ? need.researchSummaryUr || need.researchSummaryEn
                        : need.researchSummaryEn}
                    </p>
                    {need.sourceUrls && need.sourceUrls.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {need.sourceUrls.slice(0, 3).map((src) => {
                          const safeHref = sanitizeDisplayHref(src.url);
                          if (!safeHref) return null;
                          return (
                            <a
                              key={safeHref}
                              href={safeHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800 hover:underline"
                            >
                              <span className="truncate max-w-[160px]">
                                {src.title}
                              </span>
                              <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                            </a>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 border-t border-slate-200/80 pt-3">
                <button
                  type="button"
                  disabled={Boolean(researchingKey || linkingKey)}
                  onClick={() =>
                    void handleRunBrowser(
                      { needId: need.id, query: need.searchQuery },
                      `need_${need.id}`
                    )
                  }
                  aria-label={`${isUr ? 'براؤزر ریسرچ' : 'Browse Info'}: ${need.title}`}
                  className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
                >
                  <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {isResearchingThis
                      ? isUr
                        ? 'سرچ جاری...'
                        : 'Browsing...'
                      : isUr
                        ? 'براؤزر ریسرچ'
                        : 'Browse Info'}
                  </span>
                </button>

                {!isLinked && (
                  <button
                    type="button"
                    disabled={Boolean(researchingKey || linkingKey)}
                    onClick={() =>
                      void handleLink(
                        {
                          needId: need.id,
                          linkAs:
                            need.recommendedActionType === 'tool_upgrade'
                              ? 'tool_upgrade'
                              : 'skill',
                        },
                        `link_${need.id}`
                      )
                    }
                    aria-label={`${
                      need.recommendedActionType === 'tool_upgrade'
                        ? isUr
                          ? 'ٹول لنک کریں'
                          : 'Link Tool'
                        : isUr
                          ? 'سکل لنک کریں'
                          : 'Link Skill'
                    }: ${need.title}`}
                    className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                  >
                    <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {isLinkingThis
                        ? isUr
                          ? 'لنک جاری...'
                          : 'Linking...'
                        : need.recommendedActionType === 'tool_upgrade'
                          ? isUr
                            ? 'ٹول لنک کریں'
                            : 'Link Tool'
                          : isUr
                            ? 'سکل لنک کریں'
                            : 'Link Skill'}
                    </span>
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {/* Browser Research History Feed */}
      {researchLogs.length > 0 && (
        <div className="border-t border-slate-200 pt-5 space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
            {isUr
              ? `براؤزر ریسرچ رپورٹس (${researchLogs.length})`
              : `Recent Browser Research Reports (${researchLogs.length})`}
          </h3>
          <div className="space-y-3">
            {researchLogs.slice(0, 4).map((log) => (
              <article
                key={log.id}
                className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 space-y-2.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-semibold text-slate-950" dir="auto">
                    {log.query}
                  </div>
                  <span className="font-mono text-[11px] text-slate-500">
                    {log.sources.length}{' '}
                    {isUr ? 'ویب ذرائع' : 'web sources'}
                  </span>
                </div>

                <p className="text-slate-700 leading-relaxed" dir="auto">
                  {isUr ? log.summaryUr : log.summaryEn}
                </p>

                {log.keyFindings.length > 0 && (
                  <ul className="list-disc pl-4 space-y-1 text-slate-600">
                    {log.keyFindings.map((f, idx) => (
                      <li key={idx} dir="auto">
                        {f}
                      </li>
                    ))}
                  </ul>
                )}

                {log.sources.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {log.sources.map((src) => {
                      const safeHref = sanitizeDisplayHref(src.url);
                      if (!safeHref) return null;
                      return (
                        <a
                          key={safeHref}
                          href={safeHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-emerald-800 hover:border-emerald-400"
                        >
                          <span className="truncate max-w-[200px]">
                            {src.title}
                          </span>
                          <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                        </a>
                      );
                    })}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 pt-2.5">
                  {log.linkedResultLabel ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {isUr ? 'لنک شدہ: ' : 'Linked: '}
                        {log.linkedResultLabel}
                      </span>
                    </span>
                  ) : (
                    <span className="text-slate-500">
                      {log.recommendedSkillsOrTools[0] || ''}
                    </span>
                  )}

                  {!log.linkedResultLabel && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={Boolean(researchingKey || linkingKey)}
                        onClick={() =>
                          void handleLink(
                            {
                              researchLogId: log.id,
                              needId: log.needId,
                              linkAs: 'skill',
                              customTitle: log.recommendedSkillsOrTools[0],
                            },
                            `log_skill_${log.id}`
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-md border border-emerald-700 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-50"
                      >
                        <Link2 className="h-3 w-3" aria-hidden="true" />
                        <span>{isUr ? 'سکل لنک کریں' : 'Link Skill'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(researchingKey || linkingKey)}
                        onClick={() =>
                          void handleLink(
                            {
                              researchLogId: log.id,
                              needId: log.needId,
                              linkAs: 'tool_upgrade',
                              customTitle: log.recommendedSkillsOrTools[0],
                            },
                            `log_tool_${log.id}`
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                      >
                        <Wrench className="h-3 w-3" aria-hidden="true" />
                        <span>{isUr ? 'ٹول بنائیں' : 'Build & Link Tool'}</span>
                      </button>
                    </div>
                  )}
                </div>
              </article>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};

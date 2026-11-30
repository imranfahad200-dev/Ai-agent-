import React from 'react';
import {
  Activity,
  BarChart3,
  Bot,
  Plus,
  Radio,
  Users,
} from 'lucide-react';
import type { LanguageMode, MatchState } from '../types/cricket';
import { UI_COPY } from '../utils/i18n';
import { PWAInstallButton } from './PWAInstallButton';

export type ActiveTab =
  | 'agent'
  | 'scorer'
  | 'broadcast'
  | 'players'
  | 'benchmarks';

interface TopNavProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  language: LanguageMode;
  onToggleLanguage: (lang: LanguageMode) => void;
  onOpenNewMatch: () => void;
  matches: MatchState[];
  activeMatchId: string;
  onSelectMatch: (id: string) => void;
  agentVersion: string;
}

export const TopNav: React.FC<TopNavProps> = ({
  activeTab,
  onSelectTab,
  language,
  onToggleLanguage,
  onOpenNewMatch,
  matches,
  activeMatchId,
  onSelectMatch,
  agentVersion,
}) => {
  const copy = UI_COPY[language];

  const tabs: Array<{
    id: ActiveTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'agent', label: copy.navAgent, icon: Bot },
    { id: 'scorer', label: copy.navScorer, icon: Activity },
    { id: 'broadcast', label: copy.navBroadcast, icon: Radio },
    { id: 'players', label: copy.navPlayers, icon: Users },
    { id: 'benchmarks', label: copy.navBenchmarks, icon: BarChart3 },
  ];

  return (
    <>
      {/* Desktop Top Bar — 3-Zone Contract */}
      <header className="hidden md:block border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-6 py-3.5">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => onSelectTab('agent')}
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 text-left hover:text-emerald-800 transition-colors"
          >
            {copy.brand}
          </button>

          {/* Zone 2: 5 concise single-line text nav links */}
          <nav
            aria-label="Primary"
            className="flex items-center gap-6 text-sm font-medium text-slate-600"
          >
            {tabs.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onSelectTab(tab.id)}
                  className={`py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'border-emerald-700 text-slate-950 font-semibold'
                      : 'border-transparent text-slate-600 hover:text-slate-950 hover:border-slate-300'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={onOpenNewMatch}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{copy.newMatch}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Compact Sticky Header (52px) */}
      <header className="sticky top-0 z-30 flex h-[52px] items-center justify-between border-b border-slate-200 bg-white/95 px-4 backdrop-blur-md md:hidden">
        <span className="font-display text-base font-bold tracking-tight text-slate-900 truncate">
          {copy.brand}
        </span>
        <button
          type="button"
          onClick={onOpenNewMatch}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap shrink-0"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{copy.newMatch}</span>
        </button>
      </header>

      {/* Workspace Sub-Toolbar (not sticky, holds match selector, language switch, PWA install) */}
      <div className="border-b border-slate-200 bg-slate-50">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-2.5 md:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <label
              htmlFor="active-match-select"
              className="text-xs font-medium text-slate-500 whitespace-nowrap shrink-0"
            >
              {copy.activeMatch}:
            </label>
            <select
              id="active-match-select"
              value={activeMatchId}
              onChange={(e) => onSelectMatch(e.target.value)}
              className="min-w-0 max-w-full sm:max-w-xs truncate rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-emerald-700 focus:outline-none"
            >
              {matches.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title} ({m.format})
                </option>
              ))}
            </select>
            <span className="hidden sm:inline text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap">
              · Agent v{agentVersion}
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div
              role="group"
              aria-label="Language"
              className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-0.5"
            >
              <button
                type="button"
                onClick={() => onToggleLanguage('en')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  language === 'en'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => onToggleLanguage('ur')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  language === 'ur'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                اردو
              </button>
            </div>
            <PWAInstallButton language={language} />
          </div>
        </div>
      </div>

      {/* Mobile Fixed Bottom Tab Bar (64px) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 left-0 right-0 z-40 grid h-16 grid-cols-5 items-center border-t border-slate-200 bg-white/95 backdrop-blur-md pb-safe md:hidden"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectTab(tab.id)}
              className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 px-1 transition-colors ${
                isActive ? 'text-emerald-700' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
              <span className="text-[10px] font-medium tracking-tight truncate max-w-full">
                {tab.label}
              </span>
            </button>
          );
        })}
      </nav>
    </>
  );
};

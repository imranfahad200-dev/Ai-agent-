import { useEffect, useState } from 'react';
import { AgentHubView } from './components/AgentHubView';
import { BenchmarksView } from './components/BenchmarksView';
import { BroadcastStudioView } from './components/BroadcastStudioView';
import { LiveScorerView } from './components/LiveScorerView';
import { NewMatchModal } from './components/NewMatchModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PlayersStatsView } from './components/PlayersStatsView';
import { TopNav, type ActiveTab } from './components/TopNav';
import type {
  AppStore,
  BroadcastConfig,
  LanguageMode,
  PlayerProfile,
} from './types/cricket';
import type { ScoreBallInput } from './utils/cricketEngine';

export default function App() {
  const [store, setStore] = useState<AppStore | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('agent');
  const [language, setLanguage] = useState<LanguageMode>('en');
  const [showNewMatch, setShowNewMatch] = useState(false);

  const fetchStore = async () => {
    try {
      const res = await fetch('/api/state');
      if (!res.ok) throw new Error('Failed to load CricAgent store');
      const data = (await res.json()) as AppStore;
      setStore(data);
      setLoadError(null);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Unable to reach server'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStore();
  }, []);

  const postAndUpdate = async (
    url: string,
    body: Record<string, unknown>
  ): Promise<void> => {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (data.store) {
      setStore(data.store as AppStore);
    }
    if (!res.ok) {
      throw new Error(data.error || 'Request failed');
    }
  };

  const activeMatch = store?.matches.find((m) => m.id === store.activeMatchId);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-sm font-medium text-slate-600">
          Loading CricAgent Studio...
        </div>
      </div>
    );
  }

  if (loadError || !store) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="text-sm font-medium text-red-700">
          {loadError ?? 'Failed to initialize CricAgent Studio'}
        </p>
        <button
          type="button"
          onClick={fetchStore}
          className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <TopNav
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        language={language}
        onToggleLanguage={setLanguage}
        onOpenNewMatch={() => setShowNewMatch(true)}
        matches={store.matches}
        activeMatchId={store.activeMatchId}
        onSelectMatch={(matchId) => postAndUpdate('/api/match/select', { matchId })}
        agentVersion={store.agentState.version}
      />

      <main className="mx-auto max-w-7xl px-4 py-6 pb-24 md:px-6 md:pb-12">
        {activeTab === 'agent' && (
          <AgentHubView
            agentState={store.agentState}
            activeMatch={activeMatch}
            language={language}
            onExecuteCommand={(command) =>
              postAndUpdate('/api/agent/command', { command, language })
            }
            onInstallOrToggleUpgrade={(action, upgradeId) =>
              postAndUpdate('/api/agent/upgrade', { action, upgradeId })
            }
            onSynthesizeUpgrade={(instruction) =>
              postAndUpdate('/api/agent/upgrade', {
                action: 'synthesize',
                instruction,
              })
            }
            onNavigateTab={(tab) => setActiveTab(tab)}
          />
        )}

        {activeTab === 'scorer' && (
          <LiveScorerView
            match={activeMatch}
            players={store.players}
            upgrades={store.agentState.upgrades}
            language={language}
            onScoreBall={(ball: ScoreBallInput) =>
              postAndUpdate('/api/match/ball', {
                matchId: store.activeMatchId,
                ball,
              })
            }
            onUndoBall={() =>
              postAndUpdate('/api/match/undo', { matchId: store.activeMatchId })
            }
            onSwapStrike={() =>
              postAndUpdate('/api/match/swap-strike', {
                matchId: store.activeMatchId,
              })
            }
            onSelectPlayers={(payload) =>
              postAndUpdate('/api/match/select-players', {
                matchId: store.activeMatchId,
                ...payload,
              })
            }
            onSwitchInnings={() =>
              postAndUpdate('/api/match/switch-innings', {
                matchId: store.activeMatchId,
              })
            }
            onGenerateAiCommentary={() =>
              postAndUpdate('/api/commentary/ai', {})
            }
          />
        )}

        {activeTab === 'broadcast' && (
          <BroadcastStudioView
            match={activeMatch}
            config={store.broadcastConfig}
            language={language}
            onUpdateConfig={(patch: Partial<BroadcastConfig>) =>
              postAndUpdate('/api/broadcast/config', patch)
            }
          />
        )}

        {activeTab === 'players' && (
          <PlayersStatsView
            players={store.players}
            standings={store.standings}
            language={language}
            onAddPlayer={(payload: Partial<PlayerProfile>) =>
              postAndUpdate('/api/players', payload)
            }
          />
        )}

        {activeTab === 'benchmarks' && (
          <BenchmarksView
            benchmarks={store.benchmarks}
            language={language}
            onAnalyzeApp={(appName) =>
              postAndUpdate('/api/agent/benchmark', { appName })
            }
            onSendGapToUpgrade={async (instruction) => {
              await postAndUpdate('/api/agent/upgrade', {
                action: 'synthesize',
                instruction,
              });
              setActiveTab('agent');
            }}
          />
        )}
      </main>

      <NewMatchModal
        isOpen={showNewMatch}
        onClose={() => setShowNewMatch(false)}
        onCreateMatch={async (payload) => {
          await postAndUpdate('/api/match/create', payload);
          setActiveTab('scorer');
        }}
      />

      <OfflineIndicator />
    </div>
  );
}

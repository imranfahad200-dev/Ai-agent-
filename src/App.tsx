import { useCallback, useEffect, useRef, useState } from 'react';
import { AgentHubView } from './components/AgentHubView';
import { BenchmarksView } from './components/BenchmarksView';
import { BroadcastStudioView } from './components/BroadcastStudioView';
import { LiveScorerView } from './components/LiveScorerView';
import { NewMatchModal } from './components/NewMatchModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PlayersStatsView } from './components/PlayersStatsView';
import { TopNav, type ActiveTab } from './components/TopNav';
import type {
  AgentCommandLog,
  AgentTraceStep,
  AppStore,
  BroadcastConfig,
  ClonedSubApp,
  LanguageMode,
  PlayerProfile,
  SubAppSourceKind,
} from './types/cricket';
import type { ScoreBallInput } from './utils/cricketEngine';
import type { SubAppMutationInput } from './utils/subAppEngine';
import {
  markAppUnlinkedInStorage,
  markRepoDisconnectedInStorage,
  markSubAppDeletedInStorage,
  mergeConnectionsOnHydrate,
  saveUploadedRepoSnapshot,
  syncPersistedFromStore,
} from './utils/connectionPersistence';
import { parseSseChunks } from './utils/streamTraceHelpers';

export default function App() {
  const [store, setStore] = useState<AppStore | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('agent');
  const [language, setLanguage] = useState<LanguageMode>('en');
  const [showNewMatch, setShowNewMatch] = useState(false);

  const isAutoFixingRef = useRef(false);
  const lastHandledErrorRef = useRef<{ msg: string; time: number } | null>(
    null
  );

  const fetchStore = async () => {
    try {
      const res = await fetch('/api/state', { cache: 'no-store' });
      if (!res.ok) throw new Error('Failed to load CricAgent store');
      const data = (await res.json()) as AppStore;
      const hydrated = mergeConnectionsOnHydrate(data);
      setStore(hydrated.mergedStore);
      syncPersistedFromStore(hydrated.mergedStore);
      setLoadError(null);

      if (hydrated.needsServerRestore) {
        try {
          const restoreRes = await fetch('/api/connections/restore', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            cache: 'no-store',
            body: JSON.stringify({
              linkedApps: hydrated.appsToRestore,
              connectedRepos: hydrated.reposToRestore,
              clonedSubApps: hydrated.subAppsToRestore,
              uploadedRepoFiles: hydrated.uploadedRepoFiles,
            }),
          });
          if (restoreRes.ok) {
            const restoredPayload = (await restoreRes.json()) as {
              store?: AppStore;
            };
            if (restoredPayload.store) {
              setStore(restoredPayload.store);
              syncPersistedFromStore(restoredPayload.store);
            }
          }
        } catch {
          // Keep optimistic hydrated connections visible even if restore request retries later
        }
      }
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

  const triggerRuntimeAutoFix = useCallback(
    async (
      errorMessage: string,
      source: 'runtime' | 'api',
      context?: string,
      stack?: string
    ) => {
      if (isAutoFixingRef.current) return;
      const now = Date.now();
      if (
        lastHandledErrorRef.current &&
        lastHandledErrorRef.current.msg === errorMessage &&
        now - lastHandledErrorRef.current.time < 5000
      ) {
        return;
      }
      isAutoFixingRef.current = true;
      lastHandledErrorRef.current = { msg: errorMessage, time: now };
      try {
        const res = await fetch('/api/agent/debug/autofix', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            errorMessage,
            source,
            context,
            stack,
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as { store?: AppStore };
          if (data.store) {
            setStore(data.store);
          }
        }
      } catch {
        // Ignore secondary network failure during background auto-fix
      } finally {
        isAutoFixingRef.current = false;
      }
    },
    []
  );

  const autoFixEnabled =
    store?.agentState.debugState?.autoFixEnabled ?? true;

  useEffect(() => {
    if (!autoFixEnabled) return;

    const handleWindowError = (event: ErrorEvent) => {
      if (!event.message) return;
      void triggerRuntimeAutoFix(
        event.message,
        'runtime',
        `${event.filename || 'client'}:${event.lineno || 0}`,
        event.error instanceof Error ? event.error.stack : undefined
      );
    };

    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason;
      const msg =
        reason instanceof Error
          ? reason.message
          : typeof reason === 'string'
            ? reason
            : 'Unhandled promise rejection';
      if (!msg) return;
      void triggerRuntimeAutoFix(
        msg,
        'runtime',
        'unhandledrejection',
        reason instanceof Error ? reason.stack : undefined
      );
    };

    window.addEventListener('error', handleWindowError);
    window.addEventListener('unhandledrejection', handleUnhandledRejection);
    return () => {
      window.removeEventListener('error', handleWindowError);
      window.removeEventListener('unhandledrejection', handleUnhandledRejection);
    };
  }, [autoFixEnabled, triggerRuntimeAutoFix]);

  const postAndUpdateJson = async (
    url: string,
    body: Record<string, unknown>
  ): Promise<Record<string, unknown>> => {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify(body),
    });
    const data = (await res.json()) as Record<string, unknown>;
    if (res.ok) {
      if (url === '/api/apps/unlink' && typeof body.appId === 'string') {
        markAppUnlinkedInStorage(body.appId);
      } else if (
        url === '/api/repos/disconnect' &&
        typeof body.repoId === 'string'
      ) {
        markRepoDisconnectedInStorage(body.repoId);
      } else if (
        url === '/api/subapps/delete' &&
        typeof body.subAppId === 'string'
      ) {
        markSubAppDeletedInStorage(body.subAppId);
      } else if (
        url === '/api/repos/connect' &&
        body.sourceType === 'uploaded_files' &&
        Array.isArray(body.files) &&
        data.repo &&
        typeof (data.repo as { id?: unknown }).id === 'string'
      ) {
        saveUploadedRepoSnapshot(
          (data.repo as { id: string }).id,
          body.files as Array<{ path: string; content: string }>
        );
      }
    }
    if (data.store) {
      setStore(data.store as AppStore);
      if (res.ok) {
        syncPersistedFromStore(data.store as AppStore);
      }
    }
    if (!res.ok) {
      const errMsg =
        typeof data.error === 'string' ? data.error : 'Request failed';
      const shouldSkipAutoFix =
        url.startsWith('/api/agent/debug') ||
        res.status === 400 ||
        res.status === 403 ||
        res.status === 429;
      if (autoFixEnabled && !shouldSkipAutoFix) {
        void triggerRuntimeAutoFix(errMsg, 'api', url);
      }
      throw new Error(errMsg);
    }
    return data;
  };

  const postAndUpdate = async (
    url: string,
    body: Record<string, unknown>
  ): Promise<void> => {
    await postAndUpdateJson(url, body);
  };

  const executeCommandStream = async (
    command: string,
    callbacks?: {
      onStep?: (step: AgentTraceStep) => void;
      onPreview?: (replyPreview: string, elapsedMs: number) => void;
    }
  ): Promise<AgentCommandLog | undefined> => {
    const res = await fetch('/api/agent/command/stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ command, language }),
    });

    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('text/event-stream') || !res.body) {
      const data = (await res.json()) as Record<string, unknown>;
      if (data.store) {
        setStore(data.store as AppStore);
      }
      if (!res.ok) {
        throw new Error(
          typeof data.error === 'string' ? data.error : 'Command execution failed'
        );
      }
      return data.log as AgentCommandLog | undefined;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let completedLog: AgentCommandLog | undefined;
    let streamError: string | null = null;

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const parsed = parseSseChunks(buffer);
      buffer = parsed.rest;

      for (const evt of parsed.events) {
        if (evt.event === 'step' && evt.data && typeof evt.data === 'object') {
          callbacks?.onStep?.(evt.data as AgentTraceStep);
        } else if (
          evt.event === 'preview' &&
          evt.data &&
          typeof evt.data === 'object'
        ) {
          const p = evt.data as { replyPreview?: string; elapsedMs?: number };
          if (typeof p.replyPreview === 'string') {
            callbacks?.onPreview?.(p.replyPreview, p.elapsedMs ?? 0);
          }
        } else if (
          evt.event === 'complete' &&
          evt.data &&
          typeof evt.data === 'object'
        ) {
          const payload = evt.data as {
            store?: AppStore;
            log?: AgentCommandLog;
          };
          if (payload.store) {
            setStore(payload.store);
            syncPersistedFromStore(payload.store);
          }
          completedLog = payload.log;
        } else if (
          evt.event === 'error' &&
          evt.data &&
          typeof evt.data === 'object'
        ) {
          const errPayload = evt.data as {
            error?: string;
            status?: number;
            store?: AppStore;
          };
          if (errPayload.store) {
            setStore(errPayload.store);
            syncPersistedFromStore(errPayload.store);
          }
          streamError = errPayload.error || 'Command execution failed';
        }
      }
    }

    if (streamError) {
      throw new Error(streamError);
    }
    return completedLog;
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
            linkedApps={store.linkedApps ?? []}
            connectedRepos={store.connectedRepos ?? []}
            clonedSubApps={store.clonedSubApps ?? []}
            language={language}
            onExecuteCommand={executeCommandStream}
            onInstallOrToggleUpgrade={(action, upgradeId) =>
              postAndUpdate('/api/agent/upgrade', { action, upgradeId })
            }
            onSynthesizeUpgrade={(instruction) =>
              postAndUpdate('/api/agent/upgrade', {
                action: 'synthesize',
                instruction,
              })
            }
            onRollbackUpgrade={(upgradeId) =>
              postAndUpdate('/api/agent/evolve/rollback', { upgradeId })
            }
            onResetUiConfig={() => postAndUpdate('/api/agent/ui-config/reset', {})}
            onScanAndFixDebug={() => postAndUpdate('/api/agent/debug/scan', {})}
            onAutoFixDebugError={(payload) =>
              postAndUpdate('/api/agent/debug/autofix', {
                ...payload,
                source: 'manual',
              })
            }
            onToggleAutoFixDebug={(enabled) =>
              postAndUpdate('/api/agent/debug/toggle', { enabled })
            }
            onClearDebugIncidents={() =>
              postAndUpdate('/api/agent/debug/clear', {})
            }
            onDevelopSkill={(goal) =>
              postAndUpdate('/api/agent/skills/develop', { goal })
            }
            onToggleSkill={(skillId) =>
              postAndUpdate('/api/agent/skills/toggle', { skillId })
            }
            onRunSkill={(skillId) =>
              postAndUpdate('/api/agent/skills/run', { skillId })
            }
            onUpdateGoal={(payload) =>
              postAndUpdate('/api/agent/memory/goal', payload)
            }
            onUpdateFact={(payload) =>
              postAndUpdate('/api/agent/memory/fact', payload)
            }
            onUpdateMemorySettings={(payload) =>
              postAndUpdate('/api/agent/memory/settings', payload)
            }
            onScanSelfNeeds={(deepAiAudit) =>
              postAndUpdate('/api/agent/needs/scan', { deepAiAudit })
            }
            onBrowserResearch={(payload) =>
              postAndUpdate('/api/agent/browser/research', payload)
            }
            onLinkSelfNeed={(payload) =>
              postAndUpdate('/api/agent/needs/link', payload)
            }
            onDismissSelfNeed={(needId, status) =>
              postAndUpdate('/api/agent/needs/dismiss', { needId, status })
            }
            onUpdateCentralCore={(patch) =>
              postAndUpdate('/api/agent/core/config', patch)
            }
            onEngineerApp={(payload) =>
              postAndUpdate('/api/agent/engineer/build', payload)
            }
            onCreateChildAgent={(payload) =>
              postAndUpdate('/api/agent/spawn/create', payload)
            }
            onRunChildAgent={(payload) =>
              postAndUpdate('/api/agent/spawn/run', payload)
            }
            onToggleChildAgent={(agentId) =>
              postAndUpdate('/api/agent/spawn/toggle', { agentId })
            }
            onDeleteChildAgent={(agentId) =>
              postAndUpdate('/api/agent/spawn/delete', { agentId })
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
            linkedApps={store.linkedApps ?? []}
            connectedRepos={store.connectedRepos ?? []}
            clonedSubApps={store.clonedSubApps ?? []}
            language={language}
            onAnalyzeApp={(appName) =>
              postAndUpdate('/api/agent/benchmark', { appName })
            }
            onLinkApp={(payload) => postAndUpdate('/api/apps/link', payload)}
            onSyncLinkedApp={(appId) =>
              postAndUpdate('/api/apps/sync', { appId })
            }
            onUnlinkApp={(appId) =>
              postAndUpdate('/api/apps/unlink', { appId })
            }
            onUpdateAppMemoryNote={(payload) =>
              postAndUpdate('/api/apps/memory/note', payload)
            }
            onConnectRepo={(payload) => postAndUpdate('/api/repos/connect', payload)}
            onSyncRepo={(repoId) => postAndUpdate('/api/repos/sync', { repoId })}
            onDisconnectRepo={(repoId) =>
              postAndUpdate('/api/repos/disconnect', { repoId })
            }
            onUpdateRepoMemoryNote={(payload) =>
              postAndUpdate('/api/repos/memory/note', payload)
            }
            onRunRepoTask={(payload) => postAndUpdate('/api/repos/task', payload)}
            onCloneSubApp={async (payload: {
              sourceKind: SubAppSourceKind;
              sourceId?: string;
              customName?: string;
              customPrompt?: string;
            }) => {
              const res = await postAndUpdateJson('/api/subapps/clone', payload);
              return res.subApp as ClonedSubApp | undefined;
            }}
            onRunSubAppAction={async (payload: {
              subAppId: string;
              mutation?: SubAppMutationInput;
              actionKind?: string;
            }) => {
              const res = await postAndUpdateJson('/api/subapps/action', payload);
              return {
                messageEn:
                  typeof res.messageEn === 'string' ? res.messageEn : undefined,
                messageUr:
                  typeof res.messageUr === 'string' ? res.messageUr : undefined,
              };
            }}
            onDeleteSubApp={(subAppId) =>
              postAndUpdate('/api/subapps/delete', { subAppId })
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

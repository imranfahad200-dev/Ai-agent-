import type {
  AppStore,
  ClonedSubApp,
  ConnectedRepo,
  LinkedApp,
} from '../types/cricket';

export const CONNECTION_STORAGE_KEY = 'cricagent_persisted_connections_v1';

export interface UploadedRepoFileEntry {
  path: string;
  content: string;
}

export interface PersistedConnectionsSnapshot {
  version: 1;
  linkedApps: LinkedApp[];
  connectedRepos: ConnectedRepo[];
  clonedSubApps: ClonedSubApp[];
  uploadedRepoFiles: Record<string, UploadedRepoFileEntry[]>;
  removedAppIds: string[];
  removedRepoIds: string[];
  removedSubAppIds: string[];
  updatedAt: string;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Ignore storage access errors in restricted contexts
  }
  return null;
}

export function createEmptySnapshot(): PersistedConnectionsSnapshot {
  return {
    version: 1,
    linkedApps: [],
    connectedRepos: [],
    clonedSubApps: [],
    uploadedRepoFiles: {},
    removedAppIds: [],
    removedRepoIds: [],
    removedSubAppIds: [],
    updatedAt: new Date().toISOString(),
  };
}

export function loadPersistedConnections(
  storage: StorageLike | null = getDefaultStorage()
): PersistedConnectionsSnapshot {
  if (!storage) return createEmptySnapshot();
  try {
    const raw = storage.getItem(CONNECTION_STORAGE_KEY);
    if (!raw) return createEmptySnapshot();
    const parsed = JSON.parse(raw) as Partial<PersistedConnectionsSnapshot>;
    return {
      version: 1,
      linkedApps: Array.isArray(parsed.linkedApps) ? parsed.linkedApps : [],
      connectedRepos: Array.isArray(parsed.connectedRepos)
        ? parsed.connectedRepos
        : [],
      clonedSubApps: Array.isArray(parsed.clonedSubApps)
        ? parsed.clonedSubApps
        : [],
      uploadedRepoFiles:
        parsed.uploadedRepoFiles && typeof parsed.uploadedRepoFiles === 'object'
          ? parsed.uploadedRepoFiles
          : {},
      removedAppIds: Array.isArray(parsed.removedAppIds)
        ? parsed.removedAppIds
        : [],
      removedRepoIds: Array.isArray(parsed.removedRepoIds)
        ? parsed.removedRepoIds
        : [],
      removedSubAppIds: Array.isArray(parsed.removedSubAppIds)
        ? parsed.removedSubAppIds
        : [],
      updatedAt:
        typeof parsed.updatedAt === 'string'
          ? parsed.updatedAt
          : new Date().toISOString(),
    };
  } catch {
    return createEmptySnapshot();
  }
}

export function writePersistedConnections(
  snapshot: PersistedConnectionsSnapshot,
  storage: StorageLike | null = getDefaultStorage()
): void {
  if (!storage) return;
  try {
    storage.setItem(CONNECTION_STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // If localStorage quota is tight, retry without uploaded source file bodies
    try {
      const compact: PersistedConnectionsSnapshot = {
        ...snapshot,
        uploadedRepoFiles: {},
      };
      storage.setItem(CONNECTION_STORAGE_KEY, JSON.stringify(compact));
    } catch {
      // Ignore unrecoverable storage quota errors
    }
  }
}

function appIdentityMatches(a: LinkedApp, b: LinkedApp): boolean {
  if (a.id === b.id) return true;
  if (a.sourceUrl && b.sourceUrl && a.sourceUrl === b.sourceUrl) return true;
  return a.name.trim().toLowerCase() === b.name.trim().toLowerCase() &&
    a.connectionType === b.connectionType;
}

function repoIdentityMatches(a: ConnectedRepo, b: ConnectedRepo): boolean {
  if (a.id === b.id) return true;
  if (
    a.sourceType === 'github' &&
    b.sourceType === 'github' &&
    a.repoUrl &&
    b.repoUrl
  ) {
    return (
      a.repoUrl.toLowerCase() === b.repoUrl.toLowerCase() &&
      (a.branch || 'main') === (b.branch || 'main')
    );
  }
  return false;
}

/**
 * Syncs client durable snapshot from authoritative server store,
 * preserving any previously linked apps/repos that were NOT explicitly removed
 * unless `replaceFromServer` is false (additive merge).
 */
export function syncPersistedFromStore(
  store: Pick<AppStore, 'linkedApps' | 'connectedRepos' | 'clonedSubApps'>,
  storage: StorageLike | null = getDefaultStorage()
): PersistedConnectionsSnapshot {
  const prev = loadPersistedConnections(storage);
  const serverApps = Array.isArray(store.linkedApps) ? store.linkedApps : [];
  const serverRepos = Array.isArray(store.connectedRepos)
    ? store.connectedRepos
    : [];
  const serverSubApps = Array.isArray(store.clonedSubApps)
    ? store.clonedSubApps
    : [];

  const serverAppIds = new Set(serverApps.map((a) => a.id));
  const serverRepoIds = new Set(serverRepos.map((r) => r.id));
  const serverSubAppIds = new Set(serverSubApps.map((s) => s.id));

  // Unmark removed IDs if the server currently holds them (e.g. re-linked)
  const removedAppIds = prev.removedAppIds.filter((id) => !serverAppIds.has(id));
  const removedRepoIds = prev.removedRepoIds.filter(
    (id) => !serverRepoIds.has(id)
  );
  const removedSubAppIds = prev.removedSubAppIds.filter(
    (id) => !serverSubAppIds.has(id)
  );
  const removedAppSet = new Set(removedAppIds);
  const removedRepoSet = new Set(removedRepoIds);
  const removedSubAppSet = new Set(removedSubAppIds);

  const preservedApps = prev.linkedApps.filter(
    (oldApp) =>
      !removedAppSet.has(oldApp.id) &&
      !serverApps.some((sApp) => appIdentityMatches(sApp, oldApp))
  );

  const preservedRepos = prev.connectedRepos.filter(
    (oldRepo) =>
      !removedRepoSet.has(oldRepo.id) &&
      !serverRepos.some((sRepo) => repoIdentityMatches(sRepo, oldRepo))
  );

  const preservedSubApps = prev.clonedSubApps.filter(
    (oldSub) =>
      !removedSubAppSet.has(oldSub.id) &&
      !serverSubAppIds.has(oldSub.id)
  );

  const mergedApps = [...serverApps, ...preservedApps].slice(0, 30);
  const mergedRepos = [...serverRepos, ...preservedRepos].slice(0, 20);
  const mergedSubApps = [...serverSubApps, ...preservedSubApps].slice(0, 20);

  const activeRepoIds = new Set(mergedRepos.map((r) => r.id));
  const nextUploadedFiles: Record<string, UploadedRepoFileEntry[]> = {};
  for (const [id, files] of Object.entries(prev.uploadedRepoFiles)) {
    if (activeRepoIds.has(id)) {
      nextUploadedFiles[id] = files;
    }
  }

  const next: PersistedConnectionsSnapshot = {
    version: 1,
    linkedApps: mergedApps,
    connectedRepos: mergedRepos,
    clonedSubApps: mergedSubApps,
    uploadedRepoFiles: nextUploadedFiles,
    removedAppIds: removedAppIds.slice(-40),
    removedRepoIds: removedRepoIds.slice(-40),
    removedSubAppIds: removedSubAppIds.slice(-40),
    updatedAt: new Date().toISOString(),
  };

  writePersistedConnections(next, storage);
  return next;
}

export function saveUploadedRepoSnapshot(
  repoId: string,
  files: UploadedRepoFileEntry[],
  storage: StorageLike | null = getDefaultStorage()
): void {
  if (!repoId || !Array.isArray(files) || files.length === 0) return;
  const snap = loadPersistedConnections(storage);
  const trimmed = files.slice(0, 15).map((f) => ({
    path: f.path,
    content: f.content.slice(0, 30000),
  }));
  snap.uploadedRepoFiles[repoId] = trimmed;
  snap.updatedAt = new Date().toISOString();
  writePersistedConnections(snap, storage);
}

export function markAppUnlinkedInStorage(
  appId: string,
  storage: StorageLike | null = getDefaultStorage()
): void {
  const snap = loadPersistedConnections(storage);
  snap.linkedApps = snap.linkedApps.filter((a) => a.id !== appId);
  if (!snap.removedAppIds.includes(appId)) {
    snap.removedAppIds = [...snap.removedAppIds, appId].slice(-40);
  }
  snap.updatedAt = new Date().toISOString();
  writePersistedConnections(snap, storage);
}

export function markRepoDisconnectedInStorage(
  repoId: string,
  storage: StorageLike | null = getDefaultStorage()
): void {
  const snap = loadPersistedConnections(storage);
  snap.connectedRepos = snap.connectedRepos.filter((r) => r.id !== repoId);
  delete snap.uploadedRepoFiles[repoId];
  if (!snap.removedRepoIds.includes(repoId)) {
    snap.removedRepoIds = [...snap.removedRepoIds, repoId].slice(-40);
  }
  snap.updatedAt = new Date().toISOString();
  writePersistedConnections(snap, storage);
}

export function markSubAppDeletedInStorage(
  subAppId: string,
  storage: StorageLike | null = getDefaultStorage()
): void {
  const snap = loadPersistedConnections(storage);
  snap.clonedSubApps = snap.clonedSubApps.filter((s) => s.id !== subAppId);
  if (!snap.removedSubAppIds.includes(subAppId)) {
    snap.removedSubAppIds = [...snap.removedSubAppIds, subAppId].slice(-40);
  }
  snap.updatedAt = new Date().toISOString();
  writePersistedConnections(snap, storage);
}

export function clearPersistedConnections(
  storage: StorageLike | null = getDefaultStorage()
): void {
  if (!storage) return;
  try {
    storage.removeItem(CONNECTION_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export function mergeConnectionsOnHydrate(
  serverStore: AppStore,
  storage: StorageLike | null = getDefaultStorage()
): {
  mergedStore: AppStore;
  appsToRestore: LinkedApp[];
  reposToRestore: ConnectedRepo[];
  subAppsToRestore: ClonedSubApp[];
  uploadedRepoFiles: Record<string, UploadedRepoFileEntry[]>;
  needsServerRestore: boolean;
} {
  const snap = loadPersistedConnections(storage);
  const serverApps = Array.isArray(serverStore.linkedApps)
    ? serverStore.linkedApps
    : [];
  const serverRepos = Array.isArray(serverStore.connectedRepos)
    ? serverStore.connectedRepos
    : [];
  const serverSubApps = Array.isArray(serverStore.clonedSubApps)
    ? serverStore.clonedSubApps
    : [];

  const removedAppSet = new Set(snap.removedAppIds);
  const removedRepoSet = new Set(snap.removedRepoIds);
  const removedSubAppSet = new Set(snap.removedSubAppIds);

  const appsToRestore = snap.linkedApps.filter(
    (saved) =>
      !removedAppSet.has(saved.id) &&
      !serverApps.some((srv) => appIdentityMatches(srv, saved))
  );

  const reposToRestore = snap.connectedRepos.filter(
    (saved) =>
      !removedRepoSet.has(saved.id) &&
      !serverRepos.some((srv) => repoIdentityMatches(srv, saved))
  );

  const subAppsToRestore = snap.clonedSubApps.filter(
    (saved) =>
      !removedSubAppSet.has(saved.id) &&
      !serverSubApps.some((srv) => srv.id === saved.id)
  );

  const neededFiles: Record<string, UploadedRepoFileEntry[]> = {};
  for (const r of reposToRestore) {
    if (r.sourceType === 'uploaded_files' && snap.uploadedRepoFiles[r.id]) {
      neededFiles[r.id] = snap.uploadedRepoFiles[r.id];
    }
  }

  const mergedStore: AppStore = {
    ...serverStore,
    linkedApps: [...serverApps, ...appsToRestore],
    connectedRepos: [...serverRepos, ...reposToRestore],
    clonedSubApps: [...serverSubApps, ...subAppsToRestore],
  };

  return {
    mergedStore,
    appsToRestore,
    reposToRestore,
    subAppsToRestore,
    uploadedRepoFiles: neededFiles,
    needsServerRestore:
      appsToRestore.length > 0 ||
      reposToRestore.length > 0 ||
      subAppsToRestore.length > 0,
  };
}

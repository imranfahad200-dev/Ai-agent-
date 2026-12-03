import type {
  AppFunctionRecord,
  AppWorkingRelation,
  ConnectedRepo,
  LanguageMode,
  LinkedApp,
  RepoFunctionInfo,
} from '../types/cricket';

export function buildIsolatedNamespace(
  kind: 'app' | 'repo' | 'child-agent',
  name: string,
  id: string
): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 28);
  const suffix = id.replace(/[^a-zA-Z0-9]/g, '').slice(-6) || 'vault';
  return `${kind}_${slug || 'unit'}_${suffix}`;
}

export function ensureLinkedAppIsolation(app: LinkedApp): LinkedApp {
  const ns =
    app.isolatedNamespace || buildIsolatedNamespace('app', app.name, app.id);
  const appFunctions: AppFunctionRecord[] =
    Array.isArray(app.appFunctions) && app.appFunctions.length > 0
      ? app.appFunctions
      : (app.detectedFeatures ?? []).slice(0, 8).map((feat, idx) => ({
          id: `${ns}_fn_${idx + 1}`,
          name: feat.slice(0, 64),
          category: app.connectionType === 'api_feed' ? 'api' : 'feature',
          purposeEn: feat,
          purposeUr: feat,
        }));

  const workingRelations: AppWorkingRelation[] = Array.isArray(
    app.workingRelations
  )
    ? app.workingRelations
    : [];

  return {
    ...app,
    isolatedNamespace: ns,
    appFunctions,
    workingRelations,
    memoryNotes: Array.isArray(app.memoryNotes) ? app.memoryNotes : [],
  };
}

export function ensureConnectedRepoIsolation(
  repo: ConnectedRepo
): ConnectedRepo {
  const ns =
    repo.isolatedNamespace || buildIsolatedNamespace('repo', repo.name, repo.id);
  return {
    ...repo,
    isolatedNamespace: ns,
    workingRelations: Array.isArray(repo.workingRelations)
      ? repo.workingRelations
      : [],
    memoryNotes: Array.isArray(repo.memoryNotes) ? repo.memoryNotes : [],
  };
}

/**
 * Extracts deterministic working relationships (imports, function-to-function calls,
 * and module exports) purely within a single connected repository so each repo's
 * architecture is stored cleanly and separately.
 */
export function extractRepoWorkingRelations(
  files: Array<{ path: string; content: string }>,
  functions: RepoFunctionInfo[]
): AppWorkingRelation[] {
  const relations: AppWorkingRelation[] = [];
  const seen = new Set<string>();

  const addRelation = (rel: AppWorkingRelation) => {
    const key = `${rel.source}|${rel.relation}|${rel.target}`.toLowerCase();
    if (seen.has(key) || rel.source === rel.target) return;
    seen.add(key);
    relations.push(rel);
  };

  // 1. Module / file import dependencies
  for (const file of files) {
    const importMatches = file.content.matchAll(
      /(?:import\s+[\s\S]*?\s+from\s+['"]([^'"]+)['"]|require\(\s*['"]([^'"]+)['"]\s*\)|from\s+([.\w]+)\s+import\s+)/g
    );
    for (const m of importMatches) {
      const targetMod = (m[1] || m[2] || m[3] || '').trim();
      if (!targetMod || targetMod.startsWith('node:')) continue;
      addRelation({
        source: file.path,
        relation: 'imports',
        target: targetMod,
        descriptionEn: `${file.path} imports ${targetMod}`,
        descriptionUr: `${file.path} ماڈیول ${targetMod} کو امپورٹ کر کے استعمال کرتا ہے`,
      });
      if (relations.length >= 24) break;
    }
    if (relations.length >= 24) break;
  }

  // 2. Intra-repo function call graph
  const fnNames = Array.from(
    new Set(
      functions
        .map((f) => f.name)
        .filter((n) => n.length >= 3 && !['constructor', 'render', 'toString'].includes(n))
    )
  ).slice(0, 60);

  const fnsByFile = new Map<string, RepoFunctionInfo[]>();
  for (const fn of functions) {
    const list = fnsByFile.get(fn.filePath) ?? [];
    list.push(fn);
    fnsByFile.set(fn.filePath, list);
  }

  for (const file of files) {
    const fileFns = (fnsByFile.get(file.path) ?? []).slice().sort((a, b) => a.line - b.line);
    if (fileFns.length === 0) continue;
    const lines = file.content.split(/\r?\n/);

    for (let i = 0; i < fileFns.length; i += 1) {
      const caller = fileFns[i];
      const startLine = Math.max(0, caller.line - 1);
      const endLine =
        i + 1 < fileFns.length
          ? Math.max(startLine + 1, fileFns[i + 1].line - 1)
          : Math.min(lines.length, startLine + 80);
      const bodySnippet = lines.slice(startLine, endLine).join('\n');

      for (const candidate of fnNames) {
        if (candidate === caller.name) continue;
        const escaped = candidate.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const callRegex = new RegExp(`\\b${escaped}\\s*\\(`, 'm');
        if (callRegex.test(bodySnippet)) {
          addRelation({
            source: `${caller.name}()`,
            relation: 'calls',
            target: `${candidate}()`,
            descriptionEn: `${caller.name}() in ${caller.filePath} invokes ${candidate}()`,
            descriptionUr: `${caller.filePath} میں ${caller.name}() فنکشن ${candidate}() کو چلاتا ہے`,
          });
          if (relations.length >= 28) break;
        }
      }
      if (relations.length >= 28) break;
    }
    if (relations.length >= 28) break;
  }

  // 3. Exported surface summary if no call/import links were detected
  if (relations.length === 0) {
    const exported = functions.filter((f) => f.exported).slice(0, 6);
    for (const fn of exported) {
      addRelation({
        source: fn.filePath,
        relation: 'exports',
        target: `${fn.name}()`,
        descriptionEn: `${fn.filePath} exposes ${fn.kind} ${fn.name}(${fn.params})`,
        descriptionUr: `${fn.filePath} فائل ${fn.name}() فنکشن فراہم کرتی ہے`,
      });
    }
  }

  return relations.slice(0, 28);
}

/**
 * Extracts structural nodes & working relations from a JSON API payload
 * so JSON/API feed apps retain real endpoint/schema knowledge permanently.
 */
export function extractApiFeedAppFunctions(
  appName: string,
  parsedJson: unknown,
  sourceUrl?: string
): {
  appFunctions: AppFunctionRecord[];
  workingRelations: AppWorkingRelation[];
} {
  const appFunctions: AppFunctionRecord[] = [];
  const workingRelations: AppWorkingRelation[] = [];

  if (parsedJson && typeof parsedJson === 'object' && !Array.isArray(parsedJson)) {
    const entries = Object.entries(parsedJson as Record<string, unknown>).slice(0, 8);
    for (const [key, val] of entries) {
      const kind = Array.isArray(val)
        ? `array(${val.length})`
        : val && typeof val === 'object'
          ? 'object'
          : typeof val;
      appFunctions.push({
        id: `api_fn_${key.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
        name: `read_${key}`,
        category: 'api_data',
        purposeEn: `Provides "${key}" (${kind}) from live API feed`,
        purposeUr: `لائیو API فیڈ سے "${key}" (${kind}) ڈیٹا فراہم کرتا ہے`,
        locationOrEndpoint: sourceUrl,
      });
      workingRelations.push({
        source: `${appName} API`,
        relation: 'supplies',
        target: key,
        descriptionEn: `${appName} endpoint feeds "${key}" (${kind}) payload`,
        descriptionUr: `${appName} اینڈ پوائنٹ "${key}" (${kind}) کا ڈیٹا مہیا کرتا ہے`,
      });
    }
  } else if (Array.isArray(parsedJson)) {
    appFunctions.push({
      id: 'api_fn_collection',
      name: 'list_records',
      category: 'api_data',
      purposeEn: `Returns JSON array collection (${parsedJson.length} items)`,
      purposeUr: `JSON فہرست (${parsedJson.length} آئٹمز) فراہم کرتا ہے`,
      locationOrEndpoint: sourceUrl,
    });
  }

  return { appFunctions, workingRelations };
}

export function formatSingleLinkedAppPartition(
  rawApp: LinkedApp,
  indexNumber: number
): string {
  const app = ensureLinkedAppIsolation(rawApp);
  const fnsText =
    (app.appFunctions ?? [])
      .slice(0, 10)
      .map(
        (f) =>
          `  - ${f.name} [${f.category}]: ${f.purposeEn}${f.locationOrEndpoint ? ` (${f.locationOrEndpoint})` : ''}`
      )
      .join('\n') || '  - None recorded';

  const relText =
    (app.workingRelations ?? [])
      .slice(0, 8)
      .map((r) => `  - ${r.source} --[${r.relation}]--> ${r.target}: ${r.descriptionEn}`)
      .join('\n') || '  - Standard standalone workflow';

  const notesText =
    (app.memoryNotes ?? []).length > 0
      ? `\nPinned Notes for ${app.name}:\n${app.memoryNotes!.map((n) => `  - ${n}`).join('\n')}`
      : '';

  return [
    `[ISOLATED APP PARTITION #${indexNumber} | ID: ${app.id} | NAMESPACE: ${app.isolatedNamespace}]`,
    `App Name: ${app.name} | Type: ${app.connectionType} | Category: ${app.category}${app.sourceUrl ? ` | URL: ${app.sourceUrl}` : ''}`,
    `Summary: ${app.understoodSummaryEn}`,
    app.architectureNotesEn ? `Architecture: ${app.architectureNotesEn}` : '',
    `Functions & Capabilities (${app.appFunctions?.length ?? 0}):\n${fnsText}`,
    `Working Relations (${app.workingRelations?.length ?? 0}):\n${relText}${notesText}`,
    `[END PARTITION #${indexNumber} — DO NOT MIX WITH ANY OTHER APP]`,
  ]
    .filter(Boolean)
    .join('\n');
}

export function formatSingleRepoPartition(
  rawRepo: ConnectedRepo,
  indexNumber: number
): string {
  const repo = ensureConnectedRepoIsolation(rawRepo);
  const fnSample = repo.functions
    .slice(0, 14)
    .map((f) => `  - ${f.name}(${f.params}) [${f.filePath}:${f.line}]`)
    .join('\n');
  const relSample = (repo.workingRelations ?? [])
    .slice(0, 10)
    .map((r) => `  - ${r.source} --[${r.relation}]--> ${r.target}`)
    .join('\n');
  const notesText =
    (repo.memoryNotes ?? []).length > 0
      ? `\nPinned Notes for ${repo.name}:\n${repo.memoryNotes!.map((n) => `  - ${n}`).join('\n')}`
      : '';

  return [
    `[ISOLATED REPO PARTITION #${indexNumber} | ID: ${repo.id} | NAMESPACE: ${repo.isolatedNamespace}]`,
    `Repo Name: ${repo.name} | Source: ${repo.sourceType} | Branch: ${repo.branch} | Files: ${repo.filesCount}`,
    repo.architectureNotesEn ? `Architecture: ${repo.architectureNotesEn}` : '',
    `Parsed Functions (${repo.functions.length} total):\n${fnSample || '  - None parsed'}`,
    `Working Relations (${repo.workingRelations?.length ?? 0}):\n${relSample || '  - Standalone files'}${notesText}`,
    `[END PARTITION #${indexNumber} — DO NOT MIX WITH ANY OTHER APP OR REPO]`,
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * Builds strict per-app isolated context blocks for Gemini so multiple linked apps
 * and repositories never bleed functions or working relations into one another.
 */
export function buildIsolatedMultiAppContext(
  command: string,
  linkedApps: LinkedApp[],
  connectedRepos: ConnectedRepo[]
): {
  contextBlock: string;
  matchedAppsCount: number;
  matchedReposCount: number;
} {
  if (linkedApps.length === 0 && connectedRepos.length === 0) {
    return {
      contextBlock: 'ISOLATED APP & REPO MEMORY VAULTS: None connected yet.',
      matchedAppsCount: 0,
      matchedReposCount: 0,
    };
  }

  const q = command.toLowerCase();
  const matchedApps = linkedApps.filter(
    (a) =>
      q.includes(a.name.toLowerCase()) ||
      (a.isolatedNamespace && q.includes(a.isolatedNamespace.toLowerCase()))
  );
  const matchedRepos = connectedRepos.filter(
    (r) =>
      q.includes(r.name.toLowerCase()) ||
      (r.repoName && q.includes(r.repoName.toLowerCase())) ||
      (r.isolatedNamespace && q.includes(r.isolatedNamespace.toLowerCase()))
  );

  // If user specifically asks about one or more apps, highlight ONLY those partitions cleanly;
  // otherwise provide separate bounded partitions for each linked app/repo.
  const targetApps =
    matchedApps.length > 0 || matchedRepos.length > 0
      ? matchedApps
      : linkedApps.slice(0, 6);
  const targetRepos =
    matchedApps.length > 0 || matchedRepos.length > 0
      ? matchedRepos
      : connectedRepos.slice(0, 4);

  const blocks: string[] = [
    `=== ISOLATED MULTI-APP MEMORY VAULTS (Apps: ${linkedApps.length}, Repos: ${connectedRepos.length}) ===`,
    'RULE: Each partition below belongs to ONE separate app/repo. NEVER merge, confuse, or attribute functions or working relations of one app to another app.',
  ];

  targetApps.forEach((app, idx) => {
    blocks.push(formatSingleLinkedAppPartition(app, idx + 1));
  });

  targetRepos.forEach((repo, idx) => {
    blocks.push(formatSingleRepoPartition(repo, idx + 1));
  });

  return {
    contextBlock: blocks.join('\n\n'),
    matchedAppsCount: targetApps.length,
    matchedReposCount: targetRepos.length,
  };
}

export function detectAppVaultQuery(
  command: string,
  linkedApps: LinkedApp[],
  connectedRepos: ConnectedRepo[]
):
  | { type: 'none' }
  | { type: 'list_isolated_all' }
  | { type: 'inspect_app'; app: LinkedApp }
  | { type: 'inspect_repo'; repo: ConnectedRepo } {
  const c = command.trim();
  const lower = c.toLowerCase();

  const wantsMemoryOrFunctions =
    /(ورکنگ\s*ریلیشن|فنکشنز|یادداشت|معلومات|الگ\s*الگ|میموری|functions?|working\s+relations?|architecture|vault|what\s+do\s+you\s+remember|details\s+of)/i.test(
      c
    );

  if (!wantsMemoryOrFunctions) {
    return { type: 'none' };
  }

  for (const app of linkedApps) {
    if (lower.includes(app.name.toLowerCase())) {
      return { type: 'inspect_app', app: ensureLinkedAppIsolation(app) };
    }
  }

  for (const repo of connectedRepos) {
    if (
      lower.includes(repo.name.toLowerCase()) ||
      (repo.repoName && lower.includes(repo.repoName.toLowerCase()))
    ) {
      return { type: 'inspect_repo', repo: ensureConnectedRepoIsolation(repo) };
    }
  }

  if (
    /(ہر\s*ایپ|تمام\s*(لنکڈ\s*)?ایپس|الگ\s*الگ|every\s+app|all\s+linked\s+apps|each\s+app)/i.test(
      c
    )
  ) {
    return { type: 'list_isolated_all' };
  }

  return { type: 'none' };
}

export function formatIsolatedAppVaultReply(
  query: ReturnType<typeof detectAppVaultQuery>,
  linkedApps: LinkedApp[],
  connectedRepos: ConnectedRepo[],
  language: LanguageMode
): string {
  if (query.type === 'inspect_app') {
    const app = query.app;
    const fns = (app.appFunctions ?? []).map((f) => f.name).slice(0, 6);
    const rels = (app.workingRelations ?? [])
      .slice(0, 4)
      .map((r) => `${r.source} → ${r.target} (${r.relation})`);
    const notes = app.memoryNotes ?? [];

    if (language === 'ur') {
      return `ایپ "${app.name}" (الگ والٹ: ${app.isolatedNamespace}) کی مستقل یادداشت: ${app.understoodSummaryUr} محفوظ فنکشنز (${app.appFunctions?.length ?? 0}): ${fns.join('، ') || 'کوئی نہیں'}۔ ورکنگ ریلیشنز (${app.workingRelations?.length ?? 0}): ${rels.join('؛ ') || 'اسٹینڈ الون ورک فلو'}۔${notes.length > 0 ? ` الگ یادداشتیں (${notes.length}): ${notes.slice(0, 3).join('؛ ')}۔` : ''}`;
    }
    return `Isolated vault for "${app.name}" (${app.isolatedNamespace}): ${app.understoodSummaryEn} Functions (${app.appFunctions?.length ?? 0}): ${fns.join(', ') || 'None'}. Working relations (${app.workingRelations?.length ?? 0}): ${rels.join('; ') || 'Standalone workflow'}.${notes.length > 0 ? ` Pinned notes (${notes.length}): ${notes.slice(0, 3).join('; ')}.` : ''}`;
  }

  if (query.type === 'inspect_repo') {
    const repo = query.repo;
    const fns = repo.functions.slice(0, 6).map((f) => `${f.name}()`);
    const rels = (repo.workingRelations ?? [])
      .slice(0, 4)
      .map((r) => `${r.source} → ${r.target}`);
    const notes = repo.memoryNotes ?? [];

    if (language === 'ur') {
      return `ریپوزٹری "${repo.name}" (الگ والٹ: ${repo.isolatedNamespace}) میں ${repo.functions.length} فنکشنز اور ${repo.workingRelations?.length ?? 0} ورکنگ ریلیشنز الگ محفوظ ہیں۔ اہم فنکشنز: ${fns.join('، ') || 'کوئی نہیں'}۔ ورکنگ ریلیشنز: ${rels.join('؛ ') || 'فائل سطح پر'}۔${notes.length > 0 ? ` الگ یادداشتیں (${notes.length}): ${notes.slice(0, 3).join('؛ ')}۔` : ''}`;
    }
    return `Isolated repo vault for "${repo.name}" (${repo.isolatedNamespace}): ${repo.functions.length} functions and ${repo.workingRelations?.length ?? 0} working relations. Key functions: ${fns.join(', ') || 'None'}. Relations: ${rels.join('; ') || 'Module-level'}.${notes.length > 0 ? ` Pinned notes (${notes.length}): ${notes.slice(0, 3).join('; ')}.` : ''}`;
  }

  if (linkedApps.length === 0 && connectedRepos.length === 0) {
    return language === 'ur'
      ? 'ابھی کوئی ایپ یا ریپوزٹری لنک نہیں کی گئی۔ ہر لنک ہونے والی ایپ کا الگ میموری والٹ خودکار بن جائے گا۔'
      : 'No apps or repositories are linked yet. Each linked app automatically receives its own isolated memory vault.';
  }

  const appItems = linkedApps.map((raw) => {
    const a = ensureLinkedAppIsolation(raw);
    return language === 'ur'
      ? `${a.name} (${a.appFunctions?.length ?? 0} فنکشنز، ${a.workingRelations?.length ?? 0} ریلیشنز)`
      : `${a.name} (${a.appFunctions?.length ?? 0} fns, ${a.workingRelations?.length ?? 0} relations)`;
  });
  const repoItems = connectedRepos.map((raw) => {
    const r = ensureConnectedRepoIsolation(raw);
    return language === 'ur'
      ? `ریپو ${r.name} (${r.functions.length} فنکشنز، ${r.workingRelations?.length ?? 0} ریلیشنز)`
      : `Repo ${r.name} (${r.functions.length} fns, ${r.workingRelations?.length ?? 0} relations)`;
  });
  const all = [...appItems, ...repoItems];

  return language === 'ur'
    ? `کل ${all.length} الگ الگ ایپ میموری والٹس محفوظ ہیں: ${all.join(' | ')}۔ ہر ایپ کے فنکشنز اور ورکنگ ریلیشنز دوسری ایپس سے مکمل طور پر الگ رکھے گئے ہیں۔`
    : `${all.length} isolated app memory vaults active: ${all.join(' | ')}. Every app's functions and working relations are stored strictly separately.`;
}

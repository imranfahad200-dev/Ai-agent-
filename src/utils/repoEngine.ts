import type {
  ConnectedRepo,
  LanguageMode,
  RepoFunctionInfo,
} from '../types/cricket';

export type GitHubRepoParseResult =
  | { ok: true; owner: string; repo: string; branch?: string; normalizedUrl: string }
  | { ok: false; error: string };

const ALLOWED_CODE_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.py',
  '.go',
  '.java',
  '.kt',
  '.dart',
  '.rb',
  '.php',
  '.cs',
  '.rs',
]);

const SKIPPED_DIR_SEGMENTS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  '.next',
  'coverage',
  '.playwright-cli',
  '__pycache__',
  'vendor',
]);

const KEYWORD_BLACKLIST = new Set([
  'if',
  'for',
  'while',
  'switch',
  'catch',
  'return',
  'typeof',
  'sizeof',
  'else',
  'try',
  'finally',
  'constructor',
]);

export function parseGitHubRepoUrl(rawUrl: string): GitHubRepoParseResult {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: false, error: 'GitHub repository URL is required.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      ok: false,
      error: 'Please enter a valid https://github.com/owner/repo URL.',
    };
  }

  if (parsed.protocol !== 'https:') {
    return { ok: false, error: 'Only https:// GitHub repository URLs are allowed.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: 'Repository URLs must not contain embedded credentials.' };
  }

  const host = parsed.hostname.toLowerCase();
  if (host !== 'github.com' && host !== 'www.github.com') {
    return {
      ok: false,
      error: 'Only github.com repository URLs are supported for remote GitHub sync.',
    };
  }

  const segments = parsed.pathname.split('/').filter(Boolean);
  if (segments.length < 2) {
    return {
      ok: false,
      error: 'GitHub URL must include owner and repository name (e.g. https://github.com/owner/repo).',
    };
  }

  const owner = segments[0];
  const repo = segments[1].replace(/\.git$/i, '');
  const validName = /^[a-zA-Z0-9._-]+$/;

  if (!validName.test(owner) || !validName.test(repo) || owner === '..' || repo === '..') {
    return { ok: false, error: 'Invalid GitHub owner or repository name.' };
  }

  let branch: string | undefined;
  if (segments[2] === 'tree' && segments[3]) {
    const candidate = segments.slice(3).join('/');
    if (!candidate.includes('..') && /^[a-zA-Z0-9._/-]+$/.test(candidate)) {
      branch = candidate;
    }
  }

  return {
    ok: true,
    owner,
    repo,
    branch,
    normalizedUrl: `https://github.com/${owner}/${repo}`,
  };
}

export function sanitizeRepoRelativePath(rawPath: string): string | null {
  const trimmed = rawPath.trim().replace(/\\/g, '/').replace(/^\/+/, '');
  if (!trimmed || trimmed.length > 200 || trimmed.includes('\0')) {
    return null;
  }
  const segments = trimmed.split('/').filter(Boolean);
  if (segments.length === 0) return null;
  for (const seg of segments) {
    if (seg === '.' || seg === '..' || seg.includes(':')) {
      return null;
    }
  }
  return segments.join('/');
}

export function sanitizeRepoId(raw: string): string {
  const clean = raw
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return clean || `repo_${Date.now()}`;
}

export function isInspectableCodeFile(filePath: string): boolean {
  const clean = sanitizeRepoRelativePath(filePath);
  if (!clean) return false;
  const lower = clean.toLowerCase();
  if (lower.endsWith('.min.js') || lower.endsWith('.d.ts')) return false;
  const segments = lower.split('/');
  if (segments.some((seg) => SKIPPED_DIR_SEGMENTS.has(seg))) {
    return false;
  }
  const dotIdx = lower.lastIndexOf('.');
  if (dotIdx === -1) return false;
  const ext = lower.slice(dotIdx);
  return ALLOWED_CODE_EXTENSIONS.has(ext);
}

export function scoreRepoFilePriority(filePath: string): number {
  const lower = filePath.toLowerCase();
  let score = 0;
  if (lower.startsWith('src/')) score += 20;
  if (lower.includes('utils/') || lower.includes('lib/') || lower.includes('core/')) score += 15;
  if (lower.includes('server') || lower.includes('api') || lower.includes('engine')) score += 12;
  if (lower.endsWith('.ts') || lower.endsWith('.tsx') || lower.endsWith('.py')) score += 8;
  if (lower.includes('.test.') || lower.includes('.spec.')) score -= 10;
  score -= lower.split('/').length;
  return score;
}

export function extractFunctionsFromSource(
  filePath: string,
  source: string
): RepoFunctionInfo[] {
  const cleanPath = sanitizeRepoRelativePath(filePath) ?? filePath;
  const lines = source.split(/\r?\n/);
  const found: RepoFunctionInfo[] = [];
  const seen = new Set<string>();

  const pushFn = (
    name: string,
    kind: RepoFunctionInfo['kind'],
    lineNum: number,
    params: string,
    exported: boolean
  ) => {
    if (!name || KEYWORD_BLACKLIST.has(name)) return;
    const dedupeKey = `${cleanPath}:${lineNum}:${name}`;
    if (seen.has(dedupeKey)) return;
    seen.add(dedupeKey);
    const snippet = lines
      .slice(lineNum - 1, Math.min(lines.length, lineNum + 4))
      .join('\n')
      .slice(0, 280);
    found.push({
      id: `fn_${cleanPath.replace(/[^a-zA-Z0-9]/g, '_')}_${lineNum}_${name}`,
      name,
      kind,
      filePath: cleanPath,
      line: lineNum,
      params: params.trim().slice(0, 120),
      exported,
      preview: snippet,
    });
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('#') || trimmed.startsWith('*')) {
      continue;
    }

    // 1. JS/TS function declaration: export? async? function name(params)
    const fnDecl = trimmed.match(
      /^(export\s+(?:default\s+)?)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*(?:<[^>]*>)?\s*\(([^)]*)\)/
    );
    if (fnDecl) {
      pushFn(fnDecl[2], 'function', i + 1, fnDecl[3], Boolean(fnDecl[1]));
      continue;
    }

    // 2. JS/TS arrow/function expression: export? const name = async? (params) =>
    const arrowDecl = trimmed.match(
      /^(export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*(?:async\s+)?(?:<[^>]*>\s*)?\(([^)]*)\)\s*(?::[^=]+)?=>/
    );
    if (arrowDecl) {
      pushFn(arrowDecl[2], 'arrow', i + 1, arrowDecl[3], Boolean(arrowDecl[1]));
      continue;
    }

    // 3. Python def: async? def name(params):
    const pyDef = trimmed.match(/^(?:async\s+)?def\s+([A-Za-z_]\w*)\s*\(([^)]*)\)\s*(?:->[^:]+)?:/);
    if (pyDef) {
      pushFn(pyDef[1], 'function', i + 1, pyDef[2], !pyDef[1].startsWith('_'));
      continue;
    }

    // 4. Go func: func (recv)? Name(params)
    const goFunc = trimmed.match(/^func\s+(?:\([^)]+\)\s*)?([A-Za-z_]\w*)\s*\(([^)]*)\)/);
    if (goFunc) {
      const exported = /^[A-Z]/.test(goFunc[1]);
      pushFn(goFunc[1], 'function', i + 1, goFunc[2], exported);
      continue;
    }

    // 5. Class declaration
    const classDecl = trimmed.match(/^(export\s+(?:default\s+)?)?(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)/);
    if (classDecl) {
      pushFn(classDecl[2], 'class', i + 1, '', Boolean(classDecl[1]));
      continue;
    }

    // 6. TS/JS/Java method inside class/object: public/private? async? name(params) {
    const methodDecl = trimmed.match(
      /^(?:(?:public|private|protected|static|async|override)\s+)*([A-Za-z_$][\w$]*)\s*\(([^)]*)\)\s*(?::\s*[\w<>[\]|&\s]+)?\s*\{/
    );
    if (methodDecl && !trimmed.startsWith('function ')) {
      pushFn(methodDecl[1], 'method', i + 1, methodDecl[2], true);
    }
  }

  return found;
}

export function formatRepoFunctionsSummary(
  repo: ConnectedRepo,
  language: LanguageMode
): string {
  const topFns = repo.functions
    .slice(0, 8)
    .map((f) => `${f.name}(${f.params}) [${f.filePath}:${f.line}]`)
    .join(', ');

  if (language === 'ur') {
    if (repo.functions.length === 0) {
      return `ریپوزٹری "${repo.name}" میں ${repo.filesCount} فائلیں موجود ہیں لیکن کوئی واضح فنکشن نہیں ملا۔`;
    }
    return `ریپوزٹری "${repo.name}" (${repo.filesCount} فائلیں) سے کل ${repo.functions.length} فنکشنز پڑھے گئے ہیں: ${topFns}۔`;
  }

  if (repo.functions.length === 0) {
    return `Repository "${repo.name}" has ${repo.filesCount} files, with no parsed functions yet.`;
  }
  return `Read ${repo.functions.length} function(s) across ${repo.filesCount} file(s) in "${repo.name}": ${topFns}.`;
}

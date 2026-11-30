import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractFunctionsFromSource,
  formatRepoFunctionsSummary,
  isInspectableCodeFile,
  parseGitHubRepoUrl,
  sanitizeRepoRelativePath,
} from './repoEngine';

test('parseGitHubRepoUrl allows valid github.com repos and blocks arbitrary hosts or traversal', () => {
  const ok = parseGitHubRepoUrl('https://github.com/vercel/next.js/tree/canary');
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.owner, 'vercel');
    assert.equal(ok.repo, 'next.js');
    assert.equal(ok.branch, 'canary');
  }

  assert.equal(parseGitHubRepoUrl('http://github.com/a/b').ok, false);
  assert.equal(parseGitHubRepoUrl('https://127.0.0.1/a/b').ok, false);
  assert.equal(parseGitHubRepoUrl('https://user:pass@github.com/a/b').ok, false);
  assert.equal(parseGitHubRepoUrl('https://github.com/../etc').ok, false);
});

test('sanitizeRepoRelativePath and isInspectableCodeFile block traversal and build artifacts', () => {
  assert.equal(sanitizeRepoRelativePath('src/utils/scorer.ts'), 'src/utils/scorer.ts');
  assert.equal(sanitizeRepoRelativePath('/src/app.tsx'), 'src/app.tsx');
  assert.equal(sanitizeRepoRelativePath('../secret.ts'), null);
  assert.equal(sanitizeRepoRelativePath('src/../../etc/passwd'), null);
});

test('sanitizeRepoRelativePath rejects drive letters and null bytes', () => {
  assert.equal(sanitizeRepoRelativePath('C:\\bad\\path.ts'), null);
  assert.equal(sanitizeRepoRelativePath('bad\0file.ts'), null);
  assert.equal(isInspectableCodeFile('src/engine/match.ts'), true);
  assert.equal(isInspectableCodeFile('node_modules/pkg/index.js'), false);
  assert.equal(isInspectableCodeFile('dist/bundle.min.js'), false);
});

test('extractFunctionsFromSource parses TS/JS, arrow, class, and Python functions accurately', () => {
  const tsSample = `
export async function scoreDelivery(runs: number, isWicket: boolean) {
  if (isWicket) return 0;
  return runs;
}

export const computeRunRate = (runs: number, balls: number) => {
  return balls > 0 ? (runs * 6) / balls : 0;
};

class MatchTracker {
  updateScore(delta: number) {
    return delta;
  }
}
`;
  const tsFns = extractFunctionsFromSource('src/scorer.ts', tsSample);
  assert.deepEqual(
    tsFns.map((f) => f.name),
    ['scoreDelivery', 'computeRunRate', 'MatchTracker', 'updateScore']
  );
  assert.equal(tsFns[0].exported, true);
  assert.equal(tsFns[0].line, 2);

  const pySample = `
def calculate_nrr(runs_for, overs_for):
    return runs_for / overs_for

def _internal_helper():
    pass
`;
  const pyFns = extractFunctionsFromSource('analytics/nrr.py', pySample);
  assert.equal(pyFns.length, 2);
  assert.equal(pyFns[0].name, 'calculate_nrr');
  assert.equal(pyFns[0].exported, true);
  assert.equal(pyFns[1].exported, false);
});

test('formatRepoFunctionsSummary summarizes parsed functions in Urdu & English', () => {
  const summaryUr = formatRepoFunctionsSummary(
    {
      id: 'r1',
      name: 'CricketEngine',
      sourceType: 'uploaded_files',
      branch: 'main',
      filesCount: 2,
      filePaths: ['src/scorer.ts'],
      functions: [
        {
          id: 'f1',
          name: 'calcWinProb',
          kind: 'function',
          filePath: 'src/scorer.ts',
          line: 4,
          params: 'runs, target',
          exported: true,
          preview: 'function calcWinProb(runs, target)',
        },
      ],
      updates: [],
      lastSyncedAt: '2026-11-30T00:00:00Z',
    },
    'ur'
  );
  assert.match(summaryUr, /calcWinProb\(runs, target\)/);
  assert.match(summaryUr, /CricketEngine/);
});

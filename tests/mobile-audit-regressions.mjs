import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const root = fileURLToPath(new URL('..', import.meta.url));
const fixture = join(root, 'tests/fixtures/expo-router-signals');
function audit(target = fixture, maxFiles = 150) {
  return JSON.parse(execFileSync(process.execPath, [join(root, 'scripts/mobile-app-audit.mjs'), target], {
    cwd: tmpdir(), encoding: 'utf8',
    env: { ...process.env, MOBILEAUDIT_MAX_FILES: String(maxFiles) },
  }));
}
function temporaryFixture(run) {
  const temporary = mkdtempSync(join(tmpdir(), 'mobile-audit-regression-'));
  try { cpSync(fixture, temporary, { recursive: true }); run(temporary); }
  finally { rmSync(temporary, { recursive: true, force: true }); }
}

test('Expo API routes and layouts are excluded; actual special screens remain', () => {
  const result = audit();
  assert.deepEqual(result.screens.map(s => s.file.replaceAll('\\', '/')).sort(), [
    'app/+not-found.tsx', 'app/index.tsx', 'app/suppressed.tsx', 'app/todo.tsx',
  ]);
});

test('null returns and suppressed checks are review signals, not proven breakage', () => {
  const result = audit();
  const screen = name => result.screens.find(s => s.file.endsWith(name));
  assert.equal(screen('index.tsx').status, 'needs-review');
  assert.equal(screen('suppressed.tsx').status, 'needs-review');
  assert.equal(screen('todo.tsx').status, 'partial');
  assert.equal(screen('+not-found.tsx').status, 'implemented');
  assert.equal(result.brokenScreenCount, 0);
  assert.equal(result.reviewScreenCount, 2);
  assert.equal(result.verification, 'static-only');
  assert.deepEqual(screen('suppressed.tsx').signals, ['return-null', 'ts-ignore']);
});

test('bounded screen output reports omissions', () => temporaryFixture(target => {
  for (let i = 0; i < 65; i++) writeFileSync(join(target, `app/extra${i}.tsx`), 'export default function Screen() { return <Text>Ready</Text>; }');
  const result = audit(target);
  assert.equal(result.screens.length, 60);
  assert.equal(result.scanCoverage.screens.candidatesDetected, 69);
  assert.equal(result.scanCoverage.screens.truncated, true);
  assert.ok(result.completionRisks.includes('audit-coverage-limited'));
  assert.deepEqual(result.scanCoverage.fileLimitReachedAt, []);
}));

test('source file limits are disclosed rather than claiming exhaustive coverage', () => {
  const result = audit(fixture, 2);
  assert.equal(result.sourceFilesScanned, 2);
  assert.ok(result.scanCoverage.fileLimitReachedAt.includes('.'));
  assert.ok(result.completionRisks.includes('audit-coverage-limited'));
});

test('test and marker sample limits report truncation', () => temporaryFixture(target => {
  mkdirSync(join(target, 'tests'));
  for (let i = 0; i < 45; i++) writeFileSync(join(target, `tests/check${i}.test.ts`), '// TODO: add assertion\n');
  const result = audit(target);
  assert.equal(result.testCount, 40);
  assert.equal(result.scanCoverage.tests.candidatesDetected, 45);
  assert.equal(result.scanCoverage.tests.truncated, true);
  assert.ok(result.scanCoverage.markers.truncatedKinds.includes('todo'));
}));

test('uncapped scans report complete samples and dynamic config stays unevaluated', () => {
  const result = audit();
  assert.deepEqual(result.scanCoverage.fileLimitReachedAt, []);
  assert.equal(result.scanCoverage.screens.truncated, false);
  assert.equal(result.scanCoverage.tests.truncated, false);
  assert.equal(result.configFiles.appConfig, true);
  assert.ok(!result.completionRisks.includes('audit-coverage-limited'));
  assert.equal(result.packageManager, 'unknown');
  assert.equal(result.scripts.test, 'vitest run');
});

#!/usr/bin/env node

// CLI verification for the repository examples. This is an integration smoke
// check, not a unit test. Run `npm run build` first.
//
//   node examples/verify-cli.mjs
//
// The deep checks run only when examples/deep-app/node_modules exists:
//   cd examples/deep-app && npm install

import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'dist', 'index.js');

if (!existsSync(CLI)) {
  console.error('Missing dist/index.js. Run `npm run build` first.');
  process.exit(1);
}

let passed = 0;
let failed = 0;
let skipped = 0;

function check(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`✓ ${name}`);
  } catch (error) {
    failed += 1;
    console.error(`✗ ${name}`);
    console.error(`  ${error instanceof Error ? error.message : String(error)}`);
  }
}

function skip(name, reason) {
  skipped += 1;
  console.log(`- ${name} (skipped: ${reason})`);
}

function run(args) {
  const result = spawnSync(process.execPath, [CLI, ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    env: { ...process.env, FORCE_COLOR: '0' },
  });

  return {
    status: result.status,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
    output: `${result.stdout ?? ''}${result.stderr ?? ''}`,
  };
}

function expect(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function expectStatus(result, expected, label) {
  expect(
    result.status === expected,
    `${label}: expected exit ${expected}, got ${result.status}\n${result.output}`
  );
}

function expectText(output, text, label = text) {
  expect(output.includes(text), `missing output: ${label}`);
}

function expectNoText(output, text, label = text) {
  expect(!output.includes(text), `unexpected output: ${label}`);
}

function parseJson(result) {
  try {
    return JSON.parse(result.stdout);
  } catch {
    throw new Error(`invalid JSON output:\n${result.stdout}\n${result.stderr}`);
  }
}

const basicPath = 'examples/basic-app';
const monorepoPath = 'examples/monorepo';

console.log('CLI verification\n');

check('--version', () => {
  const result = run(['--version']);
  expectStatus(result, 0, '--version');
  expectText(result.stdout, '1.5.0');
});

check('-V', () => {
  const result = run(['-V']);
  expectStatus(result, 0, '-V');
  expectText(result.stdout, '1.5.0');
});

for (const flag of ['--help', '-h']) {
  check(flag, () => {
    const result = run([flag]);
    expectStatus(result, 0, flag);
    expectText(result.output, '--workspaces');
    expectText(result.output, '--workspace <name>');
    expectText(result.output, '--deep');
  });
}

check('--react exact + basic report', () => {
  const result = run(['--react', '19.2.0', '--path', basicPath]);
  expectStatus(result, 1, 'basic report');
  expectText(result.output, 'React Compatibility Report');
  expectText(result.output, 'react-select');
  expectText(result.output, 'react-final-form');
  expectText(result.output, 'react-router-dom');
  expectText(result.output, 'Framework detected: Vite');
  expectText(result.output, 'Companion upgrades (nearest)');
});

check('--react major', () => {
  const result = run(['--react', '19', '--path', basicPath, '--compact']);
  expectStatus(result, 1, 'major target');
  expectText(result.output, 'Target 19.');
});

check('--include-dev', () => {
  const without = run(['--react', '19.2.0', '--path', basicPath, '--compact']);
  expectNoText(without.output, '@types/react 18.2.0');
  const result = run([
    '--react',
    '19.2.0',
    '--path',
    basicPath,
    '--include-dev',
    '--compact',
  ]);
  expectStatus(result, 1, 'include dev');
  expectText(result.output, '@types/react 18.2.0');
  expectText(result.output, 'react-test-renderer');
});

check('--include-optional', () => {
  const without = run(['--react', '19.2.0', '--path', basicPath, '--compact']);
  expectNoText(without.output, 'react-transition-group');
  const result = run([
    '--react',
    '19.2.0',
    '--path',
    basicPath,
    '--include-optional',
    '--compact',
  ]);
  expectStatus(result, 1, 'include optional');
  expectText(result.output, 'react-transition-group');
});

check('--json', () => {
  const result = run(['--react', '19.2.0', '--path', basicPath, '--json']);
  expectStatus(result, 1, 'json');
  const report = parseJson(result);
  expect(report.schemaVersion === 2, 'unexpected schema version');
  expect(report.lockfile === 'package-lock.json', 'lockfile should be package-lock.json');
  expect(Array.isArray(report.dependencies), 'dependencies should be an array');
  expect(report.overrides.length === 0, 'basic app should have no overrides');
});

check('--compact', () => {
  const result = run(['--react', '19.2.0', '--path', basicPath, '--compact']);
  expectStatus(result, 1, 'compact');
  expectNoText(result.output, 'FIX (NEAREST / LATEST)');
  expectText(result.output, 'react-select 5.8.0');
});

check('--no-ai-prompt', () => {
  const result = run([
    '--react',
    '19.2.0',
    '--path',
    basicPath,
    '--include-dev',
    '--no-ai-prompt',
  ]);
  expectStatus(result, 1, 'no ai prompt');
  expectText(result.output, 'Manual review needed');
  expectNoText(result.output, 'AI review prompt (copy/paste)');
});

check('--fix=none', () => {
  const result = run(['--react', '19.2.0', '--path', basicPath, '--fix=none']);
  expectStatus(result, 1, 'fix none');
  expectNoText(result.output, 'Applying ');
});

check('--fix=nearest --dry-run', () => {
  const before = readFileSync(join(ROOT, basicPath, 'package.json'), 'utf8');
  const result = run([
    '--react',
    '19.2.0',
    '--path',
    basicPath,
    '--fix=nearest',
    '--dry-run',
  ]);
  expectStatus(result, 0, 'nearest dry-run');
  expectText(result.output, 'Dry run complete');
  expectText(result.output, '5.9.0');
  const after = readFileSync(join(ROOT, basicPath, 'package.json'), 'utf8');
  expect(before === after, 'dry-run changed package.json');
});

check('--fix=latest --dry-run', () => {
  const result = run([
    '--react',
    '19.2.0',
    '--path',
    basicPath,
    '--fix=latest',
    '--dry-run',
  ]);
  expectStatus(result, 0, 'latest dry-run');
  expectText(result.output, 'Dry run complete');
  expectText(result.output, '5.10.2');
});

check('--fix=nearest applies and installs in an isolated copy', () => {
  const directory = mkdtempSync(join(tmpdir(), 'react-compat-verify-fix-'));

  try {
    cpSync(join(ROOT, basicPath), directory, { recursive: true });
    const result = run(['--react', '19.2.0', '--path', directory, '--fix=nearest']);
    expectStatus(result, 0, 'nearest fix');
    expectText(result.output, 'Updated package.json');
    expectText(result.output, 'Installation complete');

    const packageJson = JSON.parse(readFileSync(join(directory, 'package.json'), 'utf8'));
    expect(
      packageJson.dependencies['react-select'] === '5.9.0',
      'react-select was not upgraded'
    );
    expect(
      packageJson.dependencies['react-final-form'] === '7.0.0',
      'react-final-form was not upgraded'
    );
    expect(
      packageJson.dependencies['final-form'] === '^5.0.0',
      'final-form companion was not upgraded'
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

check('--dry-run validation', () => {
  const result = run(['--react', '19.2.0', '--path', basicPath, '--dry-run']);
  expectStatus(result, 2, 'dry-run validation');
  expectText(result.output, '--dry-run requires --fix=nearest or --fix=latest');
});

check('--json + --fix validation', () => {
  const result = run([
    '--react',
    '19.2.0',
    '--path',
    basicPath,
    '--json',
    '--fix=nearest',
  ]);
  expectStatus(result, 2, 'json fix validation');
  expectText(result.output, '--fix cannot be combined with --json');
});

check('--concurrency', () => {
  const result = run(['--react', '19.2.0', '--path', basicPath, '--concurrency', '1']);
  expectStatus(result, 1, 'concurrency 1');
  expectText(result.output, 'React Compatibility Report');
  const invalid = run(['--react', '19.2.0', '--path', basicPath, '--concurrency', '0']);
  expectStatus(invalid, 2, 'concurrency 0');
  expectText(invalid.output, 'between 1 and 64');
});

check('--no-cache', () => {
  const result = run(['--react', '19.2.0', '--path', basicPath, '--no-cache']);
  expectStatus(result, 1, 'no cache');
  expectText(result.output, 'React Compatibility Report');
});

check('--refresh', () => {
  const result = run(['--react', '19.2.0', '--path', basicPath, '--refresh', '--compact']);
  expectStatus(result, 1, 'refresh');
  expectText(result.output, 'react-select');
});

check('--include-prerelease', () => {
  const result = run([
    '--react',
    '19.0.0-rc.1',
    '--include-prerelease',
    '--path',
    basicPath,
    '--compact',
  ]);
  expectStatus(result, 1, 'include prerelease');
  expectText(result.output, 'Target 19.0.0-rc.1');
});

check('Node engine warning', () => {
  const result = run(['--react', '19.2.3', '--path', 'examples/engine-app']);
  expectStatus(result, 1, 'engine warning');
  expectText(result.output, 'requires Node');
});

check('--no-engine-check', () => {
  const result = run([
    '--react',
    '19.2.3',
    '--path',
    'examples/engine-app',
    '--no-engine-check',
  ]);
  expectStatus(result, 1, 'no engine check');
  expectNoText(result.output, 'requires Node');
});

check('--deep skips without node_modules', () => {
  const result = run(['--react', '19.2.0', '--path', basicPath, '--deep']);
  expectStatus(result, 1, 'deep without node_modules');
  expectText(result.output, 'Deep scan skipped because no installed packages were found');
});

check('override-only warning is non-fatal by default', () => {
  const result = run(['--react', '19.2.0', '--path', 'examples/overrides/strict-app']);
  expectStatus(result, 0, 'override-only non-strict');
  expectText(result.output, 'No incompatible React packages found');
  expectText(result.output, 'overrides, warnings, or unknown checks remain');
});

check('--strict fails on override warnings', () => {
  const result = run([
    '--react',
    '19.2.0',
    '--path',
    'examples/overrides/strict-app',
    '--strict',
  ]);
  expectStatus(result, 1, 'strict overrides');
  expectText(result.output, 'Strict mode');
  expectText(result.output, 'overrides');
});

check('npm overrides reporting', () => {
  const result = run(['--react', '19.2.0', '--path', 'examples/overrides/npm-app']);
  expectStatus(result, 1, 'npm overrides');
  expectText(result.output, 'Package manager overrides');
  expectText(result.output, 'chart-lib > react');
  expectText(result.output, 'may not change the installed version');
  expectText(result.output, '(npm, package.json)');
});

check('Yarn resolutions reporting', () => {
  const result = run(['--react', '19.2.0', '--path', 'examples/overrides/yarn-app']);
  expectStatus(result, 1, 'yarn resolutions');
  expectText(result.output, '**/react');
  expectText(result.output, '(yarn');
});

check('pnpm-workspace overrides reporting', () => {
  const result = run(['--react', '19.2.0', '--path', 'examples/overrides/pnpm-app']);
  expectStatus(result, 1, 'pnpm overrides');
  expectText(result.output, 'pnpm-workspace.yaml');
  expectText(result.output, 'selector: react-dom>react:peer');
  expectText(result.output, '@example/*');
});

check('Bun lockfile fallback', () => {
  const result = run(['--react', '19.2.0', '--path', 'examples/bun-app', '--json']);
  expectStatus(result, 1, 'bun json');
  const report = parseJson(result);
  expect(report.lockfile === 'bun.lock', 'lockfile should be bun.lock');
  const dep = report.dependencies.find(item => item.name === 'react-select');
  expect(dep?.versionSource === 'lockfile', 'react-select should use lockfile versions');
  expect(dep?.installedVersion === '5.8.0', 'unexpected bun.lock version');
});

check('--workspaces aggregate report', () => {
  const result = run(['--react', '19.2.0', '--workspaces', '--path', monorepoPath]);
  expectStatus(result, 1, 'workspaces');
  expectText(result.output, 'Workspace Compatibility Report');
  expectText(result.output, '@example/web');
  expectText(result.output, '@example/ui');
  expectText(result.output, 'Package manager overrides');
});

check('--workspaces --compact', () => {
  const result = run([
    '--react',
    '19.2.0',
    '--workspaces',
    '--compact',
    '--path',
    monorepoPath,
  ]);
  expectStatus(result, 1, 'workspaces compact');
  expectText(result.output, '@example/web apps/web');
  expectText(result.output, '@example/ui packages/ui');
});

check('--workspaces --json', () => {
  const result = run([
    '--react',
    '19.2.0',
    '--workspaces',
    '--json',
    '--path',
    monorepoPath,
  ]);
  expectStatus(result, 1, 'workspaces json');
  const report = parseJson(result);
  expect(report.summary.workspaces === 2, 'expected 2 workspaces');
  expect(report.overrides.length === 1, 'expected the root override');
  expect(report.workspaces.map(item => item.name).join(',') === '@example/web,@example/ui', 'workspace names differ');
});

check('--workspace by package name', () => {
  const result = run([
    '--react',
    '19.2.0',
    '--workspace',
    '@example/web',
    '--path',
    monorepoPath,
  ]);
  expectStatus(result, 1, 'workspace name');
  expectText(result.output, 'Workspace @example/web (apps/web)');
  expectText(result.output, '../../package.json');
});

check('--workspace by relative path', () => {
  const result = run([
    '--react',
    '19.2.0',
    '--workspace',
    'apps/web',
    '--path',
    monorepoPath,
  ]);
  expectStatus(result, 1, 'workspace path');
  expectText(result.output, 'Workspace @example/web (apps/web)');
});

check('missing workspace error', () => {
  const result = run([
    '--react',
    '19.2.0',
    '--workspace',
    'missing',
    '--path',
    monorepoPath,
  ]);
  expectStatus(result, 2, 'missing workspace');
  expectText(result.output, 'Workspace "missing" not found');
});

check('--workspaces + --workspace validation', () => {
  const result = run([
    '--react',
    '19.2.0',
    '--workspaces',
    '--workspace',
    '@example/web',
    '--path',
    monorepoPath,
  ]);
  expectStatus(result, 2, 'workspace flags');
  expectText(result.output, '--workspace cannot be combined with --workspaces');
});

check('--workspaces --fix=nearest --dry-run', () => {
  const result = run([
    '--react',
    '19.2.0',
    '--workspaces',
    '--fix=nearest',
    '--dry-run',
    '--path',
    monorepoPath,
  ]);
  expectStatus(result, 0, 'workspaces dry-run');
  expectText(result.output, 'Dry run complete');
  expectText(result.output, 'Package manager overrides');
});

check('npm: alias is skipped by --fix', () => {
  const setup = spawnSync(process.execPath, [join(ROOT, 'examples/alias-app/setup.js')], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  expect(setup.status === 0, 'alias setup failed');

  try {
    const before = readFileSync(join(ROOT, 'examples/alias-app/package.json'), 'utf8');
    const report = run(['--react', '19.2.0', '--path', 'examples/alias-app']);
    expectStatus(report, 1, 'alias report');
    expectText(report.output, 'react-select');

    const fix = run(['--react', '19.2.0', '--fix=nearest', '--path', 'examples/alias-app']);
    expectStatus(fix, 1, 'alias fix');
    expectText(fix.output, 'Skipping react-select: non-registry range "npm:react-select@5.8.0"');

    const after = readFileSync(join(ROOT, 'examples/alias-app/package.json'), 'utf8');
    expect(before === after, 'alias --fix changed package.json');
  } finally {
    spawnSync('rm', ['-rf', join(ROOT, 'examples/alias-app/node_modules')]);
  }
});

const deepPath = join(ROOT, 'examples/deep-app');
if (existsSync(join(deepPath, 'node_modules'))) {
  check('--deep transitive conflict', () => {
    const result = run(['--react', '19.2.0', '--path', 'examples/deep-app', '--deep']);
    expectStatus(result, 1, 'deep');
    expectText(result.output, 'Transitive React conflicts');
    expectText(result.output, 'react-popper');
    expectText(result.output, 'required by: reactstrap');
  });

  check('--deep-depth', () => {
    const result = run([
      '--react',
      '19.2.0',
      '--path',
      'examples/deep-app',
      '--deep',
      '--deep-depth',
      '2',
    ]);
    expectStatus(result, 1, 'deep depth');
    expectText(result.output, 'react-popper');
  });
} else {
  skip('--deep transitive conflict', 'run npm install in examples/deep-app');
  skip('--deep-depth', 'run npm install in examples/deep-app');
}

console.log(`\n${passed} passed, ${failed} failed, ${skipped} skipped`);
process.exit(failed === 0 ? 0 : 1);

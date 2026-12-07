import { EventEmitter } from 'node:events';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyWorkspaceUpgrades } from './workspace-upgrader.js';
import type { AnalysisResult, DependencyAnalysis, WorkspacePackage } from '../types/index.js';

const state = vi.hoisted(() => ({
  exitCode: 1,
  calls: [] as Array<{ command: string; args: string[]; cwd: string }>,
}));

vi.mock('node:child_process', () => ({
  spawn: vi.fn((command: string, args: string[], options: { cwd: string }) => {
    state.calls.push({ command, args, cwd: options.cwd });
    const child = new EventEmitter();
    setImmediate(() => child.emit('close', state.exitCode));
    return child;
  }),
}));

const tempDirectories: string[] = [];

beforeAll(() => {
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

beforeEach(() => {
  state.exitCode = 1;
  state.calls.length = 0;
});

afterEach(async () => {
  await Promise.all(
    tempDirectories.splice(0).map(directory => rm(directory, { recursive: true, force: true }))
  );
});

function makeDependency(): DependencyAnalysis {
  return {
    name: 'react-select',
    declaredRange: '^5.8.0',
    installedVersion: '5.8.0',
    versionSource: 'node_modules',
    status: 'incompatible',
    supportedReactRange: '^16.8.0 || ^17.0.0 || ^18.0.0',
    nearestCompatibleVersion: '5.9.0',
    latestCompatibleVersion: '5.10.2',
    latestVersion: '5.10.2',
    latestVersionStatus: 'compatible',
    dependencyType: 'dependencies',
    requiredUpgradesForNearest: [],
    requiredUpgradesForLatest: [],
    requiredUpgradesForLatestCompatible: [],
    warnings: [],
  };
}

function makeResult(): AnalysisResult {
  const dependencies = [makeDependency()];

  return {
    targetReactVersion: '19.2.0',
    currentReactVersion: '18.2.0',
    currentReactRange: '^18.2.0',
    dependencies,
    hasIncompatible: true,
    hasUnknown: false,
    warnings: [],
  };
}

async function createWorkspace(
  root: string,
  name: string
): Promise<{ workspace: WorkspacePackage; packageJsonPath: string }> {
  const absolutePath = join(root, 'packages', name);
  const packageJsonPath = join(absolutePath, 'package.json');

  await mkdir(absolutePath, { recursive: true });
  await writeFile(
    packageJsonPath,
    `${JSON.stringify(
      {
        name,
        dependencies: {
          react: '^18.2.0',
          'react-select': '^5.8.0',
        },
      },
      null,
      2
    )}\n`,
    'utf-8'
  );

  return {
    workspace: {
      name,
      relativePath: join('packages', name),
      absolutePath,
    },
    packageJsonPath,
  };
}

async function createRoot(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'react-compat-check-workspace-upgrader-'));
  tempDirectories.push(directory);

  await writeFile(
    join(directory, 'package.json'),
    `${JSON.stringify({ name: 'monorepo', workspaces: ['packages/*'] }, null, 2)}\n`,
    'utf-8'
  );

  return directory;
}

describe('applyWorkspaceUpgrades', () => {
  it('restores every workspace package.json when the root install fails', async () => {
    const root = await createRoot();
    const app = await createWorkspace(root, 'app');
    const ui = await createWorkspace(root, 'ui');
    const originalApp = await readFile(app.packageJsonPath, 'utf-8');
    const originalUi = await readFile(ui.packageJsonPath, 'utf-8');
    const result = makeResult();

    const applyResult = await applyWorkspaceUpgrades(
      [
        {
          workspace: app.workspace,
          result,
          selections: [
            {
              packageName: 'react-select',
              action: 'nearest-compatible',
              targetVersion: '5.9.0',
            },
          ],
        },
        {
          workspace: ui.workspace,
          result,
          selections: [
            {
              packageName: 'react-select',
              action: 'nearest-compatible',
              targetVersion: '5.9.0',
            },
          ],
        },
      ],
      root
    );

    expect(applyResult.success).toBe(false);
    expect(applyResult.updatedPackages).toEqual([]);
    expect(state.calls).toHaveLength(1);
    expect(state.calls[0].cwd).toBe(root);
    await expect(readFile(app.packageJsonPath, 'utf-8')).resolves.toBe(originalApp);
    await expect(readFile(ui.packageJsonPath, 'utf-8')).resolves.toBe(originalUi);
  });

  it('updates all workspaces and installs once at the monorepo root', async () => {
    state.exitCode = 0;
    const root = await createRoot();
    const app = await createWorkspace(root, 'app');
    const ui = await createWorkspace(root, 'ui');
    const result = makeResult();

    const applyResult = await applyWorkspaceUpgrades(
      [
        {
          workspace: app.workspace,
          result,
          selections: [
            {
              packageName: 'react-select',
              action: 'nearest-compatible',
              targetVersion: '5.9.0',
            },
          ],
        },
        {
          workspace: ui.workspace,
          result,
          selections: [
            {
              packageName: 'react-select',
              action: 'nearest-compatible',
              targetVersion: '5.9.0',
            },
          ],
        },
      ],
      root
    );

    expect(applyResult.success).toBe(true);
    expect(applyResult.updatedPackages.sort()).toEqual(['app:react-select', 'ui:react-select']);
    expect(state.calls).toHaveLength(1);
    expect(state.calls[0].cwd).toBe(root);

    const appPackageJson = JSON.parse(await readFile(app.packageJsonPath, 'utf-8')) as {
      dependencies: Record<string, string>;
    };
    const uiPackageJson = JSON.parse(await readFile(ui.packageJsonPath, 'utf-8')) as {
      dependencies: Record<string, string>;
    };

    expect(appPackageJson.dependencies['react-select']).toBe('^5.9.0');
    expect(uiPackageJson.dependencies['react-select']).toBe('^5.9.0');
  });

  it('does not install when every selection is skipped', async () => {
    const root = await createRoot();
    const app = await createWorkspace(root, 'app');

    const applyResult = await applyWorkspaceUpgrades(
      [
        {
          workspace: app.workspace,
          result: makeResult(),
          selections: [
            {
              packageName: 'react-select',
              action: 'skip',
              targetVersion: null,
            },
          ],
        },
      ],
      root
    );

    expect(applyResult.success).toBe(true);
    expect(applyResult.updatedPackages).toEqual([]);
    expect(applyResult.skippedPackages).toEqual(['app:react-select']);
    expect(state.calls).toHaveLength(0);
  });
});

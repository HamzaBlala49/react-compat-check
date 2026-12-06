import { EventEmitter } from 'node:events';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { applyUpgrades } from './upgrader.js';
import type { DependencyAnalysis } from '../types/index.js';

vi.mock('node:child_process', () => ({
  spawn: vi.fn(() => {
    const child = new EventEmitter();
    setImmediate(() => child.emit('close', 1));
    return child;
  }),
}));

const tempDirectories: string[] = [];

beforeAll(() => {
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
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

describe('applyUpgrades', () => {
  it('restores package.json when install fails', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'react-compat-check-rollback-'));
    tempDirectories.push(directory);
    const packageJsonPath = join(directory, 'package.json');
    const original = `${JSON.stringify(
      {
        name: 'fixture',
        dependencies: {
          'react-select': '^5.8.0',
        },
      },
      null,
      2
    )}\n`;

    await writeFile(packageJsonPath, original, 'utf-8');

    const result = await applyUpgrades(
      [
        {
          packageName: 'react-select',
          action: 'nearest-compatible',
          targetVersion: '5.9.0',
        },
      ],
      [makeDependency()],
      true,
      directory
    );

    expect(result.success).toBe(false);
    await expect(readFile(packageJsonPath, 'utf-8')).resolves.toBe(original);
  });
});

import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, describe, it, expect, vi } from 'vitest';
import {
  applyFixMode,
  collectCompanionUpgrades,
  collectNewPeerDependencies,
  updatePackageJson,
} from './upgrader.js';
import type { DependencyAnalysis } from '../types/index.js';

const tempDirectories: string[] = [];

beforeAll(() => {
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
});

afterEach(async () => {
  await Promise.all(
    tempDirectories.splice(0).map(directory => rm(directory, { recursive: true, force: true }))
  );
});

type DependencyOverrides = Partial<DependencyAnalysis> & { name: string };

function makeDependency(overrides: DependencyOverrides): DependencyAnalysis {
  return {
    declaredRange: '^1.0.0',
    installedVersion: '1.0.0',
    versionSource: 'node_modules',
    status: 'incompatible',
    supportedReactRange: '^16.8.0 || ^17.0.0 || ^18.0.0',
    nearestCompatibleVersion: null,
    latestCompatibleVersion: null,
    latestVersion: '1.0.0',
    latestVersionStatus: 'incompatible',
    dependencyType: 'dependencies',
    requiredUpgradesForNearest: [],
    requiredUpgradesForLatest: [],
    requiredUpgradesForLatestCompatible: [],
    warnings: [],
    ...overrides,
  };
}

describe('applyFixMode', () => {
  const mockDeps: DependencyAnalysis[] = [
    makeDependency({
      name: 'react-redux',
      installedVersion: '8.1.3',
      nearestCompatibleVersion: '9.0.0',
      latestCompatibleVersion: '9.2.0',
      latestVersion: '9.2.0',
      latestVersionStatus: 'compatible',
    }),
    makeDependency({
      name: 'react-select',
      installedVersion: '3.0.4',
      nearestCompatibleVersion: '5.9.0',
      latestCompatibleVersion: '5.10.2',
      latestVersion: '5.10.2',
      latestVersionStatus: 'compatible',
    }),
  ];

  it('should return skip action for all deps when fix mode is none', () => {
    const selections = applyFixMode(mockDeps, 'none');

    expect(selections).toHaveLength(2);
    expect(selections.every(s => s.action === 'skip')).toBe(true);
  });

  it('should return nearest-compatible action when fix mode is nearest', () => {
    const selections = applyFixMode(mockDeps, 'nearest');

    expect(selections).toHaveLength(2);
    expect(selections[0].action).toBe('nearest-compatible');
    expect(selections[0].targetVersion).toBe('9.0.0');
    expect(selections[1].action).toBe('nearest-compatible');
    expect(selections[1].targetVersion).toBe('5.9.0');
  });

  it('should use latest compatible versions when fix mode is latest', () => {
    const selections = applyFixMode(mockDeps, 'latest');

    expect(selections).toHaveLength(2);
    expect(selections[0].action).toBe('latest');
    expect(selections[0].targetVersion).toBe('9.2.0');
    expect(selections[1].action).toBe('latest');
    expect(selections[1].targetVersion).toBe('5.10.2');
  });

  it('should skip packages without a nearest compatible version instead of falling back', () => {
    const depsWithoutNearest: DependencyAnalysis[] = [
      {
        ...mockDeps[0],
        nearestCompatibleVersion: null,
        latestCompatibleVersion: '9.2.0',
      },
    ];

    const selections = applyFixMode(depsWithoutNearest, 'nearest');

    expect(selections[0].action).toBe('skip');
    expect(selections[0].targetVersion).toBeNull();
  });

  it('should skip packages without a latest compatible version', () => {
    const depsWithoutLatestCompatible: DependencyAnalysis[] = [
      {
        ...mockDeps[0],
        latestCompatibleVersion: null,
      },
    ];

    const selections = applyFixMode(depsWithoutLatestCompatible, 'latest');

    expect(selections[0].action).toBe('skip');
    expect(selections[0].targetVersion).toBeNull();
  });
});

describe('collectCompanionUpgrades', () => {
  const mockDeps: DependencyAnalysis[] = [
    makeDependency({
      name: 'react-final-form',
      installedVersion: '6.5.9',
      nearestCompatibleVersion: '7.0.0',
      latestCompatibleVersion: '7.1.0',
      latestVersion: '7.1.0',
      latestVersionStatus: 'compatible',
      requiredUpgradesForNearest: [
        {
          name: 'final-form',
          currentVersion: '4.20.0',
          requiredVersion: '^4.20.10',
          requiredBy: ['react-final-form'],
        },
      ],
      requiredUpgradesForLatest: [
        {
          name: 'final-form',
          currentVersion: '4.20.0',
          requiredVersion: '^4.21.0',
          requiredBy: ['react-final-form'],
        },
      ],
      requiredUpgradesForLatestCompatible: [
        {
          name: 'final-form',
          currentVersion: '4.20.0',
          requiredVersion: '^4.21.0',
          requiredBy: ['react-final-form'],
        },
      ],
    }),
  ];

  it('should collect companion upgrades for nearest-compatible action', () => {
    const selections = [
      {
        packageName: 'react-final-form',
        action: 'nearest-compatible' as const,
        targetVersion: '7.0.0',
      },
    ];

    const companions = collectCompanionUpgrades(selections, mockDeps);

    expect(companions).toHaveLength(1);
    expect(companions[0].name).toBe('final-form');
    expect(companions[0].requiredVersion).toBe('^4.20.10');
  });

  it('should collect companion upgrades for latest-compatible action', () => {
    const selections = [
      { packageName: 'react-final-form', action: 'latest' as const, targetVersion: '7.1.0' },
    ];

    const companions = collectCompanionUpgrades(selections, mockDeps);

    expect(companions).toHaveLength(1);
    expect(companions[0].name).toBe('final-form');
    expect(companions[0].requiredVersion).toBe('^4.21.0');
  });

  it('should not collect companions for skipped packages', () => {
    const selections = [
      { packageName: 'react-final-form', action: 'skip' as const, targetVersion: null },
    ];

    const companions = collectCompanionUpgrades(selections, mockDeps);

    expect(companions).toHaveLength(0);
  });

  it('should deduplicate companion packages and merge requiredBy', () => {
    const depsWithDuplicates: DependencyAnalysis[] = [
      ...mockDeps,
      makeDependency({
        name: 'react-final-form-arrays',
        installedVersion: '3.1.4',
        nearestCompatibleVersion: '4.0.0',
        latestCompatibleVersion: '4.0.0',
        latestVersion: '4.0.0',
        latestVersionStatus: 'compatible',
        requiredUpgradesForNearest: [
          {
            name: 'final-form',
            currentVersion: '4.20.0',
            requiredVersion: '^4.21.0',
            requiredBy: ['react-final-form-arrays'],
          },
        ],
        requiredUpgradesForLatestCompatible: [
          {
            name: 'final-form',
            currentVersion: '4.20.0',
            requiredVersion: '^4.21.0',
            requiredBy: ['react-final-form-arrays'],
          },
        ],
      }),
    ];

    const selections = [
      {
        packageName: 'react-final-form',
        action: 'nearest-compatible' as const,
        targetVersion: '7.0.0',
      },
      {
        packageName: 'react-final-form-arrays',
        action: 'nearest-compatible' as const,
        targetVersion: '4.0.0',
      },
    ];

    const companions = collectCompanionUpgrades(selections, depsWithDuplicates);

    expect(companions).toHaveLength(1);
    expect(companions[0].requiredBy).toEqual(['react-final-form', 'react-final-form-arrays']);
  });
});

describe('collectNewPeerDependencies', () => {
  it('collects and deduplicates new peers for nearest upgrades', () => {
    const deps = [
      makeDependency({
        name: 'react-widget-a',
        nearestCompatibleVersion: '2.0.0',
        newPeerDependenciesForNearest: [
          {
            name: 'react-intl',
            requiredVersion: '^7.0.0',
            requiredBy: ['react-widget-a'],
          },
        ],
      }),
      makeDependency({
        name: 'react-widget-b',
        nearestCompatibleVersion: '3.0.0',
        newPeerDependenciesForNearest: [
          {
            name: 'react-intl',
            requiredVersion: '^7.0.0',
            requiredBy: ['react-widget-b'],
          },
        ],
      }),
    ];

    const peers = collectNewPeerDependencies(
      [
        {
          packageName: 'react-widget-a',
          action: 'nearest-compatible',
          targetVersion: '2.0.0',
        },
        {
          packageName: 'react-widget-b',
          action: 'nearest-compatible',
          targetVersion: '3.0.0',
        },
      ],
      deps
    );

    expect(peers).toEqual([
      {
        name: 'react-intl',
        requiredVersion: '^7.0.0',
        requiredBy: ['react-widget-a', 'react-widget-b'],
      },
    ]);
  });

  it('uses latest-compatible peers for latest upgrades', () => {
    const deps = [
      makeDependency({
        name: 'react-widget',
        latestCompatibleVersion: '2.0.0',
        newPeerDependenciesForLatestCompatible: [
          {
            name: 'react-intl',
            requiredVersion: '^8.0.0',
            requiredBy: ['react-widget'],
          },
        ],
      }),
    ];

    const peers = collectNewPeerDependencies(
      [
        {
          packageName: 'react-widget',
          action: 'latest',
          targetVersion: '2.0.0',
        },
      ],
      deps
    );

    expect(peers[0].requiredVersion).toBe('^8.0.0');
  });
});

describe('updatePackageJson', () => {
  it('updates main and companion packages in the correct sections', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'react-compat-check-upgrade-'));
    tempDirectories.push(directory);
    const packageJsonPath = join(directory, 'package.json');

    await writeFile(
      packageJsonPath,
      `${JSON.stringify(
        {
          name: 'fixture',
          dependencies: {
            'react-final-form': '^6.5.9',
            'final-form': '^4.20.10',
          },
          devDependencies: {
            'react-select': '^5.8.0',
          },
        },
        null,
        2
      )}\n`,
      'utf-8'
    );

    const deps: DependencyAnalysis[] = [
      makeDependency({
        name: 'react-final-form',
        installedVersion: '6.5.9',
        nearestCompatibleVersion: '7.0.0',
        latestCompatibleVersion: '7.0.1',
        requiredUpgradesForNearest: [
          {
            name: 'final-form',
            currentVersion: '4.20.10',
            requiredVersion: '^4.21.0',
            requiredBy: ['react-final-form'],
          },
        ],
      }),
      makeDependency({
        name: 'react-select',
        installedVersion: '5.8.0',
        dependencyType: 'devDependencies',
        nearestCompatibleVersion: '5.9.0',
        latestCompatibleVersion: '5.10.2',
      }),
    ];

    await updatePackageJson(
      [
        {
          packageName: 'react-final-form',
          action: 'nearest-compatible',
          targetVersion: '7.0.0',
        },
        {
          packageName: 'react-select',
          action: 'latest',
          targetVersion: '5.10.2',
        },
      ],
      deps,
      true,
      directory
    );

    const packageJson = JSON.parse(await readFile(packageJsonPath, 'utf-8'));
    expect(packageJson.dependencies['react-final-form']).toBe('^7.0.0');
    expect(packageJson.dependencies['final-form']).toBe('^4.21.0');
    expect(packageJson.devDependencies['react-select']).toBe('^5.10.2');
  });

  it('skips workspace and file ranges instead of rewriting them', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'react-compat-check-upgrade-'));
    tempDirectories.push(directory);
    const packageJsonPath = join(directory, 'package.json');

    await writeFile(
      packageJsonPath,
      `${JSON.stringify(
        {
          name: 'fixture',
          dependencies: {
            'react-select': 'workspace:*',
          },
        },
        null,
        2
      )}\n`,
      'utf-8'
    );

    const deps: DependencyAnalysis[] = [
      makeDependency({
        name: 'react-select',
        declaredRange: 'workspace:*',
        installedVersion: null,
        versionSource: 'package.json',
        nearestCompatibleVersion: '5.9.0',
        latestCompatibleVersion: '5.10.2',
      }),
    ];

    const result = await updatePackageJson(
      [
        {
          packageName: 'react-select',
          action: 'nearest-compatible',
          targetVersion: '5.9.0',
        },
      ],
      deps,
      true,
      directory
    );

    expect(result.skippedPackages).toEqual(['react-select']);
    const packageJson = JSON.parse(await readFile(packageJsonPath, 'utf-8'));
    expect(packageJson.dependencies['react-select']).toBe('workspace:*');
  });

  it('skips npm aliases and other non-registry protocols instead of rewriting them', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'react-compat-check-upgrade-'));
    tempDirectories.push(directory);
    const packageJsonPath = join(directory, 'package.json');

    await writeFile(
      packageJsonPath,
      `${JSON.stringify(
        {
          name: 'fixture',
          dependencies: {
            'react-select': 'npm:react-select@^5.8.0',
            'ui-kit': 'catalog:',
            'legacy-ui': 'github:acme/legacy-ui#v1.0.0',
          },
        },
        null,
        2
      )}\n`,
      'utf-8'
    );

    const deps: DependencyAnalysis[] = [
      makeDependency({
        name: 'react-select',
        declaredRange: 'npm:react-select@^5.8.0',
        nearestCompatibleVersion: '5.9.0',
        latestCompatibleVersion: '5.10.2',
      }),
      makeDependency({
        name: 'ui-kit',
        declaredRange: 'catalog:',
        nearestCompatibleVersion: '2.0.0',
        latestCompatibleVersion: '2.1.0',
      }),
      makeDependency({
        name: 'legacy-ui',
        declaredRange: 'github:acme/legacy-ui#v1.0.0',
        nearestCompatibleVersion: '2.0.0',
        latestCompatibleVersion: '2.1.0',
      }),
    ];

    const result = await updatePackageJson(
      [
        {
          packageName: 'react-select',
          action: 'nearest-compatible',
          targetVersion: '5.9.0',
        },
        {
          packageName: 'ui-kit',
          action: 'nearest-compatible',
          targetVersion: '2.0.0',
        },
        {
          packageName: 'legacy-ui',
          action: 'nearest-compatible',
          targetVersion: '2.0.0',
        },
      ],
      deps,
      true,
      directory
    );

    expect(result.updatedPackages).toEqual([]);
    expect(result.skippedPackages.sort()).toEqual(['legacy-ui', 'react-select', 'ui-kit']);
    const packageJson = JSON.parse(await readFile(packageJsonPath, 'utf-8'));
    expect(packageJson.dependencies['react-select']).toBe('npm:react-select@^5.8.0');
    expect(packageJson.dependencies['ui-kit']).toBe('catalog:');
    expect(packageJson.dependencies['legacy-ui']).toBe('github:acme/legacy-ui#v1.0.0');
  });
});

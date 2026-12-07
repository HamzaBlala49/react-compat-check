import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { applyOverridesToDependencies, readPackageOverrides } from './overrides.js';
import type { DependencyAnalysis, PackageOverride } from '../types/index.js';

const tempDirectories: string[] = [];

async function createTempDirectory(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'react-compat-check-overrides-'));
  tempDirectories.push(directory);
  return directory;
}

async function writeJson(path: string, data: unknown): Promise<void> {
  await mkdir(join(path, '..'), { recursive: true });
  await writeFile(path, `${JSON.stringify(data, null, 2)}\n`, 'utf-8');
}

function makeDependency(
  overrides: Partial<DependencyAnalysis> & { name: string }
): DependencyAnalysis {
  return {
    declaredRange: '^5.8.0',
    installedVersion: '5.8.0',
    versionSource: 'node_modules',
    status: 'compatible',
    supportedReactRange: '>=16.8',
    nearestCompatibleVersion: null,
    latestCompatibleVersion: null,
    latestVersion: '5.10.2',
    latestVersionStatus: 'compatible',
    dependencyType: 'dependencies',
    requiredUpgradesForNearest: [],
    requiredUpgradesForLatest: [],
    requiredUpgradesForLatestCompatible: [],
    warnings: [],
    ...overrides,
  };
}

afterEach(async () => {
  await Promise.all(
    tempDirectories.splice(0).map(directory => rm(directory, { recursive: true, force: true }))
  );
});

describe('readPackageOverrides', () => {
  it('reads npm, pnpm, and Yarn override syntaxes', async () => {
    const directory = await createTempDirectory();
    await writeJson(join(directory, 'package.json'), {
      name: 'fixture',
      overrides: {
        'react-select': '5.8.0',
        'chart-lib': {
          react: '18.2.0',
        },
      },
      pnpm: {
        overrides: {
          'foo@^1>bar@^2': '3.0.0',
          'react-router-dom': '6.20.0',
        },
      },
      resolutions: {
        '**/react': '18.2.0',
        'parent/@scope/pkg': '1.2.3',
        '@scope/direct': '4.5.6',
      },
    });

    const overrides = await readPackageOverrides(directory);

    expect(overrides).toContainEqual(
      expect.objectContaining({
        packageName: 'react-select',
        version: '5.8.0',
        manager: 'npm',
        selector: 'react-select',
        source: 'package.json',
        scope: 'direct',
      })
    );
    expect(overrides).toContainEqual(
      expect.objectContaining({
        packageName: 'react',
        version: '18.2.0',
        manager: 'npm',
        selector: 'chart-lib > react',
        parent: 'chart-lib',
        scope: 'transitive',
      })
    );
    expect(overrides).toContainEqual(
      expect.objectContaining({
        packageName: 'bar',
        version: '3.0.0',
        manager: 'pnpm',
        selector: 'foo@^1>bar@^2',
        parent: 'foo@^1',
        scope: 'transitive',
      })
    );
    expect(overrides).toContainEqual(
      expect.objectContaining({
        packageName: 'react-router-dom',
        version: '6.20.0',
        manager: 'pnpm',
        scope: 'direct',
      })
    );
    expect(overrides).toContainEqual(
      expect.objectContaining({
        packageName: 'react',
        version: '18.2.0',
        manager: 'yarn',
        selector: '**/react',
        scope: 'all',
      })
    );
    expect(overrides).toContainEqual(
      expect.objectContaining({
        packageName: '@scope/pkg',
        version: '1.2.3',
        manager: 'yarn',
        selector: 'parent/@scope/pkg',
        parent: 'parent',
        scope: 'transitive',
      })
    );
    expect(overrides).toContainEqual(
      expect.objectContaining({
        packageName: '@scope/direct',
        version: '4.5.6',
        manager: 'yarn',
        selector: '@scope/direct',
        scope: 'direct',
      })
    );
  });

  it('reads pnpm overrides from pnpm-workspace.yaml', async () => {
    const directory = await createTempDirectory();
    await writeJson(join(directory, 'package.json'), { name: 'fixture' });
    await writeFile(
      join(directory, 'pnpm-workspace.yaml'),
      `packages:
  - 'packages/*'
overrides:
  react-select: '5.8.0'
  'react-dom>react:peer': '^18.0.0 || ^19.0.0'
  '@babel/*:peer': '^7.0.0'
`,
      'utf-8'
    );

    const overrides = await readPackageOverrides(directory);

    expect(overrides).toContainEqual(
      expect.objectContaining({
        packageName: 'react-select',
        version: '5.8.0',
        manager: 'pnpm',
        source: 'pnpm-workspace.yaml',
        scope: 'direct',
      })
    );
    expect(overrides).toContainEqual(
      expect.objectContaining({
        packageName: 'react',
        version: '^18.0.0 || ^19.0.0',
        manager: 'pnpm',
        selector: 'react-dom>react:peer',
        scope: 'transitive',
      })
    );
    expect(overrides).toContainEqual(
      expect.objectContaining({
        packageName: '@babel/*',
        version: '^7.0.0',
        manager: 'pnpm',
        selector: '@babel/*:peer',
        scope: 'all',
      })
    );
  });

  it('reads overrides from a monorepo root and reports the relative source', async () => {
    const root = await createTempDirectory();
    const workspace = join(root, 'packages', 'app');
    await writeJson(join(root, 'package.json'), {
      name: 'monorepo',
      overrides: { 'react-select': '5.8.0' },
    });
    await mkdir(workspace, { recursive: true });

    const overrides = await readPackageOverrides(workspace, root);

    expect(overrides).toHaveLength(1);
    expect(overrides[0]).toMatchObject({
      packageName: 'react-select',
      source: join('..', '..', 'package.json'),
    });
  });
});

describe('applyOverridesToDependencies', () => {
  const directOverride: PackageOverride = {
    packageName: 'react-select',
    version: '5.8.0',
    manager: 'npm',
    selector: 'react-select',
    source: 'package.json',
    scope: 'direct',
  };

  it('attaches a direct override and warns when suggested fixes are outside it', () => {
    const dependencies = [
      makeDependency({
        name: 'react-select',
        status: 'incompatible',
        nearestCompatibleVersion: '5.9.0',
        latestCompatibleVersion: '5.10.2',
      }),
    ];

    const result = applyOverridesToDependencies(dependencies, [directOverride], '19.2.0');

    expect(result.dependencies[0].override).toEqual(directOverride);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].message).toContain('pins react-select to 5.8.0');
    expect(result.warnings[0].message).toContain('5.9.0 / 5.10.2');
  });

  it('does not warn when the override range allows the suggested target', () => {
    const dependencies = [
      makeDependency({
        name: 'react-select',
        status: 'incompatible',
        nearestCompatibleVersion: '5.9.0',
        latestCompatibleVersion: '5.10.2',
      }),
    ];

    const result = applyOverridesToDependencies(
      dependencies,
      [{ ...directOverride, version: '^5.0.0' }],
      '19.2.0'
    );

    expect(result.dependencies[0].override).toMatchObject({ version: '^5.0.0' });
    expect(result.warnings).toEqual([]);
  });

  it('matches wildcard override names against direct dependencies', () => {
    const dependencies = [
      makeDependency({
        name: '@babel/core',
        status: 'incompatible',
        nearestCompatibleVersion: '8.0.0',
        latestCompatibleVersion: '8.1.0',
      }),
    ];

    const result = applyOverridesToDependencies(
      dependencies,
      [
        {
          packageName: '@babel/*',
          version: '^7.0.0',
          manager: 'pnpm',
          selector: '@babel/*:peer',
          source: 'pnpm-workspace.yaml',
          scope: 'all',
        },
      ],
      '19.2.0'
    );

    expect(result.dependencies[0].override).toMatchObject({ packageName: '@babel/*' });
    expect(result.warnings[0].message).toContain('suggested 8.0.0 / 8.1.0');
  });

  it('warns when a transitive React override conflicts with the target React version', () => {
    const dependencies = [makeDependency({ name: 'react-select' })];
    const reactOverride: PackageOverride = {
      packageName: 'react',
      version: '18.2.0',
      manager: 'npm',
      selector: 'chart-lib > react',
      source: 'package.json',
      parent: 'chart-lib',
      scope: 'transitive',
    };

    const result = applyOverridesToDependencies(dependencies, [reactOverride], '19.2.0');

    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].packageName).toBe('react');
    expect(result.warnings[0].message).toContain('does not satisfy target React 19.2.0');
  });
});

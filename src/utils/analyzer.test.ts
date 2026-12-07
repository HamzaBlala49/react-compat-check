import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { analyzeProject } from './analyzer.js';
import { clearRegistryCache } from './registry.js';
import type { NpmPackageMetadata, RegistryOptions } from '../types/index.js';

const tempDirectories: string[] = [];

function jsonResponse(data: unknown, status: number = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

async function writeJson(path: string, data: unknown): Promise<void> {
  await mkdir(join(path, '..'), { recursive: true });
  await writeFile(path, `${JSON.stringify(data, null, 2)}\n`, 'utf-8');
}

async function createTempDirectory(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'react-compat-check-project-'));
  tempDirectories.push(directory);
  return directory;
}

async function createProject(): Promise<string> {
  const directory = await createTempDirectory();

  await writeJson(join(directory, 'package.json'), {
    name: 'fixture',
    private: true,
    dependencies: {
      react: '^18.2.0',
      'react-redux': '^8.1.3',
      lodash: '^4.17.21',
      'missing-pkg': '^1.0.0',
    },
  });

  await writeJson(join(directory, 'node_modules', 'react', 'package.json'), {
    name: 'react',
    version: '18.2.0',
  });

  await writeJson(join(directory, 'node_modules', 'react-redux', 'package.json'), {
    name: 'react-redux',
    version: '8.1.3',
    peerDependencies: { react: '^16.8.0 || ^17.0.0 || ^18.0.0' },
  });

  await writeJson(join(directory, 'node_modules', 'lodash', 'package.json'), {
    name: 'lodash',
    version: '4.17.21',
  });

  return directory;
}

const reactReduxMetadata: NpmPackageMetadata = {
  name: 'react-redux',
  'dist-tags': { latest: '9.2.0' },
  versions: {
    '8.1.3': {
      name: 'react-redux',
      version: '8.1.3',
      peerDependencies: { react: '^16.8.0 || ^17.0.0 || ^18.0.0' },
    },
    '9.2.0': {
      name: 'react-redux',
      version: '9.2.0',
      peerDependencies: { react: '^18.0.0 || ^19.0.0' },
    },
  },
};

const missingPackageMetadata: NpmPackageMetadata = {
  name: 'missing-pkg',
  'dist-tags': { latest: '2.0.0' },
  versions: {
    '1.0.0': {
      name: 'missing-pkg',
      version: '1.0.0',
      peerDependencies: { react: '^16.8.0 || ^17.0.0 || ^18.0.0' },
    },
    '2.0.0': {
      name: 'missing-pkg',
      version: '2.0.0',
      peerDependencies: { react: '^18.0.0 || ^19.0.0' },
    },
  },
};

beforeEach(() => {
  clearRegistryCache();
});

afterEach(async () => {
  await Promise.all(
    tempDirectories.splice(0).map(directory => rm(directory, { recursive: true, force: true }))
  );
});

describe('analyzeProject', () => {
  it('uses installed metadata, skips non-React packages, and reports progress', async () => {
    const directory = await createProject();
    const requestedUrls: string[] = [];
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      const value = String(url);
      requestedUrls.push(value);

      if (value.endsWith('/react-redux')) {
        return jsonResponse(reactReduxMetadata);
      }

      if (value.endsWith('/missing-pkg')) {
        return jsonResponse(missingPackageMetadata);
      }

      return jsonResponse({ error: 'not found' }, 404);
    });
    const progress: string[] = [];

    const result = await analyzeProject('19.0.0', {
      includeDev: false,
      includeOptional: false,
      checkEngines: false,
      projectPath: directory,
      concurrency: 2,
      registry: {
        cache: false,
        fetchImpl: fetchImpl as RegistryOptions['fetchImpl'],
      },
      onProgress: event => progress.push(`${event.completed}/${event.total}:${event.packageName}`),
    });

    expect(result.currentReactVersion).toBe('18.2.0');
    expect(result.currentReactRange).toBe('^18.2.0');
    expect(result.dependencies).toHaveLength(2);
    expect(result.hasIncompatible).toBe(true);
    expect(result.warnings).toEqual([]);

    const reactRedux = result.dependencies.find(dep => dep.name === 'react-redux');
    expect(reactRedux).toMatchObject({
      installedVersion: '8.1.3',
      versionSource: 'node_modules',
      status: 'incompatible',
      nearestCompatibleVersion: '9.2.0',
      latestCompatibleVersion: '9.2.0',
    });

    const missing = result.dependencies.find(dep => dep.name === 'missing-pkg');
    expect(missing).toMatchObject({
      installedVersion: '1.0.0',
      versionSource: 'package.json',
      status: 'incompatible',
      nearestCompatibleVersion: '2.0.0',
    });

    expect(requestedUrls.some(url => url.includes('lodash'))).toBe(false);
    expect(progress).toHaveLength(2);
    expect(progress[progress.length - 1]).toMatch(/^2\/2:/);
  });

  it('uses package-lock.json versions when node_modules is missing', async () => {
    const directory = await createTempDirectory();
    await writeJson(join(directory, 'package.json'), {
      name: 'lockfile-fixture',
      dependencies: {
        react: '^18.2.0',
        'react-select': '^5.8.0',
      },
    });
    await writeJson(join(directory, 'package-lock.json'), {
      lockfileVersion: 3,
      packages: {
        'node_modules/react-select': { version: '5.8.0' },
      },
    });

    const fetchImpl = vi.fn(async () => {
      return jsonResponse({
        name: 'react-select',
        'dist-tags': { latest: '5.9.0' },
        versions: {
          '5.8.0': {
            name: 'react-select',
            version: '5.8.0',
            peerDependencies: { react: '^16.8.0 || ^17.0.0 || ^18.0.0' },
          },
          '5.9.0': {
            name: 'react-select',
            version: '5.9.0',
            peerDependencies: { react: '^16.8.0 || ^17.0.0 || ^18.0.0 || ^19.0.0' },
          },
        },
      });
    });

    const result = await analyzeProject('19.0.0', {
      includeDev: false,
      includeOptional: false,
      checkEngines: false,
      projectPath: directory,
      registry: {
        cache: false,
        fetchImpl: fetchImpl as RegistryOptions['fetchImpl'],
      },
    });

    const select = result.dependencies.find(dep => dep.name === 'react-select');
    expect(result.lockfile).toBe('package-lock.json');
    expect(select).toMatchObject({
      installedVersion: '5.8.0',
      versionSource: 'lockfile',
      status: 'incompatible',
      nearestCompatibleVersion: '5.9.0',
    });
  });

  it('records registry failures as warnings instead of dropping them silently', async () => {
    const directory = await createProject();
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      if (String(url).endsWith('/broken-pkg')) {
        return jsonResponse({ error: 'unavailable' }, 500);
      }

      return jsonResponse({ error: 'not found' }, 404);
    });

    const packageJsonPath = join(directory, 'package.json');
    await writeFile(
      packageJsonPath,
      `${JSON.stringify(
        {
          name: 'fixture',
          dependencies: {
            react: '^18.2.0',
            'broken-pkg': '^1.0.0',
          },
        },
        null,
        2
      )}\n`,
      'utf-8'
    );

    const result = await analyzeProject('19.0.0', {
      includeDev: false,
      includeOptional: false,
      checkEngines: false,
      projectPath: directory,
      registry: {
        cache: false,
        retries: 0,
        fetchImpl: fetchImpl as RegistryOptions['fetchImpl'],
      },
    });

    expect(result.dependencies).toHaveLength(0);
    expect(result.hasUnknown).toBe(true);
    expect(result.warnings[0]).toMatchObject({
      packageName: 'broken-pkg',
    });
    expect(result.warnings[0].message).toContain('HTTP 500');
  });

  it('reads package manager overrides from the workspace root', async () => {
    const root = await createTempDirectory();
    const workspace = join(root, 'packages', 'app');
    await writeJson(join(root, 'package.json'), {
      name: 'monorepo',
      overrides: {
        'react-select': '5.8.0',
      },
    });
    await writeJson(join(workspace, 'package.json'), {
      name: 'app',
      dependencies: {
        react: '^19.2.0',
      },
    });

    const result = await analyzeProject('19.2.0', {
      includeDev: false,
      includeOptional: false,
      checkEngines: false,
      projectPath: workspace,
      overridesPath: root,
    });

    expect(result.overrides).toHaveLength(1);
    expect(result.overrides?.[0]).toMatchObject({
      packageName: 'react-select',
      version: '5.8.0',
      manager: 'npm',
      source: join('..', '..', 'package.json'),
    });
    expect(result.overrideWarnings).toEqual([]);
  });
});

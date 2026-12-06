import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { scanTransitiveDependencies } from './transitive.js';

const tempDirectories: string[] = [];

async function createTempDirectory(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'react-compat-check-transitive-'));
  tempDirectories.push(directory);
  return directory;
}

async function writeJson(path: string, data: unknown): Promise<void> {
  await mkdir(join(path, '..'), { recursive: true });
  await writeFile(path, `${JSON.stringify(data, null, 2)}\n`, 'utf-8');
}

afterEach(async () => {
  await Promise.all(
    tempDirectories.splice(0).map(directory => rm(directory, { recursive: true, force: true }))
  );
});

describe('scanTransitiveDependencies', () => {
  it('finds React-related transitive packages and their parents', async () => {
    const directory = await createTempDirectory();

    await writeJson(join(directory, 'package.json'), {
      name: 'fixture',
      dependencies: { 'library-a': '^1.0.0' },
    });
    await writeJson(join(directory, 'node_modules', 'library-a', 'package.json'), {
      name: 'library-a',
      version: '1.0.0',
      dependencies: { 'library-b': '^2.0.0' },
    });
    await writeJson(join(directory, 'node_modules', 'library-b', 'package.json'), {
      name: 'library-b',
      version: '2.0.0',
      peerDependencies: { react: '^16.8.0 || ^17.0.0 || ^18.0.0' },
    });

    const transitive = await scanTransitiveDependencies({
      projectPath: directory,
      targetReactVersion: '19.0.0',
      directDependencies: [{ name: 'library-a' }],
    });

    expect(transitive).toHaveLength(1);
    expect(transitive[0]).toMatchObject({
      name: 'library-b',
      installedVersion: '2.0.0',
      status: 'incompatible',
      requiredBy: ['library-a'],
      chain: ['library-a'],
    });
  });

  it('does not duplicate direct packages in the transitive result', async () => {
    const directory = await createTempDirectory();

    await writeJson(join(directory, 'package.json'), {
      name: 'fixture',
      dependencies: { 'library-a': '^1.0.0' },
    });
    await writeJson(join(directory, 'node_modules', 'library-a', 'package.json'), {
      name: 'library-a',
      version: '1.0.0',
      peerDependencies: { react: '^18.0.0' },
    });

    const transitive = await scanTransitiveDependencies({
      projectPath: directory,
      targetReactVersion: '19.0.0',
      directDependencies: [{ name: 'library-a' }],
    });

    expect(transitive).toEqual([]);
  });

  it('respects the maximum depth', async () => {
    const directory = await createTempDirectory();

    await writeJson(join(directory, 'package.json'), {
      name: 'fixture',
      dependencies: { 'library-a': '^1.0.0' },
    });
    await writeJson(join(directory, 'node_modules', 'library-a', 'package.json'), {
      name: 'library-a',
      version: '1.0.0',
      dependencies: { 'library-b': '^1.0.0' },
    });
    await writeJson(join(directory, 'node_modules', 'library-b', 'package.json'), {
      name: 'library-b',
      version: '1.0.0',
      dependencies: { 'library-c': '^1.0.0' },
    });
    await writeJson(join(directory, 'node_modules', 'library-c', 'package.json'), {
      name: 'library-c',
      version: '1.0.0',
      peerDependencies: { react: '^18.0.0' },
    });

    const transitive = await scanTransitiveDependencies({
      projectPath: directory,
      targetReactVersion: '19.0.0',
      directDependencies: [{ name: 'library-a' }],
      maxDepth: 1,
    });

    expect(transitive).toEqual([]);
  });
});

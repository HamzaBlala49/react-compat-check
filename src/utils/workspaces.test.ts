import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { detectWorkspaces, findWorkspaceRoot, selectWorkspaces } from './workspaces.js';

const tempDirectories: string[] = [];

async function createRoot(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'react-compat-check-workspaces-'));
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

describe('detectWorkspaces', () => {
  it('detects package.json workspaces patterns', async () => {
    const root = await createRoot();
    await writeJson(join(root, 'package.json'), {
      name: 'monorepo',
      workspaces: ['packages/*'],
    });
    await writeJson(join(root, 'packages', 'app', 'package.json'), {
      name: 'app',
    });
    await writeJson(join(root, 'packages', 'ui', 'package.json'), {
      name: '@scope/ui',
    });

    const workspaces = await detectWorkspaces(root);

    expect(workspaces).toEqual([
      {
        name: 'app',
        relativePath: join('packages', 'app'),
        absolutePath: join(root, 'packages', 'app'),
      },
      {
        name: '@scope/ui',
        relativePath: join('packages', 'ui'),
        absolutePath: join(root, 'packages', 'ui'),
      },
    ]);
  });

  it('supports exclusion patterns and pnpm-workspace.yaml', async () => {
    const root = await createRoot();
    await writeJson(join(root, 'package.json'), { name: 'monorepo' });
    await writeFile(
      join(root, 'pnpm-workspace.yaml'),
      `packages:\n  - 'apps/*'\n  - '!apps/legacy'\n`,
      'utf-8'
    );
    await writeJson(join(root, 'apps', 'web', 'package.json'), { name: 'web' });
    await writeJson(join(root, 'apps', 'legacy', 'package.json'), { name: 'legacy' });

    const workspaces = await detectWorkspaces(root);

    expect(workspaces.map(workspace => workspace.name)).toEqual(['web']);
  });

  it('supports double-star workspace patterns', async () => {
    const root = await createRoot();
    await writeJson(join(root, 'package.json'), {
      name: 'monorepo',
      workspaces: ['apps/**'],
    });
    await writeJson(join(root, 'apps', 'web', 'package.json'), { name: 'web' });
    await writeJson(join(root, 'apps', 'nested', 'deep', 'package.json'), {
      name: 'deep',
    });

    const workspaces = await detectWorkspaces(root);

    expect(workspaces.map(workspace => workspace.name)).toEqual(['deep', 'web']);
  });

  it('returns an empty list when no workspace config exists', async () => {
    const root = await createRoot();
    await writeJson(join(root, 'package.json'), { name: 'single' });

    await expect(detectWorkspaces(root)).resolves.toEqual([]);
  });
});

describe('findWorkspaceRoot', () => {
  it('walks up from a workspace package to the monorepo root', async () => {
    const root = await createRoot();
    await writeJson(join(root, 'package.json'), {
      name: 'monorepo',
      workspaces: ['packages/*'],
    });
    await writeJson(join(root, 'packages', 'app', 'package.json'), { name: 'app' });

    await expect(findWorkspaceRoot(join(root, 'packages', 'app'))).resolves.toBe(root);
  });

  it('returns null when no workspace root exists', async () => {
    const root = await createRoot();
    await writeJson(join(root, 'package.json'), { name: 'single' });

    await expect(findWorkspaceRoot(root)).resolves.toBeNull();
  });
});

describe('selectWorkspaces', () => {
  it('selects a workspace by package name or relative path', async () => {
    const root = await createRoot();
    await writeJson(join(root, 'package.json'), {
      name: 'monorepo',
      workspaces: ['packages/*'],
    });
    await writeJson(join(root, 'packages', 'app', 'package.json'), { name: 'app' });
    await writeJson(join(root, 'packages', 'ui', 'package.json'), { name: 'ui' });

    await expect(selectWorkspaces(root, { name: 'app' })).resolves.toEqual([
      {
        name: 'app',
        relativePath: join('packages', 'app'),
        absolutePath: join(root, 'packages', 'app'),
      },
    ]);

    await expect(selectWorkspaces(root, { name: join('packages', 'ui') })).resolves.toMatchObject([
      { name: 'ui' },
    ]);

    await expect(selectWorkspaces(root, { all: true })).resolves.toHaveLength(2);
  });

  it('throws a useful error when a workspace does not exist', async () => {
    const root = await createRoot();
    await writeJson(join(root, 'package.json'), {
      name: 'monorepo',
      workspaces: ['packages/*'],
    });
    await writeJson(join(root, 'packages', 'app', 'package.json'), { name: 'app' });

    await expect(selectWorkspaces(root, { name: 'missing' })).rejects.toThrow(
      'Workspace "missing" not found'
    );
  });
});

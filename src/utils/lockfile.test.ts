import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { readLockfileVersions } from './lockfile.js';

const tempDirectories: string[] = [];

async function createTempDirectory(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'react-compat-check-lockfile-'));
  tempDirectories.push(directory);
  return directory;
}

afterEach(async () => {
  await Promise.all(
    tempDirectories.splice(0).map(directory => rm(directory, { recursive: true, force: true }))
  );
});

describe('readLockfileVersions', () => {
  it('reads package-lock.json packages', async () => {
    const directory = await createTempDirectory();
    await writeFile(
      join(directory, 'package-lock.json'),
      JSON.stringify({
        lockfileVersion: 3,
        packages: {
          'node_modules/react': { version: '18.3.1' },
          'node_modules/@scope/pkg': { version: '1.2.3' },
        },
      }),
      'utf-8'
    );

    const lockfile = await readLockfileVersions(directory);

    expect(lockfile?.source).toBe('package-lock.json');
    expect(lockfile?.versions.get('react')).toBe('18.3.1');
    expect(lockfile?.versions.get('@scope/pkg')).toBe('1.2.3');
  });

  it('reads pnpm-lock.yaml importers and strips peer suffixes', async () => {
    const directory = await createTempDirectory();
    await writeFile(
      join(directory, 'pnpm-lock.yaml'),
      `lockfileVersion: '9.0'
importers:
  .:
    dependencies:
      react:
        specifier: ^18.2.0
        version: 18.3.1
      '@scope/pkg':
        specifier: ^1.0.0
        version: 1.2.3(react@18.3.1)
`,
      'utf-8'
    );

    const lockfile = await readLockfileVersions(directory);

    expect(lockfile?.source).toBe('pnpm-lock.yaml');
    expect(lockfile?.versions.get('react')).toBe('18.3.1');
    expect(lockfile?.versions.get('@scope/pkg')).toBe('1.2.3');
  });

  it('falls back to pnpm v6 packages keys', async () => {
    const directory = await createTempDirectory();
    await writeFile(
      join(directory, 'pnpm-lock.yaml'),
      `lockfileVersion: 6.0
packages:
  /react@18.3.1:
    resolution: { integrity: abc }
  /@scope/pkg@1.2.3:
    resolution: { integrity: def }
`,
      'utf-8'
    );

    const lockfile = await readLockfileVersions(directory);

    expect(lockfile?.versions.get('react')).toBe('18.3.1');
    expect(lockfile?.versions.get('@scope/pkg')).toBe('1.2.3');
  });

  it('reads JSONC bun.lock packages while ignoring nested dependency paths', async () => {
    const directory = await createTempDirectory();
    await writeFile(
      join(directory, 'bun.lock'),
      `{
  /* Bun text lockfiles are JSONC. */
  "lockfileVersion": 1,
  "configVersion": 1,
  "workspaces": {
    "": {
      "name": "fixture",
      "dependencies": {
        "react": "^19.0.0",
        "react-select": "npm:react-select@^5.8.0",
      },
    },
  },
  "packages": {
    "react": ["react@19.2.0", "", {}, "sha512-react"],
    "react-select": ["react-select@5.8.0", "", {}, "sha512-select"],
    "@scope/pkg": ["@scope/pkg@1.2.3", "", {}, "sha512-scope"],
    "react-dom/scheduler": ["scheduler@0.27.0", "", {}, "sha512-scheduler"],
  },
}
`,
      'utf-8'
    );

    const lockfile = await readLockfileVersions(directory);

    expect(lockfile?.source).toBe('bun.lock');
    expect(lockfile?.versions.get('react')).toBe('19.2.0');
    expect(lockfile?.versions.get('react-select')).toBe('5.8.0');
    expect(lockfile?.versions.get('@scope/pkg')).toBe('1.2.3');
    expect(lockfile?.versions.has('scheduler')).toBe(false);
  });

  it('reads yarn.lock entries', async () => {
    const directory = await createTempDirectory();
    await writeFile(
      join(directory, 'yarn.lock'),
      `# yarn lockfile v1

react@^18.2.0:
  version "18.3.1"
  resolved "https://registry.yarnpkg.com/react/-/react-18.3.1.tgz"

"@scope/pkg@^1.0.0":
  version "1.2.3"
  resolved "https://registry.yarnpkg.com/@scope/pkg/-/pkg-1.2.3.tgz"
`,
      'utf-8'
    );

    const lockfile = await readLockfileVersions(directory);

    expect(lockfile?.source).toBe('yarn.lock');
    expect(lockfile?.versions.get('react')).toBe('18.3.1');
    expect(lockfile?.versions.get('@scope/pkg')).toBe('1.2.3');
  });

  it('searches workspace ancestors for a monorepo lockfile', async () => {
    const root = await createTempDirectory();
    const child = join(root, 'packages', 'app');
    await mkdir(child, { recursive: true });
    await writeFile(
      join(root, 'package.json'),
      JSON.stringify({ name: 'monorepo', workspaces: ['packages/*'] }),
      'utf-8'
    );
    await writeFile(
      join(root, 'package-lock.json'),
      JSON.stringify({
        lockfileVersion: 3,
        packages: {
          'node_modules/react': { version: '18.3.1' },
        },
      }),
      'utf-8'
    );

    const lockfile = await readLockfileVersions(child);

    expect(lockfile?.versions.get('react')).toBe('18.3.1');
    expect(lockfile?.path).toBe(join('..', '..', 'package-lock.json'));
  });

  it('ignores unrelated parent lockfiles outside a workspace', async () => {
    const root = await createTempDirectory();
    const child = join(root, 'example');
    await mkdir(child, { recursive: true });
    await writeFile(join(root, 'package.json'), JSON.stringify({ name: 'parent' }), 'utf-8');
    await writeFile(
      join(root, 'package-lock.json'),
      JSON.stringify({ lockfileVersion: 3, packages: {} }),
      'utf-8'
    );

    await expect(readLockfileVersions(child)).resolves.toBeNull();
  });

  it('returns null when no supported lockfile exists', async () => {
    const directory = await createTempDirectory();
    await expect(readLockfileVersions(directory)).resolves.toBeNull();
  });
});

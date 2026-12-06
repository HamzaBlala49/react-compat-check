import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, it, expect } from 'vitest';
import {
  detectPackageManager,
  extractInstalledVersion,
  getDeclaredReactRange,
  getDependencies,
  getInstallInvocation,
  readInstalledPackage,
  writePackageJson,
} from './package-parser.js';
import type { PackageJson } from '../types/index.js';

const tempDirectories: string[] = [];

async function createTempDirectory(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'react-compat-check-parser-'));
  tempDirectories.push(directory);
  return directory;
}

afterEach(async () => {
  await Promise.all(
    tempDirectories.splice(0).map(directory => rm(directory, { recursive: true, force: true }))
  );
});

describe('getDependencies', () => {
  const mockPackageJson: PackageJson = {
    name: 'test-project',
    version: '1.0.0',
    dependencies: {
      react: '^18.2.0',
      'react-dom': '^18.2.0',
      'react-redux': '^8.1.0',
    },
    devDependencies: {
      typescript: '^5.0.0',
      '@types/react': '^18.2.0',
    },
    optionalDependencies: {
      'optional-package': '^1.0.0',
    },
  };

  it('should return only regular dependencies by default', () => {
    const deps = getDependencies(mockPackageJson, {
      includeDev: false,
      includeOptional: false,
    });

    expect(deps).toHaveLength(3);
    expect(deps.map(d => d.name)).toContain('react');
    expect(deps.map(d => d.name)).toContain('react-dom');
    expect(deps.map(d => d.name)).toContain('react-redux');
    expect(deps.every(d => d.type === 'dependencies')).toBe(true);
  });

  it('should include dev dependencies when flag is set', () => {
    const deps = getDependencies(mockPackageJson, {
      includeDev: true,
      includeOptional: false,
    });

    expect(deps).toHaveLength(5);
    expect(deps.map(d => d.name)).toContain('typescript');
    expect(deps.map(d => d.name)).toContain('@types/react');
  });

  it('should include optional dependencies when flag is set', () => {
    const deps = getDependencies(mockPackageJson, {
      includeDev: false,
      includeOptional: true,
    });

    expect(deps).toHaveLength(4);
    expect(deps.map(d => d.name)).toContain('optional-package');
  });

  it('should include all dependencies when both flags are set', () => {
    const deps = getDependencies(mockPackageJson, {
      includeDev: true,
      includeOptional: true,
    });

    expect(deps).toHaveLength(6);
  });

  it('should handle empty package.json', () => {
    const emptyPackageJson: PackageJson = {};
    const deps = getDependencies(emptyPackageJson, {
      includeDev: true,
      includeOptional: true,
    });

    expect(deps).toHaveLength(0);
  });
});

describe('extractInstalledVersion', () => {
  it('should remove caret prefix', () => {
    expect(extractInstalledVersion('^1.2.3')).toBe('1.2.3');
  });

  it('should remove tilde prefix', () => {
    expect(extractInstalledVersion('~1.2.3')).toBe('1.2.3');
  });

  it('should remove >= prefix', () => {
    expect(extractInstalledVersion('>=1.2.3')).toBe('1.2.3');
  });

  it('should handle exact versions', () => {
    expect(extractInstalledVersion('1.2.3')).toBe('1.2.3');
  });

  it('should handle complex ranges by extracting first version', () => {
    expect(extractInstalledVersion('^1.2.3 || ^2.0.0')).toBe('1.2.3');
  });

  it('should return the original value for non-semver ranges', () => {
    expect(extractInstalledVersion('workspace:*')).toBe('workspace:*');
  });
});

describe('getDeclaredReactRange', () => {
  it('should find React in any dependency section', () => {
    expect(getDeclaredReactRange({ dependencies: { react: '^18.2.0' } })).toBe('^18.2.0');
    expect(getDeclaredReactRange({ devDependencies: { react: '^19.0.0' } })).toBe('^19.0.0');
    expect(getDeclaredReactRange({ peerDependencies: { react: '>=18' } })).toBe('>=18');
    expect(getDeclaredReactRange({ optionalDependencies: { react: '^18.0.0' } })).toBe('^18.0.0');
  });

  it('should return null when React is not declared', () => {
    expect(getDeclaredReactRange({ dependencies: { lodash: '^4.17.21' } })).toBeNull();
  });
});

describe('readInstalledPackage', () => {
  it('should read an installed scoped package', async () => {
    const directory = await createTempDirectory();
    const packageDirectory = join(directory, 'node_modules', '@scope', 'pkg');
    await mkdir(packageDirectory, { recursive: true });
    await writeFile(
      join(packageDirectory, 'package.json'),
      JSON.stringify({ name: '@scope/pkg', version: '1.2.3' }),
      'utf-8'
    );

    await expect(readInstalledPackage('@scope/pkg', directory)).resolves.toMatchObject({
      name: '@scope/pkg',
      version: '1.2.3',
    });
  });

  it('should find packages hoisted to an ancestor node_modules', async () => {
    const root = await createTempDirectory();
    const child = join(root, 'packages', 'app');
    const packageDirectory = join(root, 'node_modules', 'hoisted-pkg');
    await mkdir(child, { recursive: true });
    await mkdir(packageDirectory, { recursive: true });
    await writeFile(
      join(packageDirectory, 'package.json'),
      JSON.stringify({ name: 'hoisted-pkg', version: '2.0.0' }),
      'utf-8'
    );

    await expect(readInstalledPackage('hoisted-pkg', child)).resolves.toMatchObject({
      version: '2.0.0',
    });
  });

  it('should return null when a package is not installed', async () => {
    const directory = await createTempDirectory();
    await expect(readInstalledPackage('missing', directory)).resolves.toBeNull();
  });
});

describe('writePackageJson', () => {
  it('should preserve indentation, line endings, and the trailing newline', async () => {
    const directory = await createTempDirectory();
    const packageJsonPath = join(directory, 'package.json');
    await writeFile(packageJsonPath, '{\r\n\t"name": "fixture"\r\n}\r\n', 'utf-8');

    await writePackageJson({ name: 'fixture', dependencies: { react: '^19.0.0' } }, directory);

    const content = await readFile(packageJsonPath, 'utf-8');
    expect(content).toContain('\r\n');
    expect(content).toContain('\t"name"');
    expect(content.endsWith('\r\n')).toBe(true);
    expect(JSON.parse(content)).toMatchObject({
      dependencies: { react: '^19.0.0' },
    });
  });
});

describe('detectPackageManager', () => {
  it('should prefer the packageManager field', async () => {
    const directory = await createTempDirectory();
    await writeFile(
      join(directory, 'package.json'),
      JSON.stringify({ name: 'fixture', packageManager: 'pnpm@9.0.0' }),
      'utf-8'
    );
    await writeFile(join(directory, 'yarn.lock'), '', 'utf-8');

    await expect(detectPackageManager(directory)).resolves.toBe('pnpm');
  });

  it('should detect bun from a lockfile', async () => {
    const directory = await createTempDirectory();
    await writeFile(join(directory, 'package.json'), JSON.stringify({ name: 'fixture' }), 'utf-8');
    await writeFile(join(directory, 'bun.lockb'), '', 'utf-8');

    await expect(detectPackageManager(directory)).resolves.toBe('bun');
  });
});

describe('getInstallInvocation', () => {
  it('should return a command and argument list without a shell', () => {
    expect(getInstallInvocation('npm')).toEqual({ command: 'npm', args: ['install'] });
    expect(getInstallInvocation('pnpm')).toEqual({ command: 'pnpm', args: ['install'] });
    expect(getInstallInvocation('yarn')).toEqual({ command: 'yarn', args: ['install'] });
    expect(getInstallInvocation('bun')).toEqual({ command: 'bun', args: ['install'] });
  });
});

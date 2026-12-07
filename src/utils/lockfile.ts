import { access, readFile } from 'node:fs/promises';
import { constants } from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';
import * as semver from 'semver';
import { readPackageJsonAtPath } from './package-parser.js';

export interface LockfileVersions {
  source: string;
  path: string;
  versions: Map<string, string>;
}

const LOCKFILES = ['package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', 'bun.lock'] as const;

async function hasWorkspaceConfig(directory: string): Promise<boolean> {
  const packageJson = await readPackageJsonAtPath(join(directory, 'package.json'));
  if (packageJson?.workspaces) {
    return true;
  }

  for (const marker of ['pnpm-workspace.yaml', 'lerna.json']) {
    try {
      await access(join(directory, marker), constants.F_OK);
      return true;
    } catch {
      // Try the next marker.
    }
  }

  return false;
}

async function getSearchDirectories(projectPath: string): Promise<string[]> {
  const directories: string[] = [projectPath];
  let current = dirname(projectPath);

  while (current !== dirname(current)) {
    if (await hasWorkspaceConfig(current)) {
      directories.push(current);
    }
    current = dirname(current);
  }

  return directories;
}

function stripPnpmPeerSuffix(version: string): string {
  return version.replace(/\(.*\)$/, '').trim();
}

function parsePackageLock(content: string): Map<string, string> {
  const versions = new Map<string, string>();
  const lockfile = JSON.parse(content) as {
    lockfileVersion?: number;
    packages?: Record<string, { version?: string; link?: boolean }>;
    dependencies?: Record<string, { version?: string; dependencies?: unknown }>;
  };

  if (lockfile.packages) {
    for (const [key, value] of Object.entries(lockfile.packages)) {
      const match = key.match(/^node_modules\/((?:@[^/]+\/)?[^/]+)$/);
      if (!match || !value.version || value.link) {
        continue;
      }
      versions.set(match[1], value.version);
    }
  }

  if (lockfile.dependencies) {
    const collect = (
      dependencies: Record<string, { version?: string; dependencies?: unknown }>
    ) => {
      for (const [name, value] of Object.entries(dependencies)) {
        if (value.version && !versions.has(name)) {
          versions.set(name, value.version);
        }
        if (value.dependencies && typeof value.dependencies === 'object') {
          collect(
            value.dependencies as Record<string, { version?: string; dependencies?: unknown }>
          );
        }
      }
    };

    collect(lockfile.dependencies);
  }

  return versions;
}

function stripJsonComments(content: string): string {
  let result = '';
  let inString = false;
  let inLineComment = false;
  let inBlockComment = false;
  let escaped = false;

  for (let index = 0; index < content.length; index += 1) {
    const character = content[index];
    const next = content[index + 1];

    if (inLineComment) {
      if (character === '\n') {
        inLineComment = false;
        result += character;
      }
      continue;
    }

    if (inBlockComment) {
      if (character === '*' && next === '/') {
        inBlockComment = false;
        index += 1;
      }
      continue;
    }

    if (inString) {
      result += character;

      if (escaped) {
        escaped = false;
      } else if (character === '\\') {
        escaped = true;
      } else if (character === '"') {
        inString = false;
      }
      continue;
    }

    if (character === '"') {
      inString = true;
      result += character;
      continue;
    }

    if (character === '/' && next === '/') {
      inLineComment = true;
      index += 1;
      continue;
    }

    if (character === '/' && next === '*') {
      inBlockComment = true;
      index += 1;
      continue;
    }

    result += character;
  }

  return result;
}

function stripTrailingCommas(content: string): string {
  let result = '';
  let inString = false;
  let escaped = false;

  for (let index = 0; index < content.length; index += 1) {
    const character = content[index];

    if (inString) {
      result += character;

      if (escaped) {
        escaped = false;
      } else if (character === '\\') {
        escaped = true;
      } else if (character === '"') {
        inString = false;
      }
      continue;
    }

    if (character === '"') {
      inString = true;
      result += character;
      continue;
    }

    if (character === ',') {
      let nextIndex = index + 1;

      while (nextIndex < content.length && /\s/.test(content[nextIndex])) {
        nextIndex += 1;
      }

      if (content[nextIndex] === '}' || content[nextIndex] === ']') {
        continue;
      }
    }

    result += character;
  }

  return result;
}

function isBunPackageKey(key: string): boolean {
  if (key.startsWith('@')) {
    const parts = key.split('/');
    return parts.length === 2 && parts[0].length > 1 && parts[1].length > 0;
  }

  return key.length > 0 && !key.includes('/');
}

function parseBunResolution(resolution: string): { name: string; version: string } | null {
  if (resolution.startsWith('@')) {
    const slashIndex = resolution.indexOf('/');
    if (slashIndex === -1) {
      return null;
    }

    const versionSeparator = resolution.indexOf('@', slashIndex);
    if (versionSeparator === -1) {
      return null;
    }

    return {
      name: resolution.slice(0, versionSeparator),
      version: resolution.slice(versionSeparator + 1),
    };
  }

  const versionSeparator = resolution.indexOf('@');
  if (versionSeparator <= 0) {
    return null;
  }

  return {
    name: resolution.slice(0, versionSeparator),
    version: resolution.slice(versionSeparator + 1),
  };
}

/**
 * Parse Bun's text lockfile (`bun.lock`). It is JSONC and stores package
 * resolutions as arrays whose first item is `name@version`.
 */
function parseBunLock(content: string): Map<string, string> {
  const versions = new Map<string, string>();
  const normalized = stripTrailingCommas(stripJsonComments(content.replace(/^\uFEFF/, '')));
  let lockfile: { packages?: Record<string, unknown> };

  try {
    lockfile = JSON.parse(normalized) as { packages?: Record<string, unknown> };
  } catch {
    return versions;
  }

  for (const [key, value] of Object.entries(lockfile.packages ?? {})) {
    if (!isBunPackageKey(key) || !Array.isArray(value)) {
      continue;
    }

    const resolution = value[0];
    if (typeof resolution !== 'string') {
      continue;
    }

    const parsed = parseBunResolution(resolution);
    if (!parsed || !semver.valid(parsed.version)) {
      continue;
    }

    versions.set(key, parsed.version);
  }

  return versions;
}

async function parsePnpmLock(content: string): Promise<Map<string, string>> {
  const { parse } = await import('yaml');
  const versions = new Map<string, string>();
  const lockfile = parse(content) as {
    importers?: Record<
      string,
      {
        dependencies?: Record<string, string | { version?: string }>;
        devDependencies?: Record<string, string | { version?: string }>;
        optionalDependencies?: Record<string, string | { version?: string }>;
      }
    >;
    packages?: Record<string, unknown>;
  };

  const importer = lockfile.importers?.['.'] ?? Object.values(lockfile.importers ?? {})[0];

  if (importer) {
    for (const section of [
      importer.dependencies,
      importer.devDependencies,
      importer.optionalDependencies,
    ]) {
      for (const [name, value] of Object.entries(section ?? {})) {
        const rawVersion = typeof value === 'string' ? value : value.version;
        if (!rawVersion || /^(link|file|workspace):/.test(rawVersion)) {
          continue;
        }
        versions.set(name, stripPnpmPeerSuffix(rawVersion));
      }
    }
  }

  // pnpm v6 lockfiles may not expose importers in the same shape.
  for (const key of Object.keys(lockfile.packages ?? {})) {
    const normalized = key.replace(/^\//, '');
    const separator = normalized.lastIndexOf('@');

    if (separator <= 0) {
      continue;
    }

    const name = normalized.slice(0, separator);
    const version = stripPnpmPeerSuffix(normalized.slice(separator + 1));

    if (semver.valid(version) && !versions.has(name)) {
      versions.set(name, version);
    }
  }

  return versions;
}

function parseYarnLock(content: string): Map<string, string> {
  const versions = new Map<string, string>();
  const blocks = content.split(/\n(?=\S)/);

  for (const block of blocks) {
    const headerEnd = block.indexOf(':');
    if (headerEnd === -1) {
      continue;
    }

    const header = block.slice(0, headerEnd).replace(/^"|"$/g, '').trim();
    const versionMatch = block.match(/^\s+version\s+"?([^"\s]+)"?/m);
    if (!versionMatch) {
      continue;
    }

    const version = versionMatch[1];
    if (!semver.valid(version)) {
      continue;
    }

    for (const entry of header.split(/,\s*/)) {
      const nameMatch = entry.match(/^((?:@[^/]+\/)?[^@]+)@/);
      if (!nameMatch) {
        continue;
      }

      const name = nameMatch[1];
      const existing = versions.get(name);
      if (!existing || semver.gt(version, existing)) {
        versions.set(name, version);
      }
    }
  }

  return versions;
}

async function readFirstLockfile(projectPath: string): Promise<{
  filePath: string;
  source: string;
  content: string;
} | null> {
  const directories = await getSearchDirectories(projectPath);

  for (const directory of directories) {
    for (const lockfile of LOCKFILES) {
      const filePath = join(directory, lockfile);

      try {
        await access(filePath, constants.F_OK);
        return {
          filePath,
          source: lockfile,
          content: await readFile(filePath, 'utf-8'),
        };
      } catch {
        // Try the next lockfile.
      }
    }
  }

  return null;
}

/**
 * Resolve direct dependency versions from the nearest supported lockfile.
 * This is a fallback for projects without node_modules; node_modules always wins.
 */
export async function readLockfileVersions(projectPath: string): Promise<LockfileVersions | null> {
  const lockfile = await readFirstLockfile(projectPath);

  if (!lockfile) {
    return null;
  }

  try {
    const versions =
      lockfile.source === 'package-lock.json'
        ? parsePackageLock(lockfile.content)
        : lockfile.source === 'pnpm-lock.yaml'
          ? await parsePnpmLock(lockfile.content)
          : lockfile.source === 'bun.lock'
            ? parseBunLock(lockfile.content)
            : parseYarnLock(lockfile.content);

    return {
      source: basename(lockfile.filePath),
      path: relative(projectPath, lockfile.filePath) || lockfile.source,
      versions,
    };
  } catch {
    return null;
  }
}

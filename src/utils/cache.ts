import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { homedir, platform } from 'node:os';
import { join } from 'node:path';

const CACHE_VERSION = 1;
export const DEFAULT_CACHE_TTL_MS = 60 * 60 * 1000;

interface CacheEntry<T> {
  version: number;
  createdAt: number;
  data: T;
}

/**
 * Return the per-user cache directory for registry metadata.
 * Can be overridden with REACT_COMPAT_CHECK_CACHE_DIR.
 */
export function getCacheDir(): string {
  if (process.env.REACT_COMPAT_CHECK_CACHE_DIR) {
    return process.env.REACT_COMPAT_CHECK_CACHE_DIR;
  }

  const home = homedir();

  if (platform() === 'darwin') {
    return join(home, 'Library', 'Caches', 'react-compat-check');
  }

  if (platform() === 'win32') {
    const base = process.env.LOCALAPPDATA || join(home, 'AppData', 'Local');
    return join(base, 'react-compat-check', 'Cache');
  }

  return join(process.env.XDG_CACHE_HOME || join(home, '.cache'), 'react-compat-check');
}

function cacheFile(key: string, cacheDir: string): string {
  const hash = createHash('sha256').update(key).digest('hex');
  return join(cacheDir, `${hash}.json`);
}

/**
 * Read a cached value when it is still fresh.
 */
export async function readCache<T>(
  key: string,
  ttlMs: number = DEFAULT_CACHE_TTL_MS,
  cacheDir: string = getCacheDir()
): Promise<T | null> {
  if (ttlMs <= 0) {
    return null;
  }

  const file = cacheFile(key, cacheDir);

  try {
    const raw = await readFile(file, 'utf-8');
    const entry = JSON.parse(raw) as CacheEntry<T>;

    if (entry.version !== CACHE_VERSION || !entry.createdAt) {
      return null;
    }

    if (Date.now() - entry.createdAt > ttlMs) {
      return null;
    }

    return entry.data;
  } catch {
    return null;
  }
}

/**
 * Persist a value for future runs. Cache failures are non-fatal.
 */
export async function writeCache<T>(
  key: string,
  data: T,
  cacheDir: string = getCacheDir()
): Promise<void> {
  const file = cacheFile(key, cacheDir);
  const tempFile = `${file}.${process.pid}.tmp`;

  try {
    await mkdir(cacheDir, { recursive: true });
    const entry: CacheEntry<T> = {
      version: CACHE_VERSION,
      createdAt: Date.now(),
      data,
    };

    await writeFile(tempFile, JSON.stringify(entry), 'utf-8');
    await rename(tempFile, file);
  } catch {
    // Cache writes must never break the CLI.
    try {
      await unlink(tempFile);
    } catch {
      // Ignore cleanup failures.
    }
  }
}

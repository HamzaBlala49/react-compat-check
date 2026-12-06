import * as semver from 'semver';
import { DEFAULT_CACHE_TTL_MS, readCache, writeCache } from './cache.js';
import type { NpmPackageMetadata, NpmVersionMetadata, RegistryOptions } from '../types/index.js';

const NPM_REGISTRY_URL = 'https://registry.npmjs.org';
const ABBREVIATED_METADATA = 'application/vnd.npm.install-v1+json';
const DEFAULT_TIMEOUT_MS = 15_000;
const DEFAULT_RETRIES = 2;
const DEFAULT_RETRY_DELAY_MS = 300;
const MAX_RETRY_DELAY_MS = 5_000;

const memoryCache = new Map<string, NpmPackageMetadata>();
const inFlightRequests = new Map<string, Promise<NpmPackageMetadata>>();
const versionMemoryCache = new Map<string, NpmVersionMetadata>();
const versionInFlightRequests = new Map<string, Promise<NpmVersionMetadata>>();

export class PackageNotFoundError extends Error {
  constructor(packageName: string) {
    super(`Package "${packageName}" not found in npm registry`);
    this.name = 'PackageNotFoundError';
  }
}

export class RegistryError extends Error {
  statusCode?: number;
  retryAfterMs?: number;

  constructor(message: string, statusCode?: number, retryAfterMs?: number) {
    super(message);
    this.name = 'RegistryError';
    this.statusCode = statusCode;
    this.retryAfterMs = retryAfterMs;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function parseRetryAfter(value: string | null): number | undefined {
  if (!value) {
    return undefined;
  }

  const seconds = Number(value);
  if (Number.isFinite(seconds)) {
    return Math.max(0, seconds * 1_000);
  }

  const date = Date.parse(value);
  if (!Number.isNaN(date)) {
    return Math.max(0, date - Date.now());
  }

  return undefined;
}

function getRetryDelay(attempt: number, retryAfterMs?: number, baseDelayMs?: number): number {
  if (retryAfterMs !== undefined) {
    return Math.min(retryAfterMs, MAX_RETRY_DELAY_MS);
  }

  const baseDelay = baseDelayMs ?? DEFAULT_RETRY_DELAY_MS;
  if (baseDelay <= 0) {
    return 0;
  }

  const base = baseDelay * 2 ** attempt;
  const jitter = Math.floor(Math.random() * 100);
  return Math.min(base + jitter, MAX_RETRY_DELAY_MS);
}

function isRetryable(error: unknown): boolean {
  if (error instanceof RegistryError) {
    if (error.statusCode === undefined) {
      return true;
    }
    return [408, 425, 429, 500, 502, 503, 504].includes(error.statusCode);
  }

  return true;
}

async function requestJson<T>(
  url: string,
  label: string,
  accept: string,
  options: RegistryOptions,
  notFoundError: () => Error
): Promise<T> {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const signal = timeoutMs > 0 ? AbortSignal.timeout(timeoutMs) : undefined;

  let response: Response;

  try {
    response = await fetchImpl(url, {
      headers: {
        Accept: accept,
        'User-Agent': 'react-compat-check',
      },
      signal,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new RegistryError(`Failed to reach npm registry for "${label}": ${message}`);
  }

  if (response.status === 404) {
    throw notFoundError();
  }

  if (!response.ok) {
    const retryAfterMs = parseRetryAfter(response.headers.get('retry-after'));
    throw new RegistryError(
      `Failed to fetch metadata for "${label}": HTTP ${response.status}`,
      response.status,
      retryAfterMs
    );
  }

  try {
    return (await response.json()) as T;
  } catch {
    throw new RegistryError(`Invalid npm registry response for "${label}"`);
  }
}

async function loadJson<T>(
  cacheKey: string,
  label: string,
  options: RegistryOptions,
  request: () => Promise<T>
): Promise<T> {
  const cacheEnabled = options.cache !== false;

  if (cacheEnabled && !options.refresh) {
    const cached = await readCache<T>(cacheKey, DEFAULT_CACHE_TTL_MS, options.cacheDir);

    if (cached) {
      return cached;
    }
  }

  const retries = options.retries ?? DEFAULT_RETRIES;
  let lastError: unknown;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const data = await request();

      if (cacheEnabled) {
        await writeCache(cacheKey, data, options.cacheDir);
      }

      return data;
    } catch (error) {
      lastError = error;

      if (error instanceof PackageNotFoundError || !isRetryable(error) || attempt === retries) {
        throw error;
      }

      const retryAfterMs = error instanceof RegistryError ? error.retryAfterMs : undefined;
      await sleep(getRetryDelay(attempt, retryAfterMs, options.retryDelayMs));
    }
  }

  throw lastError;
}

function requestMetadata(
  packageName: string,
  options: RegistryOptions
): Promise<NpmPackageMetadata> {
  return requestJson<NpmPackageMetadata>(
    `${NPM_REGISTRY_URL}/${encodeURIComponent(packageName)}`,
    packageName,
    ABBREVIATED_METADATA,
    options,
    () => new PackageNotFoundError(packageName)
  );
}

function loadMetadata(packageName: string, options: RegistryOptions): Promise<NpmPackageMetadata> {
  return loadJson(`packument:${packageName}`, packageName, options, () =>
    requestMetadata(packageName, options)
  );
}

function requestVersionMetadata(
  packageName: string,
  version: string,
  options: RegistryOptions
): Promise<NpmVersionMetadata> {
  const label = `${packageName}@${version}`;

  return requestJson<NpmVersionMetadata>(
    `${NPM_REGISTRY_URL}/${encodeURIComponent(packageName)}/${encodeURIComponent(version)}`,
    label,
    'application/json',
    options,
    () => new RegistryError(`Version "${label}" not found in npm registry`, 404)
  );
}

function loadVersionMetadata(
  packageName: string,
  version: string,
  options: RegistryOptions
): Promise<NpmVersionMetadata> {
  return loadJson(`version:${packageName}@${version}`, `${packageName}@${version}`, options, () =>
    requestVersionMetadata(packageName, version, options)
  );
}

/**
 * Fetch package metadata from npm registry.
 *
 * Uses the abbreviated packument format (the same one `npm install` uses),
 * which is significantly smaller than the full metadata document. Node's
 * global fetch negotiates and decompresses gzip/brotli automatically.
 */
export async function fetchPackageMetadata(
  packageName: string,
  options: RegistryOptions = {}
): Promise<NpmPackageMetadata> {
  if (options.refresh) {
    memoryCache.delete(packageName);
  }

  const cached = memoryCache.get(packageName);
  if (cached) {
    return cached;
  }

  const pending = inFlightRequests.get(packageName);
  if (pending) {
    return pending;
  }

  const request = loadMetadata(packageName, options)
    .then(metadata => {
      memoryCache.set(packageName, metadata);
      return metadata;
    })
    .finally(() => {
      inFlightRequests.delete(packageName);
    });

  inFlightRequests.set(packageName, request);
  return request;
}

/**
 * Fetch the full registry manifest for one specific version.
 * This is used for fields that are not present in shortened packuments,
 * such as `engines.node`.
 */
export async function fetchVersionMetadata(
  packageName: string,
  version: string,
  options: RegistryOptions = {}
): Promise<NpmVersionMetadata> {
  const cacheKey = `${packageName}@${version}`;

  if (options.refresh) {
    versionMemoryCache.delete(cacheKey);
  }

  const cached = versionMemoryCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const pending = versionInFlightRequests.get(cacheKey);
  if (pending) {
    return pending;
  }

  const request = loadVersionMetadata(packageName, version, options)
    .then(metadata => {
      versionMemoryCache.set(cacheKey, metadata);
      return metadata;
    })
    .finally(() => {
      versionInFlightRequests.delete(cacheKey);
    });

  versionInFlightRequests.set(cacheKey, request);
  return request;
}

/**
 * Clear in-memory metadata. Useful in tests and long-running processes.
 */
export function clearRegistryCache(): void {
  memoryCache.clear();
  inFlightRequests.clear();
  versionMemoryCache.clear();
  versionInFlightRequests.clear();
}

/**
 * Fetch all available React versions from npm registry, newest first.
 */
export async function fetchReactVersions(options: RegistryOptions = {}): Promise<string[]> {
  const metadata = await fetchPackageMetadata('react', options);
  return Object.keys(metadata.versions)
    .filter(v => semver.valid(v))
    .sort(semver.rcompare);
}

/**
 * Get the latest version of a package.
 */
export async function getLatestVersion(
  packageName: string,
  options: RegistryOptions = {}
): Promise<string> {
  const metadata = await fetchPackageMetadata(packageName, options);
  return metadata['dist-tags'].latest;
}

/**
 * Get the latest stable version of each React major.
 */
export async function getMajorReactVersions(options: RegistryOptions = {}): Promise<string[]> {
  const allVersions = await fetchReactVersions(options);
  const majorVersions = new Map<number, string>();

  for (const version of allVersions) {
    if (semver.prerelease(version)) {
      continue;
    }

    const major = semver.major(version);
    if (!majorVersions.has(major)) {
      majorVersions.set(major, version);
    }
  }

  return Array.from(majorVersions.entries())
    .sort((a, b) => b[0] - a[0])
    .map(([, version]) => version);
}

/**
 * Resolve a version string (major like "18", partial like "18.2", or
 * exact like "18.2.0") to an exact React version.
 */
export async function resolveReactVersion(
  versionInput: string,
  options: RegistryOptions = {}
): Promise<string> {
  const normalizedInput = versionInput.trim().replace(/^v/i, '');
  const allVersions = await fetchReactVersions(options);

  if (allVersions.includes(normalizedInput)) {
    return normalizedInput;
  }

  const majorMatch = normalizedInput.match(/^(\d+)$/);
  if (majorMatch) {
    const major = Number.parseInt(majorMatch[1], 10);
    const latestForMajor = allVersions.find(
      v => !semver.prerelease(v) && semver.major(v) === major
    );

    if (latestForMajor) {
      return latestForMajor;
    }
  }

  const partialMatch = normalizedInput.match(/^(\d+)\.(\d+)$/);
  if (partialMatch) {
    const [, major, minor] = partialMatch;
    const latestPatch = allVersions.find(
      v =>
        !semver.prerelease(v) &&
        semver.major(v) === Number(major) &&
        semver.minor(v) === Number(minor)
    );

    if (latestPatch) {
      return latestPatch;
    }
  }

  throw new Error(`Invalid or unknown React version: "${versionInput}"`);
}

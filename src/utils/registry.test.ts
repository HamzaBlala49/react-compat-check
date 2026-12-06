import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearRegistryCache,
  fetchPackageMetadata,
  fetchReactVersions,
  fetchVersionMetadata,
  getMajorReactVersions,
  PackageNotFoundError,
  resolveReactVersion,
} from './registry.js';
import type { NpmPackageMetadata, RegistryOptions } from '../types/index.js';

function jsonResponse(
  data: unknown,
  status: number = 200,
  headers: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json',
      ...headers,
    },
  });
}

const reactSelectMetadata: NpmPackageMetadata = {
  name: 'react-select',
  'dist-tags': { latest: '5.10.2' },
  versions: {
    '5.9.0': {
      name: 'react-select',
      version: '5.9.0',
      peerDependencies: { react: '^16.8.0 || ^17.0.0 || ^18.0.0 || ^19.0.0' },
    },
    '5.10.2': {
      name: 'react-select',
      version: '5.10.2',
      peerDependencies: { react: '^16.8.0 || ^17.0.0 || ^18.0.0 || ^19.0.0' },
    },
  },
};

const reactMetadata: NpmPackageMetadata = {
  name: 'react',
  'dist-tags': { latest: '19.2.0' },
  versions: {
    '18.2.0': { name: 'react', version: '18.2.0' },
    '18.3.1': { name: 'react', version: '18.3.1' },
    '19.0.0-rc.1': { name: 'react', version: '19.0.0-rc.1' },
    '19.2.0': { name: 'react', version: '19.2.0' },
  },
};

beforeEach(() => {
  clearRegistryCache();
});

describe('fetchPackageMetadata', () => {
  it('requests abbreviated metadata and parses the response', async () => {
    const fetchImpl = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) =>
      jsonResponse(reactSelectMetadata)
    );

    const metadata = await fetchPackageMetadata('react-select', {
      cache: false,
      fetchImpl: fetchImpl as RegistryOptions['fetchImpl'],
    });

    expect(metadata['dist-tags'].latest).toBe('5.10.2');

    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toContain('/react-select');
    expect((init as RequestInit).headers).toMatchObject({
      Accept: 'application/vnd.npm.install-v1+json',
    });
  });

  it('retries transient failures', async () => {
    let attempts = 0;
    const fetchImpl = vi.fn(async () => {
      attempts += 1;
      if (attempts === 1) {
        return jsonResponse({ error: 'unavailable' }, 503, { 'retry-after': '0' });
      }
      return jsonResponse(reactSelectMetadata);
    });

    const metadata = await fetchPackageMetadata('react-select', {
      cache: false,
      retryDelayMs: 0,
      fetchImpl: fetchImpl as RegistryOptions['fetchImpl'],
    });

    expect(metadata.name).toBe('react-select');
    expect(attempts).toBe(2);
  });

  it('does not retry 404 responses', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ error: 'not found' }, 404));

    await expect(
      fetchPackageMetadata('missing-package', {
        cache: false,
        retryDelayMs: 0,
        fetchImpl: fetchImpl as RegistryOptions['fetchImpl'],
      })
    ).rejects.toBeInstanceOf(PackageNotFoundError);

    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('fetches one version manifest for engine checks', async () => {
    const fetchImpl = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) =>
      jsonResponse({
        name: 'react-select',
        version: '5.10.2',
        engines: { node: '>=18' },
      })
    );

    const metadata = await fetchVersionMetadata('react-select', '5.10.2', {
      cache: false,
      fetchImpl: fetchImpl as RegistryOptions['fetchImpl'],
    });

    expect(metadata.engines?.node).toBe('>=18');

    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toContain('/react-select/5.10.2');
    expect((init as RequestInit).headers).toMatchObject({
      Accept: 'application/json',
    });
  });

  it('deduplicates concurrent requests for the same package', async () => {
    let resolveResponse!: (response: Response) => void;
    const fetchImpl = vi.fn(
      () =>
        new Promise<Response>(resolve => {
          resolveResponse = resolve;
        })
    );

    const first = fetchPackageMetadata('dedupe-package', {
      cache: false,
      fetchImpl: fetchImpl as RegistryOptions['fetchImpl'],
    });
    const second = fetchPackageMetadata('dedupe-package', {
      cache: false,
      fetchImpl: fetchImpl as RegistryOptions['fetchImpl'],
    });

    expect(fetchImpl).toHaveBeenCalledTimes(1);

    resolveResponse(
      jsonResponse({
        name: 'dedupe-package',
        'dist-tags': { latest: '1.0.0' },
        versions: { '1.0.0': { name: 'dedupe-package', version: '1.0.0' } },
      })
    );

    await expect(first).resolves.toMatchObject({ name: 'dedupe-package' });
    await expect(second).resolves.toMatchObject({ name: 'dedupe-package' });
  });
});

describe('React version helpers', () => {
  const fetchImpl = vi.fn(async (url: string | URL | Request) => {
    const path = String(url);
    return jsonResponse(path.includes('/react') ? reactMetadata : reactSelectMetadata);
  });

  it('sorts React versions newest first', async () => {
    const versions = await fetchReactVersions({
      cache: false,
      fetchImpl: fetchImpl as RegistryOptions['fetchImpl'],
    });

    expect(versions[0]).toBe('19.2.0');
    expect(versions).toContain('18.3.1');
  });

  it('returns the latest stable version of each major', async () => {
    const versions = await getMajorReactVersions({
      cache: false,
      fetchImpl: fetchImpl as RegistryOptions['fetchImpl'],
    });

    expect(versions).toEqual(['19.2.0', '18.3.1']);
  });

  it('resolves major, minor, and exact versions', async () => {
    const options: RegistryOptions = {
      cache: false,
      fetchImpl: fetchImpl as RegistryOptions['fetchImpl'],
    };

    await expect(resolveReactVersion('19', options)).resolves.toBe('19.2.0');
    await expect(resolveReactVersion('18.2', options)).resolves.toBe('18.2.0');
    await expect(resolveReactVersion('18.3.1', options)).resolves.toBe('18.3.1');
  });

  it('rejects unknown versions', async () => {
    await expect(
      resolveReactVersion('99', {
        cache: false,
        fetchImpl: fetchImpl as RegistryOptions['fetchImpl'],
      })
    ).rejects.toThrow('Invalid or unknown React version');
  });
});

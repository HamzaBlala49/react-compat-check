import { beforeEach, describe, it, expect, vi } from 'vitest';
import {
  analyzeDependency,
  checkReactCompatibility,
  findNearestCompatibleVersion,
} from './compatibility.js';
import { clearRegistryCache } from './registry.js';
import type { NpmPackageMetadata, NpmVersionMetadata, RegistryOptions } from '../types/index.js';

function jsonResponse(data: unknown, status: number = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

beforeEach(() => {
  clearRegistryCache();
});

describe('checkReactCompatibility', () => {
  describe('compatible scenarios', () => {
    it('should return compatible for >= range that includes target', () => {
      expect(checkReactCompatibility('19.0.0', '>=16.8.0')).toBe('compatible');
      expect(checkReactCompatibility('19.0.0', '>=18.0.0')).toBe('compatible');
      expect(checkReactCompatibility('18.2.0', '>=16.8.0')).toBe('compatible');
    });

    it('should return compatible for exact caret range match', () => {
      expect(checkReactCompatibility('19.0.0', '^19.0.0')).toBe('compatible');
      expect(checkReactCompatibility('18.2.0', '^18.0.0')).toBe('compatible');
    });

    it('should return compatible for OR ranges with matching condition', () => {
      expect(checkReactCompatibility('19.0.0', '^16.8.0 || ^17.0.0 || ^18.0.0 || ^19.0.0')).toBe(
        'compatible'
      );
      expect(checkReactCompatibility('19.0.0', '^16.8.0 || >=18.0.0')).toBe('compatible');
    });

    it('should return compatible for hyphen ranges', () => {
      expect(checkReactCompatibility('18.0.0', '16.8 - 19')).toBe('compatible');
      expect(checkReactCompatibility('19.0.0', '16.8 - 19')).toBe('compatible');
    });

    it('should return compatible for >= range without patch version', () => {
      expect(checkReactCompatibility('19.0.0', '>=16.8')).toBe('compatible');
      expect(checkReactCompatibility('19.0.0', '>=16')).toBe('compatible');
    });
  });

  describe('incompatible scenarios', () => {
    it('should return incompatible for caret range that excludes target', () => {
      expect(checkReactCompatibility('19.0.0', '^18.0.0')).toBe('incompatible');
      expect(checkReactCompatibility('19.0.0', '^17.0.0')).toBe('incompatible');
    });

    it('should return incompatible for OR ranges without matching condition', () => {
      expect(checkReactCompatibility('19.0.0', '^16.8.0 || ^17.0.0 || ^18.0.0')).toBe(
        'incompatible'
      );
    });

    it('should return incompatible for exact version mismatch', () => {
      expect(checkReactCompatibility('19.0.0', '18.2.0')).toBe('incompatible');
    });

    it('should return incompatible when no React 19 support', () => {
      expect(checkReactCompatibility('19.0.0', '^16.6.3 || ^17.0.0')).toBe('incompatible');
    });
  });

  describe('unknown scenarios', () => {
    it('should return unknown for undefined peer dependency', () => {
      expect(checkReactCompatibility('19.0.0', undefined)).toBe('unknown');
    });

    it('should return unknown for empty string', () => {
      expect(checkReactCompatibility('19.0.0', '')).toBe('unknown');
    });
  });

  describe('edge cases', () => {
    it('should handle spaces in version ranges', () => {
      expect(checkReactCompatibility('19.0.0', '>= 16.8.0')).toBe('compatible');
      expect(checkReactCompatibility('19.0.0', '>=  16.8.0')).toBe('compatible');
    });

    it('should handle x.x format in ranges', () => {
      expect(checkReactCompatibility('19.0.0', '^15.x.x || ^16.x.x || ^17.x.x')).toBe(
        'incompatible'
      );
    });

    it('should include prerelease targets in ranges when needed', () => {
      expect(checkReactCompatibility('19.0.0-rc.1', '>=18.0.0')).toBe('compatible');
      expect(checkReactCompatibility('19.0.0-rc.1', '^18.0.0')).toBe('incompatible');
    });
  });
});

describe('analyzeDependency', () => {
  it('reports target links, semver impact, new peers, and Node engine requirements', async () => {
    const metadata: NpmPackageMetadata = {
      name: 'react-widget',
      'dist-tags': { latest: '2.0.0' },
      versions: {
        '1.0.0': {
          name: 'react-widget',
          version: '1.0.0',
          peerDependencies: { react: '^16.8.0 || ^17.0.0 || ^18.0.0' },
        },
        '2.0.0': {
          name: 'react-widget',
          version: '2.0.0',
          peerDependencies: {
            react: '^18.0.0 || ^19.0.0',
            'react-intl': '^7.0.0',
          },
        },
      },
    };
    const versionMetadata: NpmVersionMetadata = {
      name: 'react-widget',
      version: '2.0.0',
      engines: { node: '>=99' },
    };
    const fetchImpl = vi.fn(async (url: string | URL | Request, _init?: RequestInit) => {
      const value = String(url);
      return value.includes('/react-widget/2.0.0')
        ? jsonResponse(versionMetadata)
        : jsonResponse(metadata);
    });

    const result = await analyzeDependency(
      'react-widget',
      '^1.0.0',
      '19.0.0',
      'dependencies',
      { 'react-widget': '^1.0.0' },
      {
        installedPackage: {
          name: 'react-widget',
          version: '1.0.0',
          peerDependencies: { react: '^16.8.0 || ^17.0.0 || ^18.0.0' },
        },
        registry: {
          cache: false,
          fetchImpl: fetchImpl as RegistryOptions['fetchImpl'],
        },
        checkEngines: true,
      }
    );

    expect(result.status).toBe('incompatible');
    expect(result.nearestCompatibleVersion).toBe('2.0.0');
    expect(result.nearestCompatibleImpact).toBe('major');
    expect(result.nearestCompatibleDocsUrl).toContain('/react-widget/v/2.0.0');
    expect(result.latestCompatibleDocsUrl).toContain('/react-widget/v/2.0.0');
    expect(result.newPeerDependenciesForNearest).toEqual([
      {
        name: 'react-intl',
        requiredVersion: '^7.0.0',
        requiredBy: ['react-widget'],
      },
    ]);
    expect(result.nearestCompatibleNodeRange).toBe('>=99');
    expect(result.nearestCompatibleNodeCompatible).toBe(false);
    expect(result.warnings.join(' ')).toContain('requires Node >=99');
  });

  it('checks @types/react against the target React major', async () => {
    const metadata: NpmPackageMetadata = {
      name: '@types/react',
      'dist-tags': { latest: '19.1.8' },
      versions: {
        '18.3.0': { name: '@types/react', version: '18.3.0' },
        '19.0.0': { name: '@types/react', version: '19.0.0' },
        '19.1.8': { name: '@types/react', version: '19.1.8' },
      },
    };
    const fetchImpl = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) =>
      jsonResponse(metadata)
    );

    const result = await analyzeDependency(
      '@types/react',
      '^18.3.0',
      '19.2.0',
      'devDependencies',
      {},
      {
        installedPackage: { name: '@types/react', version: '18.3.0' },
        registry: {
          cache: false,
          fetchImpl: fetchImpl as RegistryOptions['fetchImpl'],
        },
      }
    );

    expect(result.kind).toBe('types');
    expect(result.status).toBe('incompatible');
    expect(result.supportedReactRange).toBe('React 18 types');
    expect(result.nearestCompatibleVersion).toBe('19.0.0');
    expect(result.latestCompatibleVersion).toBe('19.1.8');
    expect(result.warnings.join(' ')).toContain('does not match the target React major');
  });

  it('can include prerelease package targets when asked', async () => {
    const metadata: NpmPackageMetadata = {
      name: 'prerelease-widget',
      'dist-tags': { latest: '2.0.0-rc.1' },
      versions: {
        '1.0.0': {
          name: 'prerelease-widget',
          version: '1.0.0',
          peerDependencies: { react: '^18.0.0' },
        },
        '2.0.0-rc.1': {
          name: 'prerelease-widget',
          version: '2.0.0-rc.1',
          peerDependencies: { react: '^19.0.0' },
        },
      },
    };

    const version = await findNearestCompatibleVersion(
      'prerelease-widget',
      '1.0.0',
      '19.0.0',
      metadata,
      {},
      true
    );

    expect(version).toBe('2.0.0-rc.1');
  });
});

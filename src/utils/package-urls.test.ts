import { describe, expect, it } from 'vitest';
import {
  getNpmPackageUrl,
  getNpmVersionUrl,
  getPackageDocsUrl,
  normalizeRepositoryUrl,
} from './package-urls.js';
import type { DependencyAnalysis } from '../types/index.js';

describe('normalizeRepositoryUrl', () => {
  it('normalizes common repository formats', () => {
    expect(normalizeRepositoryUrl('git+https://github.com/user/repo.git')).toBe(
      'https://github.com/user/repo'
    );
    expect(normalizeRepositoryUrl('git://github.com/user/repo.git')).toBe(
      'https://github.com/user/repo'
    );
    expect(normalizeRepositoryUrl('github:user/repo')).toBe('https://github.com/user/repo');
    expect(normalizeRepositoryUrl('user/repo')).toBe('https://github.com/user/repo');
    expect(normalizeRepositoryUrl({ url: 'https://gitlab.com/user/repo.git' })).toBe(
      'https://gitlab.com/user/repo'
    );
  });

  it('rejects invalid and non-http URLs', () => {
    expect(normalizeRepositoryUrl(undefined)).toBeNull();
    expect(normalizeRepositoryUrl('not a url')).toBeNull();
    expect(normalizeRepositoryUrl('ftp://example.com/repo')).toBeNull();
  });
});

describe('package URLs', () => {
  const dep = {
    name: '@scope/pkg',
    homepageUrl: null,
    repositoryUrl: null,
  } as DependencyAnalysis;

  it('builds readable npm URLs', () => {
    expect(getNpmPackageUrl('@scope/pkg')).toBe('https://www.npmjs.com/package/@scope/pkg');
    expect(getNpmVersionUrl('@scope/pkg', '1.2.3')).toBe(
      'https://www.npmjs.com/package/@scope/pkg/v/1.2.3'
    );
  });

  it('falls back to the npm readme page', () => {
    expect(getPackageDocsUrl(dep)).toBe(
      'https://www.npmjs.com/package/@scope/pkg?activeTab=readme'
    );
  });

  it('prefers homepage and repository URLs', () => {
    expect(getPackageDocsUrl({ ...dep, homepageUrl: 'https://example.com' })).toBe(
      'https://example.com'
    );
    expect(getPackageDocsUrl({ ...dep, repositoryUrl: 'https://github.com/user/repo' })).toBe(
      'https://github.com/user/repo'
    );
  });

  it('ignores non-web homepage values', () => {
    expect(
      getPackageDocsUrl({
        ...dep,
        homepageUrl: 'docs/README.md',
        repositoryUrl: 'https://github.com/user/repo',
      })
    ).toBe('https://github.com/user/repo');
  });
});

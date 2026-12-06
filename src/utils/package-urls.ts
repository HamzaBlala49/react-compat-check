import type { DependencyAnalysis, PackageJson } from '../types/index.js';

type RepositoryField = PackageJson['repository'] | undefined;

/**
 * Normalize the many repository URL formats found in package.json files.
 */
export function normalizeRepositoryUrl(repository: RepositoryField): string | null {
  let url = typeof repository === 'string' ? repository : repository?.url;

  if (!url) {
    return null;
  }

  url = url.trim();
  url = url.replace(/^git\+/, '');

  if (url.startsWith('github:')) {
    url = `https://github.com/${url.slice('github:'.length)}`;
  } else if (url.startsWith('gitlab:')) {
    url = `https://gitlab.com/${url.slice('gitlab:'.length)}`;
  } else if (url.startsWith('bitbucket:')) {
    url = `https://bitbucket.org/${url.slice('bitbucket:'.length)}`;
  } else if (url.startsWith('git://')) {
    url = `https://${url.slice('git://'.length)}`;
  } else if (url.startsWith('git+ssh://git@')) {
    url = `https://${url.slice('git+ssh://git@'.length)}`;
  } else if (url.startsWith('ssh://git@')) {
    url = `https://${url.slice('ssh://git@'.length)}`;
  } else if (/^git@[\w.-]+:/.test(url)) {
    url = `https://github.com/${url.split(':').slice(1).join(':')}`;
  } else if (/^(github\.com|gitlab\.com|bitbucket\.org)\//.test(url)) {
    url = `https://${url}`;
  } else if (/^[\w.-]+\/[\w.-]+$/.test(url)) {
    url = `https://github.com/${url}`;
  }

  url = url.replace(/\.git$/, '');

  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
}

/**
 * Public npm page for a package.
 */
export function getNpmPackageUrl(packageName: string): string {
  return `https://www.npmjs.com/package/${packageName}`;
}

/**
 * Public npm page for one specific package version.
 */
export function getNpmVersionUrl(packageName: string, version: string): string {
  return `${getNpmPackageUrl(packageName)}/v/${version}`;
}

/**
 * Best-known documentation link for a package.
 */
function isWebUrl(value: string | null | undefined): value is string {
  if (!value) {
    return false;
  }

  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function getPackageDocsUrl(dep: DependencyAnalysis): string {
  if (isWebUrl(dep.homepageUrl)) {
    return dep.homepageUrl;
  }

  if (isWebUrl(dep.repositoryUrl)) {
    return dep.repositoryUrl;
  }

  return `${getNpmPackageUrl(dep.name)}?activeTab=readme`;
}

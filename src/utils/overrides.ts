import { readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import * as semver from 'semver';
import { readPackageJsonAtPath } from './package-parser.js';
import type {
  DependencyAnalysis,
  OverrideScope,
  OverrideWarning,
  PackageOverride,
} from '../types/index.js';

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isPackageName(value: string): boolean {
  if (value === '.' || value === '..') {
    return false;
  }

  return /^(@[a-z0-9._*-]+\/)?[a-z0-9._*-]+$/i.test(value) && /[a-z0-9._-]/i.test(value);
}

function matchesPackageName(pattern: string, name: string): boolean {
  if (pattern === name) {
    return true;
  }

  if (!pattern.includes('*')) {
    return false;
  }

  const expression = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]+');

  return new RegExp(`^${expression}$`).test(name);
}

function stripPackageVersion(value: string): string {
  if (value.startsWith('@')) {
    const slashIndex = value.indexOf('/');
    if (slashIndex === -1) {
      return value;
    }

    const versionSeparator = value.indexOf('@', slashIndex);
    return versionSeparator === -1 ? value : value.slice(0, versionSeparator);
  }

  const versionSeparator = value.indexOf('@');
  return versionSeparator === -1 ? value : value.slice(0, versionSeparator);
}

function stripDependencyType(value: string): string {
  return value.replace(/:(prod|optional|peer)$/i, '');
}

function parseNpmOverrideKey(key: string): { name: string; parentSelector?: string } {
  const separator = key.lastIndexOf('>');

  if (separator === -1) {
    return { name: stripPackageVersion(stripDependencyType(key)) };
  }

  return {
    name: stripPackageVersion(stripDependencyType(key.slice(separator + 1).trim())),
    parentSelector: key.slice(0, separator).trim() || undefined,
  };
}

function parseYarnSelector(selector: string): {
  name: string;
  parent?: string;
  scope: OverrideScope;
} | null {
  const segments = selector.trim().split('/').filter(Boolean);
  if (segments.length === 0) {
    return null;
  }

  let targetIndex = segments.length - 1;
  let target = segments[targetIndex];

  if (segments.length >= 2) {
    const possibleScope = segments[segments.length - 2];
    if (possibleScope.startsWith('@') && !target.startsWith('@')) {
      targetIndex = segments.length - 2;
      target = `${possibleScope}/${target}`;
    }
  }

  const name = stripPackageVersion(target);
  if (!isPackageName(name)) {
    return null;
  }

  const parentSegments = segments.slice(0, targetIndex);
  const scope: OverrideScope =
    segments.some(segment => segment.includes('*')) || name.includes('*')
      ? 'all'
      : parentSegments.length > 0
        ? 'transitive'
        : 'direct';

  return {
    name,
    parent:
      scope === 'transitive' && parentSegments.length > 0 ? parentSegments.join('/') : undefined,
    scope,
  };
}

function collectNestedOverrides(
  entries: Record<string, unknown>,
  path: string[],
  manager: 'npm' | 'pnpm',
  source: string,
  result: PackageOverride[]
): void {
  for (const [key, value] of Object.entries(entries)) {
    const parsedKey = parseNpmOverrideKey(key);

    if (typeof value === 'string') {
      if (!isPackageName(parsedKey.name)) {
        continue;
      }

      const parentPath = [...path, ...(parsedKey.parentSelector ? [parsedKey.parentSelector] : [])];
      const selector = [...path, key].join(' > ');

      result.push({
        packageName: parsedKey.name,
        version: value,
        manager,
        selector,
        source,
        parent: parentPath.length > 0 ? parentPath.join(' > ') : undefined,
        scope:
          parentPath.length > 0 ? 'transitive' : parsedKey.name.includes('*') ? 'all' : 'direct',
      });
      continue;
    }

    if (isRecord(value)) {
      collectNestedOverrides(value, [...path, key], manager, source, result);
    }
  }
}

function dedupeOverrides(overrides: PackageOverride[]): PackageOverride[] {
  const seen = new Set<string>();

  return overrides.filter(override => {
    const key = [override.manager, override.selector, override.version, override.source].join('\0');

    if (seen.has(key)) {
      return false;
    }

    seen.add(key);
    return true;
  });
}

async function readPnpmWorkspaceOverrides(
  projectPath: string,
  overridesPath: string
): Promise<PackageOverride[]> {
  const filePath = join(overridesPath, 'pnpm-workspace.yaml');

  try {
    const content = await readFile(filePath, 'utf-8');
    const { parse } = await import('yaml');
    const workspace = parse(content) as { overrides?: unknown };

    if (!isRecord(workspace.overrides)) {
      return [];
    }

    const source = relative(projectPath, filePath) || 'pnpm-workspace.yaml';
    const overrides: PackageOverride[] = [];
    collectNestedOverrides(workspace.overrides, [], 'pnpm', source, overrides);

    return overrides;
  } catch {
    return [];
  }
}

/**
 * Read npm overrides, Yarn resolutions, and pnpm overrides from package.json
 * and pnpm-workspace.yaml. Source paths are relative to the analyzed project.
 */
export async function readPackageOverrides(
  projectPath: string,
  overridesPath: string = projectPath
): Promise<PackageOverride[]> {
  const packageJsonPath = join(overridesPath, 'package.json');
  const packageJson = await readPackageJsonAtPath(packageJsonPath);
  const overrides: PackageOverride[] = [];

  if (packageJson) {
    const source = relative(projectPath, packageJsonPath) || 'package.json';

    if (isRecord(packageJson.overrides)) {
      collectNestedOverrides(packageJson.overrides, [], 'npm', source, overrides);
    }

    if (isRecord(packageJson.pnpm?.overrides)) {
      collectNestedOverrides(packageJson.pnpm.overrides, [], 'pnpm', source, overrides);
    }

    if (isRecord(packageJson.resolutions)) {
      for (const [selector, version] of Object.entries(packageJson.resolutions)) {
        if (typeof version !== 'string') {
          continue;
        }

        const parsed = parseYarnSelector(selector);
        if (!parsed) {
          continue;
        }

        overrides.push({
          packageName: parsed.name,
          version,
          manager: 'yarn',
          selector,
          source,
          parent: parsed.parent,
          scope: parsed.scope,
        });
      }
    }
  }

  overrides.push(...(await readPnpmWorkspaceOverrides(projectPath, overridesPath)));

  return dedupeOverrides(overrides);
}

function unique(values: Array<string | null>): string[] {
  return Array.from(new Set(values.filter((value): value is string => Boolean(value))));
}

/**
 * Attach overrides to matching direct dependencies and produce warnings when
 * an override may block a suggested fix or affect the target React version.
 */
export function applyOverridesToDependencies(
  dependencies: DependencyAnalysis[],
  overrides: PackageOverride[],
  targetReactVersion: string
): { dependencies: DependencyAnalysis[]; warnings: OverrideWarning[] } {
  const warnings: OverrideWarning[] = [];
  const warningKeys = new Set<string>();

  const addWarning = (packageName: string, message: string): void => {
    const key = `${packageName}\0${message}`;

    if (warningKeys.has(key)) {
      return;
    }

    warningKeys.add(key);
    warnings.push({ packageName, message });
  };

  for (const override of overrides) {
    for (const reactPackage of ['react', 'react-dom']) {
      if (!matchesPackageName(override.packageName, reactPackage)) {
        continue;
      }

      if (
        semver.validRange(override.version) &&
        !semver.satisfies(targetReactVersion, override.version, { includePrerelease: true })
      ) {
        addWarning(
          reactPackage,
          `Override "${override.selector}" forces ${reactPackage} to ${override.version}, which does not satisfy target React ${targetReactVersion}.`
        );
      }
    }
  }

  const updated = dependencies.map(dependency => {
    const matches = overrides.filter(
      override =>
        matchesPackageName(override.packageName, dependency.name) &&
        (override.scope === 'direct' || override.scope === 'all')
    );
    const match =
      matches.find(override => override.scope === 'direct') ??
      matches.find(override => override.scope === 'all');

    if (!match) {
      return dependency;
    }

    if (dependency.status === 'incompatible') {
      const targets = unique([
        dependency.nearestCompatibleVersion,
        dependency.latestCompatibleVersion,
      ]);

      if (targets.length > 0) {
        if (semver.validRange(match.version)) {
          const blocked = targets.filter(
            target => !semver.satisfies(target, match.version, { includePrerelease: true })
          );

          if (blocked.length > 0) {
            addWarning(
              dependency.name,
              `Override "${match.selector}" pins ${dependency.name} to ${match.version}; suggested ${blocked.join(
                ' / '
              )} ${blocked.length === 1 ? 'is' : 'are'} outside that range, so --fix may not change the installed version.`
            );
          }
        } else {
          addWarning(
            dependency.name,
            `Override "${match.selector}" applies to ${dependency.name}; --fix may not change the installed version because the override is not a semver range.`
          );
        }
      }
    }

    return { ...dependency, override: match };
  });

  return { dependencies: updated, warnings };
}

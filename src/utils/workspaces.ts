import { access, readdir } from 'node:fs/promises';
import { constants } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { analyzeProject } from './analyzer.js';
import { readPackageJsonAtPath } from './package-parser.js';
import type {
  AnalysisProgress,
  AnalyzeOptions,
  OverrideWarning,
  PackageJson,
  WorkspaceAnalysis,
  WorkspacePackage,
  WorkspacesAnalysisResult,
} from '../types/index.js';

const IGNORED_DIRECTORIES = new Set([
  'node_modules',
  '.git',
  '.next',
  'dist',
  'build',
  'coverage',
  'out',
  'target',
]);

const MAX_WORKSPACES = 500;

function getWorkspacePatterns(packageJson: PackageJson): string[] {
  const workspaces = packageJson.workspaces;

  if (Array.isArray(workspaces)) {
    return workspaces.filter((value): value is string => typeof value === 'string');
  }

  if (
    workspaces &&
    typeof workspaces === 'object' &&
    Array.isArray((workspaces as { packages?: unknown }).packages)
  ) {
    return (workspaces as { packages: unknown[] }).packages.filter(
      (value): value is string => typeof value === 'string'
    );
  }

  return [];
}

async function readPnpmWorkspacePatterns(rootPath: string): Promise<string[]> {
  try {
    await access(join(rootPath, 'pnpm-workspace.yaml'), constants.F_OK);
  } catch {
    return [];
  }

  try {
    const { parse } = await import('yaml');
    const { readFile } = await import('node:fs/promises');
    const content = await readFile(join(rootPath, 'pnpm-workspace.yaml'), 'utf-8');
    const lockfile = parse(content) as { packages?: unknown };

    return Array.isArray(lockfile.packages)
      ? lockfile.packages.filter((value): value is string => typeof value === 'string')
      : [];
  } catch {
    return [];
  }
}

async function hasPackageJson(directory: string): Promise<boolean> {
  try {
    await access(join(directory, 'package.json'), constants.F_OK);
    return true;
  } catch {
    return false;
  }
}

async function listDirectories(directory: string): Promise<string[]> {
  try {
    const entries = await readdir(directory, { withFileTypes: true });
    return entries
      .filter(
        entry =>
          entry.isDirectory() && !IGNORED_DIRECTORIES.has(entry.name) && !entry.name.startsWith('.')
      )
      .map(entry => join(directory, entry.name));
  } catch {
    return [];
  }
}

async function expandWorkspacePattern(rootPath: string, pattern: string): Promise<string[]> {
  const segments = pattern.replace(/^\.\//, '').replace(/\/$/, '').split('/').filter(Boolean);
  const matches = new Set<string>();

  async function walk(directory: string, index: number): Promise<void> {
    if (matches.size >= MAX_WORKSPACES) {
      return;
    }

    if (index >= segments.length) {
      if (await hasPackageJson(directory)) {
        matches.add(resolve(directory));
      }
      return;
    }

    const segment = segments[index];

    if (segment === '**') {
      await walk(directory, index + 1);

      for (const child of await listDirectories(directory)) {
        await walk(child, index);
      }
      return;
    }

    if (segment === '*') {
      for (const child of await listDirectories(directory)) {
        await walk(child, index + 1);
      }
      return;
    }

    const next = join(directory, segment);

    try {
      await access(next, constants.F_OK);
      await walk(next, index + 1);
    } catch {
      // Pattern does not match this directory.
    }
  }

  await walk(rootPath, 0);
  return Array.from(matches);
}

async function expandPatterns(rootPath: string, patterns: string[]): Promise<string[]> {
  const included = new Set<string>();
  const excluded = new Set<string>();

  for (const pattern of patterns) {
    const isExcluded = pattern.startsWith('!');
    const cleanPattern = isExcluded ? pattern.slice(1) : pattern;
    const matches = await expandWorkspacePattern(rootPath, cleanPattern);

    for (const match of matches) {
      if (isExcluded) {
        excluded.add(match);
      } else {
        included.add(match);
      }
    }
  }

  return Array.from(included)
    .filter(directory => !excluded.has(directory))
    .sort()
    .slice(0, MAX_WORKSPACES);
}

/**
 * Detect workspace packages from package.json workspaces or pnpm-workspace.yaml.
 */
export async function detectWorkspaces(
  rootPath: string = process.cwd()
): Promise<WorkspacePackage[]> {
  const rootPackageJson = await readPackageJsonAtPath(join(rootPath, 'package.json'));

  if (!rootPackageJson) {
    throw new Error('No package.json found in the workspace root');
  }

  const patterns = [
    ...getWorkspacePatterns(rootPackageJson),
    ...(await readPnpmWorkspacePatterns(rootPath)),
  ];

  if (patterns.length === 0) {
    return [];
  }

  const directories = await expandPatterns(rootPath, patterns);
  const workspaces: WorkspacePackage[] = [];
  const seen = new Set<string>();

  for (const directory of directories) {
    const packageJson = await readPackageJsonAtPath(join(directory, 'package.json'));

    if (!packageJson) {
      continue;
    }

    const absolutePath = resolve(directory);
    if (seen.has(absolutePath)) {
      continue;
    }

    seen.add(absolutePath);
    const relativePath = relative(rootPath, absolutePath) || '.';
    workspaces.push({
      name: packageJson.name ?? relativePath,
      relativePath,
      absolutePath,
    });
  }

  return workspaces.sort((a, b) => a.relativePath.localeCompare(b.relativePath));
}

/**
 * Select all workspaces or one workspace by package name/path.
 */
export async function selectWorkspaces(
  rootPath: string,
  options: { all?: boolean; name?: string }
): Promise<WorkspacePackage[]> {
  const workspaces = await detectWorkspaces(rootPath);

  if (workspaces.length === 0) {
    throw new Error('No workspaces found. Add a workspaces field or pnpm-workspace.yaml first.');
  }

  if (options.name) {
    const name = options.name;
    const normalized = name.replace(/^\.\//, '').replace(/\/$/, '').replace(/\\/g, '/');
    const match = workspaces.filter(
      workspace =>
        workspace.name === name ||
        workspace.relativePath.replace(/\\/g, '/') === normalized ||
        workspace.absolutePath === resolve(rootPath, name)
    );

    if (match.length === 0) {
      throw new Error(
        `Workspace "${options.name}" not found. Available workspaces: ${workspaces
          .map(workspace => `${workspace.name} (${workspace.relativePath})`)
          .join(', ')}`
      );
    }

    return match;
  }

  if (options.all) {
    return workspaces;
  }

  return [];
}

export interface AnalyzeWorkspacesOptions extends AnalyzeOptions {
  onWorkspaceStart?: (workspace: WorkspacePackage, index: number, total: number) => void;
  onWorkspaceProgress?: (workspace: WorkspacePackage, progress: AnalysisProgress) => void;
}

/**
 * Analyze selected workspaces sequentially. Registry caches are shared across
 * workspaces, so repeated packages do not trigger duplicate requests.
 */
export async function analyzeWorkspaces(
  rootPath: string,
  targetReactVersion: string,
  workspaces: WorkspacePackage[],
  options: AnalyzeWorkspacesOptions
): Promise<WorkspacesAnalysisResult> {
  const analyses: WorkspaceAnalysis[] = [];
  const warnings: string[] = [];

  for (let index = 0; index < workspaces.length; index += 1) {
    const workspace = workspaces[index];
    options.onWorkspaceStart?.(workspace, index, workspaces.length);

    const result = await analyzeProject(targetReactVersion, {
      ...options,
      projectPath: workspace.absolutePath,
      overridesPath: options.overridesPath ?? rootPath,
      onProgress: progress => options.onWorkspaceProgress?.(workspace, progress),
    });

    analyses.push({ workspace, result });
    warnings.push(
      ...result.warnings.map(
        warning => `${workspace.name}: ${warning.packageName}: ${warning.message}`
      )
    );
  }

  const overrideSource = analyses.find(analysis => (analysis.result.overrides?.length ?? 0) > 0);
  const overrides = overrideSource?.result.overrides
    ? overrideSource.result.overrides.map(override => ({
        ...override,
        source:
          relative(rootPath, resolve(overrideSource.workspace.absolutePath, override.source)) ||
          'package.json',
      }))
    : [];
  const overrideWarnings: OverrideWarning[] = [];
  const seenOverrideWarnings = new Set<string>();

  for (const analysis of analyses) {
    for (const warning of analysis.result.overrideWarnings ?? []) {
      const key = `${warning.packageName}\0${warning.message}`;

      if (seenOverrideWarnings.has(key)) {
        continue;
      }

      seenOverrideWarnings.add(key);
      overrideWarnings.push(warning);
    }
  }

  return {
    rootPath,
    targetReactVersion,
    workspaces: analyses,
    overrides,
    overrideWarnings,
    hasIncompatible: analyses.some(analysis => analysis.result.hasIncompatible),
    hasUnknown: analyses.some(analysis => analysis.result.hasUnknown),
    warnings,
  };
}

/**
 * Resolve the workspace root by walking up from a possible package directory.
 */
export async function findWorkspaceRoot(startPath: string = process.cwd()): Promise<string | null> {
  let current = resolve(startPath);

  while (true) {
    const packageJson = await readPackageJsonAtPath(join(current, 'package.json'));
    const patterns = packageJson ? getWorkspacePatterns(packageJson) : [];

    if (patterns.length > 0 || (await readPnpmWorkspacePatterns(current)).length > 0) {
      return current;
    }

    const parent = dirname(current);
    if (parent === current) {
      return null;
    }
    current = parent;
  }
}

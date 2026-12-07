import {
  getDeclaredReactRange,
  getDependencies,
  readInstalledPackage,
  readPackageJson,
} from './package-parser.js';
import { analyzeDependency, isReactRelatedPackage } from './compatibility.js';
import { mapWithConcurrency } from './concurrency.js';
import { detectFrameworks } from './frameworks.js';
import { readLockfileVersions } from './lockfile.js';
import { applyOverridesToDependencies, readPackageOverrides } from './overrides.js';
import { findPeerConflicts } from './peer-conflicts.js';
import { scanTransitiveDependencies } from './transitive.js';
import { isTypeDefinitionPackage } from './types-packages.js';
import type {
  AnalysisResult,
  AnalyzeOptions,
  AnalysisWarning,
  DependencyAnalysis,
  PackageJson,
  TransitiveDependency,
} from '../types/index.js';

/**
 * Check whether an installed package declares React as a peer dependency.
 */
function hasReactPeerDependency(packageJson: PackageJson): boolean {
  return Boolean(
    packageJson.peerDependencies?.react ?? packageJson.peerDependencies?.['react-dom']
  );
}

/**
 * Analyze all React-related dependencies in a project for compatibility.
 */
export async function analyzeProject(
  targetReactVersion: string,
  options: AnalyzeOptions
): Promise<AnalysisResult> {
  const projectPath = options.projectPath ?? process.cwd();
  const packageJson = await readPackageJson(projectPath);
  const overrides = await readPackageOverrides(projectPath, options.overridesPath ?? projectPath);

  const dependencies = getDependencies(packageJson, {
    includeDev: options.includeDev,
    includeOptional: options.includeOptional,
  });

  const projectDependencies: Record<string, string> = {
    ...(packageJson.dependencies || {}),
    ...(packageJson.devDependencies || {}),
    ...(packageJson.optionalDependencies || {}),
  };

  const currentReactRange = getDeclaredReactRange(packageJson);
  const installedReact = await readInstalledPackage('react', projectPath);

  // Skip react and react-dom themselves.
  const filteredDeps = dependencies.filter(dep => dep.name !== 'react' && dep.name !== 'react-dom');

  // Read installed package metadata once per dependency. This gives us the exact
  // installed version and, when node_modules is present, lets us skip registry
  // requests for packages that are not React-related at all.
  const localDependencies = await Promise.all(
    filteredDeps.map(async dep => ({
      dep,
      installedPackage: await readInstalledPackage(dep.name, projectPath),
    }))
  );

  const needsLockfile = localDependencies.some(({ installedPackage }) => !installedPackage);
  const lockfile = needsLockfile ? await readLockfileVersions(projectPath) : null;

  const candidates = localDependencies.filter(({ dep, installedPackage }) => {
    if (!installedPackage) {
      return true;
    }

    return hasReactPeerDependency(installedPackage) || isTypeDefinitionPackage(dep.name);
  });

  const total = candidates.length;
  const concurrency = options.concurrency ?? 8;

  const results = await mapWithConcurrency(
    candidates,
    concurrency,
    async ({ dep, installedPackage }) =>
      analyzeDependency(dep.name, dep.version, targetReactVersion, dep.type, projectDependencies, {
        installedPackage,
        lockedVersion: lockfile?.versions.get(dep.name) ?? null,
        registry: options.registry,
        includePrerelease: options.includePrerelease,
        checkEngines: options.checkEngines,
      }),
    (completed, _total, index) => {
      const candidate = candidates[index];
      options.onProgress?.({
        completed,
        total,
        packageName: candidate.dep.name,
      });
    }
  );

  const reactRelatedResults = results.filter(isReactRelatedPackage);
  const overrideResult = applyOverridesToDependencies(
    reactRelatedResults,
    overrides,
    targetReactVersion
  );
  const analyzedDependencies = overrideResult.dependencies;
  const warnings: AnalysisWarning[] = [];

  for (const result of results) {
    for (const message of result.warnings) {
      warnings.push({ packageName: result.name, message });
    }
  }

  if (!currentReactRange && !installedReact?.version) {
    warnings.push({
      packageName: 'react',
      message: 'React was not found in package.json or node_modules.',
    });
  }

  let transitiveDependencies: TransitiveDependency[] = [];

  if (options.deep) {
    if (!localDependencies.some(({ installedPackage }) => installedPackage)) {
      warnings.push({
        packageName: 'node_modules',
        message:
          'Deep scan skipped because no installed packages were found. Run npm install first.',
      });
    } else {
      transitiveDependencies = await scanTransitiveDependencies({
        projectPath,
        targetReactVersion,
        directDependencies: filteredDeps.map(dep => ({ name: dep.name })),
        includePrerelease: options.includePrerelease,
        maxDepth: options.deepDepth,
      });
    }
  }

  const peerConflicts = findPeerConflicts(analyzedDependencies);
  const hasIncompatible =
    analyzedDependencies.some(r => r.status === 'incompatible') ||
    transitiveDependencies.some(dependency => dependency.status === 'incompatible') ||
    peerConflicts.length > 0;
  const knownPackageNames = new Set(analyzedDependencies.map(result => result.name));
  const hasUnknown =
    analyzedDependencies.some(r => r.status === 'unknown') ||
    transitiveDependencies.some(dependency => dependency.status === 'unknown') ||
    warnings.some(warning => !knownPackageNames.has(warning.packageName));

  return {
    targetReactVersion,
    currentReactVersion: installedReact?.version ?? null,
    currentReactRange,
    nodeVersion: process.versions.node,
    frameworks: detectFrameworks(packageJson),
    lockfile: lockfile?.source ?? null,
    dependencies: analyzedDependencies,
    transitiveDependencies,
    peerConflicts,
    overrides,
    overrideWarnings: overrideResult.warnings,
    hasIncompatible,
    hasUnknown,
    warnings,
  };
}

/**
 * Group analysis results by status.
 */
export function groupByStatus(results: DependencyAnalysis[]): {
  compatible: DependencyAnalysis[];
  incompatible: DependencyAnalysis[];
  unknown: DependencyAnalysis[];
} {
  return {
    compatible: results.filter(r => r.status === 'compatible'),
    incompatible: results.filter(r => r.status === 'incompatible'),
    unknown: results.filter(r => r.status === 'unknown'),
  };
}

/**
 * Get a summary of the analysis.
 */
export function getAnalysisSummary(result: AnalysisResult): string {
  const grouped = groupByStatus(result.dependencies);

  const lines = [
    `Target React Version: ${result.targetReactVersion}`,
    `Total packages analyzed: ${result.dependencies.length}`,
    `Compatible: ${grouped.compatible.length}`,
    `Incompatible: ${grouped.incompatible.length}`,
    `Unknown: ${grouped.unknown.length}`,
  ];

  return lines.join('\n');
}

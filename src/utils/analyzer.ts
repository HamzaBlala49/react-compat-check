import {
  getDeclaredReactRange,
  getDependencies,
  readInstalledPackage,
  readPackageJson,
} from './package-parser.js';
import { analyzeDependency, isReactRelatedPackage } from './compatibility.js';
import { mapWithConcurrency } from './concurrency.js';
import { detectFrameworks } from './frameworks.js';
import { isTypeDefinitionPackage } from './types-packages.js';
import type {
  AnalysisResult,
  AnalyzeOptions,
  AnalysisWarning,
  DependencyAnalysis,
  PackageJson,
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

  const hasIncompatible = reactRelatedResults.some(r => r.status === 'incompatible');
  const knownPackageNames = new Set(reactRelatedResults.map(result => result.name));
  const hasUnknown =
    reactRelatedResults.some(r => r.status === 'unknown') ||
    warnings.some(warning => !knownPackageNames.has(warning.packageName));

  return {
    targetReactVersion,
    currentReactVersion: installedReact?.version ?? null,
    currentReactRange,
    nodeVersion: process.versions.node,
    frameworks: detectFrameworks(packageJson),
    dependencies: reactRelatedResults,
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

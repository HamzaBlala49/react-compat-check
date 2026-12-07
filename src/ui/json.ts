import { buildAiReviewPrompt, getManualReviewItems } from '../utils/review.js';
import type { AnalysisResult, CompatibilityStatus, DependencyAnalysis } from '../types/index.js';

const JSON_SCHEMA_VERSION = 2;

export interface JsonReportOptions {
  workspace?: { name: string; path: string };
  rootPath?: string;
}

function sortDependencies(dependencies: DependencyAnalysis[]): DependencyAnalysis[] {
  const order: Record<CompatibilityStatus, number> = {
    incompatible: 0,
    unknown: 1,
    compatible: 2,
  };

  return [...dependencies].sort(
    (a, b) => order[a.status] - order[b.status] || a.name.localeCompare(b.name)
  );
}

function serializeUpgradeList(upgrades: DependencyAnalysis['requiredUpgradesForNearest']): Array<{
  name: string;
  currentVersion: string;
  requiredVersion: string;
  requiredBy: string[];
}> {
  return upgrades.map(upgrade => ({
    name: upgrade.name,
    currentVersion: upgrade.currentVersion,
    requiredVersion: upgrade.requiredVersion,
    requiredBy: upgrade.requiredBy ?? [],
  }));
}

function serializePeerList(peers: DependencyAnalysis['newPeerDependenciesForNearest']): Array<{
  name: string;
  requiredVersion: string;
  requiredBy: string[];
}> {
  return (peers ?? []).map(peer => ({
    name: peer.name,
    requiredVersion: peer.requiredVersion,
    requiredBy: peer.requiredBy ?? [],
  }));
}

function serializeDependency(dep: DependencyAnalysis): Record<string, unknown> {
  return {
    name: dep.name,
    declaredRange: dep.declaredRange,
    installedVersion: dep.installedVersion,
    versionSource: dep.versionSource,
    kind: dep.kind ?? 'library',
    status: dep.status,
    supportedReactRange: dep.supportedReactRange,
    nearestCompatibleVersion: dep.nearestCompatibleVersion,
    latestCompatibleVersion: dep.latestCompatibleVersion,
    latestVersion: dep.latestVersion,
    latestSupportedReactRange: dep.latestSupportedReactRange ?? null,
    latestVersionStatus: dep.latestVersionStatus,
    nearestCompatibleImpact: dep.nearestCompatibleImpact ?? null,
    latestCompatibleImpact: dep.latestCompatibleImpact ?? null,
    latestVersionImpact: dep.latestVersionImpact ?? null,
    nearestCompatibleDocsUrl: dep.nearestCompatibleDocsUrl ?? null,
    latestCompatibleDocsUrl: dep.latestCompatibleDocsUrl ?? null,
    latestVersionDocsUrl: dep.latestVersionDocsUrl ?? null,
    nearestCompatibleNodeRange: dep.nearestCompatibleNodeRange ?? null,
    nearestCompatibleNodeCompatible: dep.nearestCompatibleNodeCompatible ?? null,
    latestCompatibleNodeRange: dep.latestCompatibleNodeRange ?? null,
    latestCompatibleNodeCompatible: dep.latestCompatibleNodeCompatible ?? null,
    homepageUrl: dep.homepageUrl ?? null,
    repositoryUrl: dep.repositoryUrl ?? null,
    dependencyType: dep.dependencyType,
    override: dep.override ?? null,
    requiredUpgradesForNearest: serializeUpgradeList(dep.requiredUpgradesForNearest),
    requiredUpgradesForLatest: serializeUpgradeList(dep.requiredUpgradesForLatest),
    requiredUpgradesForLatestCompatible: serializeUpgradeList(
      dep.requiredUpgradesForLatestCompatible
    ),
    newPeerDependenciesForNearest: serializePeerList(dep.newPeerDependenciesForNearest),
    newPeerDependenciesForLatest: serializePeerList(dep.newPeerDependenciesForLatest),
    newPeerDependenciesForLatestCompatible: serializePeerList(
      dep.newPeerDependenciesForLatestCompatible
    ),
    warnings: dep.warnings,
  };
}

/**
 * Build the machine-readable report object.
 */
export function buildJsonReport(
  result: AnalysisResult,
  options: JsonReportOptions = {}
): Record<string, unknown> {
  const dependencies = sortDependencies(result.dependencies);
  const incompatible = dependencies.filter(dep => dep.status === 'incompatible');
  const withRequiredUpgrades = dependencies.filter(
    dep =>
      dep.requiredUpgradesForNearest.length > 0 ||
      dep.requiredUpgradesForLatestCompatible.length > 0
  ).length;
  const dependencyNames = new Set(dependencies.map(dep => dep.name));
  const unknown = new Set([
    ...dependencies.filter(dep => dep.status === 'unknown').map(dep => dep.name),
    ...result.warnings
      .filter(warning => !dependencyNames.has(warning.packageName))
      .map(warning => warning.packageName),
  ]).size;
  const manualReviewItems = getManualReviewItems(result);
  const manualReviewByName = new Map(manualReviewItems.map(item => [item.dependency.name, item]));
  const newPeerNames = new Set(
    dependencies.flatMap(dep => (dep.newPeerDependenciesForNearest ?? []).map(peer => peer.name))
  );
  const transitiveDependencies = result.transitiveDependencies ?? [];
  const transitiveIncompatible = transitiveDependencies.filter(
    dependency => dependency.status === 'incompatible'
  ).length;
  const transitiveUnknown = transitiveDependencies.filter(
    dependency => dependency.status === 'unknown'
  ).length;
  const overrides = result.overrides ?? [];
  const overrideWarnings = result.overrideWarnings ?? [];

  return {
    schemaVersion: JSON_SCHEMA_VERSION,
    targetReactVersion: result.targetReactVersion,
    ...(options.workspace ? { workspace: options.workspace } : {}),
    ...(options.rootPath ? { rootPath: options.rootPath } : {}),
    nodeVersion: result.nodeVersion ?? null,
    lockfile: result.lockfile ?? null,
    currentReact: {
      version: result.currentReactVersion,
      range: result.currentReactRange,
    },
    frameworks: result.frameworks ?? [],
    summary: {
      total: dependencies.length,
      compatible: dependencies.filter(dep => dep.status === 'compatible').length,
      incompatible: incompatible.length,
      unknown,
      withRequiredUpgrades,
      manualReviewNeeded: manualReviewItems.length,
      withNewPeerDependencies: newPeerNames.size,
      transitiveTotal: transitiveDependencies.length,
      transitiveIncompatible,
      transitiveUnknown,
      peerConflictCount: (result.peerConflicts ?? []).length,
      overrideCount: overrides.length,
      overrideWarningCount: overrideWarnings.length,
    },
    hasIncompatible: result.hasIncompatible,
    hasUnknown: result.hasUnknown,
    hasRequiredUpgrades: withRequiredUpgrades > 0,
    warnings: result.warnings,
    manualReview: manualReviewItems.map(item => ({
      name: item.dependency.name,
      reasons: item.reasons,
      docsUrl: item.docsUrl,
      npmUrl: item.npmUrl,
    })),
    aiReviewPrompt:
      manualReviewItems.length > 0 ? buildAiReviewPrompt(manualReviewItems, result) : null,
    transitiveDependencies,
    peerConflicts: result.peerConflicts ?? [],
    overrides,
    overrideWarnings,
    dependencies: dependencies.map(dep => {
      const item = manualReviewByName.get(dep.name);

      return {
        ...serializeDependency(dep),
        manualReview: item
          ? {
              required: true,
              reasons: item.reasons,
              docsUrl: item.docsUrl,
              npmUrl: item.npmUrl,
            }
          : null,
      };
    }),
  };
}

/**
 * Output analysis results as JSON.
 */
export function outputJson(result: AnalysisResult, options: JsonReportOptions = {}): void {
  console.log(JSON.stringify(buildJsonReport(result, options), null, 2));
}

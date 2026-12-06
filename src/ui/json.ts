import type { AnalysisResult, CompatibilityStatus, DependencyAnalysis } from '../types/index.js';

const JSON_SCHEMA_VERSION = 2;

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

function serializeDependency(dep: DependencyAnalysis): Record<string, unknown> {
  return {
    name: dep.name,
    declaredRange: dep.declaredRange,
    installedVersion: dep.installedVersion,
    versionSource: dep.versionSource,
    status: dep.status,
    supportedReactRange: dep.supportedReactRange,
    nearestCompatibleVersion: dep.nearestCompatibleVersion,
    latestCompatibleVersion: dep.latestCompatibleVersion,
    latestVersion: dep.latestVersion,
    latestVersionStatus: dep.latestVersionStatus,
    dependencyType: dep.dependencyType,
    requiredUpgradesForNearest: serializeUpgradeList(dep.requiredUpgradesForNearest),
    requiredUpgradesForLatest: serializeUpgradeList(dep.requiredUpgradesForLatest),
    requiredUpgradesForLatestCompatible: serializeUpgradeList(
      dep.requiredUpgradesForLatestCompatible
    ),
    warnings: dep.warnings,
  };
}

/**
 * Build the machine-readable report object.
 */
export function buildJsonReport(result: AnalysisResult): Record<string, unknown> {
  const dependencies = sortDependencies(result.dependencies);
  const incompatible = dependencies.filter(dep => dep.status === 'incompatible');
  const withRequiredUpgrades = dependencies.filter(
    dep =>
      dep.requiredUpgradesForNearest.length > 0 ||
      dep.requiredUpgradesForLatestCompatible.length > 0
  ).length;
  const unknown = new Set([
    ...dependencies.filter(dep => dep.status === 'unknown').map(dep => dep.name),
    ...result.warnings.map(warning => warning.packageName),
  ]).size;

  return {
    schemaVersion: JSON_SCHEMA_VERSION,
    targetReactVersion: result.targetReactVersion,
    currentReact: {
      version: result.currentReactVersion,
      range: result.currentReactRange,
    },
    summary: {
      total: dependencies.length,
      compatible: dependencies.filter(dep => dep.status === 'compatible').length,
      incompatible: incompatible.length,
      unknown,
      withRequiredUpgrades,
    },
    hasIncompatible: result.hasIncompatible,
    hasUnknown: result.hasUnknown,
    hasRequiredUpgrades: withRequiredUpgrades > 0,
    warnings: result.warnings,
    dependencies: dependencies.map(serializeDependency),
  };
}

/**
 * Output analysis results as JSON.
 */
export function outputJson(result: AnalysisResult): void {
  console.log(JSON.stringify(buildJsonReport(result), null, 2));
}

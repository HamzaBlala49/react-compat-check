import { buildAiReviewPrompt, getManualReviewItems } from '../utils/review.js';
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
    latestSupportedReactRange: dep.latestSupportedReactRange ?? null,
    latestVersionStatus: dep.latestVersionStatus,
    homepageUrl: dep.homepageUrl ?? null,
    repositoryUrl: dep.repositoryUrl ?? null,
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
  const manualReviewItems = getManualReviewItems(result);
  const manualReviewByName = new Map(manualReviewItems.map(item => [item.dependency.name, item]));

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
      manualReviewNeeded: manualReviewItems.length,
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
export function outputJson(result: AnalysisResult): void {
  console.log(JSON.stringify(buildJsonReport(result), null, 2));
}

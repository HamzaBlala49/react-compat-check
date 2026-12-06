import * as semver from 'semver';
import { normalizeRepositoryUrl } from './package-urls.js';
import { fetchPackageMetadata } from './registry.js';
import type {
  CompatibilityStatus,
  DependencyAnalysis,
  DependencyType,
  NpmPackageMetadata,
  NpmVersionMetadata,
  PackageJson,
  RegistryOptions,
  RequiredUpgrade,
} from '../types/index.js';

export interface AnalyzeDependencyOptions {
  installedPackage?: PackageJson | null;
  registry?: RegistryOptions;
}

/**
 * Check if a React version satisfies a peer dependency range.
 */
export function checkReactCompatibility(
  reactVersion: string,
  peerDependencyRange: string | undefined
): CompatibilityStatus {
  if (!peerDependencyRange) {
    return 'unknown';
  }

  try {
    const normalizedRange = normalizePeerDepRange(peerDependencyRange);

    if (!normalizedRange) {
      return 'unknown';
    }

    const validVersion = semver.valid(reactVersion);
    const coercedVersion = validVersion ?? semver.coerce(reactVersion)?.version;

    if (!coercedVersion) {
      return 'unknown';
    }

    return semver.satisfies(coercedVersion, normalizedRange) ? 'compatible' : 'incompatible';
  } catch {
    return 'unknown';
  }
}

/**
 * Normalize peer dependency ranges that might have unusual formats.
 */
function normalizePeerDepRange(range: string): string | null {
  const validRange = semver.validRange(range);
  if (validRange) {
    return validRange;
  }

  let normalized = range.trim();
  normalized = normalized.replace(/\s*\|\|\s*/g, ' || ');
  normalized = normalized.replace(/(\d+\.\d+)(?!\.\d)(?!\s*-)/g, '$1.0');
  normalized = normalized.replace(/(?<![.\d])(\d+)(?!\.\d)(?!\s*-)/g, '$1.0.0');

  return semver.validRange(normalized);
}

/**
 * Get the React peer dependency range from a specific version.
 * react-dom is used as a fallback because some React packages only declare it.
 */
export function getReactPeerDependencyRange(
  versionMeta: NpmVersionMetadata | undefined
): string | undefined {
  return versionMeta?.peerDependencies?.react ?? versionMeta?.peerDependencies?.['react-dom'];
}

function getVersionMeta(
  metadata: NpmPackageMetadata,
  version: string
): NpmVersionMetadata | undefined {
  return metadata.versions[version];
}

function safeMinVersion(range: string): string | null {
  try {
    return semver.minVersion(range)?.version ?? null;
  } catch {
    return null;
  }
}

/**
 * Find the lowest published version above the installed one that supports
 * the target React version.
 */
export async function findNearestCompatibleVersion(
  packageName: string,
  installedVersion: string | null,
  targetReactVersion: string,
  metadata?: NpmPackageMetadata,
  registryOptions: RegistryOptions = {}
): Promise<string | null> {
  const packument = metadata ?? (await fetchPackageMetadata(packageName, registryOptions));
  const installed = installedVersion && semver.valid(installedVersion) ? installedVersion : null;

  const compatibleVersions = Object.keys(packument.versions).filter(version => {
    if (!semver.valid(version) || semver.prerelease(version)) {
      return false;
    }

    if (installed && !semver.gt(version, installed)) {
      return false;
    }

    return (
      checkReactCompatibility(
        targetReactVersion,
        getReactPeerDependencyRange(packument.versions[version])
      ) === 'compatible'
    );
  });

  if (compatibleVersions.length === 0) {
    return null;
  }

  compatibleVersions.sort(semver.compare);
  return compatibleVersions[0];
}

/**
 * Find the highest published version above the installed one that supports
 * the target React version.
 */
export async function findLatestCompatibleVersion(
  packageName: string,
  installedVersion: string | null,
  targetReactVersion: string,
  metadata?: NpmPackageMetadata,
  registryOptions: RegistryOptions = {}
): Promise<string | null> {
  const packument = metadata ?? (await fetchPackageMetadata(packageName, registryOptions));
  const installed = installedVersion && semver.valid(installedVersion) ? installedVersion : null;

  const sortedVersions = Object.keys(packument.versions)
    .filter(version => semver.valid(version) && !semver.prerelease(version))
    .filter(version => !installed || semver.gt(version, installed))
    .sort(semver.rcompare);

  for (const version of sortedVersions) {
    if (
      checkReactCompatibility(
        targetReactVersion,
        getReactPeerDependencyRange(packument.versions[version])
      ) === 'compatible'
    ) {
      return version;
    }
  }

  return null;
}

/**
 * Find companion upgrades required by a target version of a package.
 * Only packages that already exist in package.json are reported.
 */
async function analyzeRequiredUpgrades(
  packageName: string,
  targetVersion: string,
  projectDependencies: Record<string, string>,
  metadata?: NpmPackageMetadata,
  registryOptions: RegistryOptions = {}
): Promise<RequiredUpgrade[]> {
  const requiredUpgrades: RequiredUpgrade[] = [];

  try {
    const packument = metadata ?? (await fetchPackageMetadata(packageName, registryOptions));
    const targetVersionMeta = packument.versions[targetVersion];

    if (!targetVersionMeta) {
      return [];
    }

    const peerDeps = targetVersionMeta.peerDependencies || {};
    const filteredPeerDeps: Record<string, string> = {};

    for (const [key, value] of Object.entries(peerDeps)) {
      if (value !== undefined) {
        filteredPeerDeps[key] = value;
      }
    }

    const targetDeps: Record<string, string> = {
      ...(targetVersionMeta.dependencies || {}),
      ...filteredPeerDeps,
    };

    const peerDependenciesMeta = targetVersionMeta.peerDependenciesMeta || {};

    for (const [depName, requiredRange] of Object.entries(targetDeps)) {
      if (depName === 'react' || depName === 'react-dom' || depName === packageName) {
        continue;
      }

      if (peerDeps[depName] !== undefined && peerDependenciesMeta[depName]?.optional) {
        continue;
      }

      const currentRange = projectDependencies[depName];
      if (!currentRange) {
        continue;
      }

      const currentMinimum =
        safeMinVersion(currentRange) ?? semver.coerce(currentRange)?.version ?? null;
      const normalizedRequiredRange = semver.validRange(requiredRange);

      if (
        currentMinimum &&
        normalizedRequiredRange &&
        !semver.satisfies(currentMinimum, normalizedRequiredRange)
      ) {
        requiredUpgrades.push({
          name: depName,
          currentVersion: currentMinimum,
          requiredVersion: requiredRange,
          requiredBy: [packageName],
        });
      }
    }
  } catch {
    // Companion analysis is best-effort and should not fail the package analysis.
  }

  return requiredUpgrades;
}

/**
 * Analyze a single dependency for React compatibility.
 */
export async function analyzeDependency(
  packageName: string,
  declaredRange: string,
  targetReactVersion: string,
  dependencyType: DependencyType,
  projectDependencies: Record<string, string>,
  options: AnalyzeDependencyOptions = {}
): Promise<DependencyAnalysis> {
  const { installedPackage, registry } = options;
  const installedVersion = installedPackage?.version ?? safeMinVersion(declaredRange) ?? null;
  const versionSource = installedPackage?.version ? 'node_modules' : 'package.json';

  try {
    const metadata = await fetchPackageMetadata(packageName, registry);
    const latestVersion = metadata['dist-tags']?.latest ?? 'unknown';

    const installedMeta = installedPackage
      ? ({
          name: installedPackage.name ?? packageName,
          version: installedPackage.version ?? '',
          peerDependencies: installedPackage.peerDependencies,
        } as NpmVersionMetadata)
      : (getVersionMeta(metadata, installedVersion ?? '') ??
        findClosestVersion(metadata.versions, installedVersion));

    const reactPeerDep = getReactPeerDependencyRange(installedMeta);
    const status = checkReactCompatibility(targetReactVersion, reactPeerDep);

    const latestMeta = getVersionMeta(metadata, latestVersion);
    const latestSupportedReactRange = getReactPeerDependencyRange(latestMeta) ?? null;
    const latestVersionStatus = checkReactCompatibility(
      targetReactVersion,
      latestSupportedReactRange ?? undefined
    );

    const homepageUrl = installedPackage?.homepage ?? metadata.homepage ?? null;
    const repositoryUrl =
      normalizeRepositoryUrl(installedPackage?.repository) ??
      normalizeRepositoryUrl(metadata.repository);

    let nearestCompatibleVersion: string | null = null;
    let latestCompatibleVersion: string | null = null;
    let requiredUpgradesForNearest: RequiredUpgrade[] = [];
    let requiredUpgradesForLatest: RequiredUpgrade[] = [];
    let requiredUpgradesForLatestCompatible: RequiredUpgrade[] = [];
    const warnings: string[] = [];

    if (!installedMeta) {
      warnings.push(`Could not determine the installed peer dependency range for ${packageName}.`);
    }

    if (!latestMeta && latestVersion !== 'unknown') {
      warnings.push(
        `Latest published version ${latestVersion} was not found in registry metadata.`
      );
    }

    if (status === 'incompatible') {
      nearestCompatibleVersion = await findNearestCompatibleVersion(
        packageName,
        installedVersion,
        targetReactVersion,
        metadata,
        registry
      );

      latestCompatibleVersion = await findLatestCompatibleVersion(
        packageName,
        installedVersion,
        targetReactVersion,
        metadata,
        registry
      );

      if (nearestCompatibleVersion) {
        requiredUpgradesForNearest = await analyzeRequiredUpgrades(
          packageName,
          nearestCompatibleVersion,
          projectDependencies,
          metadata,
          registry
        );
      }

      if (latestCompatibleVersion) {
        requiredUpgradesForLatestCompatible = await analyzeRequiredUpgrades(
          packageName,
          latestCompatibleVersion,
          projectDependencies,
          metadata,
          registry
        );
      }

      if (latestVersion !== 'unknown') {
        requiredUpgradesForLatest = await analyzeRequiredUpgrades(
          packageName,
          latestVersion,
          projectDependencies,
          metadata,
          registry
        );
      }
    } else if (status === 'compatible' && latestVersionStatus === 'compatible') {
      latestCompatibleVersion = latestVersion;
    }

    return {
      name: packageName,
      declaredRange,
      installedVersion,
      versionSource,
      status,
      supportedReactRange: reactPeerDep || null,
      nearestCompatibleVersion,
      latestCompatibleVersion,
      latestVersion,
      latestSupportedReactRange,
      latestVersionStatus,
      homepageUrl,
      repositoryUrl,
      dependencyType,
      requiredUpgradesForNearest,
      requiredUpgradesForLatest,
      requiredUpgradesForLatestCompatible,
      warnings,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);

    return {
      name: packageName,
      declaredRange,
      installedVersion,
      versionSource,
      status: 'unknown',
      supportedReactRange: null,
      nearestCompatibleVersion: null,
      latestCompatibleVersion: null,
      latestVersion: 'unknown',
      latestSupportedReactRange: null,
      latestVersionStatus: 'unknown',
      homepageUrl: installedPackage?.homepage ?? null,
      repositoryUrl: normalizeRepositoryUrl(installedPackage?.repository),
      dependencyType,
      requiredUpgradesForNearest: [],
      requiredUpgradesForLatest: [],
      requiredUpgradesForLatestCompatible: [],
      warnings: [message],
    };
  }
}

/**
 * Find the closest published version that is less than or equal to the target.
 * Returns undefined instead of silently falling back to an unrelated old version.
 */
function findClosestVersion(
  versions: Record<string, NpmVersionMetadata>,
  targetVersion: string | null
): NpmVersionMetadata | undefined {
  if (!targetVersion || !semver.valid(targetVersion)) {
    return undefined;
  }

  if (versions[targetVersion]) {
    return versions[targetVersion];
  }

  const sorted = Object.keys(versions)
    .filter(version => semver.valid(version) && !semver.prerelease(version))
    .sort(semver.rcompare);

  for (const version of sorted) {
    if (semver.lte(version, targetVersion)) {
      return versions[version];
    }
  }

  return undefined;
}

/**
 * Filter out packages that are not React-related.
 * Only packages that declare React (or react-dom) as a peer dependency are included.
 */
export function isReactRelatedPackage(analysis: DependencyAnalysis): boolean {
  return analysis.supportedReactRange !== null;
}

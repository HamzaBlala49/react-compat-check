import * as semver from 'semver';
import { getNpmVersionUrl, normalizeRepositoryUrl } from './package-urls.js';
import { fetchPackageMetadata, fetchVersionMetadata } from './registry.js';
import { isTypeDefinitionPackage } from './types-packages.js';
import type {
  CompatibilityStatus,
  DependencyAnalysis,
  DependencyType,
  NewPeerDependency,
  NpmPackageMetadata,
  NpmVersionMetadata,
  PackageJson,
  RegistryOptions,
  RequiredUpgrade,
  VersionImpact,
} from '../types/index.js';

export interface AnalyzeDependencyOptions {
  installedPackage?: PackageJson | null;
  lockedVersion?: string | null;
  registry?: RegistryOptions;
  includePrerelease?: boolean;
  checkEngines?: boolean;
}

/**
 * Check if a React version satisfies a peer dependency range.
 */
export function checkReactCompatibility(
  reactVersion: string,
  peerDependencyRange: string | undefined,
  includePrerelease: boolean = false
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

    const includePrereleaseInRange =
      includePrerelease || Boolean(semver.prerelease(coercedVersion));

    return semver.satisfies(coercedVersion, normalizedRange, {
      includePrerelease: includePrereleaseInRange,
    })
      ? 'compatible'
      : 'incompatible';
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

function getVersionImpact(
  installedVersion: string | null,
  targetVersion: string | null
): VersionImpact {
  if (!installedVersion || !targetVersion) {
    return null;
  }

  if (!semver.valid(installedVersion) || !semver.valid(targetVersion)) {
    return null;
  }

  const diff = semver.diff(installedVersion, targetVersion);

  if (!diff) {
    return 'none';
  }

  if (diff.startsWith('pre') || diff === 'prerelease') {
    return 'prerelease';
  }

  if (diff === 'major' || diff === 'minor' || diff === 'patch') {
    return diff;
  }

  return null;
}

function getNodeEngineCompatibility(nodeRange: string | null): boolean | null {
  if (!nodeRange) {
    return null;
  }

  try {
    return semver.satisfies(process.versions.node, nodeRange);
  } catch {
    return null;
  }
}

interface EngineInfo {
  nodeRange: string | null;
  nodeCompatible: boolean | null;
  error?: string;
}

async function getEngineInfo(
  packageName: string,
  version: string,
  registry?: RegistryOptions
): Promise<EngineInfo> {
  try {
    const metadata = await fetchVersionMetadata(packageName, version, registry);
    const nodeRange = metadata.engines?.node ?? null;

    return {
      nodeRange,
      nodeCompatible: getNodeEngineCompatibility(nodeRange),
    };
  } catch (error) {
    return {
      nodeRange: null,
      nodeCompatible: null,
      error: error instanceof Error ? error.message : String(error),
    };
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
  registryOptions: RegistryOptions = {},
  includePrerelease: boolean = false
): Promise<string | null> {
  const packument = metadata ?? (await fetchPackageMetadata(packageName, registryOptions));
  const installed = installedVersion && semver.valid(installedVersion) ? installedVersion : null;

  const compatibleVersions = Object.keys(packument.versions).filter(version => {
    if (!semver.valid(version) || (!includePrerelease && semver.prerelease(version))) {
      return false;
    }

    if (installed && !semver.gt(version, installed)) {
      return false;
    }

    return (
      checkReactCompatibility(
        targetReactVersion,
        getReactPeerDependencyRange(packument.versions[version]),
        includePrerelease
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
  registryOptions: RegistryOptions = {},
  includePrerelease: boolean = false
): Promise<string | null> {
  const packument = metadata ?? (await fetchPackageMetadata(packageName, registryOptions));
  const installed = installedVersion && semver.valid(installedVersion) ? installedVersion : null;

  const sortedVersions = Object.keys(packument.versions)
    .filter(version => semver.valid(version) && (includePrerelease || !semver.prerelease(version)))
    .filter(version => !installed || semver.gt(version, installed))
    .sort(semver.rcompare);

  for (const version of sortedVersions) {
    if (
      checkReactCompatibility(
        targetReactVersion,
        getReactPeerDependencyRange(packument.versions[version]),
        includePrerelease
      ) === 'compatible'
    ) {
      return version;
    }
  }

  return null;
}

interface TargetRequirements {
  upgrades: RequiredUpgrade[];
  newPeerDependencies: NewPeerDependency[];
  peerRanges: Record<string, string>;
}

/**
 * Find companion upgrades and new peer dependencies required by a target version.
 * Existing packages are reported as upgrades; new peers are reported separately
 * because they are not installed automatically.
 */
async function analyzeTargetRequirements(
  packageName: string,
  targetVersion: string,
  projectDependencies: Record<string, string>,
  metadata?: NpmPackageMetadata,
  registryOptions: RegistryOptions = {}
): Promise<TargetRequirements> {
  const upgrades: RequiredUpgrade[] = [];
  const newPeerDependencies: NewPeerDependency[] = [];
  const peerRanges: Record<string, string> = {};

  try {
    const packument = metadata ?? (await fetchPackageMetadata(packageName, registryOptions));
    const targetVersionMeta = packument.versions[targetVersion];

    if (!targetVersionMeta) {
      return { upgrades, newPeerDependencies, peerRanges };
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

      const isPeerDependency = peerDeps[depName] !== undefined;

      if (isPeerDependency && peerDependenciesMeta[depName]?.optional) {
        continue;
      }

      const normalizedRequiredRange = semver.validRange(requiredRange);
      const currentRange = projectDependencies[depName];

      if (isPeerDependency && normalizedRequiredRange) {
        peerRanges[depName] = requiredRange;
      }

      if (!currentRange) {
        if (isPeerDependency && normalizedRequiredRange) {
          newPeerDependencies.push({
            name: depName,
            requiredVersion: requiredRange,
            requiredBy: [packageName],
          });
        }
        continue;
      }

      const currentMinimum =
        safeMinVersion(currentRange) ?? semver.coerce(currentRange)?.version ?? null;

      if (
        currentMinimum &&
        normalizedRequiredRange &&
        !semver.satisfies(currentMinimum, normalizedRequiredRange)
      ) {
        upgrades.push({
          name: depName,
          currentVersion: currentMinimum,
          requiredVersion: requiredRange,
          requiredBy: [packageName],
        });
      }
    }
  } catch {
    // Requirement analysis is best-effort and should not fail the package analysis.
  }

  return { upgrades, newPeerDependencies, peerRanges };
}

/**
 * Analyze @types/react or @types/react-dom against the target React major.
 * These packages do not declare a React peer dependency, so they need a
 * separate major-version check.
 */
async function analyzeTypeDefinitionDependency(
  packageName: string,
  declaredRange: string,
  targetReactVersion: string,
  dependencyType: DependencyType,
  options: AnalyzeDependencyOptions
): Promise<DependencyAnalysis> {
  const { installedPackage, lockedVersion, registry } = options;
  const validLockedVersion = lockedVersion && semver.valid(lockedVersion) ? lockedVersion : null;
  const installedVersion =
    installedPackage?.version ?? validLockedVersion ?? safeMinVersion(declaredRange) ?? null;
  const versionSource = installedPackage?.version
    ? ('node_modules' as const)
    : validLockedVersion
      ? ('lockfile' as const)
      : ('package.json' as const);
  const targetVersion =
    semver.valid(targetReactVersion) ?? semver.coerce(targetReactVersion)?.version;
  const targetMajor = targetVersion ? semver.major(targetVersion) : null;
  const installedMajor =
    installedVersion && semver.valid(installedVersion) ? semver.major(installedVersion) : null;

  const base = {
    name: packageName,
    declaredRange,
    installedVersion,
    versionSource,
    kind: 'types' as const,
    dependencyType,
    requiredUpgradesForNearest: [],
    requiredUpgradesForLatest: [],
    requiredUpgradesForLatestCompatible: [],
    newPeerDependenciesForNearest: [],
    newPeerDependenciesForLatest: [],
    newPeerDependenciesForLatestCompatible: [],
    homepageUrl: installedPackage?.homepage ?? null,
    repositoryUrl: normalizeRepositoryUrl(installedPackage?.repository),
  };

  if (targetMajor === null) {
    return {
      ...base,
      status: 'unknown',
      supportedReactRange: installedMajor ? `React ${installedMajor} types` : null,
      nearestCompatibleVersion: null,
      latestCompatibleVersion: null,
      latestVersion: 'unknown',
      latestSupportedReactRange: null,
      latestVersionStatus: 'unknown',
      warnings: [`Could not resolve the target React major for ${packageName}.`],
    };
  }

  try {
    const metadata = await fetchPackageMetadata(packageName, registry);
    const latestVersion = metadata['dist-tags']?.latest ?? 'unknown';
    const latestMajor =
      latestVersion !== 'unknown' && semver.valid(latestVersion)
        ? semver.major(latestVersion)
        : null;

    const targetMajorVersions = Object.keys(metadata.versions)
      .filter(
        version =>
          semver.valid(version) &&
          !semver.prerelease(version) &&
          semver.major(version) === targetMajor
      )
      .sort(semver.compare);

    const latestCompatibleVersion = targetMajorVersions[targetMajorVersions.length - 1] ?? null;

    const nearestCompatibleVersion =
      targetMajorVersions.find(
        version =>
          !installedVersion ||
          !semver.valid(installedVersion) ||
          semver.gt(version, installedVersion)
      ) ?? latestCompatibleVersion;

    const status =
      installedMajor === null
        ? 'unknown'
        : installedMajor === targetMajor
          ? 'compatible'
          : 'incompatible';

    const latestVersionStatus =
      latestMajor === null
        ? 'unknown'
        : latestMajor === targetMajor
          ? 'compatible'
          : 'incompatible';

    return {
      ...base,
      status,
      supportedReactRange: installedMajor ? `React ${installedMajor} types` : null,
      nearestCompatibleVersion,
      latestCompatibleVersion,
      latestVersion,
      latestSupportedReactRange: latestMajor ? `React ${latestMajor} types` : null,
      latestVersionStatus,
      nearestCompatibleImpact: getVersionImpact(installedVersion, nearestCompatibleVersion),
      latestCompatibleImpact: getVersionImpact(installedVersion, latestCompatibleVersion),
      latestVersionImpact: getVersionImpact(installedVersion, latestVersion),
      nearestCompatibleDocsUrl: nearestCompatibleVersion
        ? getNpmVersionUrl(packageName, nearestCompatibleVersion)
        : null,
      latestCompatibleDocsUrl: latestCompatibleVersion
        ? getNpmVersionUrl(packageName, latestCompatibleVersion)
        : null,
      latestVersionDocsUrl:
        latestVersion !== 'unknown' ? getNpmVersionUrl(packageName, latestVersion) : null,
      homepageUrl: installedPackage?.homepage ?? metadata.homepage ?? null,
      repositoryUrl:
        normalizeRepositoryUrl(installedPackage?.repository) ??
        normalizeRepositoryUrl(metadata.repository),
      warnings:
        status === 'incompatible'
          ? [
              `${packageName} major ${installedMajor} does not match the target React major ${targetMajor}.`,
            ]
          : [],
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);

    return {
      ...base,
      status: 'unknown',
      supportedReactRange: installedMajor ? `React ${installedMajor} types` : null,
      nearestCompatibleVersion: null,
      latestCompatibleVersion: null,
      latestVersion: 'unknown',
      latestSupportedReactRange: null,
      latestVersionStatus: 'unknown',
      warnings: [message],
    };
  }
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
  if (isTypeDefinitionPackage(packageName)) {
    return analyzeTypeDefinitionDependency(
      packageName,
      declaredRange,
      targetReactVersion,
      dependencyType,
      options
    );
  }

  const {
    installedPackage,
    lockedVersion,
    registry,
    includePrerelease = false,
    checkEngines = true,
  } = options;
  const validLockedVersion = lockedVersion && semver.valid(lockedVersion) ? lockedVersion : null;
  const installedVersion =
    installedPackage?.version ?? validLockedVersion ?? safeMinVersion(declaredRange) ?? null;
  const versionSource = installedPackage?.version
    ? ('node_modules' as const)
    : validLockedVersion
      ? ('lockfile' as const)
      : ('package.json' as const);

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
    const status = checkReactCompatibility(targetReactVersion, reactPeerDep, includePrerelease);

    const latestMeta = getVersionMeta(metadata, latestVersion);
    const latestSupportedReactRange = getReactPeerDependencyRange(latestMeta) ?? null;
    const latestVersionStatus = checkReactCompatibility(
      targetReactVersion,
      latestSupportedReactRange ?? undefined,
      includePrerelease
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
    let newPeerDependenciesForNearest: NewPeerDependency[] = [];
    let newPeerDependenciesForLatest: NewPeerDependency[] = [];
    let newPeerDependenciesForLatestCompatible: NewPeerDependency[] = [];
    let peerRangesForNearest: Record<string, string> = {};
    let peerRangesForLatestCompatible: Record<string, string> = {};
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
        registry,
        includePrerelease
      );

      latestCompatibleVersion = await findLatestCompatibleVersion(
        packageName,
        installedVersion,
        targetReactVersion,
        metadata,
        registry,
        includePrerelease
      );

      if (nearestCompatibleVersion) {
        const requirements = await analyzeTargetRequirements(
          packageName,
          nearestCompatibleVersion,
          projectDependencies,
          metadata,
          registry
        );
        requiredUpgradesForNearest = requirements.upgrades;
        newPeerDependenciesForNearest = requirements.newPeerDependencies;
        peerRangesForNearest = requirements.peerRanges;
      }

      if (latestCompatibleVersion) {
        const requirements = await analyzeTargetRequirements(
          packageName,
          latestCompatibleVersion,
          projectDependencies,
          metadata,
          registry
        );
        requiredUpgradesForLatestCompatible = requirements.upgrades;
        newPeerDependenciesForLatestCompatible = requirements.newPeerDependencies;
        peerRangesForLatestCompatible = requirements.peerRanges;
      }

      if (latestVersion !== 'unknown') {
        const requirements = await analyzeTargetRequirements(
          packageName,
          latestVersion,
          projectDependencies,
          metadata,
          registry
        );
        requiredUpgradesForLatest = requirements.upgrades;
        newPeerDependenciesForLatest = requirements.newPeerDependencies;
      }
    } else if (status === 'compatible' && latestVersionStatus === 'compatible') {
      latestCompatibleVersion = latestVersion;
    }

    const nearestCompatibleImpact = getVersionImpact(installedVersion, nearestCompatibleVersion);
    const latestCompatibleImpact = getVersionImpact(installedVersion, latestCompatibleVersion);
    const latestVersionImpact = getVersionImpact(installedVersion, latestVersion);

    const nearestCompatibleDocsUrl = nearestCompatibleVersion
      ? getNpmVersionUrl(packageName, nearestCompatibleVersion)
      : null;
    const latestCompatibleDocsUrl = latestCompatibleVersion
      ? getNpmVersionUrl(packageName, latestCompatibleVersion)
      : null;
    const latestVersionDocsUrl =
      latestVersion !== 'unknown' ? getNpmVersionUrl(packageName, latestVersion) : null;

    let nearestCompatibleNodeRange: string | null = null;
    let nearestCompatibleNodeCompatible: boolean | null = null;
    let latestCompatibleNodeRange: string | null = null;
    let latestCompatibleNodeCompatible: boolean | null = null;

    if (checkEngines && status === 'incompatible') {
      const targets = Array.from(
        new Set(
          [nearestCompatibleVersion, latestCompatibleVersion].filter((version): version is string =>
            Boolean(version)
          )
        )
      );

      const engineResults = await Promise.all(
        targets.map(async version => ({
          version,
          ...(await getEngineInfo(packageName, version, registry)),
        }))
      );

      const engineByVersion = new Map(engineResults.map(result => [result.version, result]));

      if (nearestCompatibleVersion) {
        const info = engineByVersion.get(nearestCompatibleVersion);
        nearestCompatibleNodeRange = info?.nodeRange ?? null;
        nearestCompatibleNodeCompatible = info?.nodeCompatible ?? null;
      }

      if (latestCompatibleVersion) {
        const info = engineByVersion.get(latestCompatibleVersion);
        latestCompatibleNodeRange = info?.nodeRange ?? null;
        latestCompatibleNodeCompatible = info?.nodeCompatible ?? null;
      }

      for (const result of engineResults) {
        if (result.nodeCompatible === false) {
          warnings.push(
            `Target ${result.version} requires Node ${result.nodeRange}, current Node is ${process.versions.node}.`
          );
        } else if (result.error) {
          warnings.push(
            `Could not check the Node engine requirement for target ${result.version}: ${result.error}`
          );
        }
      }
    }

    return {
      name: packageName,
      declaredRange,
      installedVersion,
      versionSource,
      kind: 'library',
      status,
      supportedReactRange: reactPeerDep || null,
      nearestCompatibleVersion,
      latestCompatibleVersion,
      latestVersion,
      latestSupportedReactRange,
      latestVersionStatus,
      nearestCompatibleImpact,
      latestCompatibleImpact,
      latestVersionImpact,
      nearestCompatibleDocsUrl,
      latestCompatibleDocsUrl,
      latestVersionDocsUrl,
      nearestCompatibleNodeRange,
      nearestCompatibleNodeCompatible,
      latestCompatibleNodeRange,
      latestCompatibleNodeCompatible,
      homepageUrl,
      repositoryUrl,
      dependencyType,
      requiredUpgradesForNearest,
      requiredUpgradesForLatest,
      requiredUpgradesForLatestCompatible,
      newPeerDependenciesForNearest,
      newPeerDependenciesForLatest,
      newPeerDependenciesForLatestCompatible,
      peerRangesForNearest,
      peerRangesForLatestCompatible,
      warnings,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);

    return {
      name: packageName,
      declaredRange,
      installedVersion,
      versionSource,
      kind: 'library',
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
      newPeerDependenciesForNearest: [],
      newPeerDependenciesForLatest: [],
      newPeerDependenciesForLatestCompatible: [],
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

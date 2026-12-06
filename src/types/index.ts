/**
 * Compatibility status for a dependency
 */
export type CompatibilityStatus = 'compatible' | 'incompatible' | 'unknown';

/**
 * Upgrade action for a dependency
 */
export type UpgradeAction = 'nearest-compatible' | 'latest' | 'skip';

/**
 * Strategy selected in the interactive flow
 */
export type UpgradeStrategy = 'nearest' | 'latest' | 'review' | 'skip';

/**
 * Fix mode from CLI flag
 */
export type FixMode = 'nearest' | 'latest' | 'none';

/**
 * Package manager type
 */
export type PackageManager = 'npm' | 'yarn' | 'pnpm' | 'bun';

/**
 * Dependency type in package.json
 */
export type DependencyType = 'dependencies' | 'devDependencies' | 'optionalDependencies';

/**
 * Where the installed version information came from
 */
export type VersionSource = 'node_modules' | 'package.json';

/**
 * Kind of package being analyzed
 */
export type PackageKind = 'library' | 'types';

/**
 * Semver impact of moving from one version to another
 */
export type VersionImpact = 'major' | 'minor' | 'patch' | 'prerelease' | 'none' | null;

/**
 * A detected framework in the project
 */
export interface FrameworkInfo {
  id: string;
  name: string;
  guideUrl: string;
}

/**
 * A peer dependency that the new version needs but the project does not have
 */
export interface NewPeerDependency {
  name: string;
  requiredVersion: string;
  requiredBy: string[];
}

/**
 * CLI options parsed from command line
 */
export interface CLIOptions {
  react?: string;
  includeDev: boolean;
  includeOptional: boolean;
  json: boolean;
  fix?: FixMode;
  concurrency: number;
  cache: boolean;
  refresh: boolean;
  compact: boolean;
  aiPrompt: boolean;
  strict: boolean;
  includePrerelease: boolean;
  engineCheck: boolean;
  projectPath: string;
}

/**
 * Options for npm registry requests
 */
export interface RegistryOptions {
  cache?: boolean;
  refresh?: boolean;
  timeoutMs?: number;
  retries?: number;
  retryDelayMs?: number;
  cacheDir?: string;
  fetchImpl?: typeof fetch;
}

/**
 * Progress emitted while analyzing dependencies
 */
export interface AnalysisProgress {
  completed: number;
  total: number;
  packageName: string;
}

/**
 * Options for project analysis
 */
export interface AnalyzeOptions {
  includeDev: boolean;
  includeOptional: boolean;
  includePrerelease?: boolean;
  checkEngines?: boolean;
  projectPath?: string;
  concurrency?: number;
  registry?: RegistryOptions;
  onProgress?: (progress: AnalysisProgress) => void;
}

/**
 * Companion dependency that needs upgrading along with the main package
 */
export interface RequiredUpgrade {
  name: string;
  currentVersion: string;
  requiredVersion: string;
  /** Packages that require this companion upgrade */
  requiredBy?: string[];
}

/**
 * Result of analyzing a single dependency
 */
export interface DependencyAnalysis {
  name: string;
  /** Version range declared in package.json */
  declaredRange: string;
  /** Exact installed version when available, otherwise the lower bound of the range */
  installedVersion: string | null;
  /** Where installedVersion came from */
  versionSource: VersionSource;
  /** Library dependency or React type definitions */
  kind?: PackageKind;
  status: CompatibilityStatus;
  supportedReactRange: string | null;
  nearestCompatibleVersion: string | null;
  /** Highest published version that supports the target React version */
  latestCompatibleVersion: string | null;
  /** Latest published version, regardless of React support */
  latestVersion: string;
  /** React peer range declared by the latest published version, if any */
  latestSupportedReactRange?: string | null;
  /** Compatibility of the latest published version with the target React version */
  latestVersionStatus: CompatibilityStatus;
  /** Semver impact of each suggested target */
  nearestCompatibleImpact?: VersionImpact;
  latestCompatibleImpact?: VersionImpact;
  latestVersionImpact?: VersionImpact;
  /** Version-specific npm pages */
  nearestCompatibleDocsUrl?: string | null;
  latestCompatibleDocsUrl?: string | null;
  latestVersionDocsUrl?: string | null;
  /** Node engine requirements of the suggested targets */
  nearestCompatibleNodeRange?: string | null;
  nearestCompatibleNodeCompatible?: boolean | null;
  latestCompatibleNodeRange?: string | null;
  latestCompatibleNodeCompatible?: boolean | null;
  /** Package homepage, when known from installed metadata or npm */
  homepageUrl?: string | null;
  /** Package repository, when known from installed metadata or npm */
  repositoryUrl?: string | null;
  dependencyType: DependencyType;
  /** Companion upgrades required when upgrading to the nearest compatible version */
  requiredUpgradesForNearest: RequiredUpgrade[];
  /** Companion upgrades required by the latest published version */
  requiredUpgradesForLatest: RequiredUpgrade[];
  /** Companion upgrades required by the latest compatible version */
  requiredUpgradesForLatestCompatible: RequiredUpgrade[];
  /** New peers required by the nearest compatible version */
  newPeerDependenciesForNearest?: NewPeerDependency[];
  /** New peers required by the latest published version */
  newPeerDependenciesForLatest?: NewPeerDependency[];
  /** New peers required by the latest compatible version */
  newPeerDependenciesForLatestCompatible?: NewPeerDependency[];
  /** Non-fatal warnings for this package */
  warnings: string[];
}

/**
 * A package that could not be checked
 */
export interface AnalysisWarning {
  packageName: string;
  message: string;
}

/**
 * Overall analysis result
 */
export interface AnalysisResult {
  targetReactVersion: string;
  /** Exact installed React version when available */
  currentReactVersion: string | null;
  /** React range declared in package.json */
  currentReactRange: string | null;
  /** Node version used for engine checks */
  nodeVersion?: string;
  /** Detected frameworks, used for migration guidance only */
  frameworks?: FrameworkInfo[];
  dependencies: DependencyAnalysis[];
  hasIncompatible: boolean;
  hasUnknown: boolean;
  warnings: AnalysisWarning[];
}

/**
 * Upgrade selection for a single package
 */
export interface UpgradeSelection {
  packageName: string;
  action: UpgradeAction;
  targetVersion: string | null;
}

/**
 * npm registry package metadata
 */
export interface NpmPackageMetadata {
  name: string;
  homepage?: string;
  repository?: string | { type?: string; url?: string };
  'dist-tags': {
    latest: string;
    [tag: string]: string;
  };
  versions: {
    [version: string]: NpmVersionMetadata;
  };
}

/**
 * npm registry version metadata
 */
export interface NpmVersionMetadata {
  name: string;
  version: string;
  peerDependencies?: {
    react?: string;
    'react-dom'?: string;
    [key: string]: string | undefined;
  };
  peerDependenciesMeta?: Record<string, { optional?: boolean }>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  engines?: {
    node?: string;
    [key: string]: string | undefined;
  };
}

/**
 * Project package.json structure
 */
export interface PackageJson {
  name?: string;
  version?: string;
  packageManager?: string;
  homepage?: string;
  repository?: string | { type?: string; url?: string };
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}

/**
 * Exit codes for CI support
 */
export enum ExitCode {
  SUCCESS = 0,
  INCOMPATIBLE = 1,
  ERROR = 2,
}

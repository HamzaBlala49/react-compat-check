export * from './types/index.js';
export { analyzeProject, groupByStatus, getAnalysisSummary } from './utils/analyzer.js';
export {
  analyzeDependency,
  checkReactCompatibility,
  findLatestCompatibleVersion,
  findNearestCompatibleVersion,
  getReactPeerDependencyRange,
  isReactRelatedPackage,
  type AnalyzeDependencyOptions,
} from './utils/compatibility.js';
export {
  detectPackageManager,
  extractInstalledVersion,
  getDeclaredReactRange,
  getDependencies,
  getInstallCommand,
  getInstallInvocation,
  readInstalledPackage,
  readPackageJson,
  writePackageJson,
} from './utils/package-parser.js';
export {
  clearRegistryCache,
  fetchPackageMetadata,
  fetchReactVersions,
  fetchVersionMetadata,
  getLatestVersion,
  getMajorReactVersions,
  PackageNotFoundError,
  RegistryError,
  resolveReactVersion,
} from './utils/registry.js';
export { mapWithConcurrency } from './utils/concurrency.js';
export { mergeRequiredUpgrades } from './utils/companions.js';
export {
  buildAiReviewPrompt,
  getManualReviewItems,
  type ManualReviewItem,
} from './utils/review.js';
export {
  getNpmPackageUrl,
  getNpmVersionUrl,
  getPackageDocsUrl,
  normalizeRepositoryUrl,
} from './utils/package-urls.js';
export { detectFrameworks } from './utils/frameworks.js';
export { isTypeDefinitionPackage } from './utils/types-packages.js';
export { readLockfileVersions, type LockfileVersions } from './utils/lockfile.js';
export { scanTransitiveDependencies } from './utils/transitive.js';
export { findPeerConflicts } from './utils/peer-conflicts.js';
export { applyOverridesToDependencies, readPackageOverrides } from './utils/overrides.js';
export {
  analyzeWorkspaces,
  detectWorkspaces,
  findWorkspaceRoot,
  selectWorkspaces,
} from './utils/workspaces.js';
export {
  applyWorkspaceUpgrades,
  type WorkspaceApplyResult,
  type WorkspaceUpgradePlan,
} from './utils/workspace-upgrader.js';

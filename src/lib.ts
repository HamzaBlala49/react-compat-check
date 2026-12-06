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
  getPackageDocsUrl,
  normalizeRepositoryUrl,
} from './utils/package-urls.js';

import { getNpmPackageUrl, getPackageDocsUrl } from './package-urls.js';
import type { AnalysisResult, DependencyAnalysis } from '../types/index.js';

export interface ManualReviewItem {
  dependency: DependencyAnalysis;
  reasons: string[];
  docsUrl: string;
  npmUrl: string;
}

function getManualReviewReasons(dep: DependencyAnalysis, targetReactVersion: string): string[] {
  if (dep.status !== 'incompatible' || dep.kind === 'types') {
    return [];
  }

  const reasons: string[] = [];

  if (dep.latestVersion !== 'unknown' && dep.latestVersionStatus === 'unknown') {
    reasons.push(
      `Latest published version ${dep.latestVersion} does not declare a react/react-dom peer range in the registry metadata, so compatibility cannot be verified.`
    );
  }

  if (
    dep.latestVersion !== 'unknown' &&
    dep.latestVersionStatus === 'incompatible' &&
    dep.latestVersion !== dep.latestCompatibleVersion
  ) {
    reasons.push(
      `Latest published version ${dep.latestVersion} declares React support "${
        dep.latestSupportedReactRange ?? 'unknown'
      }", which excludes React ${targetReactVersion}.`
    );
  }

  if (!dep.nearestCompatibleVersion && !dep.latestCompatibleVersion) {
    reasons.push(
      `No published version newer than ${
        dep.installedVersion ?? dep.declaredRange
      } declares support for React ${targetReactVersion}.`
    );
  }

  return reasons;
}

/**
 * Find incompatible packages whose compatibility cannot be confirmed from the
 * published npm metadata and therefore need a manual review.
 */
export function getManualReviewItems(result: AnalysisResult): ManualReviewItem[] {
  return result.dependencies
    .map(dep => {
      const reasons = getManualReviewReasons(dep, result.targetReactVersion);

      return {
        dependency: dep,
        reasons,
        docsUrl: getPackageDocsUrl(dep),
        npmUrl: getNpmPackageUrl(dep.name),
      };
    })
    .filter(item => item.reasons.length > 0)
    .sort((a, b) => a.dependency.name.localeCompare(b.dependency.name));
}

/**
 * Build a copy-ready prompt that a developer can give to an AI assistant.
 */
export function buildAiReviewPrompt(items: ManualReviewItem[], result: AnalysisResult): string {
  const currentReact = result.currentReactVersion
    ? `${result.currentReactVersion}${
        result.currentReactRange ? ` (${result.currentReactRange})` : ''
      }`
    : (result.currentReactRange ?? 'not found');

  const lines: string[] = [
    `Review the following npm packages for compatibility with React ${result.targetReactVersion}.`,
    '',
    `Project React: ${currentReact} -> target React ${result.targetReactVersion}`,
    '',
    'The CLI could not confirm support from the published npm metadata. For each package:',
    `1. Check the package's official documentation, changelog, and release notes for React ${result.targetReactVersion} support.`,
    '2. Determine whether the latest published version is safe to use.',
    '3. Recommend the safest upgrade target (or say that no supported version exists).',
    '4. List any companion or peer dependency upgrades required by that target.',
    '5. Summarize breaking changes and migration steps.',
    '6. Cite the sources you used. Do not guess if support is not documented; say so explicitly.',
    '',
    'Packages:',
  ];

  items.forEach((item, index) => {
    const dep = item.dependency;
    lines.push('');
    lines.push(`${index + 1}. ${dep.name}`);
    lines.push(
      `   installed: ${dep.installedVersion ?? dep.declaredRange} (declared: ${dep.declaredRange})`
    );
    lines.push(`   installed React peer range: ${dep.supportedReactRange ?? 'not declared'}`);
    lines.push(`   latest published: ${dep.latestVersion}`);
    lines.push(`   latest React peer range: ${dep.latestSupportedReactRange ?? 'not declared'}`);
    lines.push(`   nearest compatible: ${dep.nearestCompatibleVersion ?? 'none found'}`);
    lines.push(`   latest compatible: ${dep.latestCompatibleVersion ?? 'none found'}`);
    lines.push(`   reason: ${item.reasons.join(' ')}`);
    lines.push(`   npm: ${item.npmUrl}`);
    lines.push(`   docs: ${item.docsUrl}`);

    if (dep.repositoryUrl && dep.repositoryUrl !== item.docsUrl) {
      lines.push(`   repository: ${dep.repositoryUrl}`);
    }
  });

  lines.push('');
  lines.push(
    'Return a short report with: package, recommended version, confidence, evidence links, companion upgrades, and migration notes.'
  );

  return lines.join('\n');
}

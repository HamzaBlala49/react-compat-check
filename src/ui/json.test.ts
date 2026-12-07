import { describe, expect, it } from 'vitest';
import { buildJsonReport } from './json.js';
import type { AnalysisResult, DependencyAnalysis } from '../types/index.js';

function makeDependency(
  overrides: Partial<DependencyAnalysis> & { name: string }
): DependencyAnalysis {
  return {
    declaredRange: '^1.0.0',
    installedVersion: '1.0.0',
    versionSource: 'node_modules',
    status: 'compatible',
    supportedReactRange: '>=16.8',
    nearestCompatibleVersion: null,
    latestCompatibleVersion: null,
    latestVersion: '1.0.0',
    latestVersionStatus: 'compatible',
    dependencyType: 'dependencies',
    requiredUpgradesForNearest: [],
    requiredUpgradesForLatest: [],
    requiredUpgradesForLatestCompatible: [],
    warnings: [],
    ...overrides,
  };
}

describe('buildJsonReport', () => {
  it('includes the schema version, summary, current React, and dependency details', () => {
    const result: AnalysisResult = {
      targetReactVersion: '19.2.0',
      currentReactVersion: '18.2.0',
      currentReactRange: '^18.2.0',
      nodeVersion: '22.12.0',
      lockfile: 'package-lock.json',
      frameworks: [
        {
          id: 'next',
          name: 'Next.js',
          guideUrl: 'https://nextjs.org/docs/app/guides/upgrading',
        },
      ],
      transitiveDependencies: [
        {
          name: 'nested-widget',
          installedVersion: '1.0.0',
          status: 'incompatible',
          supportedReactRange: '^16.8.0 || ^17.0.0',
          requiredBy: ['react-select'],
          chain: ['react-select', 'dialog'],
          warnings: [],
        },
      ],
      peerConflicts: [
        {
          peerName: 'react-intl',
          packages: [
            { packageName: 'react-select', requiredRange: '^7.0.0' },
            { packageName: 'react-final-form', requiredRange: '^8.0.0' },
          ],
          message: 'Incompatible peer ranges',
        },
      ],
      dependencies: [
        makeDependency({
          name: 'react-select',
          status: 'incompatible',
          nearestCompatibleVersion: '5.9.0',
          latestCompatibleVersion: '5.10.2',
          latestVersion: '5.11.0',
          latestSupportedReactRange: '^16.8.0 || ^17.0.0 || ^18.0.0',
          latestVersionStatus: 'incompatible',
          nearestCompatibleImpact: 'minor',
          latestCompatibleImpact: 'minor',
          latestVersionImpact: 'minor',
          nearestCompatibleDocsUrl: 'https://www.npmjs.com/package/react-select/v/5.9.0',
          latestCompatibleDocsUrl: 'https://www.npmjs.com/package/react-select/v/5.10.2',
          latestVersionDocsUrl: 'https://www.npmjs.com/package/react-select/v/5.11.0',
          newPeerDependenciesForNearest: [
            {
              name: 'react-dom',
              requiredVersion: '^19.0.0',
              requiredBy: ['react-select'],
            },
          ],
          homepageUrl: 'https://react-select.com',
          override: {
            packageName: 'react-select',
            version: '5.8.0',
            manager: 'npm',
            selector: 'react-select',
            source: 'package.json',
            scope: 'direct',
          },
          requiredUpgradesForNearest: [
            {
              name: 'emotion',
              currentVersion: '11.0.0',
              requiredVersion: '^11.1.0',
              requiredBy: ['react-select'],
            },
          ],
        }),
        makeDependency({ name: 'react-router-dom' }),
      ],
      overrides: [
        {
          packageName: 'react-select',
          version: '5.8.0',
          manager: 'npm',
          selector: 'react-select',
          source: 'package.json',
          scope: 'direct',
        },
      ],
      overrideWarnings: [
        {
          packageName: 'react-select',
          message: 'Override pins react-select to 5.8.0.',
        },
      ],
      hasIncompatible: true,
      hasUnknown: false,
      warnings: [],
    };

    const report = buildJsonReport(result);

    expect(report.schemaVersion).toBe(2);
    expect(report.targetReactVersion).toBe('19.2.0');
    expect(report.currentReact).toEqual({ version: '18.2.0', range: '^18.2.0' });
    expect(report.summary).toMatchObject({
      total: 2,
      compatible: 1,
      incompatible: 1,
      unknown: 0,
      withRequiredUpgrades: 1,
      manualReviewNeeded: 1,
      withNewPeerDependencies: 1,
      transitiveTotal: 1,
      transitiveIncompatible: 1,
      transitiveUnknown: 0,
      peerConflictCount: 1,
      overrideCount: 1,
      overrideWarningCount: 1,
    });
    expect(report.nodeVersion).toBe('22.12.0');
    expect(report.lockfile).toBe('package-lock.json');
    expect(report.transitiveDependencies).toHaveLength(1);
    expect(report.peerConflicts).toHaveLength(1);
    expect(report.overrides).toHaveLength(1);
    expect(report.overrideWarnings).toEqual([
      { packageName: 'react-select', message: 'Override pins react-select to 5.8.0.' },
    ]);
    expect(report.frameworks).toEqual([
      {
        id: 'next',
        name: 'Next.js',
        guideUrl: 'https://nextjs.org/docs/app/guides/upgrading',
      },
    ]);
    expect(report.aiReviewPrompt).toContain(
      'Review the following npm packages for compatibility with React 19.2.0'
    );
    expect(report.manualReview).toEqual([
      expect.objectContaining({
        name: 'react-select',
        docsUrl: 'https://react-select.com',
      }),
    ]);

    const dependencies = report.dependencies as Array<Record<string, unknown>>;
    expect(dependencies[0].name).toBe('react-select');
    expect(dependencies[0].latestCompatibleVersion).toBe('5.10.2');
    expect(dependencies[0].latestSupportedReactRange).toBe('^16.8.0 || ^17.0.0 || ^18.0.0');
    expect(dependencies[0].kind).toBe('library');
    expect(dependencies[0].override).toMatchObject({
      packageName: 'react-select',
      version: '5.8.0',
      manager: 'npm',
    });
    expect(dependencies[0].nearestCompatibleImpact).toBe('minor');
    expect(dependencies[0].nearestCompatibleDocsUrl).toBe(
      'https://www.npmjs.com/package/react-select/v/5.9.0'
    );
    expect(dependencies[0].newPeerDependenciesForNearest).toEqual([
      {
        name: 'react-dom',
        requiredVersion: '^19.0.0',
        requiredBy: ['react-select'],
      },
    ]);
    expect(dependencies[0].manualReview).toMatchObject({
      required: true,
    });
    expect(dependencies[0].requiredUpgradesForNearest).toEqual([
      {
        name: 'emotion',
        currentVersion: '11.0.0',
        requiredVersion: '^11.1.0',
        requiredBy: ['react-select'],
      },
    ]);
  });

  it('counts warnings as unknown and keeps them in the output', () => {
    const report = buildJsonReport({
      targetReactVersion: '19.2.0',
      currentReactVersion: null,
      currentReactRange: null,
      dependencies: [],
      hasIncompatible: false,
      hasUnknown: true,
      warnings: [{ packageName: 'broken-package', message: 'HTTP 503' }],
    });

    expect((report.summary as Record<string, number>).unknown).toBe(1);
    expect(report.warnings).toEqual([{ packageName: 'broken-package', message: 'HTTP 503' }]);
  });
});

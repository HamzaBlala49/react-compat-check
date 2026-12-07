import { describe, expect, it } from 'vitest';
import { buildWorkspacesJsonReport } from './workspace-json.js';
import type {
  AnalysisResult,
  DependencyAnalysis,
  WorkspacesAnalysisResult,
} from '../types/index.js';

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
    latestCompatibleVersion: '1.0.0',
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

function makeResult(dependencies: DependencyAnalysis[]): AnalysisResult {
  return {
    targetReactVersion: '19.2.0',
    currentReactVersion: '18.2.0',
    currentReactRange: '^18.2.0',
    dependencies,
    hasIncompatible: dependencies.some(dependency => dependency.status === 'incompatible'),
    hasUnknown: false,
    warnings: [],
  };
}

describe('buildWorkspacesJsonReport', () => {
  it('aggregates workspace summaries and graph conflicts', () => {
    const aggregate: WorkspacesAnalysisResult = {
      rootPath: '/repo',
      targetReactVersion: '19.2.0',
      workspaces: [
        {
          workspace: {
            name: 'web',
            relativePath: 'apps/web',
            absolutePath: '/repo/apps/web',
          },
          result: {
            ...makeResult([
              makeDependency({
                name: 'react-select',
                status: 'incompatible',
                installedVersion: '5.8.0',
              }),
            ]),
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
          },
        },
        {
          workspace: {
            name: 'ui',
            relativePath: 'packages/ui',
            absolutePath: '/repo/packages/ui',
          },
          result: {
            ...makeResult([makeDependency({ name: 'react-router-dom' })]),
            transitiveDependencies: [
              {
                name: 'nested-widget',
                installedVersion: '1.0.0',
                status: 'incompatible',
                supportedReactRange: '^18.0.0',
                requiredBy: ['react-router-dom'],
                chain: ['react-router-dom'],
                warnings: [],
              },
            ],
            peerConflicts: [
              {
                peerName: 'react-intl',
                packages: [
                  { packageName: 'a', requiredRange: '^7.0.0' },
                  { packageName: 'b', requiredRange: '^8.0.0' },
                ],
                message: 'conflict',
              },
            ],
          },
        },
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
      warnings: ['ui: nested-widget: conflict'],
    };

    const report = buildWorkspacesJsonReport(aggregate);

    expect(report).toMatchObject({
      schemaVersion: 2,
      rootPath: '/repo',
      targetReactVersion: '19.2.0',
      hasIncompatible: true,
      hasUnknown: false,
      summary: {
        workspaces: 2,
        compatible: 1,
        incompatible: 1,
        unknown: 0,
        graphConflicts: 2,
        overrideCount: 1,
        overrideWarningCount: 1,
      },
    });

    const workspaces = report.workspaces as Array<Record<string, unknown>>;
    expect(workspaces.map(workspace => workspace.name)).toEqual(['web', 'ui']);
    expect(workspaces.map(workspace => workspace.path)).toEqual(['apps/web', 'packages/ui']);
    expect(workspaces[0].summary).toMatchObject({
      overrideCount: 1,
      overrideWarningCount: 1,
    });
    expect(workspaces[1].summary).toMatchObject({ graphConflicts: 2 });
    expect(report.overrides).toHaveLength(1);
    expect(report.overrideWarnings).toHaveLength(1);
    expect(report.warnings).toEqual(['ui: nested-widget: conflict']);
  });
});

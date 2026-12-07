import chalk from 'chalk';
import { beforeEach, describe, expect, it } from 'vitest';
import { renderWorkspaceReport } from './workspace-report.js';
import { symbols } from './theme.js';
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
      result: makeResult([
        makeDependency({
          name: 'react-select',
          status: 'incompatible',
          installedVersion: '5.8.0',
          nearestCompatibleVersion: '5.9.0',
          latestCompatibleVersion: '5.10.2',
        }),
      ]),
    },
    {
      workspace: {
        name: 'ui',
        relativePath: 'packages/ui',
        absolutePath: '/repo/packages/ui',
      },
      result: {
        ...makeResult([makeDependency({ name: 'react-router-dom' })]),
        warnings: [{ packageName: 'legacy-widget', message: 'registry unavailable' }],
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
  hasIncompatible: true,
  hasUnknown: false,
  warnings: [],
};

beforeEach(() => {
  chalk.level = 0;
});

describe('renderWorkspaceReport', () => {
  it('renders an aggregate table and attention details', () => {
    const output = renderWorkspaceReport(aggregate, { width: 140 });

    expect(output).toContain('Workspace Compatibility Report');
    expect(output).toContain('/repo');
    expect(output).toContain('web');
    expect(output).toContain('apps/web');
    expect(output).toContain('graph conflict');
    expect(output).toContain('Attention needed');
    expect(output).toContain('react-select');
    expect(output).toContain('nested-widget');
    expect(output).toContain('react-intl');
    expect(output).toContain('legacy-widget');
    expect(output).toContain('unknown');
  });

  it('renders root overrides and their warnings', () => {
    const output = renderWorkspaceReport(
      {
        ...aggregate,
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
      { width: 140 }
    );

    expect(output).toContain('Package manager overrides');
    expect(output).toContain(`react-select ${symbols.arrow} 5.8.0`);
    expect(output).toContain('Override pins react-select to 5.8.0.');
  });

  it('renders compact workspace lines', () => {
    const output = renderWorkspaceReport(aggregate, { compact: true });

    expect(output).not.toContain('WORKSPACE');
    expect(output).toContain('web apps/web');
    expect(output).toContain('ui packages/ui');
  });
});

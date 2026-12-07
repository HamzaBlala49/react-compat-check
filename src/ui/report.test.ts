import chalk from 'chalk';
import { beforeEach, describe, expect, it } from 'vitest';
import { renderReport } from './report.js';
import { symbols } from './theme.js';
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

const result: AnalysisResult = {
  targetReactVersion: '19.2.0',
  currentReactVersion: '18.2.0',
  currentReactRange: '^18.2.0',
  nodeVersion: '22.12.0',
  frameworks: [
    {
      id: 'next',
      name: 'Next.js',
      guideUrl: 'https://nextjs.org/docs/app/guides/upgrading',
    },
  ],
  dependencies: [
    makeDependency({
      name: 'react-select',
      installedVersion: '5.8.0',
      status: 'incompatible',
      supportedReactRange: '^16.8.0 || ^17.0.0 || ^18.0.0',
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
      homepageUrl: 'https://react-select.com',
    }),
    makeDependency({
      name: 'react-final-form',
      installedVersion: '6.5.9',
      status: 'incompatible',
      supportedReactRange: '^16.8.0 || ^17.0.0 || ^18.0.0',
      nearestCompatibleVersion: '7.0.0',
      latestCompatibleVersion: '7.0.1',
      latestVersion: '7.0.1',
      latestVersionStatus: 'compatible',
      requiredUpgradesForNearest: [
        {
          name: 'final-form',
          currentVersion: '4.20.10',
          requiredVersion: '^4.21.0',
          requiredBy: ['react-final-form'],
        },
      ],
      newPeerDependenciesForNearest: [
        {
          name: 'react-dom',
          requiredVersion: '^19.0.0',
          requiredBy: ['react-final-form'],
        },
      ],
    }),
    makeDependency({
      name: 'react-router-dom',
      installedVersion: '6.20.0',
      latestCompatibleVersion: '6.20.0',
      latestVersion: '6.20.0',
    }),
  ],
  hasIncompatible: true,
  hasUnknown: true,
  warnings: [{ packageName: 'broken-package', message: 'HTTP 503' }],
};

beforeEach(() => {
  chalk.level = 0;
});

describe('renderReport', () => {
  it('renders the wide table with React support and fix columns', () => {
    const output = renderReport(result, { width: 140 });

    expect(output).toContain('React Compatibility Report');
    expect(output).toContain('Current React 18.2.0 (^18.2.0)');
    expect(output).toContain('Node 22.12.0');
    expect(output).toContain('Framework detected: Next.js');
    expect(output).toContain('https://nextjs.org/docs/app/guides/upgrading');
    expect(output).toContain('New peer dependencies (nearest)');
    expect(output).toContain('react-dom ^19.0.0');
    expect(output).toContain('Upgrade links');
    expect(output).toContain('react-select');
    expect(output).toContain('nearest 5.9.0 (minor)');
    expect(output).toContain('https://www.npmjs.com/package/react-select/v/5.9.0');
    expect(output).toContain('REACT SUPPORT');
    expect(output).toContain('FIX (NEAREST / LATEST)');
    expect(output).toContain('react-select');
    expect(output).toContain('5.9.0 / 5.10.2');
    expect(output).toContain('Companion upgrades (nearest)');
    expect(output).toContain('final-form');
    expect(output).toContain('does not declare React 19.2.0 support');
    expect(output).toContain('Manual review needed');
    expect(output).toContain('AI review prompt (copy/paste)');
    expect(output).toContain(
      'Review the following npm packages for compatibility with React 19.2.0'
    );
    expect(output).toContain('https://react-select.com');
    expect(output).toContain('broken-package');
  });

  it('can hide the AI review prompt', () => {
    const output = renderReport(result, { width: 100, aiPrompt: false });

    expect(output).toContain('Manual review needed');
    expect(output).not.toContain('AI review prompt (copy/paste)');
  });

  it('renders lockfile, transitive conflicts, and peer conflicts', () => {
    const output = renderReport(
      {
        ...result,
        lockfile: 'package-lock.json',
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
      },
      { width: 140 }
    );

    expect(output).toContain('lockfile package-lock.json');
    expect(output).toContain('Transitive React conflicts');
    expect(output).toContain('nested-widget');
    expect(output).toContain(`react-select ${symbols.arrow} dialog`);
    expect(output).toContain('Peer dependency conflicts');
    expect(output).toContain('react-intl');
  });

  it('renders package manager overrides and blocking warnings', () => {
    const output = renderReport(
      {
        ...result,
        overrides: [
          {
            packageName: 'react-select',
            version: '5.8.0',
            manager: 'npm',
            selector: 'react-select',
            source: 'package.json',
            scope: 'direct',
          },
          {
            packageName: 'react',
            version: '18.2.0',
            manager: 'npm',
            selector: 'chart-lib > react',
            source: 'package.json',
            parent: 'chart-lib',
            scope: 'transitive',
          },
        ],
        overrideWarnings: [
          {
            packageName: 'react-select',
            message:
              'Override "react-select" pins react-select to 5.8.0; suggested 5.9.0 / 5.10.2 are outside that range, so --fix may not change the installed version.',
          },
        ],
      },
      { width: 140 }
    );

    expect(output).toContain('2 package manager overrides detected');
    expect(output).toContain('Package manager overrides');
    expect(output).toContain('react-select');
    expect(output).toContain('5.8.0');
    expect(output).toContain('selector: chart-lib > react');
    expect(output).toContain('may not');
    expect(output).toContain('change the installed version');
  });

  it('renders a medium table without the React support column', () => {
    const output = renderReport(result, { width: 100 });

    expect(output).not.toContain('REACT SUPPORT');
    expect(output).toContain('FIX (NEAREST / LATEST)');
    expect(output).toContain('react-select');
  });

  it('renders a stacked layout on narrow terminals', () => {
    const output = renderReport(result, { width: 70 });

    expect(output).not.toContain('FIX (NEAREST / LATEST)');
    expect(output).toContain('React support:');
    expect(output).toContain('Fix:');
    expect(output).toContain('Latest:');
    expect(output).toContain('Companions:');
    expect(output).toContain('does not declare React 19.2.0 support');
  });

  it('renders one line per package in compact mode', () => {
    const output = renderReport(result, { width: 140, compact: true });

    expect(output).not.toContain('FIX (NEAREST / LATEST)');
    expect(output).toContain('react-select 5.8.0');
    expect(output).toContain('react-router-dom 6.20.0');
  });

  it('shows a helpful empty state', () => {
    const output = renderReport(
      {
        targetReactVersion: '19.2.0',
        currentReactVersion: null,
        currentReactRange: null,
        dependencies: [],
        hasIncompatible: false,
        hasUnknown: false,
        warnings: [],
      },
      { width: 100 }
    );

    expect(output).toContain('No React-related dependencies found.');
    expect(output).toContain('--include-dev');
  });

  it('does not add next-step hints when the interactive flow will run', () => {
    const output = renderReport(result, { width: 100, interactive: true });

    expect(output).not.toContain('Next: use --fix');
  });

  it('can show next-step hints explicitly', () => {
    const output = renderReport(result, { width: 100, showNextSteps: true });

    expect(output).toContain('Next: use --fix');
  });
});

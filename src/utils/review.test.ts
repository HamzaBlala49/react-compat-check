import { describe, expect, it } from 'vitest';
import { buildAiReviewPrompt, getManualReviewItems } from './review.js';
import type { AnalysisResult, DependencyAnalysis } from '../types/index.js';

function makeDependency(
  overrides: Partial<DependencyAnalysis> & { name: string }
): DependencyAnalysis {
  return {
    declaredRange: '^1.0.0',
    installedVersion: '1.0.0',
    versionSource: 'node_modules',
    status: 'incompatible',
    supportedReactRange: '^16.8.0 || ^17.0.0 || ^18.0.0',
    nearestCompatibleVersion: null,
    latestCompatibleVersion: null,
    latestVersion: '2.0.0',
    latestSupportedReactRange: null,
    latestVersionStatus: 'unknown',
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
    hasIncompatible: dependencies.some(dep => dep.status === 'incompatible'),
    hasUnknown: false,
    warnings: [],
  };
}

describe('getManualReviewItems', () => {
  it('flags packages whose latest version does not declare a React peer range', () => {
    const result = makeResult([
      makeDependency({
        name: 'react-select',
        latestVersion: '5.11.0',
        latestVersionStatus: 'unknown',
        latestSupportedReactRange: null,
        homepageUrl: 'https://react-select.com',
      }),
    ]);

    const items = getManualReviewItems(result);

    expect(items).toHaveLength(1);
    expect(items[0].reasons[0]).toContain('does not declare a react/react-dom peer range');
    expect(items[0].docsUrl).toBe('https://react-select.com');
    expect(items[0].npmUrl).toBe('https://www.npmjs.com/package/react-select');
  });

  it('flags packages with no compatible published version', () => {
    const result = makeResult([
      makeDependency({
        name: 'legacy-package',
        latestVersionStatus: 'incompatible',
        latestSupportedReactRange: '^16.8.0 || ^17.0.0 || ^18.0.0',
      }),
    ]);

    const items = getManualReviewItems(result);

    expect(items).toHaveLength(1);
    expect(items[0].reasons.join(' ')).toContain('No published version newer than 1.0.0');
  });

  it('does not flag compatible packages', () => {
    const result = makeResult([
      makeDependency({
        name: 'react-router-dom',
        status: 'compatible',
        latestVersionStatus: 'compatible',
        latestCompatibleVersion: '2.0.0',
      }),
    ]);

    expect(getManualReviewItems(result)).toEqual([]);
  });

  it('does not send type definition packages to manual review', () => {
    const result = makeResult([
      makeDependency({
        name: '@types/react',
        kind: 'types',
        status: 'incompatible',
        latestVersionStatus: 'incompatible',
        latestCompatibleVersion: '19.0.0',
        latestVersion: '20.0.0',
      }),
    ]);

    expect(getManualReviewItems(result)).toEqual([]);
  });
});

describe('buildAiReviewPrompt', () => {
  it('builds a copy-ready prompt with context and links', () => {
    const result = makeResult([
      makeDependency({
        name: 'react-select',
        latestVersion: '5.11.0',
        latestVersionStatus: 'unknown',
        homepageUrl: 'https://react-select.com',
        repositoryUrl: 'https://github.com/JedWatson/react-select',
      }),
    ]);
    const items = getManualReviewItems(result);
    const prompt = buildAiReviewPrompt(items, result);

    expect(prompt).toContain(
      'Review the following npm packages for compatibility with React 19.2.0'
    );
    expect(prompt).toContain('Project React: 18.2.0 (^18.2.0) -> target React 19.2.0');
    expect(prompt).toContain('1. react-select');
    expect(prompt).toContain('installed React peer range: ^16.8.0 || ^17.0.0 || ^18.0.0');
    expect(prompt).toContain('latest React peer range: not declared');
    expect(prompt).toContain('https://www.npmjs.com/package/react-select');
    expect(prompt).toContain('https://react-select.com');
    expect(prompt).toContain('repository: https://github.com/JedWatson/react-select');
    expect(prompt).toContain('Do not guess');
  });
});

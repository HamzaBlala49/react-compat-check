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
      dependencies: [
        makeDependency({
          name: 'react-select',
          status: 'incompatible',
          nearestCompatibleVersion: '5.9.0',
          latestCompatibleVersion: '5.10.2',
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
    });

    const dependencies = report.dependencies as Array<Record<string, unknown>>;
    expect(dependencies[0].name).toBe('react-select');
    expect(dependencies[0].latestCompatibleVersion).toBe('5.10.2');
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

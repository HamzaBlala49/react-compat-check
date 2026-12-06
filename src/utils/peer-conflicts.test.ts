import { describe, expect, it } from 'vitest';
import { findPeerConflicts } from './peer-conflicts.js';
import type { DependencyAnalysis } from '../types/index.js';

function makeDependency(name: string, peerRanges: Record<string, string>): DependencyAnalysis {
  return {
    name,
    declaredRange: '^1.0.0',
    installedVersion: '1.0.0',
    versionSource: 'node_modules',
    status: 'incompatible',
    supportedReactRange: '^16.8.0 || ^17.0.0 || ^18.0.0',
    nearestCompatibleVersion: '2.0.0',
    latestCompatibleVersion: '2.0.0',
    latestVersion: '2.0.0',
    latestVersionStatus: 'compatible',
    dependencyType: 'dependencies',
    requiredUpgradesForNearest: [],
    requiredUpgradesForLatest: [],
    requiredUpgradesForLatestCompatible: [],
    peerRangesForNearest: peerRanges,
    warnings: [],
  };
}

describe('findPeerConflicts', () => {
  it('finds incompatible peer ranges across upgrade targets', () => {
    const conflicts = findPeerConflicts([
      makeDependency('widget-a', { 'react-intl': '^7.0.0' }),
      makeDependency('widget-b', { 'react-intl': '^8.0.0' }),
    ]);

    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]).toMatchObject({
      peerName: 'react-intl',
      packages: [
        { packageName: 'widget-a', requiredRange: '^7.0.0' },
        { packageName: 'widget-b', requiredRange: '^8.0.0' },
      ],
    });
  });

  it('does not flag intersecting ranges', () => {
    const conflicts = findPeerConflicts([
      makeDependency('widget-a', { 'react-intl': '^7.0.0' }),
      makeDependency('widget-b', { 'react-intl': '^7.2.0' }),
    ]);

    expect(conflicts).toEqual([]);
  });

  it('ignores React and react-dom peers', () => {
    const conflicts = findPeerConflicts([
      makeDependency('widget-a', { react: '^18.0.0' }),
      makeDependency('widget-b', { react: '^19.0.0' }),
    ]);

    expect(conflicts).toEqual([]);
  });
});

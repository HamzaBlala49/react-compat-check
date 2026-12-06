import * as semver from 'semver';
import type { DependencyAnalysis, PeerConflict } from '../types/index.js';

const REACT_PEERS = new Set(['react', 'react-dom']);

/**
 * Find incompatible peer requirements between the selected upgrade targets
 * of direct dependencies. Uses metadata already collected by the analyzer.
 */
export function findPeerConflicts(dependencies: DependencyAnalysis[]): PeerConflict[] {
  const byPeer = new Map<string, Map<string, string>>();

  for (const dependency of dependencies) {
    for (const [peerName, range] of Object.entries(dependency.peerRangesForNearest ?? {})) {
      if (REACT_PEERS.has(peerName) || !semver.validRange(range)) {
        continue;
      }

      const packages = byPeer.get(peerName) ?? new Map<string, string>();
      packages.set(dependency.name, range);
      byPeer.set(peerName, packages);
    }
  }

  const conflicts: PeerConflict[] = [];

  for (const [peerName, packages] of byPeer) {
    if (packages.size < 2) {
      continue;
    }

    const entries = Array.from(packages.entries()).map(([packageName, requiredRange]) => ({
      packageName,
      requiredRange,
    }));

    let hasConflict = false;

    for (let i = 0; i < entries.length && !hasConflict; i += 1) {
      for (let j = i + 1; j < entries.length; j += 1) {
        if (!semver.intersects(entries[i].requiredRange, entries[j].requiredRange)) {
          hasConflict = true;
          break;
        }
      }
    }

    if (hasConflict) {
      conflicts.push({
        peerName,
        packages: entries,
        message: `Incompatible peer ranges for ${peerName}: ${entries
          .map(entry => `${entry.packageName} requires ${entry.requiredRange}`)
          .join(', ')}`,
      });
    }
  }

  return conflicts.sort((a, b) => a.peerName.localeCompare(b.peerName));
}

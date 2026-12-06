import * as semver from 'semver';
import type { RequiredUpgrade } from '../types/index.js';

function safeMinVersion(range: string): string | null {
  try {
    return semver.minVersion(range)?.version ?? null;
  } catch {
    return null;
  }
}

/**
 * Merge companion upgrades by package name.
 * The highest minimum version wins, and all parent packages are preserved.
 */
export function mergeRequiredUpgrades(upgrades: RequiredUpgrade[]): RequiredUpgrade[] {
  const merged = new Map<string, RequiredUpgrade>();

  for (const upgrade of upgrades) {
    const existing = merged.get(upgrade.name);

    if (!existing) {
      merged.set(upgrade.name, {
        ...upgrade,
        requiredBy: [...(upgrade.requiredBy ?? [])],
      });
      continue;
    }

    const existingMinimum = safeMinVersion(existing.requiredVersion);
    const nextMinimum = safeMinVersion(upgrade.requiredVersion);

    if (nextMinimum && (!existingMinimum || semver.gt(nextMinimum, existingMinimum))) {
      existing.requiredVersion = upgrade.requiredVersion;
    }

    existing.requiredBy = Array.from(
      new Set([...(existing.requiredBy ?? []), ...(upgrade.requiredBy ?? [])])
    );
  }

  return Array.from(merged.values()).sort((a, b) => a.name.localeCompare(b.name));
}

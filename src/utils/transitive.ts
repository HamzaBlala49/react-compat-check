import { dirname } from 'node:path';
import { resolveInstalledPackagePath, readPackageJsonAtPath } from './package-parser.js';
import { checkReactCompatibility } from './compatibility.js';
import type { PackageJson, TransitiveDependency } from '../types/index.js';

interface TraverseItem {
  name: string;
  path: string;
  parentName: string;
  chain: string[];
  depth: number;
}

interface DeepScanOptions {
  projectPath: string;
  targetReactVersion: string;
  directDependencies: Array<{ name: string }>;
  includePrerelease?: boolean;
  maxDepth?: number;
  maxPackages?: number;
}

function getReactPeer(packageJson: PackageJson): string | undefined {
  return packageJson.peerDependencies?.react ?? packageJson.peerDependencies?.['react-dom'];
}

function getTraversableDependencies(packageJson: PackageJson): string[] {
  return [
    ...Object.keys(packageJson.dependencies ?? {}),
    ...Object.keys(packageJson.optionalDependencies ?? {}),
  ];
}

/**
 * Walk installed node_modules and collect React-related transitive packages.
 * This is opt-in (`--deep`) and performs no registry requests.
 */
export async function scanTransitiveDependencies(
  options: DeepScanOptions
): Promise<TransitiveDependency[]> {
  const {
    projectPath,
    targetReactVersion,
    directDependencies,
    includePrerelease = false,
    maxDepth = 4,
    maxPackages = 400,
  } = options;

  const directNames = new Set(directDependencies.map(dependency => dependency.name));
  const queue: TraverseItem[] = [];
  const seenPaths = new Set<string>();
  const results = new Map<string, TransitiveDependency>();
  let processed = 0;

  for (const dependency of directDependencies) {
    const packageJsonPath = resolveInstalledPackagePath(dependency.name, projectPath);

    if (!packageJsonPath) {
      continue;
    }

    const packageJson = await readPackageJsonAtPath(packageJsonPath);
    if (!packageJson) {
      continue;
    }

    for (const childName of getTraversableDependencies(packageJson)) {
      const childPath = resolveInstalledPackagePath(
        childName,
        projectPath,
        dirname(packageJsonPath)
      );

      if (childPath) {
        queue.push({
          name: childName,
          path: childPath,
          parentName: dependency.name,
          chain: [dependency.name],
          depth: 1,
        });
      }
    }
  }

  while (queue.length > 0 && processed < maxPackages) {
    const item = queue.shift();
    if (!item || item.depth > maxDepth || seenPaths.has(item.path)) {
      continue;
    }

    seenPaths.add(item.path);
    processed += 1;

    const packageJson = await readPackageJsonAtPath(item.path);
    if (!packageJson) {
      continue;
    }

    const version = packageJson.version ?? 'unknown';
    const peerRange = getReactPeer(packageJson);
    const key = `${item.name}@${version}`;

    if (peerRange && !directNames.has(item.name)) {
      const existing = results.get(key);

      if (existing) {
        existing.requiredBy = Array.from(new Set([...existing.requiredBy, item.parentName]));
      } else {
        results.set(key, {
          name: item.name,
          installedVersion: version,
          status: checkReactCompatibility(targetReactVersion, peerRange, includePrerelease),
          supportedReactRange: peerRange,
          requiredBy: [item.parentName],
          chain: item.chain,
          warnings: [],
        });
      }
    }

    if (item.depth >= maxDepth) {
      continue;
    }

    for (const childName of getTraversableDependencies(packageJson)) {
      const childPath = resolveInstalledPackagePath(childName, projectPath, dirname(item.path));

      if (childPath && !seenPaths.has(childPath)) {
        queue.push({
          name: childName,
          path: childPath,
          parentName: item.name,
          chain: [...item.chain, item.name],
          depth: item.depth + 1,
        });
      }
    }
  }

  return Array.from(results.values()).sort((a, b) => a.name.localeCompare(b.name));
}

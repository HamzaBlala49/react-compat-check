import { access, readFile, writeFile } from 'node:fs/promises';
import { constants } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import * as semver from 'semver';
import type { PackageJson, DependencyType, PackageManager } from '../types/index.js';

/**
 * Read and parse the project's package.json
 */
export async function readPackageJson(projectPath: string = process.cwd()): Promise<PackageJson> {
  const packageJsonPath = join(projectPath, 'package.json');

  try {
    const content = await readFile(packageJsonPath, 'utf-8');
    return JSON.parse(content.replace(/^\uFEFF/, '')) as PackageJson;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new Error('No package.json found in the current directory');
    }
    if (error instanceof SyntaxError) {
      throw new Error(`Invalid package.json: ${error.message}`);
    }
    throw new Error(`Failed to read package.json: ${(error as Error).message}`);
  }
}

function getNodeModulesPaths(projectPath: string): string[] {
  const paths: string[] = [];
  let current = resolve(projectPath);

  while (true) {
    paths.push(join(current, 'node_modules'));
    const parent = dirname(current);
    if (parent === current) {
      break;
    }
    current = parent;
  }

  return paths;
}

/**
 * Read the package.json of an installed dependency.
 * Searches the project's node_modules first, then ancestor directories to
 * support monorepo hoisting.
 */
export async function readInstalledPackage(
  packageName: string,
  projectPath: string = process.cwd()
): Promise<PackageJson | null> {
  for (const nodeModulesPath of getNodeModulesPaths(projectPath)) {
    const packageJsonPath = resolve(nodeModulesPath, ...packageName.split('/'), 'package.json');
    const relativePath = relative(nodeModulesPath, packageJsonPath);

    if (relativePath.startsWith('..') || isAbsolute(relativePath)) {
      continue;
    }

    try {
      const content = await readFile(packageJsonPath, 'utf-8');
      return JSON.parse(content.replace(/^\uFEFF/, '')) as PackageJson;
    } catch {
      // Try the next node_modules directory (monorepo hoisting).
    }
  }

  return null;
}

/**
 * Read a package.json by absolute path.
 */
export async function readPackageJsonAtPath(packageJsonPath: string): Promise<PackageJson | null> {
  try {
    const content = await readFile(packageJsonPath, 'utf-8');
    return JSON.parse(content.replace(/^\uFEFF/, '')) as PackageJson;
  } catch {
    return null;
  }
}

function isSafePackageName(packageName: string): boolean {
  return /^(@[a-z0-9._-]+\/)?[a-z0-9._-]+$/i.test(packageName);
}

/**
 * Resolve an installed dependency's package.json path. Uses Node's resolver
 * first (which handles pnpm symlinks) and falls back to ancestor node_modules.
 */
export function resolveInstalledPackagePath(
  packageName: string,
  projectPath: string = process.cwd(),
  fromDirectory: string = projectPath
): string | null {
  if (!isSafePackageName(packageName)) {
    return null;
  }

  const bases = [fromDirectory, projectPath];

  for (const base of bases) {
    try {
      const requireFromBase = createRequire(join(base, 'package.json'));
      return requireFromBase.resolve(`${packageName}/package.json`);
    } catch {
      // Fall through to a direct node_modules lookup.
    }
  }

  for (const nodeModulesPath of getNodeModulesPaths(projectPath)) {
    const packageJsonPath = resolve(nodeModulesPath, ...packageName.split('/'), 'package.json');
    const relativePath = relative(nodeModulesPath, packageJsonPath);

    if (!relativePath.startsWith('..') && !isAbsolute(relativePath)) {
      return packageJsonPath;
    }
  }

  return null;
}

/**
 * Write updated package.json to disk while preserving indentation, line endings,
 * trailing newline, and BOM when possible.
 */
export async function writePackageJson(
  packageJson: PackageJson,
  projectPath: string = process.cwd()
): Promise<void> {
  const packageJsonPath = join(projectPath, 'package.json');
  let existing = '';

  try {
    existing = await readFile(packageJsonPath, 'utf-8');
  } catch {
    // A new file will be created with defaults.
  }

  const indentMatch = existing.match(/^([ \t]+)"/m);
  const indent = indentMatch ? indentMatch[1] : '  ';
  const eol = existing.includes('\r\n') ? '\r\n' : '\n';
  const bom = existing.charCodeAt(0) === 0xfeff ? '\uFEFF' : '';
  const trailingNewline = existing === '' || existing.endsWith('\n') ? eol : '';
  const content =
    bom + JSON.stringify(packageJson, null, indent).replace(/\n/g, eol) + trailingNewline;

  await writeFile(packageJsonPath, content, 'utf-8');
}

/**
 * Get dependencies from package.json based on options.
 * A package that appears in multiple sections is included only once.
 */
export function getDependencies(
  packageJson: PackageJson,
  options: {
    includeDev: boolean;
    includeOptional: boolean;
  }
): Array<{ name: string; version: string; type: DependencyType }> {
  const dependencies: Array<{ name: string; version: string; type: DependencyType }> = [];
  const seen = new Set<string>();

  const addDependencies = (
    entries: Record<string, string> | undefined,
    type: DependencyType
  ): void => {
    if (!entries) {
      return;
    }

    for (const [name, version] of Object.entries(entries)) {
      if (seen.has(name)) {
        continue;
      }
      seen.add(name);
      dependencies.push({ name, version, type });
    }
  };

  addDependencies(packageJson.dependencies, 'dependencies');

  if (options.includeDev) {
    addDependencies(packageJson.devDependencies, 'devDependencies');
  }

  if (options.includeOptional) {
    addDependencies(packageJson.optionalDependencies, 'optionalDependencies');
  }

  return dependencies;
}

/**
 * Get the React range declared by the project, if any.
 */
export function getDeclaredReactRange(packageJson: PackageJson): string | null {
  return (
    packageJson.dependencies?.react ??
    packageJson.devDependencies?.react ??
    packageJson.peerDependencies?.react ??
    packageJson.optionalDependencies?.react ??
    null
  );
}

/**
 * Detect the package manager being used in the project.
 */
export async function detectPackageManager(
  projectPath: string = process.cwd()
): Promise<PackageManager> {
  try {
    const packageJson = await readPackageJson(projectPath);
    const declared = packageJson.packageManager?.split('@')[0];
    if (declared === 'npm' || declared === 'yarn' || declared === 'pnpm' || declared === 'bun') {
      return declared;
    }
  } catch {
    // package.json may not exist; fall back to lockfiles.
  }

  const lockFiles: Array<{ file: string; manager: PackageManager }> = [
    { file: 'pnpm-lock.yaml', manager: 'pnpm' },
    { file: 'yarn.lock', manager: 'yarn' },
    { file: 'bun.lockb', manager: 'bun' },
    { file: 'bun.lock', manager: 'bun' },
    { file: 'package-lock.json', manager: 'npm' },
    { file: 'npm-shrinkwrap.json', manager: 'npm' },
  ];

  for (const { file, manager } of lockFiles) {
    try {
      await access(join(projectPath, file), constants.F_OK);
      return manager;
    } catch {
      // File doesn't exist, continue checking.
    }
  }

  return 'npm';
}

/**
 * Get the install command for a package manager.
 */
export function getInstallCommand(packageManager: PackageManager): string {
  switch (packageManager) {
    case 'yarn':
      return 'yarn install';
    case 'pnpm':
      return 'pnpm install';
    case 'bun':
      return 'bun install';
    case 'npm':
    default:
      return 'npm install';
  }
}

/**
 * Get an executable and argument list for the install command.
 * Using an argument list avoids shell escaping issues.
 */
export function getInstallInvocation(packageManager: PackageManager): {
  command: string;
  args: string[];
} {
  switch (packageManager) {
    case 'yarn':
      return { command: 'yarn', args: ['install'] };
    case 'pnpm':
      return { command: 'pnpm', args: ['install'] };
    case 'bun':
      return { command: 'bun', args: ['install'] };
    case 'npm':
    default:
      return { command: 'npm', args: ['install'] };
  }
}

/**
 * Extract the lowest version from a version range.
 * Kept for backwards compatibility with earlier versions of the API.
 */
export function extractInstalledVersion(versionRange: string): string {
  try {
    const minimum = semver.minVersion(versionRange);
    if (minimum) {
      return minimum.version;
    }
  } catch {
    // workspace:, file:, git URLs, and other non-semver ranges are valid in package.json.
  }

  const cleaned = versionRange.replace(/^[\^~>=<]+/, '');
  const match = cleaned.match(/\d+\.\d+\.\d+/);
  return match ? match[0] : versionRange;
}

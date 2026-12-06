import { spawn } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import chalk from 'chalk';
import {
  readPackageJson,
  writePackageJson,
  detectPackageManager,
  getInstallCommand,
  getInstallInvocation,
} from './package-parser.js';
import { mergeRequiredUpgrades } from './companions.js';
import type {
  UpgradeSelection,
  DependencyAnalysis,
  FixMode,
  RequiredUpgrade,
  NewPeerDependency,
  DependencyType,
  PackageJson,
} from '../types/index.js';

/**
 * Apply automatic fix mode to all incompatible dependencies.
 * Packages without a compatible target are skipped instead of falling back
 * to an unverified latest release.
 */
export function applyFixMode(
  incompatibleDeps: DependencyAnalysis[],
  fixMode: FixMode
): UpgradeSelection[] {
  return incompatibleDeps.map(dep => {
    if (fixMode === 'none') {
      return {
        packageName: dep.name,
        action: 'skip',
        targetVersion: null,
      };
    }

    const targetVersion =
      fixMode === 'nearest' ? dep.nearestCompatibleVersion : dep.latestCompatibleVersion;

    if (!targetVersion) {
      return {
        packageName: dep.name,
        action: 'skip' as const,
        targetVersion: null,
      };
    }

    return {
      packageName: dep.name,
      action: fixMode === 'nearest' ? ('nearest-compatible' as const) : ('latest' as const),
      targetVersion,
    };
  });
}

/**
 * Collect all companion upgrades from selected packages.
 * Uses the companion list that matches the selected target strategy.
 */
export function collectCompanionUpgrades(
  selections: UpgradeSelection[],
  allDeps: DependencyAnalysis[]
): RequiredUpgrade[] {
  const companionUpgrades: RequiredUpgrade[] = [];

  for (const selection of selections) {
    if (selection.action === 'skip') {
      continue;
    }

    const dep = allDeps.find(d => d.name === selection.packageName);
    if (!dep) {
      continue;
    }

    const upgrades =
      selection.action === 'nearest-compatible'
        ? dep.requiredUpgradesForNearest
        : dep.requiredUpgradesForLatestCompatible;

    for (const upgrade of upgrades) {
      companionUpgrades.push({
        ...upgrade,
        requiredBy: upgrade.requiredBy?.length ? upgrade.requiredBy : [selection.packageName],
      });
    }
  }

  return mergeRequiredUpgrades(companionUpgrades);
}

/**
 * Collect new peer dependencies required by the selected upgrade targets.
 * These are reported but not installed automatically.
 */
export function collectNewPeerDependencies(
  selections: UpgradeSelection[],
  allDeps: DependencyAnalysis[]
): NewPeerDependency[] {
  const merged = new Map<string, NewPeerDependency>();

  for (const selection of selections) {
    if (selection.action === 'skip') {
      continue;
    }

    const dep = allDeps.find(item => item.name === selection.packageName);
    if (!dep) {
      continue;
    }

    const peers =
      selection.action === 'nearest-compatible'
        ? (dep.newPeerDependenciesForNearest ?? [])
        : (dep.newPeerDependenciesForLatestCompatible ?? []);

    for (const peer of peers) {
      const existing = merged.get(peer.name);

      if (!existing) {
        merged.set(peer.name, {
          ...peer,
          requiredBy: [...(peer.requiredBy ?? [])],
        });
        continue;
      }

      existing.requiredBy = Array.from(
        new Set([...(existing.requiredBy ?? []), ...(peer.requiredBy ?? [])])
      );
    }
  }

  return Array.from(merged.values()).sort((a, b) => a.name.localeCompare(b.name));
}

export interface UpdatePackageJsonResult {
  updatedPackages: string[];
  skippedPackages: string[];
}

export interface ApplyUpgradesResult {
  success: boolean;
  updatedPackages: string[];
  skippedPackages: string[];
}

const NON_REGISTRY_RANGE =
  /^(workspace|file|link|portal|patch|npm|catalog|git|ssh|https?|github|gitlab|bitbucket|gist):/i;

function isRegistryRange(range: string | undefined): boolean {
  return !range || !NON_REGISTRY_RANGE.test(range);
}

/**
 * Preserve the user's existing version prefix style where possible.
 */
function formatNewVersion(existingRange: string | undefined, targetVersion: string): string {
  if (!existingRange) {
    return `^${targetVersion}`;
  }

  if (existingRange.startsWith('~')) {
    return `~${targetVersion}`;
  }

  if (!existingRange.startsWith('^') && !existingRange.startsWith('~')) {
    const isPlainVersion = /^\d/.test(existingRange);
    if (isPlainVersion) {
      return targetVersion;
    }
  }

  return `^${targetVersion}`;
}

function setDependencyVersion(
  packageJson: PackageJson,
  packageName: string,
  version: string,
  preferredType?: DependencyType
): void {
  const sections: Array<[DependencyType, Record<string, string> | undefined]> = [
    ['dependencies', packageJson.dependencies],
    ['devDependencies', packageJson.devDependencies],
    ['optionalDependencies', packageJson.optionalDependencies],
  ];

  const ordered = preferredType
    ? [
        ...sections.filter(([type]) => type === preferredType),
        ...sections.filter(([type]) => type !== preferredType),
      ]
    : sections;

  for (const [, section] of ordered) {
    if (section && packageName in section) {
      section[packageName] = version;
      return;
    }
  }
}

/**
 * Update package.json with new versions (including companion packages).
 */
export async function updatePackageJson(
  selections: UpgradeSelection[],
  allDeps: DependencyAnalysis[],
  includeCompanions: boolean = true,
  projectPath: string = process.cwd()
): Promise<UpdatePackageJsonResult> {
  const packageJson = await readPackageJson(projectPath);
  const upgrades = selections.filter(s => s.action !== 'skip' && s.targetVersion);
  const updated = new Set<string>();
  const skipped = new Set<string>();

  for (const upgrade of upgrades) {
    const dep = allDeps.find(d => d.name === upgrade.packageName);
    if (!dep || !upgrade.targetVersion) {
      skipped.add(upgrade.packageName);
      continue;
    }

    const currentRange =
      packageJson[dep.dependencyType]?.[upgrade.packageName] ??
      packageJson.dependencies?.[upgrade.packageName] ??
      packageJson.devDependencies?.[upgrade.packageName] ??
      packageJson.optionalDependencies?.[upgrade.packageName];

    if (!isRegistryRange(currentRange)) {
      skipped.add(upgrade.packageName);
      console.log(
        chalk.yellow(`  Skipping ${upgrade.packageName}: non-registry range "${currentRange}"`)
      );
      continue;
    }

    const newVersion = formatNewVersion(currentRange, upgrade.targetVersion);
    setDependencyVersion(packageJson, upgrade.packageName, newVersion, dep.dependencyType);
    updated.add(upgrade.packageName);
  }

  if (includeCompanions) {
    const appliedMainPackages = new Set(updated);
    const companionSelections = selections.filter(
      selection => selection.action !== 'skip' && appliedMainPackages.has(selection.packageName)
    );
    const companionUpgrades = collectCompanionUpgrades(companionSelections, allDeps);
    const appliedCompanions: RequiredUpgrade[] = [];

    for (const companion of companionUpgrades) {
      const currentRange =
        packageJson.dependencies?.[companion.name] ??
        packageJson.devDependencies?.[companion.name] ??
        packageJson.optionalDependencies?.[companion.name];

      if (!isRegistryRange(currentRange)) {
        skipped.add(companion.name);
        console.log(
          chalk.yellow(`  Skipping ${companion.name}: non-registry range "${currentRange}"`)
        );
        continue;
      }

      setDependencyVersion(packageJson, companion.name, companion.requiredVersion);
      appliedCompanions.push(companion);
      updated.add(companion.name);
    }

    if (appliedCompanions.length > 0) {
      console.log(
        chalk.magenta(`  Also updating ${appliedCompanions.length} companion package(s):`)
      );
      for (const companion of appliedCompanions) {
        console.log(
          chalk.dim(
            `    ${companion.name}: ${companion.currentVersion} → ${companion.requiredVersion}`
          )
        );
      }
    }
  }

  if (updated.size > 0) {
    await writePackageJson(packageJson, projectPath);
    console.log(chalk.green('✓ Updated package.json'));
  }

  return {
    updatedPackages: Array.from(updated),
    skippedPackages: Array.from(skipped),
  };
}

/**
 * Run the package manager install command.
 */
export async function runInstall(projectPath: string = process.cwd()): Promise<boolean> {
  const packageManager = await detectPackageManager(projectPath);
  const invocation = getInstallInvocation(packageManager);

  console.log();
  console.log(chalk.blue(`Running: ${getInstallCommand(packageManager)}`));
  console.log();

  return new Promise(resolve => {
    const command = process.platform === 'win32' ? `${invocation.command}.cmd` : invocation.command;
    const child = spawn(command, invocation.args, {
      stdio: 'inherit',
      cwd: projectPath,
    });

    child.on('close', code => {
      if (code === 0) {
        console.log();
        console.log(chalk.green('✓ Installation complete'));
        resolve(true);
      } else {
        console.log();
        console.log(chalk.red(`✗ Installation failed with code ${code}`));
        resolve(false);
      }
    });

    child.on('error', error => {
      console.error(chalk.red(`Error running install: ${error.message}`));
      resolve(false);
    });
  });
}

/**
 * Apply upgrades and run install.
 */
export async function applyUpgrades(
  selections: UpgradeSelection[],
  allDeps: DependencyAnalysis[],
  includeCompanions: boolean = true,
  projectPath: string = process.cwd(),
  installPath: string = projectPath
): Promise<ApplyUpgradesResult> {
  const upgrades = selections.filter(s => s.action !== 'skip');

  if (upgrades.length === 0) {
    console.log(chalk.yellow('No upgrades to apply.'));
    return { success: true, updatedPackages: [], skippedPackages: [] };
  }

  const packageJsonPath = join(projectPath, 'package.json');
  let backup: string | null = null;

  try {
    backup = await readFile(packageJsonPath, 'utf-8');
  } catch {
    // The update step will surface a missing package.json.
  }

  const restoreBackup = async (): Promise<void> => {
    if (backup === null) {
      return;
    }

    try {
      await writeFile(packageJsonPath, backup, 'utf-8');
      console.log(chalk.yellow('  Restored package.json after the failed install.'));
    } catch {
      // Ignore restore failures; the original error is more useful.
    }
  };

  try {
    const updateResult = await updatePackageJson(
      selections,
      allDeps,
      includeCompanions,
      projectPath
    );

    if (updateResult.updatedPackages.length === 0) {
      return {
        success: true,
        updatedPackages: [],
        skippedPackages: updateResult.skippedPackages,
      };
    }

    const installSuccess = await runInstall(installPath);

    if (!installSuccess) {
      await restoreBackup();
    }

    return {
      success: installSuccess,
      updatedPackages: installSuccess ? updateResult.updatedPackages : [],
      skippedPackages: updateResult.skippedPackages,
    };
  } catch (error) {
    await restoreBackup();
    console.error(chalk.red(`Failed to apply upgrades: ${(error as Error).message}`));
    return { success: false, updatedPackages: [], skippedPackages: [] };
  }
}

import chalk from 'chalk';
import { fetchReactVersions, getMajorReactVersions } from './registry.js';
import { collectCompanionUpgrades, collectNewPeerDependencies } from './upgrader.js';
import type {
  DependencyAnalysis,
  RegistryOptions,
  UpgradeAction,
  UpgradeSelection,
  UpgradeStrategy,
} from '../types/index.js';

let inquirerPromise: Promise<typeof import('inquirer').default> | null = null;

async function getInquirer(): Promise<typeof import('inquirer').default> {
  inquirerPromise ??= import('inquirer').then(module => module.default);
  return inquirerPromise;
}

/**
 * Prompt the user to select a target React version.
 */
export async function promptReactVersion(
  currentReactRange?: string | null,
  registryOptions: RegistryOptions = {},
  includePrerelease: boolean = false
): Promise<string> {
  const inquirer = await getInquirer();
  const majorVersions = await getMajorReactVersions(registryOptions);
  const allVersions = await fetchReactVersions(registryOptions);
  const currentMajor = currentReactRange?.match(/(\d+)/)?.[1];

  const choices: Array<{ name: string; value: string }> = [
    ...majorVersions.slice(0, 5).map(version => ({
      name: `React ${version} (latest ${version.split('.')[0]}.x)${
        currentMajor === version.split('.')[0] ? chalk.dim(' · current major') : ''
      }`,
      value: version,
    })),
    {
      name: includePrerelease
        ? 'See all versions (including prereleases)...'
        : 'See all stable versions...',
      value: '__all__',
    },
  ];

  if (!includePrerelease) {
    choices.push({
      name: chalk.yellow('Show prerelease versions...'),
      value: '__pre__',
    });
  }

  const { version } = await inquirer.prompt<{ version: string }>([
    {
      type: 'list',
      name: 'version',
      message: 'Select target React version:',
      choices,
      pageSize: 10,
    },
  ]);

  if (version !== '__all__' && version !== '__pre__') {
    return version;
  }

  const showPrerelease = includePrerelease || version === '__pre__';
  const versions = showPrerelease
    ? allVersions
    : allVersions.filter(candidate => !candidate.includes('-'));

  const { selectedVersion } = await inquirer.prompt<{ selectedVersion: string }>([
    {
      type: 'list',
      name: 'selectedVersion',
      message: showPrerelease
        ? 'Select React version (prereleases are not recommended):'
        : 'Select React version:',
      choices: versions.slice(0, 100).map(candidate => ({
        name: candidate,
        value: candidate,
      })),
      pageSize: 15,
    },
  ]);

  return selectedVersion;
}

/**
 * Ask once how all incompatible packages should be handled.
 */
export async function promptUpgradeStrategy(
  incompatibleDeps: DependencyAnalysis[]
): Promise<UpgradeStrategy> {
  const inquirer = await getInquirer();
  const nearestCount = incompatibleDeps.filter(dep => dep.nearestCompatibleVersion).length;
  const latestCount = incompatibleDeps.filter(dep => dep.latestCompatibleVersion).length;

  const choices: Array<{ name: string; value: UpgradeStrategy }> = [];

  if (nearestCount > 0) {
    choices.push({
      name: `Upgrade all to nearest compatible (${nearestCount} package${
        nearestCount === 1 ? '' : 's'
      })`,
      value: 'nearest',
    });
  }

  if (latestCount > 0) {
    choices.push({
      name: `Upgrade all to latest compatible (${latestCount} package${
        latestCount === 1 ? '' : 's'
      })`,
      value: 'latest',
    });
  }

  choices.push({
    name: 'Review packages individually',
    value: 'review',
  });
  choices.push({
    name: 'Skip upgrades and keep the report',
    value: 'skip',
  });

  console.log();
  const { strategy } = await inquirer.prompt<{ strategy: UpgradeStrategy }>([
    {
      type: 'list',
      name: 'strategy',
      message: `How do you want to resolve ${incompatibleDeps.length} incompatible package${
        incompatibleDeps.length === 1 ? '' : 's'
      }?`,
      choices,
    },
  ]);

  return strategy;
}

/**
 * Prompt for an action on each incompatible package.
 */
export async function promptUpgradeActions(
  incompatibleDeps: DependencyAnalysis[]
): Promise<UpgradeSelection[]> {
  if (incompatibleDeps.length === 0) {
    return [];
  }

  const inquirer = await getInquirer();
  const selections: UpgradeSelection[] = [];

  console.log();
  console.log(chalk.bold('Review incompatible packages:'));

  for (const dep of incompatibleDeps) {
    const choices: Array<{ name: string; value: UpgradeAction }> = [];

    if (dep.nearestCompatibleVersion) {
      choices.push({
        name: `Upgrade to nearest compatible (${chalk.green(dep.nearestCompatibleVersion)})`,
        value: 'nearest-compatible',
      });
    }

    if (
      dep.latestCompatibleVersion &&
      dep.latestCompatibleVersion !== dep.nearestCompatibleVersion
    ) {
      choices.push({
        name: `Upgrade to latest compatible (${chalk.cyan(dep.latestCompatibleVersion)})`,
        value: 'latest',
      });
    }

    choices.push({
      name: 'Skip',
      value: 'skip',
    });

    if (choices.length === 1) {
      console.log(
        `  ${chalk.yellow('!')} ${chalk.bold(dep.name)} has no compatible version for React; skipping.`
      );
      selections.push({
        packageName: dep.name,
        action: 'skip',
        targetVersion: null,
      });
      continue;
    }

    const { action } = await inquirer.prompt<{ action: UpgradeAction }>([
      {
        type: 'list',
        name: 'action',
        message: `${chalk.red(dep.name)} (current: ${getInstalledText(dep)}, supports: ${
          dep.supportedReactRange ?? 'unknown'
        }):`,
        choices,
      },
    ]);

    let targetVersion: string | null = null;
    if (action === 'nearest-compatible') {
      targetVersion = dep.nearestCompatibleVersion;
    } else if (action === 'latest') {
      targetVersion = dep.latestCompatibleVersion;
    }

    selections.push({
      packageName: dep.name,
      action,
      targetVersion,
    });
  }

  return selections;
}

function getInstalledText(dep: DependencyAnalysis): string {
  return dep.installedVersion ?? dep.declaredRange;
}

/**
 * Show the planned changes and ask for confirmation.
 */
export async function confirmUpgrade(
  selections: UpgradeSelection[],
  allDeps: DependencyAnalysis[]
): Promise<boolean> {
  const upgrades = selections.filter(selection => selection.action !== 'skip');

  if (upgrades.length === 0) {
    return false;
  }

  const inquirer = await getInquirer();
  const companionUpgrades = collectCompanionUpgrades(selections, allDeps);

  console.log();
  console.log(chalk.bold('The following packages will be upgraded:'));
  console.log();
  console.log(chalk.dim('  Main packages:'));

  for (const upgrade of upgrades) {
    console.log(`    ${chalk.cyan(upgrade.packageName)} → ${chalk.green(upgrade.targetVersion)}`);
  }

  if (companionUpgrades.length > 0) {
    console.log();
    console.log(chalk.dim('  Companion packages:'));

    for (const companion of companionUpgrades) {
      const requiredBy = companion.requiredBy?.length
        ? chalk.dim(` (required by ${companion.requiredBy.join(', ')})`)
        : '';
      console.log(
        `    ${chalk.magenta(companion.name)} ${chalk.dim(
          companion.currentVersion + ' →'
        )} ${chalk.yellow(companion.requiredVersion)}${requiredBy}`
      );
    }
  }

  const newPeers = collectNewPeerDependencies(selections, allDeps);

  if (newPeers.length > 0) {
    console.log();
    console.log(chalk.dim('  New peer dependencies (not installed automatically):'));

    for (const peer of newPeers) {
      const requiredBy = peer.requiredBy?.length
        ? chalk.dim(` (required by ${peer.requiredBy.join(', ')})`)
        : '';
      console.log(
        `    ${chalk.cyan(peer.name)} ${chalk.yellow(peer.requiredVersion)}${requiredBy}`
      );
    }
  }

  console.log();

  const { confirmed } = await inquirer.prompt<{ confirmed: boolean }>([
    {
      type: 'confirm',
      name: 'confirmed',
      message: 'Proceed with upgrade?',
      default: true,
    },
  ]);

  return confirmed;
}

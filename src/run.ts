import chalk from 'chalk';
import { analyzeProject } from './utils/analyzer.js';
import { getDeclaredReactRange, readPackageJson } from './utils/package-parser.js';
import { resolveReactVersion } from './utils/registry.js';
import {
  applyFixMode,
  applyUpgrades,
  collectCompanionUpgrades,
  collectNewPeerDependencies,
} from './utils/upgrader.js';
import { getManualReviewItems } from './utils/review.js';
import { displayInfo, displaySuccess, displayWarning } from './ui/messages.js';
import {
  ExitCode,
  type AnalysisResult,
  type CLIOptions,
  type RegistryOptions,
} from './types/index.js';

export function validateOptions(options: CLIOptions): void {
  if (options.json && options.fix) {
    throw new Error('--fix cannot be combined with --json; JSON output is report-only.');
  }

  if (
    !Number.isFinite(options.concurrency) ||
    options.concurrency < 1 ||
    options.concurrency > 64
  ) {
    throw new Error('--concurrency must be a number between 1 and 64.');
  }

  if (!Number.isFinite(options.deepDepth) || options.deepDepth < 1 || options.deepDepth > 10) {
    throw new Error('--deep-depth must be a number between 1 and 10.');
  }

  if (options.dryRun && (!options.fix || options.fix === 'none')) {
    throw new Error('--dry-run requires --fix=nearest or --fix=latest.');
  }
}

export async function resolveTargetReactVersion(
  options: CLIOptions,
  canPrompt: boolean,
  registryOptions: RegistryOptions
): Promise<string> {
  if (options.react) {
    if (!options.json) {
      displayInfo(`Resolving React ${options.react}...`);
    }
    return resolveReactVersion(options.react, registryOptions);
  }

  if (options.json) {
    throw new Error('--react <version> is required when using --json.');
  }

  if (!canPrompt) {
    throw new Error('--react <version> is required in non-interactive environments.');
  }

  const packageJson = await readPackageJson(options.projectPath);
  const currentReactRange = getDeclaredReactRange(packageJson);
  const { promptReactVersion } = await import('./utils/prompts.js');
  return promptReactVersion(currentReactRange, registryOptions, options.includePrerelease);
}

/**
 * Execute the CLI and return the process exit code.
 */
export async function run(options: CLIOptions): Promise<ExitCode> {
  validateOptions(options);

  const canPrompt = !options.json && Boolean(process.stdin.isTTY);
  const registryOptions: RegistryOptions = {
    cache: options.cache,
    refresh: options.refresh,
  };

  const targetReactVersion = await resolveTargetReactVersion(options, canPrompt, registryOptions);

  let spinner: import('ora').Ora | null = null;

  if (!options.json && process.stderr.isTTY) {
    const { createSpinner } = await import('./ui/spinner.js');
    spinner = createSpinner(true);
  }

  spinner?.start('Analyzing React dependencies...');

  let result: AnalysisResult;

  try {
    result = await analyzeProject(targetReactVersion, {
      includeDev: options.includeDev,
      includeOptional: options.includeOptional,
      includePrerelease: options.includePrerelease,
      checkEngines: options.engineCheck,
      deep: options.deep,
      deepDepth: options.deepDepth,
      projectPath: options.projectPath,
      overridesPath: options.installPath ?? options.projectPath,
      concurrency: options.concurrency,
      registry: registryOptions,
      onProgress: progress => {
        if (spinner) {
          spinner.text = `Checking ${progress.completed}/${progress.total} · ${progress.packageName}`;
        }
      },
    });

    spinner?.succeed(
      `Checked ${result.dependencies.length} React package${
        result.dependencies.length === 1 ? '' : 's'
      }`
    );
  } catch (error) {
    spinner?.fail('Analysis failed');
    throw error;
  }

  const manualReviewNeeded = getManualReviewItems(result).length;
  const strictFailure =
    options.strict &&
    (result.hasUnknown ||
      result.warnings.length > 0 ||
      (result.overrideWarnings?.length ?? 0) > 0 ||
      manualReviewNeeded > 0);

  const workspaceInfo =
    options.workspaceName && options.workspacePath
      ? { name: options.workspaceName, path: options.workspacePath }
      : undefined;

  if (options.json) {
    const { outputJson } = await import('./ui/json.js');
    outputJson(result, {
      workspace: workspaceInfo,
      rootPath: options.installPath,
    });
  } else {
    const { renderReport } = await import('./ui/report.js');
    console.log();
    console.log(
      renderReport(result, {
        compact: options.compact,
        interactive: canPrompt && !options.fix,
        showNextSteps: !options.fix || options.fix === 'none',
        aiPrompt: options.aiPrompt,
        workspaceLabel: workspaceInfo ? `${workspaceInfo.name} (${workspaceInfo.path})` : undefined,
      })
    );
    console.log();
  }

  if (!result.hasIncompatible) {
    if (!options.json) {
      if (strictFailure) {
        displayWarning(
          'Strict mode: unknown checks, warnings, overrides, or manual reviews remain.'
        );
      } else if (
        result.hasUnknown ||
        result.warnings.length > 0 ||
        (result.overrideWarnings?.length ?? 0) > 0
      ) {
        displayInfo(
          'No incompatible React packages found, but overrides, warnings, or unknown checks remain.'
        );
      } else {
        displaySuccess(`All React packages are compatible with React ${targetReactVersion}.`);
      }
    }

    return strictFailure ? ExitCode.INCOMPATIBLE : ExitCode.SUCCESS;
  }

  const incompatibleDeps = result.dependencies.filter(dep => dep.status === 'incompatible');
  const transitiveConflicts = (result.transitiveDependencies ?? []).filter(
    dependency => dependency.status !== 'compatible'
  );
  const peerConflicts = result.peerConflicts ?? [];

  if (
    incompatibleDeps.length === 0 &&
    (transitiveConflicts.length > 0 || peerConflicts.length > 0)
  ) {
    if (!options.json) {
      if (transitiveConflicts.length > 0) {
        displayWarning(
          `${transitiveConflicts.length} transitive React conflict${
            transitiveConflicts.length === 1 ? '' : 's'
          } cannot be fixed automatically. Use overrides/resolutions or dedupe the graph.`
        );
      }
      if (peerConflicts.length > 0) {
        displayWarning(
          `${peerConflicts.length} peer dependency conflict${
            peerConflicts.length === 1 ? '' : 's'
          } cannot be fixed automatically. Use overrides/resolutions or align the packages.`
        );
      }
    }
    return ExitCode.INCOMPATIBLE;
  }

  if (options.fix) {
    if (options.fix === 'none') {
      return ExitCode.INCOMPATIBLE;
    }

    const selections = applyFixMode(incompatibleDeps, options.fix);
    const upgrades = selections.filter(selection => selection.action !== 'skip');

    if (upgrades.length === 0) {
      displayWarning('No compatible upgrade targets were found.');
      return ExitCode.INCOMPATIBLE;
    }

    if (!options.json) {
      displayInfo(
        options.dryRun
          ? `Dry run: would apply ${upgrades.length} ${options.fix} upgrade(s).`
          : `Applying ${upgrades.length} ${options.fix} upgrade(s)...`
      );
      for (const upgrade of upgrades) {
        console.log(
          `  ${chalk.cyan(upgrade.packageName)} ${chalk.dim('→')} ${chalk.green(
            upgrade.targetVersion
          )}`
        );
      }

      const companions = collectCompanionUpgrades(selections, result.dependencies);
      if (options.dryRun && companions.length > 0) {
        console.log(chalk.dim('  Companion packages:'));
        for (const companion of companions) {
          console.log(
            `    ${chalk.magenta(companion.name)} ${chalk.dim(
              companion.currentVersion + ' →'
            )} ${chalk.yellow(companion.requiredVersion)}`
          );
        }
      }

      const newPeers = collectNewPeerDependencies(selections, result.dependencies);
      if (newPeers.length > 0) {
        displayWarning(
          `New peer dependencies are not installed automatically: ${newPeers
            .map(peer => `${peer.name} ${peer.requiredVersion}`)
            .join(', ')}`
        );
      }
    }

    if (options.dryRun) {
      const skipped = selections.filter(selection => selection.action === 'skip').length;

      if (!options.json) {
        displayInfo('Dry run complete. No files were changed.');
      }

      if (skipped > 0) {
        return ExitCode.INCOMPATIBLE;
      }

      if (transitiveConflicts.length > 0 || peerConflicts.length > 0) {
        displayWarning(
          `${transitiveConflicts.length + peerConflicts.length} graph conflict${
            transitiveConflicts.length + peerConflicts.length === 1 ? '' : 's'
          } are not part of this dry-run plan.`
        );
        return ExitCode.INCOMPATIBLE;
      }

      return strictFailure ? ExitCode.INCOMPATIBLE : ExitCode.SUCCESS;
    }

    const applyResult = await applyUpgrades(
      selections,
      result.dependencies,
      true,
      options.projectPath,
      options.installPath ?? options.projectPath
    );

    if (!applyResult.success) {
      return ExitCode.ERROR;
    }

    const skipped =
      selections.filter(selection => selection.action === 'skip').length +
      applyResult.skippedPackages.length;

    if (skipped > 0) {
      displayWarning(
        `${skipped} incompatible package${skipped === 1 ? '' : 's'} could not be upgraded.`
      );
      return ExitCode.INCOMPATIBLE;
    }

    if (transitiveConflicts.length > 0 || peerConflicts.length > 0) {
      displayWarning(
        `${transitiveConflicts.length + peerConflicts.length} graph conflict${
          transitiveConflicts.length + peerConflicts.length === 1 ? '' : 's'
        } remain. Re-run with --deep after the install to re-check the graph.`
      );
      return ExitCode.INCOMPATIBLE;
    }

    if (strictFailure) {
      displayWarning('Strict mode: unknown checks, warnings, or manual reviews remain.');
      return ExitCode.INCOMPATIBLE;
    }

    return ExitCode.SUCCESS;
  }

  if (!canPrompt) {
    return ExitCode.INCOMPATIBLE;
  }

  const { promptUpgradeActions, promptUpgradeStrategy, confirmUpgrade } =
    await import('./utils/prompts.js');
  const strategy = await promptUpgradeStrategy(incompatibleDeps);

  if (strategy === 'skip') {
    return ExitCode.INCOMPATIBLE;
  }

  const selections =
    strategy === 'review'
      ? await promptUpgradeActions(incompatibleDeps)
      : applyFixMode(incompatibleDeps, strategy);

  const upgrades = selections.filter(selection => selection.action !== 'skip');

  if (upgrades.length === 0) {
    return ExitCode.INCOMPATIBLE;
  }

  const confirmed = await confirmUpgrade(selections, result.dependencies);

  if (!confirmed) {
    displayInfo('Upgrade cancelled.');
    return ExitCode.INCOMPATIBLE;
  }

  const applyResult = await applyUpgrades(
    selections,
    result.dependencies,
    true,
    options.projectPath,
    options.installPath ?? options.projectPath
  );

  if (!applyResult.success) {
    return ExitCode.ERROR;
  }

  const skipped =
    selections.filter(selection => selection.action === 'skip').length +
    applyResult.skippedPackages.length;

  if (skipped > 0) {
    displayWarning(`${skipped} incompatible package${skipped === 1 ? '' : 's'} were skipped.`);
    return ExitCode.INCOMPATIBLE;
  }

  if (transitiveConflicts.length > 0 || peerConflicts.length > 0) {
    displayWarning(
      `${transitiveConflicts.length + peerConflicts.length} graph conflict${
        transitiveConflicts.length + peerConflicts.length === 1 ? '' : 's'
      } remain. Re-run with --deep after the install to re-check the graph.`
    );
    return ExitCode.INCOMPATIBLE;
  }

  if (strictFailure) {
    displayWarning('Strict mode: unknown checks, warnings, or manual reviews remain.');
    return ExitCode.INCOMPATIBLE;
  }

  displaySuccess('Dependencies upgraded successfully!');
  return ExitCode.SUCCESS;
}

import chalk from 'chalk';
import { resolveTargetReactVersion, validateOptions } from './run.js';
import { analyzeWorkspaces, findWorkspaceRoot, selectWorkspaces } from './utils/workspaces.js';
import {
  applyFixMode,
  collectCompanionUpgrades,
  collectNewPeerDependencies,
} from './utils/upgrader.js';
import { applyWorkspaceUpgrades, type WorkspaceUpgradePlan } from './utils/workspace-upgrader.js';
import { getManualReviewItems } from './utils/review.js';
import { renderWorkspaceReport } from './ui/workspace-report.js';
import { outputWorkspacesJson } from './ui/workspace-json.js';
import { displayInfo, displaySuccess, displayWarning } from './ui/messages.js';
import {
  ExitCode,
  type CLIOptions,
  type RegistryOptions,
  type WorkspacesAnalysisResult,
} from './types/index.js';

function countGraphConflicts(aggregate: WorkspacesAnalysisResult): number {
  return aggregate.workspaces.reduce((total, analysis) => {
    const transitive = (analysis.result.transitiveDependencies ?? []).filter(
      dependency => dependency.status !== 'compatible'
    ).length;
    const peers = (analysis.result.peerConflicts ?? []).length;
    return total + transitive + peers;
  }, 0);
}

function countSkipped(plans: WorkspaceUpgradePlan[]): number {
  return plans.reduce(
    (total, plan) =>
      total + plan.selections.filter(selection => selection.action === 'skip').length,
    0
  );
}

/**
 * Execute monorepo report and upgrade mode.
 */
export async function runWorkspaces(options: CLIOptions): Promise<ExitCode> {
  if (options.workspace) {
    throw new Error('--workspace cannot be combined with --workspaces.');
  }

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

  spinner?.start('Detecting workspaces...');

  let aggregate: WorkspacesAnalysisResult;

  try {
    const rootPath = (await findWorkspaceRoot(options.projectPath)) ?? options.projectPath;
    const workspaces = await selectWorkspaces(rootPath, { all: true });

    aggregate = await analyzeWorkspaces(rootPath, targetReactVersion, workspaces, {
      includeDev: options.includeDev,
      includeOptional: options.includeOptional,
      includePrerelease: options.includePrerelease,
      checkEngines: options.engineCheck,
      deep: options.deep,
      deepDepth: options.deepDepth,
      concurrency: options.concurrency,
      registry: registryOptions,
      onWorkspaceStart: (workspace, index, total) => {
        if (spinner) {
          spinner.text = `Workspace ${workspace.name} (${index + 1}/${total})`;
        }
      },
      onWorkspaceProgress: (workspace, progress) => {
        if (spinner) {
          spinner.text = `Workspace ${workspace.name} (${progress.completed}/${progress.total}) · ${progress.packageName}`;
        }
      },
    });

    spinner?.succeed(
      `Checked ${aggregate.workspaces.length} workspace${
        aggregate.workspaces.length === 1 ? '' : 's'
      }`
    );
  } catch (error) {
    spinner?.fail('Workspace analysis failed');
    throw error;
  }

  if (options.json) {
    outputWorkspacesJson(aggregate);
  } else {
    console.log();
    console.log(
      renderWorkspaceReport(aggregate, {
        compact: options.compact,
      })
    );
    console.log();
  }

  const manualReviewNeeded = aggregate.workspaces.reduce(
    (total, analysis) => total + getManualReviewItems(analysis.result).length,
    0
  );
  const graphConflicts = countGraphConflicts(aggregate);
  const strictFailure =
    options.strict &&
    (aggregate.hasUnknown ||
      aggregate.warnings.length > 0 ||
      (aggregate.overrideWarnings?.length ?? 0) > 0 ||
      manualReviewNeeded > 0);

  if (!aggregate.hasIncompatible) {
    if (!options.json) {
      if (strictFailure) {
        displayWarning(
          'Strict mode: unknown checks, warnings, overrides, or manual reviews remain.'
        );
      } else if (
        aggregate.hasUnknown ||
        aggregate.warnings.length > 0 ||
        (aggregate.overrideWarnings?.length ?? 0) > 0
      ) {
        displayInfo(
          `No incompatible packages found in ${aggregate.workspaces.length} workspace${
            aggregate.workspaces.length === 1 ? '' : 's'
          }, but overrides, warnings, or unknown checks remain.`
        );
      } else {
        displaySuccess(`All workspaces are compatible with React ${targetReactVersion}.`);
      }
    }

    return strictFailure ? ExitCode.INCOMPATIBLE : ExitCode.SUCCESS;
  }

  if (!options.fix) {
    if (!options.json) {
      displayWarning(
        canPrompt
          ? 'Use --workspace <name> for interactive upgrades, or --fix=nearest --workspaces to upgrade all workspaces.'
          : 'Use --fix=nearest or --fix=latest to upgrade all workspaces.'
      );
    }
    return ExitCode.INCOMPATIBLE;
  }

  if (options.fix === 'none') {
    return ExitCode.INCOMPATIBLE;
  }

  const allPlans: WorkspaceUpgradePlan[] = [];

  for (const analysis of aggregate.workspaces) {
    const incompatible = analysis.result.dependencies.filter(
      dependency => dependency.status === 'incompatible'
    );

    if (incompatible.length === 0) {
      continue;
    }

    allPlans.push({
      workspace: analysis.workspace,
      result: analysis.result,
      selections: applyFixMode(incompatible, options.fix),
    });
  }

  const plans = allPlans.filter(plan =>
    plan.selections.some(selection => selection.action !== 'skip')
  );
  const baseSkipped = countSkipped(allPlans);

  if (plans.length === 0) {
    displayWarning(
      `${baseSkipped} incompatible package${baseSkipped === 1 ? '' : 's'} could not be upgraded.`
    );
    return ExitCode.INCOMPATIBLE;
  }

  if (!options.json) {
    displayInfo(
      options.dryRun
        ? `Dry run: would upgrade ${plans.length} workspace${plans.length === 1 ? '' : 's'}.`
        : `Applying ${options.fix} upgrades to ${plans.length} workspace${
            plans.length === 1 ? '' : 's'
          }...`
    );

    for (const plan of plans) {
      console.log(`  ${chalk.bold(plan.workspace.name)} ${chalk.dim(plan.workspace.relativePath)}`);

      for (const selection of plan.selections.filter(item => item.action !== 'skip')) {
        console.log(
          `    ${chalk.cyan(selection.packageName)} ${chalk.dim('→')} ${chalk.green(
            selection.targetVersion
          )}`
        );
      }

      const companions = collectCompanionUpgrades(plan.selections, plan.result.dependencies);
      if (options.dryRun && companions.length > 0) {
        console.log(chalk.dim('    Companion packages:'));
        for (const companion of companions) {
          console.log(
            `      ${chalk.magenta(companion.name)} ${chalk.dim(
              companion.currentVersion + ' →'
            )} ${chalk.yellow(companion.requiredVersion)}`
          );
        }
      }

      const newPeers = collectNewPeerDependencies(plan.selections, plan.result.dependencies);
      if (newPeers.length > 0) {
        displayWarning(
          `New peer dependencies for ${plan.workspace.name} are not installed automatically: ${newPeers
            .map(peer => `${peer.name} ${peer.requiredVersion}`)
            .join(', ')}`
        );
      }
    }
  }

  if (options.dryRun) {
    const skipped = baseSkipped;

    if (!options.json) {
      displayInfo('Dry run complete. No files were changed.');
    }

    if (skipped > 0) {
      displayWarning(
        `${skipped} incompatible package${skipped === 1 ? '' : 's'} could not be upgraded.`
      );
      return ExitCode.INCOMPATIBLE;
    }

    if (graphConflicts > 0) {
      displayWarning(`${graphConflicts} graph conflict${graphConflicts === 1 ? '' : 's'} remain.`);
      return ExitCode.INCOMPATIBLE;
    }

    return strictFailure ? ExitCode.INCOMPATIBLE : ExitCode.SUCCESS;
  }

  const applyResult = await applyWorkspaceUpgrades(plans, aggregate.rootPath);

  if (!applyResult.success) {
    return ExitCode.ERROR;
  }

  const skipped = applyResult.skippedPackages.length;
  if (skipped > 0) {
    displayWarning(
      `${skipped} incompatible package${skipped === 1 ? '' : 's'} could not be upgraded.`
    );
    return ExitCode.INCOMPATIBLE;
  }

  if (graphConflicts > 0) {
    displayWarning(
      `${graphConflicts} graph conflict${graphConflicts === 1 ? '' : 's'} remain. Re-run after the install to re-check the graph.`
    );
    return ExitCode.INCOMPATIBLE;
  }

  if (strictFailure) {
    displayWarning('Strict mode: unknown checks, warnings, overrides, or manual reviews remain.');
    return ExitCode.INCOMPATIBLE;
  }

  displaySuccess('Workspace upgrades completed successfully.');
  return ExitCode.SUCCESS;
}

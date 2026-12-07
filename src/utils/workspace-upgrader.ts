import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import chalk from 'chalk';
import { runInstall, updatePackageJson } from './upgrader.js';
import type { AnalysisResult, UpgradeSelection, WorkspacePackage } from '../types/index.js';

export interface WorkspaceUpgradePlan {
  workspace: WorkspacePackage;
  result: AnalysisResult;
  selections: UpgradeSelection[];
}

export interface WorkspaceApplyResult {
  success: boolean;
  updatedPackages: string[];
  skippedPackages: string[];
}

interface WorkspaceBackup {
  workspace: WorkspacePackage;
  content: string;
}

/**
 * Apply upgrades to multiple workspace package.json files and run one install
 * at the monorepo root. All changed files are restored if install fails.
 */
export async function applyWorkspaceUpgrades(
  plans: WorkspaceUpgradePlan[],
  rootPath: string
): Promise<WorkspaceApplyResult> {
  const backups: WorkspaceBackup[] = [];
  const updated = new Set<string>();
  const skipped = new Set<string>();

  for (const plan of plans) {
    try {
      const content = await readFile(join(plan.workspace.absolutePath, 'package.json'), 'utf-8');
      backups.push({ workspace: plan.workspace, content });
    } catch {
      // updatePackageJson will report a missing package.json.
    }
  }

  const restoreBackups = async (): Promise<void> => {
    await Promise.all(
      backups.map(async backup => {
        try {
          await writeFile(
            join(backup.workspace.absolutePath, 'package.json'),
            backup.content,
            'utf-8'
          );
        } catch {
          // Ignore restore failures.
        }
      })
    );
  };

  try {
    for (const plan of plans) {
      const activeSelections = plan.selections.filter(selection => selection.action !== 'skip');

      if (activeSelections.length === 0) {
        for (const selection of plan.selections) {
          skipped.add(`${plan.workspace.name}:${selection.packageName}`);
        }
        continue;
      }

      const updateResult = await updatePackageJson(
        plan.selections,
        plan.result.dependencies,
        true,
        plan.workspace.absolutePath
      );

      for (const packageName of updateResult.updatedPackages) {
        updated.add(`${plan.workspace.name}:${packageName}`);
      }
      for (const packageName of updateResult.skippedPackages) {
        skipped.add(`${plan.workspace.name}:${packageName}`);
      }
      for (const selection of plan.selections) {
        if (selection.action === 'skip') {
          skipped.add(`${plan.workspace.name}:${selection.packageName}`);
        }
      }
    }

    if (updated.size === 0) {
      return {
        success: true,
        updatedPackages: [],
        skippedPackages: Array.from(skipped),
      };
    }

    const installSuccess = await runInstall(rootPath);

    if (!installSuccess) {
      await restoreBackups();
      console.log(chalk.yellow('  Restored all workspace package.json files.'));
    }

    return {
      success: installSuccess,
      updatedPackages: installSuccess ? Array.from(updated) : [],
      skippedPackages: Array.from(skipped),
    };
  } catch (error) {
    await restoreBackups();
    console.error(chalk.red(`Failed to apply workspace upgrades: ${(error as Error).message}`));
    return {
      success: false,
      updatedPackages: [],
      skippedPackages: Array.from(skipped),
    };
  }
}

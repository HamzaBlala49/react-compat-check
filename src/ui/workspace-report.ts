import chalk from 'chalk';
import { renderOverrideSection } from './overrides.js';
import { symbols } from './theme.js';
import type {
  DependencyAnalysis,
  WorkspaceAnalysis,
  WorkspacesAnalysisResult,
} from '../types/index.js';

export interface WorkspaceReportOptions {
  width?: number;
  compact?: boolean;
}

function fit(text: string, width: number): string {
  if (text.length <= width) {
    return text;
  }
  return text.slice(0, Math.max(0, width - symbols.ellipsis.length)) + symbols.ellipsis;
}

function getUnknownPackages(workspace: WorkspaceAnalysis): string[] {
  const dependencyNames = new Set(workspace.result.dependencies.map(dependency => dependency.name));

  return Array.from(
    new Set([
      ...workspace.result.dependencies
        .filter(dependency => dependency.status === 'unknown')
        .map(dependency => dependency.name),
      ...workspace.result.warnings
        .filter(warning => !dependencyNames.has(warning.packageName))
        .map(warning => warning.packageName),
    ])
  );
}

function countWorkspace(workspace: WorkspaceAnalysis): {
  compatible: number;
  incompatible: number;
  unknown: number;
  graph: number;
  fixable: number;
} {
  const dependencies = workspace.result.dependencies;
  const transitive = (workspace.result.transitiveDependencies ?? []).filter(
    dependency => dependency.status !== 'compatible'
  ).length;
  const peer = (workspace.result.peerConflicts ?? []).length;
  const incompatibleDeps = dependencies.filter(dependency => dependency.status === 'incompatible');

  return {
    compatible: dependencies.filter(dependency => dependency.status === 'compatible').length,
    incompatible: incompatibleDeps.length,
    unknown: getUnknownPackages(workspace).length,
    graph: transitive + peer,
    fixable: incompatibleDeps.filter(dependency =>
      Boolean(dependency.nearestCompatibleVersion ?? dependency.latestCompatibleVersion)
    ).length,
  };
}

function getFixText(dependency: DependencyAnalysis): string {
  if (dependency.status !== 'incompatible') {
    return '';
  }

  const versions = [
    dependency.nearestCompatibleVersion,
    dependency.latestCompatibleVersion &&
    dependency.latestCompatibleVersion !== dependency.nearestCompatibleVersion
      ? dependency.latestCompatibleVersion
      : null,
  ].filter((version): version is string => Boolean(version));

  return versions.length > 0 ? `${symbols.arrow} ${versions.join(' / ')}` : 'no compatible version';
}

/**
 * Render the aggregate monorepo report.
 */
export function renderWorkspaceReport(
  aggregate: WorkspacesAnalysisResult,
  options: WorkspaceReportOptions = {}
): string {
  const width = options.width ?? process.stdout.columns ?? 100;
  const useCompact = options.compact || width < 110;
  const lines: string[] = [];
  const totals = aggregate.workspaces.reduce(
    (accumulator, analysis) => {
      const counts = countWorkspace(analysis);
      return {
        compatible: accumulator.compatible + counts.compatible,
        incompatible: accumulator.incompatible + counts.incompatible,
        unknown: accumulator.unknown + counts.unknown,
        graph: accumulator.graph + counts.graph,
      };
    },
    { compatible: 0, incompatible: 0, unknown: 0, graph: 0 }
  );
  const needsAttention = aggregate.workspaces.filter(analysis => {
    const counts = countWorkspace(analysis);
    return counts.incompatible > 0 || counts.unknown > 0 || counts.graph > 0;
  });

  lines.push(chalk.bold('Workspace Compatibility Report'));
  lines.push(`Root: ${chalk.dim(aggregate.rootPath)}`);
  lines.push(`Target React ${chalk.cyan(aggregate.targetReactVersion)}`);
  lines.push('');

  const summary = [
    chalk.green(`${symbols.success} ${totals.compatible} compatible`),
    chalk.red(`${symbols.fail} ${totals.incompatible} incompatible`),
  ];

  if (totals.unknown > 0) {
    summary.push(chalk.yellow(`${symbols.unknown} ${totals.unknown} unknown`));
  }
  if (totals.graph > 0) {
    summary.push(
      chalk.yellow(
        `${symbols.warning} ${totals.graph} graph conflict${totals.graph === 1 ? '' : 's'}`
      )
    );
  }

  lines.push(summary.join('   '));
  lines.push(
    chalk.dim(
      `${aggregate.workspaces.length} workspace${
        aggregate.workspaces.length === 1 ? '' : 's'
      } · ${needsAttention.length} need attention`
    )
  );
  lines.push('');

  if (useCompact) {
    for (const analysis of aggregate.workspaces) {
      const counts = countWorkspace(analysis);
      const hasFailure = counts.incompatible > 0 || counts.graph > 0;
      const hasUnknown = counts.unknown > 0;
      const status = hasFailure ? symbols.fail : hasUnknown ? symbols.unknown : symbols.success;
      const color = hasFailure ? chalk.red : hasUnknown ? chalk.yellow : chalk.green;

      lines.push(
        `${color(status)} ${chalk.bold(analysis.workspace.name)} ${chalk.dim(
          analysis.workspace.relativePath
        )}  ${counts.compatible}${symbols.success} ${counts.incompatible}${symbols.fail} ${
          counts.unknown
        }${symbols.unknown}  ${counts.fixable} fixable`
      );
    }
  } else {
    const nameWidth = Math.min(
      28,
      Math.max(10, ...aggregate.workspaces.map(analysis => analysis.workspace.name.length))
    );
    const pathWidth = Math.min(
      28,
      Math.max(10, ...aggregate.workspaces.map(analysis => analysis.workspace.relativePath.length))
    );
    const countWidth = 12;

    const header = [
      'WORKSPACE'.padEnd(nameWidth),
      'PATH'.padEnd(pathWidth),
      'COMPATIBLE'.padStart(countWidth),
      'INCOMPATIBLE'.padStart(countWidth),
      'UNKNOWN'.padStart(countWidth),
      'GRAPH'.padStart(countWidth),
    ].join('  ');

    lines.push(chalk.bold(header));
    lines.push(
      chalk.dim(
        [
          symbols.line.repeat(nameWidth),
          symbols.line.repeat(pathWidth),
          symbols.line.repeat(countWidth),
          symbols.line.repeat(countWidth),
          symbols.line.repeat(countWidth),
          symbols.line.repeat(countWidth),
        ].join('  ')
      )
    );

    for (const analysis of aggregate.workspaces) {
      const counts = countWorkspace(analysis);
      lines.push(
        [
          fit(analysis.workspace.name, nameWidth).padEnd(nameWidth),
          fit(analysis.workspace.relativePath, pathWidth).padEnd(pathWidth),
          String(counts.compatible).padStart(countWidth),
          String(counts.incompatible).padStart(countWidth),
          String(counts.unknown).padStart(countWidth),
          String(counts.graph).padStart(countWidth),
        ].join('  ')
      );
    }
  }

  if (needsAttention.length > 0) {
    lines.push('');
    lines.push(chalk.bold.yellow('Attention needed'));

    for (const analysis of needsAttention) {
      lines.push(
        `  ${chalk.bold(analysis.workspace.name)} ${chalk.dim(analysis.workspace.relativePath)}`
      );

      for (const dependency of analysis.result.dependencies.filter(
        item => item.status === 'incompatible'
      )) {
        lines.push(
          `    ${chalk.red(symbols.fail)} ${dependency.name} ${chalk.dim(
            dependency.installedVersion ?? dependency.declaredRange
          )} ${chalk.dim(getFixText(dependency))}`
        );
      }

      for (const dependency of (analysis.result.transitiveDependencies ?? []).filter(
        item => item.status !== 'compatible'
      )) {
        lines.push(
          `    ${chalk.yellow(symbols.warning)} ${dependency.name} ${chalk.dim(
            dependency.installedVersion
          )} ${chalk.dim('(transitive)')}`
        );
      }

      for (const conflict of analysis.result.peerConflicts ?? []) {
        lines.push(
          `    ${chalk.yellow(symbols.warning)} ${conflict.peerName} ${chalk.dim(
            '(peer conflict)'
          )}`
        );
      }

      const unknownPackages = getUnknownPackages(analysis);
      if (unknownPackages.length > 0) {
        const visible = unknownPackages.slice(0, 5).join(', ');
        const hidden = unknownPackages.length - 5;
        lines.push(
          `    ${chalk.yellow(symbols.unknown)} ${visible} ${chalk.dim(
            `unknown${hidden > 0 ? ` (+${hidden} more)` : ''}`
          )}`
        );
      }
    }
  } else {
    lines.push('');
    lines.push(chalk.green(`${symbols.success} All workspaces are compatible.`));
  }

  lines.push(
    ...renderOverrideSection(aggregate.overrides ?? [], aggregate.overrideWarnings ?? [], width)
  );

  if (aggregate.hasIncompatible) {
    lines.push('');
    lines.push(
      chalk.dim(
        `Use --workspace <name> for a detailed report, or --fix=nearest --workspaces to apply safe upgrades.`
      )
    );
  }

  return lines.join('\n');
}

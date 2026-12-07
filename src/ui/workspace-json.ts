import { buildJsonReport } from './json.js';
import type { WorkspacesAnalysisResult } from '../types/index.js';

/**
 * Build a machine-readable monorepo report.
 */
export function buildWorkspacesJsonReport(
  aggregate: WorkspacesAnalysisResult
): Record<string, unknown> {
  const workspaces = aggregate.workspaces.map(analysis => {
    const report = buildJsonReport(analysis.result);
    const summary = (report.summary ?? {}) as {
      compatible?: number;
      incompatible?: number;
      unknown?: number;
    };
    const transitiveConflicts = (analysis.result.transitiveDependencies ?? []).filter(
      dependency => dependency.status !== 'compatible'
    ).length;
    const peerConflicts = (analysis.result.peerConflicts ?? []).length;

    return {
      name: analysis.workspace.name,
      path: analysis.workspace.relativePath,
      summary: {
        compatible: summary.compatible ?? 0,
        incompatible: summary.incompatible ?? 0,
        unknown: summary.unknown ?? 0,
        graphConflicts: transitiveConflicts + peerConflicts,
        overrideCount: analysis.result.overrides?.length ?? 0,
        overrideWarningCount: analysis.result.overrideWarnings?.length ?? 0,
      },
      report,
    };
  });

  const summary = workspaces.reduce(
    (accumulator, workspace) => {
      const workspaceSummary = workspace.summary;
      return {
        compatible: accumulator.compatible + (workspaceSummary.compatible ?? 0),
        incompatible: accumulator.incompatible + (workspaceSummary.incompatible ?? 0),
        unknown: accumulator.unknown + (workspaceSummary.unknown ?? 0),
        graphConflicts: accumulator.graphConflicts + (workspaceSummary.graphConflicts ?? 0),
      };
    },
    { compatible: 0, incompatible: 0, unknown: 0, graphConflicts: 0 }
  );

  return {
    schemaVersion: 2,
    rootPath: aggregate.rootPath,
    targetReactVersion: aggregate.targetReactVersion,
    summary: {
      workspaces: workspaces.length,
      ...summary,
      overrideCount: aggregate.overrides?.length ?? 0,
      overrideWarningCount: aggregate.overrideWarnings?.length ?? 0,
    },
    hasIncompatible: aggregate.hasIncompatible,
    hasUnknown: aggregate.hasUnknown,
    warnings: aggregate.warnings,
    overrides: aggregate.overrides ?? [],
    overrideWarnings: aggregate.overrideWarnings ?? [],
    workspaces,
  };
}

/**
 * Output the monorepo report as JSON.
 */
export function outputWorkspacesJson(aggregate: WorkspacesAnalysisResult): void {
  console.log(JSON.stringify(buildWorkspacesJsonReport(aggregate), null, 2));
}

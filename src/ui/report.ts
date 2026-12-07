import chalk from 'chalk';
import { mergeRequiredUpgrades } from '../utils/companions.js';
import { buildAiReviewPrompt, getManualReviewItems } from '../utils/review.js';
import { renderOverrideSection } from './overrides.js';
import { symbols } from './theme.js';
import type {
  AnalysisResult,
  CompatibilityStatus,
  DependencyAnalysis,
  NewPeerDependency,
  RequiredUpgrade,
  VersionImpact,
} from '../types/index.js';

export interface ReportOptions {
  width?: number;
  compact?: boolean;
  interactive?: boolean;
  showNextSteps?: boolean;
  aiPrompt?: boolean;
  workspaceLabel?: string;
}

type Style = (value: string) => string;

interface Column {
  header: string;
  width: number;
  wrap?: boolean;
  align?: 'left' | 'right';
}

interface Cell {
  text: string;
  style?: Style;
}

function getStatusMeta(status: CompatibilityStatus): {
  symbol: string;
  label: string;
  style: Style;
} {
  switch (status) {
    case 'compatible':
      return {
        symbol: symbols.success,
        label: 'compatible',
        style: (text: string) => chalk.green(text),
      };
    case 'incompatible':
      return {
        symbol: symbols.fail,
        label: 'incompatible',
        style: (text: string) => chalk.red(text),
      };
    case 'unknown':
      return {
        symbol: symbols.unknown,
        label: 'unknown',
        style: (text: string) => chalk.yellow(text),
      };
  }
}

function fit(text: string, width: number): string {
  if (text.length <= width) {
    return text;
  }

  if (width <= symbols.ellipsis.length) {
    return text.slice(0, width);
  }

  return text.slice(0, width - symbols.ellipsis.length) + symbols.ellipsis;
}

function pad(text: string, width: number, align: 'left' | 'right' = 'left'): string {
  const fitted = fit(text, width);
  return align === 'right' ? fitted.padStart(width) : fitted.padEnd(width);
}

function wrapText(text: string, width: number): string[] {
  if (!text) {
    return [''];
  }

  const words = text.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (!current) {
      current = word;
      continue;
    }

    if (current.length + 1 + word.length <= width) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }

  if (current) {
    lines.push(current);
  }

  return lines.map(line => fit(line, width));
}

function wrapIndentedText(text: string, width: number): string[] {
  const leading = text.match(/^\s*/)?.[0] ?? '';
  const content = text.slice(leading.length);

  if (!content) {
    return [leading];
  }

  const availableWidth = Math.max(10, width - leading.length);
  const words = content.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= availableWidth) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }

  if (current) {
    lines.push(current);
  }

  return lines.map(line => leading + line);
}

function renderTable(columns: Column[], rows: Cell[][]): string[] {
  const lines: string[] = [];
  const header = columns
    .map(column => chalk.bold(pad(column.header, column.width, column.align)))
    .join('  ');
  const separator = columns.map(column => chalk.dim(symbols.line.repeat(column.width))).join('  ');

  lines.push(header, separator);

  for (const row of rows) {
    const wrappedCells = row.map((cell, index) => {
      const column = columns[index];
      return column.wrap ? wrapText(cell.text, column.width) : [fit(cell.text, column.width)];
    });
    const height = Math.max(...wrappedCells.map(cellLines => cellLines.length), 1);

    for (let lineIndex = 0; lineIndex < height; lineIndex += 1) {
      const line = row
        .map((cell, index) => {
          const column = columns[index];
          const text = wrappedCells[index][lineIndex] ?? '';
          const padded = pad(text, column.width, column.align);
          return cell.style ? cell.style(padded) : padded;
        })
        .join('  ');

      lines.push(line.trimEnd());
    }
  }

  return lines;
}

function getInstalledText(dep: DependencyAnalysis): string {
  return dep.installedVersion ?? dep.declaredRange;
}

function getFixInfo(dep: DependencyAnalysis): { text: string; style: Style } {
  if (dep.status === 'compatible' || dep.status === 'unknown') {
    return { text: '—', style: (text: string) => chalk.dim(text) };
  }

  const versions: string[] = [];

  if (dep.nearestCompatibleVersion) {
    versions.push(dep.nearestCompatibleVersion);
  }

  if (dep.latestCompatibleVersion && dep.latestCompatibleVersion !== dep.nearestCompatibleVersion) {
    versions.push(dep.latestCompatibleVersion);
  }

  if (versions.length === 0) {
    return {
      text: 'no compatible version',
      style: (text: string) => chalk.red(text),
    };
  }

  const companionCount = dep.requiredUpgradesForNearest.length;
  const suffix = companionCount > 0 ? ` +${companionCount}` : '';
  return {
    text: `${symbols.arrow} ${versions.join(' / ')}${suffix}`,
    style: (text: string) => chalk.green(text),
  };
}

function getLatestNote(dep: DependencyAnalysis, targetReactVersion: string): string {
  if (
    dep.status === 'incompatible' &&
    dep.latestVersionStatus === 'incompatible' &&
    dep.latestVersion !== dep.latestCompatibleVersion
  ) {
    return ` (does not declare React ${targetReactVersion} support)`;
  }

  return '';
}

function getCompanionPreview(dependencies: DependencyAnalysis[]): RequiredUpgrade[] {
  return mergeRequiredUpgrades(
    dependencies
      .filter(dep => dep.status === 'incompatible')
      .flatMap(dep => dep.requiredUpgradesForNearest)
  );
}

function formatRequiredBy(upgrade: RequiredUpgrade): string {
  if (!upgrade.requiredBy || upgrade.requiredBy.length === 0) {
    return '';
  }

  const names = upgrade.requiredBy.slice(0, 2).join(', ');
  const suffix = upgrade.requiredBy.length > 2 ? ` +${upgrade.requiredBy.length - 2}` : '';
  return chalk.dim(` (required by ${names}${suffix})`);
}

function formatImpact(impact: VersionImpact | undefined): string {
  switch (impact) {
    case 'major':
      return chalk.yellow('major');
    case 'minor':
      return chalk.cyan('minor');
    case 'patch':
      return chalk.dim('patch');
    case 'prerelease':
      return chalk.magenta('prerelease');
    case 'none':
      return chalk.dim('same');
    default:
      return '';
  }
}

function hyperlink(url: string, label: string = url): string {
  if (!process.stdout.isTTY) {
    return label;
  }

  return `\x1b]8;;${url}\x1b\\${label}\x1b]8;;\x1b\\`;
}

function formatPeerDependency(peer: NewPeerDependency): string {
  const requiredBy =
    peer.requiredBy && peer.requiredBy.length > 0
      ? chalk.dim(` (required by ${peer.requiredBy.slice(0, 2).join(', ')})`)
      : '';

  return `${chalk.bold(peer.name)} ${chalk.yellow(peer.requiredVersion)}${requiredBy}`;
}

function getNewPeerPreview(dependencies: DependencyAnalysis[]): NewPeerDependency[] {
  const merged = new Map<string, NewPeerDependency>();

  for (const dep of dependencies) {
    if (dep.status !== 'incompatible') {
      continue;
    }

    for (const peer of dep.newPeerDependenciesForNearest ?? []) {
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

function renderTransitiveConflicts(
  lines: string[],
  conflicts: NonNullable<AnalysisResult['transitiveDependencies']>
): void {
  if (conflicts.length === 0) {
    return;
  }

  lines.push('');
  lines.push(chalk.bold.yellow('Transitive React conflicts'));

  for (const dependency of conflicts) {
    const status = getStatusMeta(dependency.status);
    lines.push(
      `  ${status.style(status.symbol)} ${chalk.bold(dependency.name)} ${chalk.dim(
        dependency.installedVersion
      )}  ${status.style(status.label)}`
    );
    lines.push(`    ${chalk.dim('React support:')} ${dependency.supportedReactRange ?? 'unknown'}`);
    lines.push(`    ${chalk.dim('required by:')} ${dependency.chain.join(` ${symbols.arrow} `)}`);
  }

  lines.push(
    chalk.dim(
      '  Transitive conflicts are not fixed automatically. Use overrides/resolutions or dedupe the graph.'
    )
  );
}

function renderPeerConflicts(
  lines: string[],
  conflicts: NonNullable<AnalysisResult['peerConflicts']>
): void {
  if (conflicts.length === 0) {
    return;
  }

  lines.push('');
  lines.push(chalk.bold.yellow('Peer dependency conflicts'));

  for (const conflict of conflicts) {
    lines.push(`  ${chalk.yellow(symbols.warning)} ${chalk.bold(conflict.peerName)}`);
    for (const entry of conflict.packages) {
      lines.push(
        `    ${chalk.cyan(entry.packageName)} requires ${chalk.yellow(entry.requiredRange)}`
      );
    }
  }

  lines.push(chalk.dim('  Use overrides/resolutions or align the packages before installing.'));
}

function getColumns(width: number): Column[] | null {
  if (width < 92) {
    return null;
  }

  const packageWidth = 32;
  const installedWidth = width >= 130 ? 12 : 13;
  const statusWidth = 17;

  if (width >= 130) {
    const reactWidth = Math.min(34, Math.max(24, Math.floor(width * 0.24)));
    const fixedWidth = packageWidth + installedWidth + statusWidth + reactWidth + 8;
    const fixWidth = width - fixedWidth;

    if (fixWidth >= 24) {
      return [
        { header: 'PACKAGE', width: packageWidth },
        { header: 'INSTALLED', width: installedWidth },
        { header: 'REACT SUPPORT', width: reactWidth, wrap: true },
        { header: 'STATUS', width: statusWidth },
        { header: 'FIX (NEAREST / LATEST)', width: fixWidth, wrap: true },
      ];
    }
  }

  const fixedWidth = packageWidth + installedWidth + statusWidth + 6;
  const fixWidth = width - fixedWidth;

  if (fixWidth < 24) {
    return null;
  }

  return [
    { header: 'PACKAGE', width: packageWidth },
    { header: 'INSTALLED', width: installedWidth },
    { header: 'STATUS', width: statusWidth },
    { header: 'FIX (NEAREST / LATEST)', width: fixWidth, wrap: true },
  ];
}

function buildTableRows(
  dependencies: DependencyAnalysis[],
  includeReactSupport: boolean
): Cell[][] {
  return dependencies.map(dep => {
    const status = getStatusMeta(dep.status);
    const fix = getFixInfo(dep);
    const cells: Cell[] = [{ text: dep.name }, { text: getInstalledText(dep) }];

    if (includeReactSupport) {
      cells.push({
        text: dep.supportedReactRange ?? 'N/A',
        style: (text: string) => chalk.dim(text),
      });
    }

    cells.push({
      text: `${status.symbol} ${status.label}`,
      style: status.style,
    });
    cells.push({ text: fix.text, style: fix.style });

    return cells;
  });
}

function renderCompact(dependencies: DependencyAnalysis[], targetReactVersion: string): string[] {
  const lines: string[] = [];

  for (const dep of dependencies) {
    const status = getStatusMeta(dep.status);
    const fix = getFixInfo(dep);
    const name = `${status.style(status.symbol)} ${chalk.bold(dep.name)} ${chalk.dim(
      getInstalledText(dep)
    )}`;
    const latestNote = getLatestNote(dep, targetReactVersion);

    if (dep.status === 'compatible') {
      lines.push(name);
    } else {
      lines.push(`${name}  ${fix.style(fix.text)}${chalk.dim(latestNote)}`);
    }
  }

  return lines;
}

function renderStacked(
  dependencies: DependencyAnalysis[],
  width: number,
  targetReactVersion: string
): string[] {
  const lines: string[] = [];
  const labelWidth = 15;
  const contentWidth = Math.max(24, width - labelWidth - 2);

  for (const dep of dependencies) {
    const status = getStatusMeta(dep.status);
    const fix = getFixInfo(dep);
    const installed = getInstalledText(dep);
    const declaredSuffix =
      dep.versionSource === 'package.json'
        ? chalk.dim(' (declared)')
        : dep.versionSource === 'lockfile'
          ? chalk.dim(' (lockfile)')
          : '';

    lines.push(
      `${status.style(status.symbol)} ${chalk.bold(dep.name)} ${chalk.dim(installed)}${declaredSuffix}`
    );

    const rangeLines = wrapText(dep.supportedReactRange ?? 'N/A', contentWidth);
    lines.push(`  ${chalk.dim('React support:')} ${rangeLines[0]}`);
    for (const rangeLine of rangeLines.slice(1)) {
      lines.push(`  ${' '.repeat(labelWidth - 2)}${rangeLine}`);
    }

    if (dep.status === 'incompatible') {
      const fixLines = wrapText(fix.text, contentWidth);
      lines.push(`  ${chalk.dim('Fix:')} ${fix.style(fixLines[0])}`);
      for (const fixLine of fixLines.slice(1)) {
        lines.push(`  ${' '.repeat(labelWidth - 3)}${fix.style(fixLine)}`);
      }

      const latestNote = getLatestNote(dep, targetReactVersion);
      lines.push(
        `  ${chalk.dim('Latest:'.padEnd(labelWidth))}${chalk.dim(
          `${dep.latestVersion}${latestNote}`
        )}`
      );

      if (dep.requiredUpgradesForNearest.length > 0) {
        const companions = dep.requiredUpgradesForNearest.map(upgrade => upgrade.name).join(', ');
        lines.push(
          `  ${chalk.dim('Companions:'.padEnd(labelWidth))}${chalk.dim(
            `+${dep.requiredUpgradesForNearest.length} (${companions})`
          )}`
        );
      }
    }

    for (const warning of dep.warnings) {
      lines.push(`  ${chalk.yellow(symbols.warning)} ${chalk.dim(warning)}`);
    }

    lines.push('');
  }

  if (lines[lines.length - 1] === '') {
    lines.pop();
  }

  return lines;
}

/**
 * Render a complete text report for the terminal.
 */
export function renderReport(result: AnalysisResult, options: ReportOptions = {}): string {
  const width = options.width ?? process.stdout.columns ?? 100;
  const lines: string[] = [];
  const deps = [...result.dependencies].sort((a, b) => {
    const order: Record<CompatibilityStatus, number> = {
      incompatible: 0,
      unknown: 1,
      compatible: 2,
    };

    return order[a.status] - order[b.status] || a.name.localeCompare(b.name);
  });

  const compatible = deps.filter(dep => dep.status === 'compatible').length;
  const incompatible = deps.filter(dep => dep.status === 'incompatible').length;
  const transitiveConflicts = (result.transitiveDependencies ?? []).filter(
    dependency => dependency.status !== 'compatible'
  );
  const peerConflicts = result.peerConflicts ?? [];
  const dependencyNames = new Set(deps.map(dep => dep.name));
  const unknownPackages = new Set([
    ...deps.filter(dep => dep.status === 'unknown').map(dep => dep.name),
    ...result.warnings
      .filter(warning => !dependencyNames.has(warning.packageName))
      .map(warning => warning.packageName),
  ]);
  const unknown = unknownPackages.size;
  const fixable = deps.filter(
    dep =>
      dep.status === 'incompatible' &&
      Boolean(dep.nearestCompatibleVersion ?? dep.latestCompatibleVersion)
  ).length;

  const currentReact = result.currentReactVersion
    ? `${result.currentReactVersion}${
        result.currentReactRange ? chalk.dim(` (${result.currentReactRange})`) : ''
      }`
    : (result.currentReactRange ?? chalk.dim('not found'));

  lines.push(chalk.bold('React Compatibility Report'));
  if (options.workspaceLabel) {
    lines.push(`Workspace ${chalk.bold(options.workspaceLabel)}`);
  }
  lines.push(
    `Current React ${currentReact} ${chalk.dim(symbols.arrow)} Target ${chalk.cyan(
      result.targetReactVersion
    )}${result.nodeVersion ? chalk.dim(`   Node ${result.nodeVersion}`) : ''}${
      result.lockfile ? chalk.dim(`   lockfile ${result.lockfile}`) : ''
    }`
  );

  const frameworks = result.frameworks ?? [];
  if (frameworks.length > 0) {
    const names = frameworks.map(framework => framework.name).join(', ');
    lines.push(
      chalk.dim(
        `Framework detected: ${names}. Dependency scan only; follow the framework upgrade guide.`
      )
    );
    for (const framework of frameworks) {
      lines.push(`  ${chalk.dim(framework.name)} guide: ${chalk.cyan(framework.guideUrl)}`);
    }
  }

  lines.push('');

  const summary = [
    chalk.green(`${symbols.success} ${compatible} compatible`),
    chalk.red(`${symbols.fail} ${incompatible} incompatible`),
  ];

  if (unknown > 0) {
    summary.push(chalk.yellow(`${symbols.unknown} ${unknown} unknown`));
  }

  lines.push(summary.join('   '));

  if (incompatible > 0) {
    lines.push(
      chalk.dim(
        fixable > 0
          ? `${fixable} package${fixable === 1 ? '' : 's'} can be upgraded to a compatible version.`
          : 'No compatible upgrade was found for the incompatible packages.'
      )
    );
  }

  if (transitiveConflicts.length > 0) {
    lines.push(
      chalk.yellow(
        `${transitiveConflicts.length} transitive React conflict${
          transitiveConflicts.length === 1 ? '' : 's'
        } found with --deep.`
      )
    );
  }

  if (peerConflicts.length > 0) {
    lines.push(
      chalk.yellow(
        `${peerConflicts.length} peer dependency conflict${
          peerConflicts.length === 1 ? '' : 's'
        } found between upgrade targets.`
      )
    );
  }

  const overrides = result.overrides ?? [];

  if (overrides.length > 0) {
    lines.push(
      chalk.magenta(
        `${overrides.length} package manager override${overrides.length === 1 ? '' : 's'} detected.`
      )
    );
  }

  if ((result.transitiveDependencies?.length ?? 0) > 0 && transitiveConflicts.length === 0) {
    lines.push(
      chalk.dim(
        `Deep scan: checked ${result.transitiveDependencies?.length} transitive React package${
          result.transitiveDependencies?.length === 1 ? '' : 's'
        } with no conflicts.`
      )
    );
  }

  if (deps.length === 0) {
    lines.push('');
    if (transitiveConflicts.length > 0) {
      lines.push(chalk.dim('No React-related direct dependencies found.'));
      lines.push(chalk.dim('Transitive conflicts are shown below.'));
    } else {
      lines.push(chalk.dim('No React-related dependencies found.'));
      lines.push(
        chalk.dim('Run npm install first, or use --include-dev to analyze devDependencies.')
      );
    }
  } else {
    lines.push('');

    if (options.compact) {
      lines.push(...renderCompact(deps, result.targetReactVersion));
    } else {
      const columns = getColumns(width);

      if (columns) {
        const includeReactSupport = columns.length === 5;
        lines.push(...renderTable(columns, buildTableRows(deps, includeReactSupport)));
      } else {
        lines.push(...renderStacked(deps, width, result.targetReactVersion));
      }
    }

    const companions = getCompanionPreview(deps);
    if (companions.length > 0) {
      lines.push('');
      lines.push(chalk.bold.magenta('Companion upgrades (nearest)'));
      for (const companion of companions) {
        lines.push(
          `  ${chalk.magenta(symbols.bullet)} ${chalk.magenta(companion.name)} ${chalk.dim(
            companion.currentVersion + ` ${symbols.arrow}`
          )} ${chalk.yellow(companion.requiredVersion)}${formatRequiredBy(companion)}`
        );
      }
    }

    const newPeers = getNewPeerPreview(deps);
    if (newPeers.length > 0) {
      lines.push('');
      lines.push(chalk.bold.cyan('New peer dependencies (nearest)'));
      lines.push(
        chalk.dim('  These are not installed automatically. Add them before or during the upgrade.')
      );

      for (const peer of newPeers) {
        lines.push(`  ${chalk.cyan(symbols.bullet)} ${formatPeerDependency(peer)}`);
      }
    }

    const linkDeps = deps.filter(
      dep =>
        dep.status === 'incompatible' &&
        Boolean(dep.nearestCompatibleVersion ?? dep.latestCompatibleVersion)
    );

    if (linkDeps.length > 0) {
      lines.push('');
      lines.push(chalk.bold('Upgrade links'));

      for (const dep of linkDeps) {
        lines.push(`  ${chalk.bold(dep.name)}`);

        if (dep.nearestCompatibleVersion) {
          const impact = formatImpact(dep.nearestCompatibleImpact);
          const url = dep.nearestCompatibleDocsUrl
            ? ` ${chalk.dim(hyperlink(dep.nearestCompatibleDocsUrl))}`
            : '';
          lines.push(
            `    nearest ${chalk.green(dep.nearestCompatibleVersion)}${
              impact ? ` (${impact})` : ''
            }${url}`
          );
        }

        if (
          dep.latestCompatibleVersion &&
          dep.latestCompatibleVersion !== dep.nearestCompatibleVersion
        ) {
          const impact = formatImpact(dep.latestCompatibleImpact);
          const url = dep.latestCompatibleDocsUrl
            ? ` ${chalk.dim(hyperlink(dep.latestCompatibleDocsUrl))}`
            : '';
          lines.push(
            `    latest  ${chalk.green(dep.latestCompatibleVersion)}${
              impact ? ` (${impact})` : ''
            }${url}`
          );
        }
      }
    }

    const latestIncompatible = deps.filter(
      dep =>
        dep.kind !== 'types' &&
        dep.latestVersionStatus === 'incompatible' &&
        dep.latestVersion !== dep.latestCompatibleVersion &&
        dep.latestVersion !== dep.installedVersion
    ).length;

    if (latestIncompatible > 0) {
      lines.push('');
      lines.push(
        chalk.dim(
          `${latestIncompatible} package${
            latestIncompatible === 1 ? '' : 's'
          } have a newer published release that does not declare React ${
            result.targetReactVersion
          } support.`
        )
      );
    }

    const manualReviewItems = getManualReviewItems(result);

    if (manualReviewItems.length > 0) {
      lines.push('');
      lines.push(chalk.bold.yellow('Manual review needed'));

      for (const item of manualReviewItems) {
        const dep = item.dependency;
        lines.push(
          `  ${chalk.yellow(symbols.warning)} ${chalk.bold(dep.name)} ${chalk.dim(
            getInstalledText(dep)
          )}`
        );

        for (const reason of item.reasons) {
          const reasonLines = wrapText(reason, Math.max(30, width - 4));
          lines.push(`    ${reasonLines[0]}`);

          for (const continuation of reasonLines.slice(1)) {
            lines.push(`    ${continuation}`);
          }
        }

        lines.push(`    ${chalk.dim('Docs:')} ${chalk.cyan(item.docsUrl)}`);
      }

      if (options.aiPrompt !== false) {
        lines.push('');
        lines.push(chalk.bold('AI review prompt (copy/paste):'));
        const prompt = buildAiReviewPrompt(manualReviewItems, result);
        const promptWidth = Math.max(30, width - 2);

        for (const promptLine of prompt.split('\n')) {
          if (!promptLine) {
            lines.push('');
            continue;
          }

          const wrapped = wrapIndentedText(promptLine, promptWidth);
          lines.push(`  ${wrapped[0]}`);

          for (const continuation of wrapped.slice(1)) {
            lines.push(`  ${continuation}`);
          }
        }
      }
    }
  }

  renderTransitiveConflicts(lines, transitiveConflicts);
  renderPeerConflicts(lines, peerConflicts);
  lines.push(...renderOverrideSection(overrides, result.overrideWarnings ?? [], width));

  if (result.warnings.length > 0) {
    lines.push('');
    lines.push(chalk.bold.yellow('Warnings'));

    for (const warning of result.warnings.slice(0, 8)) {
      lines.push(
        `  ${chalk.yellow(symbols.warning)} ${warning.packageName}: ${chalk.dim(warning.message)}`
      );
    }

    if (result.warnings.length > 8) {
      lines.push(chalk.dim(`  ${symbols.ellipsis} and ${result.warnings.length - 8} more`));
    }
  }

  if (incompatible > 0 && (options.showNextSteps ?? !options.interactive)) {
    lines.push('');
    lines.push(
      chalk.dim(
        'Next: use --fix=nearest or --fix=latest to apply compatible upgrades automatically.'
      )
    );
  }

  return lines.join('\n');
}

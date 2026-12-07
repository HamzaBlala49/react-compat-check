import chalk from 'chalk';
import { symbols } from './theme.js';
import type { OverrideWarning, PackageOverride } from '../types/index.js';

function wrapText(text: string, width: number): string[] {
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

  return lines;
}

/**
 * Render package manager overrides and their warnings.
 */
export function renderOverrideSection(
  overrides: PackageOverride[],
  warnings: OverrideWarning[],
  width: number
): string[] {
  if (overrides.length === 0 && warnings.length === 0) {
    return [];
  }

  const lines: string[] = ['', chalk.bold.magenta('Package manager overrides')];

  if (overrides.length > 0) {
    lines.push(chalk.dim('  These rules can pin installed versions and limit automatic fixes.'));

    for (const override of overrides.slice(0, 10)) {
      const scope =
        override.scope === 'direct' ? '' : override.scope === 'all' ? ' · all' : ' · transitive';

      lines.push(
        `  ${chalk.magenta(symbols.bullet)} ${chalk.bold(override.packageName)} ${chalk.dim(
          symbols.arrow
        )} ${chalk.yellow(override.version)} ${chalk.dim(
          `(${override.manager}${scope}, ${override.source})`
        )}`
      );

      if (override.selector !== override.packageName) {
        lines.push(`    ${chalk.dim(`selector: ${override.selector}`)}`);
      }
    }

    if (overrides.length > 10) {
      lines.push(chalk.dim(`  ${symbols.ellipsis} and ${overrides.length - 10} more`));
    }
  }

  if (warnings.length > 0) {
    if (overrides.length > 0) {
      lines.push('');
    }

    for (const warning of warnings) {
      const wrapped = wrapText(
        `${warning.packageName}: ${warning.message}`,
        Math.max(30, width - 4)
      );

      lines.push(`  ${chalk.yellow(symbols.warning)} ${wrapped[0]}`);

      for (const continuation of wrapped.slice(1)) {
        lines.push(`    ${continuation}`);
      }
    }
  }

  return lines;
}

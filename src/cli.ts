import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { Command, Option } from 'commander';
import { displayError } from './ui/messages.js';
import { ExitCode, type CLIOptions, type FixMode } from './types/index.js';

const require = createRequire(import.meta.url);
const packageJson = require('../package.json') as { version: string };

export function createProgram(): Command {
  const program = new Command();

  program
    .name('react-compat-check')
    .description('Check React dependency compatibility for your project')
    .version(packageJson.version)
    .showHelpAfterError()
    .option('--react <version>', 'Target React version (e.g., 18, 18.2.0, 19)')
    .option('--include-dev', 'Include devDependencies in analysis', false)
    .option('--include-optional', 'Include optionalDependencies in analysis', false)
    .option('--json', 'Output results as JSON (machine-readable)', false)
    .addOption(
      new Option('--fix <mode>', 'Auto-fix mode: nearest, latest, or none').choices([
        'nearest',
        'latest',
        'none',
      ])
    )
    .option('--concurrency <number>', 'Maximum concurrent registry requests', '8')
    .option('--no-cache', 'Disable the registry disk cache')
    .option('--refresh', 'Ignore cached registry metadata and fetch fresh data', false)
    .option('--compact', 'Print one line per package instead of a table', false)
    .option('--no-ai-prompt', 'Hide the AI review prompt for packages needing manual review')
    .option('--strict', 'Fail when unknown checks, warnings, or overrides remain', false)
    .option(
      '--include-prerelease',
      'Allow prerelease React versions and prerelease package targets',
      false
    )
    .option('--no-engine-check', 'Skip Node engine checks for suggested target versions')
    .option('--deep', 'Scan installed transitive dependencies for React peer conflicts', false)
    .option('--deep-depth <number>', 'Maximum dependency depth for --deep', '4')
    .option('--dry-run', 'Show planned --fix changes without writing or installing', false)
    .option('--workspaces', 'Analyze all workspace packages', false)
    .option('--workspace <name>', 'Analyze one workspace by package name or path')
    .option('--path <directory>', 'Project directory to analyze', process.cwd())
    .addHelpText(
      'after',
      `
Examples:
  $ npx react-compat-check
  $ npx react-compat-check --react 19
  $ npx react-compat-check --react 19 --include-dev
  $ npx react-compat-check --react 19 --json
  $ npx react-compat-check --react 19 --strict
  $ npx react-compat-check --react 19 --fix=nearest
  $ npx react-compat-check --react 19 --fix=latest
  $ npx react-compat-check --react 19 --fix=nearest --dry-run
  $ npx react-compat-check --react 19 --deep --include-dev
  $ npx react-compat-check --react 19.0.0-rc.1 --include-prerelease
  $ npx react-compat-check --react 19 --workspaces
  $ npx react-compat-check --react 19 --workspace packages/app
`
    )
    .action(async opts => {
      const options: CLIOptions = {
        react: opts.react,
        includeDev: Boolean(opts.includeDev),
        includeOptional: Boolean(opts.includeOptional),
        json: Boolean(opts.json),
        fix: opts.fix as FixMode | undefined,
        concurrency: Number.parseInt(opts.concurrency, 10),
        cache: opts.cache !== false,
        refresh: Boolean(opts.refresh),
        compact: Boolean(opts.compact),
        aiPrompt: opts.aiPrompt !== false,
        strict: Boolean(opts.strict),
        includePrerelease: Boolean(opts.includePrerelease),
        engineCheck: opts.engineCheck !== false,
        deep: Boolean(opts.deep),
        deepDepth: Number.parseInt(opts.deepDepth, 10),
        dryRun: Boolean(opts.dryRun),
        workspaces: Boolean(opts.workspaces),
        workspace: opts.workspace,
        projectPath: resolve(opts.path || process.cwd()),
      };

      try {
        if (options.workspaces && options.workspace) {
          throw new Error('--workspace cannot be combined with --workspaces.');
        }

        if (options.workspace) {
          const { findWorkspaceRoot, selectWorkspaces } = await import('./utils/workspaces.js');
          const rootPath = (await findWorkspaceRoot(options.projectPath)) ?? options.projectPath;
          const selected = await selectWorkspaces(rootPath, {
            name: options.workspace,
          });
          const workspace = selected[0];

          options.projectPath = workspace.absolutePath;
          options.installPath = rootPath;
          options.workspaceName = workspace.name;
          options.workspacePath = workspace.relativePath;
        }

        if (options.workspaces) {
          const { runWorkspaces } = await import('./run-workspaces.js');
          process.exitCode = await runWorkspaces(options);
        } else {
          const { run } = await import('./run.js');
          process.exitCode = await run(options);
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);

        if (options.json) {
          process.stdout.write(`${JSON.stringify({ error: message })}\n`);
        } else {
          displayError(message);
        }

        process.exitCode = ExitCode.ERROR;
      }
    });

  return program;
}

/**
 * Parse CLI arguments and execute the command.
 */
export async function main(argv: string[] = process.argv): Promise<void> {
  await createProgram().parseAsync(argv);
}

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { run } from './run.js';
import {
  ExitCode,
  type AnalysisResult,
  type CLIOptions,
  type DependencyAnalysis,
} from './types/index.js';
import { analyzeProject } from './utils/analyzer.js';
import { resolveReactVersion } from './utils/registry.js';
import { applyFixMode, applyUpgrades } from './utils/upgrader.js';
import { confirmUpgrade, promptUpgradeActions, promptUpgradeStrategy } from './utils/prompts.js';

vi.mock('./utils/analyzer.js', () => ({ analyzeProject: vi.fn() }));
vi.mock('./utils/registry.js', () => ({ resolveReactVersion: vi.fn() }));
vi.mock('./utils/upgrader.js', () => ({
  applyFixMode: vi.fn(),
  applyUpgrades: vi.fn(),
  collectCompanionUpgrades: vi.fn(() => []),
  collectNewPeerDependencies: vi.fn(() => []),
}));
vi.mock('./utils/prompts.js', () => ({
  promptReactVersion: vi.fn(),
  promptUpgradeStrategy: vi.fn(),
  promptUpgradeActions: vi.fn(),
  confirmUpgrade: vi.fn(),
}));
vi.mock('./ui/messages.js', () => ({
  displayError: vi.fn(),
  displayInfo: vi.fn(),
  displaySuccess: vi.fn(),
  displayWarning: vi.fn(),
}));
vi.mock('./ui/report.js', () => ({ renderReport: vi.fn(() => 'report') }));
vi.mock('./ui/json.js', () => ({ outputJson: vi.fn() }));

function makeDependency(overrides: Partial<DependencyAnalysis> = {}): DependencyAnalysis {
  return {
    name: 'react-select',
    declaredRange: '^5.8.0',
    installedVersion: '5.8.0',
    versionSource: 'node_modules',
    status: 'incompatible',
    supportedReactRange: '^16.8.0 || ^17.0.0 || ^18.0.0',
    nearestCompatibleVersion: '5.9.0',
    latestCompatibleVersion: '5.10.2',
    latestVersion: '5.10.2',
    latestVersionStatus: 'compatible',
    dependencyType: 'dependencies',
    requiredUpgradesForNearest: [],
    requiredUpgradesForLatest: [],
    requiredUpgradesForLatestCompatible: [],
    warnings: [],
    ...overrides,
  };
}

function makeResult(overrides: Partial<AnalysisResult> = {}): AnalysisResult {
  const dependencies = overrides.dependencies ?? [makeDependency()];
  return {
    targetReactVersion: '19.2.0',
    currentReactVersion: '18.2.0',
    currentReactRange: '^18.2.0',
    dependencies,
    hasIncompatible: dependencies.some(dep => dep.status === 'incompatible'),
    hasUnknown: false,
    warnings: [],
    ...overrides,
  };
}

const baseOptions: CLIOptions = {
  react: '19',
  includeDev: false,
  includeOptional: false,
  json: false,
  concurrency: 4,
  cache: false,
  refresh: false,
  compact: false,
  aiPrompt: true,
  strict: false,
  includePrerelease: false,
  engineCheck: false,
  dryRun: false,
  deep: false,
  deepDepth: 4,
  workspaces: false,
  projectPath: process.cwd(),
};

const originalIsTTY = process.stdin.isTTY;

function setInteractive(value: boolean): void {
  Object.defineProperty(process.stdin, 'isTTY', {
    value,
    configurable: true,
  });
}

beforeAll(() => {
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
});

beforeEach(() => {
  vi.mocked(resolveReactVersion).mockResolvedValue('19.2.0');
  vi.mocked(analyzeProject).mockResolvedValue(makeResult());
  vi.mocked(applyFixMode).mockReturnValue([
    {
      packageName: 'react-select',
      action: 'nearest-compatible',
      targetVersion: '5.9.0',
    },
  ]);
  vi.mocked(applyUpgrades).mockResolvedValue({
    success: true,
    updatedPackages: ['react-select'],
    skippedPackages: [],
  });
  vi.mocked(promptUpgradeStrategy).mockResolvedValue('nearest');
  vi.mocked(promptUpgradeActions).mockResolvedValue([]);
  vi.mocked(confirmUpgrade).mockResolvedValue(true);
  setInteractive(false);
});

afterEach(() => {
  setInteractive(Boolean(originalIsTTY));
  vi.clearAllMocks();
});

describe('run', () => {
  it('rejects --json combined with --fix', async () => {
    await expect(run({ ...baseOptions, json: true, fix: 'nearest' })).rejects.toThrow(
      '--fix cannot be combined with --json'
    );
  });

  it('requires --react when the terminal is not interactive', async () => {
    await expect(run({ ...baseOptions, react: undefined })).rejects.toThrow(
      '--react <version> is required in non-interactive environments'
    );
  });

  it('returns success when all packages are compatible', async () => {
    vi.mocked(analyzeProject).mockResolvedValue(
      makeResult({ dependencies: [makeDependency({ status: 'compatible' })] })
    );

    await expect(run(baseOptions)).resolves.toBe(ExitCode.SUCCESS);
  });

  it('fails in strict mode when warnings or unknown checks remain', async () => {
    vi.mocked(analyzeProject).mockResolvedValue(
      makeResult({
        dependencies: [makeDependency({ status: 'compatible' })],
        hasUnknown: true,
        warnings: [{ packageName: 'broken-pkg', message: 'HTTP 500' }],
      })
    );

    await expect(run({ ...baseOptions, strict: true })).resolves.toBe(ExitCode.INCOMPATIBLE);
  });

  it('fails in strict mode when override warnings remain', async () => {
    vi.mocked(analyzeProject).mockResolvedValue(
      makeResult({
        dependencies: [makeDependency({ status: 'compatible' })],
        overrideWarnings: [
          {
            packageName: 'react-select',
            message: 'Override pins react-select to 5.8.0.',
          },
        ],
      })
    );

    await expect(run({ ...baseOptions, strict: true })).resolves.toBe(ExitCode.INCOMPATIBLE);
  });

  it('returns the incompatible exit code in non-interactive report mode', async () => {
    await expect(run(baseOptions)).resolves.toBe(ExitCode.INCOMPATIBLE);
  });

  it('returns an incompatible exit code for peer conflicts that cannot be fixed', async () => {
    vi.mocked(analyzeProject).mockResolvedValue(
      makeResult({
        dependencies: [makeDependency({ status: 'compatible' })],
        hasIncompatible: true,
        peerConflicts: [
          {
            peerName: 'react-intl',
            packages: [
              { packageName: 'widget-a', requiredRange: '^7.0.0' },
              { packageName: 'widget-b', requiredRange: '^8.0.0' },
            ],
            message: 'Incompatible peer ranges',
          },
        ],
      })
    );

    await expect(run(baseOptions)).resolves.toBe(ExitCode.INCOMPATIBLE);
  });

  it('applies auto-fixes and returns success when every package is upgraded', async () => {
    await expect(run({ ...baseOptions, fix: 'nearest' })).resolves.toBe(ExitCode.SUCCESS);
    expect(applyUpgrades).toHaveBeenCalled();
  });

  it('does not write or install during a dry run', async () => {
    await expect(run({ ...baseOptions, fix: 'nearest', dryRun: true })).resolves.toBe(
      ExitCode.SUCCESS
    );
    expect(applyUpgrades).not.toHaveBeenCalled();
  });

  it('requires --fix when --dry-run is set', async () => {
    await expect(run({ ...baseOptions, dryRun: true })).rejects.toThrow('--dry-run requires --fix');
  });

  it('returns the incompatible exit code when an auto-fix target is unavailable', async () => {
    vi.mocked(applyFixMode).mockReturnValue([
      { packageName: 'react-select', action: 'skip', targetVersion: null },
    ]);

    await expect(run({ ...baseOptions, fix: 'nearest' })).resolves.toBe(ExitCode.INCOMPATIBLE);
  });

  it('returns the error exit code when install fails', async () => {
    vi.mocked(applyUpgrades).mockResolvedValue({
      success: false,
      updatedPackages: [],
      skippedPackages: [],
    });

    await expect(run({ ...baseOptions, fix: 'nearest' })).resolves.toBe(ExitCode.ERROR);
  });

  it('returns the incompatible exit code when a range cannot be rewritten', async () => {
    vi.mocked(applyUpgrades).mockResolvedValue({
      success: true,
      updatedPackages: [],
      skippedPackages: ['react-select'],
    });

    await expect(run({ ...baseOptions, fix: 'nearest' })).resolves.toBe(ExitCode.INCOMPATIBLE);
  });

  it('returns success after a successful interactive upgrade', async () => {
    setInteractive(true);

    await expect(run(baseOptions)).resolves.toBe(ExitCode.SUCCESS);
    expect(promptUpgradeStrategy).toHaveBeenCalled();
    expect(confirmUpgrade).toHaveBeenCalled();
    expect(applyUpgrades).toHaveBeenCalled();
  });

  it('returns the incompatible exit code when the user skips upgrades', async () => {
    setInteractive(true);
    vi.mocked(promptUpgradeStrategy).mockResolvedValue('skip');

    await expect(run(baseOptions)).resolves.toBe(ExitCode.INCOMPATIBLE);
  });

  it('returns the incompatible exit code when the confirmation is declined', async () => {
    setInteractive(true);
    vi.mocked(confirmUpgrade).mockResolvedValue(false);

    await expect(run(baseOptions)).resolves.toBe(ExitCode.INCOMPATIBLE);
  });

  it('supports the individual review flow', async () => {
    setInteractive(true);
    vi.mocked(promptUpgradeStrategy).mockResolvedValue('review');
    vi.mocked(promptUpgradeActions).mockResolvedValue([
      {
        packageName: 'react-select',
        action: 'latest',
        targetVersion: '5.10.2',
      },
    ]);

    await expect(run(baseOptions)).resolves.toBe(ExitCode.SUCCESS);
    expect(promptUpgradeActions).toHaveBeenCalled();
  });

  it('validates the concurrency limit', async () => {
    await expect(run({ ...baseOptions, concurrency: 0 })).rejects.toThrow(
      '--concurrency must be a number between 1 and 64'
    );
  });
});

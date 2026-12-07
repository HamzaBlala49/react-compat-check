<p align="center">
  <a href="https://hamzablala49.github.io/react-compat-check/">
    <img
      src="https://raw.githubusercontent.com/HamzaBlala49/react-compat-check/main/docs/assets/icon-512.png"
      width="112"
      alt="react-compat-check logo"
    />
  </a>
</p>

<h1 align="center">react-compat-check</h1>

<p align="center">
  Pre-flight React dependency compatibility checks for single projects and monorepos.
</p>

<p align="center">
  <a href="https://github.com/HamzaBlala49/react-compat-check/actions/workflows/ci.yml">
    <img src="https://github.com/HamzaBlala49/react-compat-check/actions/workflows/ci.yml/badge.svg" alt="CI" />
  </a>
  <a href="https://www.npmjs.com/package/react-compat-check">
    <img src="https://img.shields.io/npm/v/react-compat-check.svg" alt="npm version" />
  </a>
  <a href="https://www.npmjs.com/package/react-compat-check?activeTab=versions">
    <img src="https://img.shields.io/npm/v/react-compat-check/beta.svg" alt="npm beta" />
  </a>
  <a href="LICENSE">
    <img src="https://img.shields.io/badge/License-MIT-yellow.svg" alt="MIT license" />
  </a>
</p>

<p align="center">
  <a href="https://raw.githubusercontent.com/HamzaBlala49/react-compat-check/main/docs/assets/screenshot-report.png">
    <img
      src="https://raw.githubusercontent.com/HamzaBlala49/react-compat-check/main/docs/assets/screenshot-report.png"
      width="49%"
      alt="Compatibility report with compatible and incompatible React packages"
    />
  </a>
  <a href="https://raw.githubusercontent.com/HamzaBlala49/react-compat-check/main/docs/assets/screenshot-workspace.png">
    <img
      src="https://raw.githubusercontent.com/HamzaBlala49/react-compat-check/main/docs/assets/screenshot-workspace.png"
      width="49%"
      alt="Workspace compatibility report with root package manager overrides"
    />
  </a>
</p>

<p align="center">
  <a href="https://raw.githubusercontent.com/HamzaBlala49/react-compat-check/main/docs/assets/screenshot-ai-prompt.png">
    <img
      src="https://raw.githubusercontent.com/HamzaBlala49/react-compat-check/main/docs/assets/screenshot-ai-prompt.png"
      width="100%"
      alt="Manual review section with a copy-ready AI prompt"
    />
  </a>
</p>

A CLI tool to analyze React project dependencies and determine compatibility with a target React version.

React upgrades usually fail at the dependency layer before code migration starts. It checks the React peer dependency range of every React-related package, shows which packages need attention, suggests upgrade targets, and can apply the upgrades for you.

It is a pre-flight check for dependencies, not a full migration tool. Use it before framework upgrade guides, codemods, and tests.

[Landing page](https://hamzablala49.github.io/react-compat-check/) · [Changelog](CHANGELOG.md) · [GitHub](https://github.com/HamzaBlala49/react-compat-check) · [npm](https://www.npmjs.com/package/react-compat-check)

> **Beta:** the next release is `1.5.0-beta.0`. Try it with `npx react-compat-check@beta`. The stable `latest` release remains `1.0.2` until the beta is validated.

## Highlights

- Color-coded, responsive terminal report with status symbols and narrow-terminal support
- Exact installed versions from `node_modules` (falls back to the declared range)
- Nearest compatible and latest compatible upgrade targets
- Companion dependency detection (for example `react-final-form` → `final-form`)
- Strategy-first interactive flow instead of one prompt per package
- Manual review guidance with official docs links and a copy-ready AI prompt when npm metadata cannot confirm support
- Version-specific npm links and patch/minor/major labels for every suggested target
- Node engine checks for suggested targets, with `--no-engine-check` to skip the extra requests
- `@types/react` and `@types/react-dom` major-version checks when `--include-dev` is enabled
- New peer dependency detection, in addition to companion upgrades
- Framework detection with upgrade-guide links for Next.js, Remix, Vite, Astro, Gatsby, and React Native
- Lockfile-based version resolution when `node_modules` is missing, including Bun's text `bun.lock`
- Opt-in `--deep` scan for transitive React conflicts
- Peer dependency conflict detection between upgrade targets
- Reads npm `overrides`, Yarn `resolutions`, and pnpm overrides, and warns when they may block a fix
- `--dry-run` previews and automatic `package.json` restore when install fails
- Monorepo support with `--workspaces`, single-workspace reports, aggregate output, and one root install
- Machine-readable JSON output for CI, including `--strict` mode
- Fast registry access: abbreviated npm metadata, gzip, bounded concurrency, retries, and a local cache
- Interactive upgrades return exit code `0` only when the upgrade succeeds

## Installation

```bash
# Run the stable release directly with npx
npx react-compat-check

# Try the beta release
npx react-compat-check@beta

# Or install globally
npm install -g react-compat-check

# Also works with yarn, pnpm, and bun
yarn dlx react-compat-check
pnpm dlx react-compat-check
bunx react-compat-check
```

## Examples

Ready-to-run fixtures live in [`examples/`](examples/). They cover a single app, a deep transitive conflict, npm workspaces, Bun lockfiles, npm/Yarn/pnpm overrides, aliases, and every CLI flag.

```bash
npm run build
bash examples/manual-test.sh
node examples/verify-cli.mjs
```

See [`examples/README.md`](examples/README.md) for the full manual checklist and expected output. The verify script asserts 41 CLI behaviors, including an isolated real `--fix` install and deep scans when `examples/deep-app/node_modules` is installed.

### Why not just `npm outdated`?

`npm outdated` tells you what is newer. It does not tell you whether an update supports React 19, whether the latest release dropped React support, or whether companion packages need to move together. `react-compat-check` focuses on that compatibility layer.

## Usage

### Interactive mode

Run the command in your React project directory:

```bash
npx react-compat-check
```

The tool will:

1. Ask you to select a target React version.
2. Read your dependencies and installed package metadata.
3. Check each React-related package against the target version.
4. Show a report with compatible, incompatible, and unknown packages.
5. Offer a single upgrade strategy: nearest compatible, latest compatible, review individually, or skip.
6. Apply the selected upgrades and run your package manager's install command.

### Non-interactive mode

Specify the React version directly:

```bash
npx react-compat-check --react 19
```

Accepted version formats:

- Major: `18`, `19`
- Minor: `18.2`
- Exact: `18.2.0`

The interactive picker lists stable releases. You can pass an exact prerelease with `--react`, but results may be conservative because package peer ranges often target specific RC builds.

### Command line options

| Option                 | Description                                                       |
| ---------------------- | ----------------------------------------------------------------- |
| `--react <version>`    | Target React version to check compatibility against               |
| `--include-dev`        | Include `devDependencies` in analysis                             |
| `--include-optional`   | Include `optionalDependencies` in analysis                        |
| `--json`               | Output results as JSON (machine-readable, report-only)            |
| `--fix <mode>`         | Auto-fix mode: `nearest`, `latest` (latest compatible), or `none` |
| `--concurrency <n>`    | Maximum concurrent npm registry requests (default: `8`)           |
| `--no-cache`           | Disable the registry disk cache                                   |
| `--refresh`            | Ignore cached registry metadata and fetch fresh data              |
| `--compact`            | Print one line per package instead of a table                     |
| `--no-ai-prompt`       | Hide the AI review prompt for packages needing manual review      |
| `--strict`             | Fail with exit code `1` when warnings, overrides, or unknowns remain |
| `--include-prerelease` | Allow prerelease React versions and package targets               |
| `--no-engine-check`    | Skip Node engine checks for suggested target versions             |
| `--deep`               | Scan installed transitive dependencies for React peer conflicts   |
| `--deep-depth <n>`     | Maximum dependency depth for `--deep` (default: `4`)              |
| `--dry-run`            | Preview `--fix` changes without writing or installing             |
| `--workspaces`         | Analyze every workspace package from the monorepo root            |
| `--workspace <name>`   | Analyze one workspace by package name or relative path            |
| `--path <directory>`   | Project directory to analyze (default: current directory)         |
| `-V, --version`        | Print the CLI version                                             |
| `-h, --help`           | Display help with examples                                        |

> `--json` cannot be combined with `--fix`. JSON output is intended for reporting. Run the report and the auto-fix as separate commands.

### Examples

```bash
# Check compatibility with React 19
npx react-compat-check --react 19

# Include devDependencies
npx react-compat-check --react 18 --include-dev --include-optional

# Output JSON for CI/CD
npx react-compat-check --react 19 --json > compatibility-report.json

# Upgrade to the nearest compatible versions
npx react-compat-check --react 19 --fix=nearest

# Upgrade to the latest versions that support the target React version
npx react-compat-check --react 19 --fix=latest

# Compact output for CI logs
npx react-compat-check --react 19 --compact

# Fail CI on warnings or unknown checks too
npx react-compat-check --react 19 --json --strict

# Check an exact prerelease
npx react-compat-check --react 19.0.0-rc.1 --include-prerelease

# Scan installed transitive dependencies
npx react-compat-check --react 19 --deep --include-dev

# Preview fixes without writing or installing
npx react-compat-check --react 19 --fix=nearest --dry-run

# Check every workspace in a monorepo
npx react-compat-check --react 19 --workspaces

# Check one workspace with the full detailed report
npx react-compat-check --react 19 --workspace packages/app

# Preview upgrades across all workspaces
npx react-compat-check --react 19 --workspaces --fix=nearest --dry-run

# Analyze another project directory
npx react-compat-check --path ../my-app --react 19
```

### Recommended upgrade workflow

1. Run a read-only report first:

   ```bash
   npx react-compat-check --react 19 --fix=none
   ```

2. Review incompatible packages and any **Manual review needed** items.
3. Create a branch and apply the safe upgrades:

   ```bash
   git switch -c chore/react-19-upgrade
   npx react-compat-check --react 19 --fix=nearest
   ```

4. Follow your framework's official upgrade guide and any required codemods.
5. Run your test suite and smoke-test the app.
6. Upgrade React itself when the dependency graph is ready.

## Output

### Terminal report

```text
React Compatibility Report
Current React 18.2.0 (^18.2.0) → Target 19.2.0   Node 22.12.0

✓ 12 compatible   ✗ 9 incompatible
9 packages can be upgraded to a compatible version.

PACKAGE                           INSTALLED      STATUS             FIX (NEAREST / LATEST)
────────────────────────────────  ─────────────  ─────────────────  ─────────────────────────
@tanstack/react-query             5.17.0         ✗ incompatible     → 5.52.1 / 5.108.6
react-final-form                  6.5.9          ✗ incompatible     → 7.0.0 / 7.0.1 +1
react-select                      5.8.0          ✗ incompatible     → 5.9.0 / 5.10.2
react-router-dom                  6.20.0         ✓ compatible       —

Companion upgrades (nearest)
  • final-form 4.20.0 → ^4.21.0 (required by react-final-form)

Upgrade links
  react-final-form
    nearest 7.0.0 (major) https://www.npmjs.com/package/react-final-form/v/7.0.0
    latest  7.0.1 (major) https://www.npmjs.com/package/react-final-form/v/7.0.1
  react-select
    nearest 5.9.0 (minor) https://www.npmjs.com/package/react-select/v/5.9.0
    latest  5.10.2 (minor) https://www.npmjs.com/package/react-select/v/5.10.2

Next: use --fix=nearest or --fix=latest to apply compatible upgrades automatically.
```

On narrower terminals the report switches to a stacked layout:

```text
✗ react-select 5.8.0
  React support: ^16.8.0 || ^17.0.0 || ^18.0.0
  Fix: → 5.9.0 / 5.10.2
  Latest: 5.10.2
```

### Status symbols

- `✓` **Compatible** — the installed version supports the target React version.
- `✗` **Incompatible** — the installed version does not support the target React version.
- `?` **Unknown** — the package could not be checked (for example, a registry error).

Status is conveyed by both symbol and text, not color alone.

### Latest compatible vs. latest published

The **latest compatible** version is the highest published version that declares support for the target React version. It is not necessarily the same as the npm `latest` tag.

- `--fix=nearest` upgrades to the lowest version that supports the target React version.
- `--fix=latest` upgrades to the highest version that supports the target React version.
- The tool never silently falls back to a release that does not declare support for the target React version.

If the npm `latest` tag points to an incompatible release, the report notes it, but it is not used as a fix target.

Each suggested target includes:

- A patch / minor / major label.
- A link to its npm version page.
- A Node engine warning when `engines.node` does not satisfy the current Node version.

### Node engine checks

The CLI checks `engines.node` for the versions it suggests, not for every dependency. If a target requires a newer Node version, you see a warning such as:

```text
Target 16.5.0 requires Node >=20.9.0, current Node is 18.19.0.
```

This uses the version-specific registry manifest and is cached. Disable the extra checks with:

```bash
npx react-compat-check --react 19 --no-engine-check
```

### Type definitions

`@types/react` and `@types/react-dom` do not declare React as a peer dependency, so they are checked separately when `--include-dev` is enabled:

- `@types/react@19.x` matches React 19.
- `@types/react@18.x` is reported as incompatible with React 19.
- The report suggests the nearest and latest target-major versions.

### New peer dependencies

Companion upgrades cover packages that already exist in your project. The report also lists **new peer dependencies** required by a target version, for example:

```text
New peer dependencies (nearest)
  • react-intl ^7.0.0 (required by react-widget)
```

These packages are not installed automatically. Add them before or during the upgrade.

### Lockfile resolution

When `node_modules` is missing, the CLI resolves installed versions from the nearest supported lockfile:

1. `package-lock.json`
2. `pnpm-lock.yaml`
3. `yarn.lock`
4. `bun.lock` (Bun's text lockfile)

`node_modules` always wins when present. The resolved source appears in the report and as `versionSource: "lockfile"` in JSON. Binary `bun.lockb` files are not read; Bun v1.2+ writes `bun.lock` by default.

### Deep transitive scan

By default the CLI checks direct dependencies only. To scan the installed dependency tree:

```bash
npx react-compat-check --react 19 --deep --include-dev
```

- Uses local `node_modules` only; no extra registry requests.
- Default depth is `4`; change it with `--deep-depth <n>`.
- Reports transitive React peer conflicts with the dependency chain.
- Transitive conflicts are **not fixed automatically**. Use package-manager `overrides` / `resolutions`, dedupe, or migrate the parent package.

### Peer conflicts

For direct packages being upgraded, the CLI checks whether their new peer requirements conflict with each other:

```text
Peer dependency conflicts
  ! react-intl
    widget-a requires ^7.0.0
    widget-b requires ^8.0.0
```

This catches common peer-range conflicts before install. It is not a full npm peer resolver, and it currently evaluates the default nearest targets.

### Package manager overrides

The CLI reads dependency overrides from the package manager configuration that applies to the project:

- npm: `overrides` in `package.json`
- Yarn: `resolutions` in `package.json`
- pnpm: `overrides` in `pnpm-workspace.yaml` (pnpm 10.5+) or `pnpm.overrides` in `package.json`

They appear in the terminal report and in JSON:

```text
Package manager overrides
  These rules can pin installed versions and limit automatic fixes.
  • react-select → 5.8.0 (npm, package.json)
  • react → 18.2.0 (npm · transitive, package.json)
    selector: chart-lib > react

  ! react-select: Override "react-select" pins react-select to 5.8.0; suggested 5.9.0 / 5.10.2 are outside that range, so --fix may not change the installed version.
```

This is a **read-only** feature. The CLI does not modify `overrides` or `resolutions`. If an override pins a package outside the suggested target, the warning tells you to update or remove the override before running `--fix`.

When running `--workspace` or `--workspaces`, overrides are read from the monorepo root because that is where npm, Yarn, and pnpm apply them.

### Dry run and rollback

Preview an auto-fix without changing files:

```bash
npx react-compat-check --react 19 --fix=nearest --dry-run
```

`--dry-run` requires `--fix=nearest` or `--fix=latest` and does not write `package.json` or run install.

For real fixes, the CLI backs up `package.json` before writing. If install fails, it restores the backup automatically.

### Manual review and AI prompt

Sometimes npm metadata is not enough to decide whether a package works with the target React version. This happens when:

- The latest published version removed or never declared a `react` / `react-dom` peer dependency.
- The latest published version declares a peer range that excludes the target React version.
- No published version newer than the installed one declares support for the target React version.

In those cases the report adds a **Manual review needed** section with the official documentation link and a copy-ready AI prompt:

```text
Manual review needed
  ! react-select 5.8.0
    Latest published version 5.11.0 does not declare a react/react-dom peer range in the registry metadata, so compatibility cannot be verified.
    Docs: https://react-select.com

AI review prompt (copy/paste):
  Review the following npm packages for compatibility with React 19.2.0.
  ...
```

The prompt asks the AI assistant to check the official documentation, changelog, and release notes, recommend a target version, list companion upgrades, cite sources, and explicitly say when support is not documented. This avoids pretending that unverified compatibility is confirmed.

Use `--no-ai-prompt` if you only want the warning and documentation links without the prompt. JSON output always includes `manualReview` and `aiReviewPrompt` for automation.

### Companion dependencies

Some packages require a newer version of a companion package when upgraded:

```text
Companion upgrades (nearest)
  • final-form 4.20.10 → ^5.0.0 (required by react-final-form)
```

Companion upgrades are deduplicated. When multiple packages require the same companion, the highest minimum version wins and all parent packages are preserved.

## Interactive upgrade flow

After the report, choose one strategy:

```text
? How do you want to resolve 9 incompatible packages?
❯ Upgrade all to nearest compatible (9 packages)
  Upgrade all to latest compatible (9 packages)
  Review packages individually
  Skip upgrades and keep the report
```

If you choose **Review packages individually**, you can select nearest, latest compatible, or skip per package.

Before applying anything, the tool shows the main packages and companion packages that will change and asks for confirmation.

## Exit codes

| Code | Meaning                                                                                                                                   |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `0`  | All dependencies are compatible, or every selected upgrade completed successfully                                                         |
| `1`  | Incompatible dependencies remain, no compatible target was found, the user skipped/cancelled, or `--strict` found warnings, override warnings, or unknown checks |
| `2`  | Runtime, network, install, or validation error                                                                                            |

A successful interactive upgrade now exits with `0`. Previously it exited with `1` even when the upgrade succeeded.

## CI/CD integration

Use `--json` for machine-readable output:

```bash
npx react-compat-check --react 19 --json > compatibility-report.json
```

Because JSON output is report-only, keep fixes as a separate step:

```bash
npx react-compat-check --react 19 --json || true
npx react-compat-check --react 19 --fix=nearest
```

Use exit codes to fail a pipeline when incompatible packages remain:

```bash
npx react-compat-check --react 19 --fix=none || exit 1
```

### Strict mode

By default, unknown checks, warnings, and override warnings are reported but do not fail unless an incompatible package is found. For a hard CI gate:

```bash
npx react-compat-check --react 19 --json --strict
```

`--strict` returns exit code `1` when any of these remain:

- Unknown package checks.
- Analysis warnings.
- Override warnings that suggest a fix may be blocked.
- Manual-review items.
- Incompatible packages.

### JSON output

```json
{
  "schemaVersion": 2,
  "targetReactVersion": "19.2.0",
  "nodeVersion": "22.12.0",
  "lockfile": "package-lock.json",
  "currentReact": {
    "version": "18.2.0",
    "range": "^18.2.0"
  },
  "frameworks": [],
  "summary": {
    "total": 17,
    "compatible": 8,
    "incompatible": 9,
    "unknown": 0,
    "withRequiredUpgrades": 2,
    "manualReviewNeeded": 0,
    "withNewPeerDependencies": 0,
    "transitiveTotal": 0,
    "transitiveIncompatible": 0,
    "transitiveUnknown": 0,
    "peerConflictCount": 0,
    "overrideCount": 1,
    "overrideWarningCount": 1
  },
  "hasIncompatible": true,
  "hasUnknown": false,
  "hasRequiredUpgrades": true,
  "warnings": [],
  "manualReview": [],
  "aiReviewPrompt": null,
  "transitiveDependencies": [],
  "peerConflicts": [],
  "overrides": [
    {
      "packageName": "react-select",
      "version": "5.8.0",
      "manager": "npm",
      "selector": "react-select",
      "source": "package.json",
      "scope": "direct"
    }
  ],
  "overrideWarnings": [
    {
      "packageName": "react-select",
      "message": "Override \"react-select\" pins react-select to 5.8.0; suggested 5.9.0 / 5.10.2 are outside that range, so --fix may not change the installed version."
    }
  ],
  "dependencies": [
    {
      "name": "react-final-form",
      "declaredRange": "^6.5.9",
      "installedVersion": "6.5.9",
      "versionSource": "node_modules",
      "kind": "library",
      "status": "incompatible",
      "supportedReactRange": "^16.8.0 || ^17.0.0 || ^18.0.0",
      "nearestCompatibleVersion": "7.0.0",
      "latestCompatibleVersion": "7.0.1",
      "latestVersion": "7.0.1",
      "latestSupportedReactRange": "^16.8.0 || ^17.0.0 || ^18.0.0 || ^19.0.0",
      "latestVersionStatus": "compatible",
      "nearestCompatibleImpact": "major",
      "latestCompatibleImpact": "major",
      "latestVersionImpact": "major",
      "nearestCompatibleDocsUrl": "https://www.npmjs.com/package/react-final-form/v/7.0.0",
      "latestCompatibleDocsUrl": "https://www.npmjs.com/package/react-final-form/v/7.0.1",
      "latestVersionDocsUrl": "https://www.npmjs.com/package/react-final-form/v/7.0.1",
      "nearestCompatibleNodeRange": ">=18",
      "nearestCompatibleNodeCompatible": true,
      "latestCompatibleNodeRange": ">=18",
      "latestCompatibleNodeCompatible": true,
      "homepageUrl": "https://final-form.org/react",
      "repositoryUrl": "https://github.com/final-form/react-final-form",
      "manualReview": null,
      "dependencyType": "dependencies",
      "requiredUpgradesForNearest": [
        {
          "name": "final-form",
          "currentVersion": "4.20.10",
          "requiredVersion": "^5.0.0",
          "requiredBy": ["react-final-form"]
        }
      ],
      "requiredUpgradesForLatest": [],
      "requiredUpgradesForLatestCompatible": [],
      "newPeerDependenciesForNearest": [],
      "newPeerDependenciesForLatest": [],
      "newPeerDependenciesForLatestCompatible": [],
      "warnings": []
    }
  ]
}
```

When a package needs manual review, `manualReview` contains its reasons and documentation links, and `aiReviewPrompt` contains the full copy-ready prompt. Otherwise `manualReview` is empty and `aiReviewPrompt` is `null`.

With `--deep`, `transitiveDependencies` contains installed transitive React conflicts. `peerConflicts` contains incompatible peer ranges found between direct upgrade targets.

`overrides` lists the detected package manager overrides and `overrideWarnings` lists cases where an override may block a suggested fix or force React outside the target range. Each dependency also includes its matched `override` object, or `null` when no direct override applies.

When `--workspace <name>` is used, the single-project JSON also includes:

```json
{
  "workspace": {
    "name": "@acme/app",
    "path": "packages/app"
  },
  "rootPath": "/repo"
}
```

With `--json --workspaces`, the output is an aggregate report:

```json
{
  "schemaVersion": 2,
  "rootPath": "/repo",
  "targetReactVersion": "19.2.0",
  "summary": {
    "workspaces": 2,
    "compatible": 21,
    "incompatible": 2,
    "unknown": 0,
    "graphConflicts": 1
  },
  "hasIncompatible": true,
  "hasUnknown": false,
  "warnings": [],
  "workspaces": [
    {
      "name": "web",
      "path": "apps/web",
      "summary": {
        "compatible": 9,
        "incompatible": 2,
        "unknown": 0,
        "graphConflicts": 1
      },
      "report": {
        "schemaVersion": 2
      }
    }
  ]
}
```

Each entry under `workspaces` contains the full single-project report in `report`, plus its own summary.

## How it works

1. Reads your project's `package.json`.
2. With `--workspaces` or `--workspace`, detects workspace packages from `workspaces` or `pnpm-workspace.yaml` and selects all or one.
3. Reads npm overrides, Yarn resolutions, and pnpm overrides from the package manager root.
4. Reads installed packages from `node_modules` when available, or resolves versions from a supported lockfile as a fallback.
5. Fetches npm metadata for React-related packages using the abbreviated packument format.
6. Checks each package's `peerDependencies.react` (or `react-dom`) against the target React version.
7. Finds the nearest and latest compatible versions, their patch/minor/major impact, version links, and Node engine requirements.
8. Detects existing companion packages that need upgrading and peer dependencies that are missing from the project.
9. With `--deep`, walks installed node_modules for transitive React peer conflicts.
10. Detects peer range conflicts between direct upgrade targets.
11. Checks `@types/react` and `@types/react-dom` major versions when `--include-dev` is enabled.
12. Detects the framework in use and adds its official upgrade-guide link.
13. Flags packages that need manual review when npm metadata cannot confirm support, and generates a copy-ready AI prompt.
14. Displays the report and offers upgrade options.
15. Updates `package.json` (or every affected workspace `package.json`) and runs the detected package manager's install command, restoring files if install fails.

### Framework support

`react-compat-check` works at the dependency layer. It can scan any project whose packages publish React peer ranges, including Next.js, Remix, Vite, Create React App, Astro, Gatsby, and React Native projects.

It does **not** replace framework upgrade guides, codemods, or tests. It tells you which dependencies need attention before you follow those guides.

When a framework is detected from `package.json`, the terminal report and JSON include its name and upgrade-guide link. This is guidance only; the tool does not analyze framework code.

| Framework    | Dependency scan                                             | Framework-specific migration                                                     |
| ------------ | ----------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Next.js      | Yes — `next` is checked when it declares a React peer range | Not covered: App Router, Server Components, async params, caching, `next.config` |
| Remix        | Yes                                                         | Not covered: route and data APIs                                                 |
| Vite / CRA   | Yes                                                         | Not covered: build and plugin configuration                                      |
| Astro        | Yes, for React integration packages                         | Not covered: islands and integration configuration                               |
| Gatsby       | Yes                                                         | Not covered: Gatsby APIs and plugin behavior                                     |
| React Native | Partial — package peer ranges only                          | Not covered: native code, runtime APIs, or native build behavior                 |

#### Next.js

```bash
npx react-compat-check --react 19 --include-dev
```

- `next` itself is analyzed like any other dependency when it declares a React peer range.
- UI, state, form, and testing libraries with React peer dependencies are analyzed.
- `@types/react` does not declare a React peer range, so it is checked separately by major version when `--include-dev` is enabled.
- Next.js releases often declare a specific React 19 RC range. A Next.js version that only supports an RC will be marked incompatible with stable React 19. Upgrade Next.js and React together following the official guide.
- For example, `next@15.0.0` declares a React 19 RC peer range, so it is flagged when checking against stable React 19. A newer Next.js release is the actual fix.
- Use `--fix=nearest` when the framework itself is incompatible. `--fix=latest` may propose a major framework upgrade.
- This tool will not detect App Router, Server Component, async request API, caching behavior, or Node engine requirement changes. Check the Next.js upgrade guide for those.

### Monorepos and workspaces

Run the CLI from the monorepo root and let it discover workspace packages from:

- The `workspaces` field in the root `package.json` (array form or `{ "packages": [...] }`).
- The `packages` list in `pnpm-workspace.yaml`.

Workspace patterns support `*`, `**`, and `!` exclusions. Complex glob features are not supported, and detection stops at 500 packages.

#### Check every workspace

```bash
npx react-compat-check --react 19 --workspaces
```

This prints one aggregate report with a per-workspace row and an **Attention needed** section for incompatible packages, transitive conflicts, and peer conflicts:

```text
Workspace Compatibility Report
Root: /repo
Target React 19.2.0

✓ 24 compatible   ✗ 4 incompatible   ⚠ 1 graph conflict
6 workspaces · 2 need attention

WORKSPACE   PATH             COMPATIBLE  INCOMPATIBLE  UNKNOWN  GRAPH
──────────  ───────────────  ──────────  ────────────  ───────  ─────
web         apps/web                  9             2        0      1
ui          packages/ui              12             0        0      0
...

Attention needed
  web apps/web
    ✗ react-select 5.8.0 → 5.9.0 / 5.10.2
    ⚠ nested-widget 1.0.0 (transitive)
```

Use `--compact` for one line per workspace and `--json --workspaces` for an aggregate machine-readable report.

#### Check one workspace

```bash
npx react-compat-check --react 19 --workspace packages/app
# or by package name
npx react-compat-check --react 19 --workspace @acme/app
```

`--workspace` uses the normal detailed report and keeps the interactive upgrade flow. It matches either the package name in `package.json` or the workspace path relative to the root. When a fix is applied, the workspace `package.json` is updated and install runs once at the monorepo root so hoisted dependencies stay consistent.

#### Upgrade all workspaces

```bash
# Preview first
npx react-compat-check --react 19 --workspaces --fix=nearest --dry-run

# Apply
npx react-compat-check --react 19 --workspaces --fix=nearest
```

`--workspaces` is deliberately non-interactive. The CLI:

1. Analyzes each workspace sequentially while sharing the registry cache.
2. Updates every affected workspace `package.json`.
3. Runs one install from the monorepo root.
4. Restores every changed `package.json` if the install fails.

Use `--workspace <name>` when you want to review or confirm upgrades interactively.

Hoisted `node_modules` directories are supported. `workspace:`, `file:`, `link:`, and other non-registry ranges are scanned but skipped during automatic upgrades. The CLI does not align shared dependency ranges across workspaces; it fixes each workspace against the target React version.

Overrides and resolutions are read from the monorepo root, including `pnpm-workspace.yaml`, and appear once in the aggregate report with warnings when they may block a workspace fix.

### Performance

- Registry requests use npm's abbreviated metadata format and gzip/brotli compression.
- Requests are limited by `--concurrency` (default `8`).
- Requests have a timeout and retry transient failures with backoff.
- Registry metadata is cached on disk for one hour. Use `--refresh` to force fresh data or `--no-cache` to disable the disk cache.
- Node engine checks fetch version-specific manifests only for suggested targets, and those manifests are cached. Disable them with `--no-engine-check`.
- Lockfile resolution is a local read and is used only when `node_modules` is missing.
- When `node_modules` is present, packages without a React peer dependency are not fetched at all.
- `--deep` walks installed packages locally; it does not make additional registry requests.
- Workspaces are analyzed sequentially and share the registry cache, so repeated packages are fetched once.
- Repeated runs are typically much faster than the first run.

## Package manager detection

The tool detects the package manager from:

1. The `packageManager` field in `package.json`
2. Lockfiles:

| Lockfile              | Package Manager |
| --------------------- | --------------- |
| `pnpm-lock.yaml`      | pnpm            |
| `yarn.lock`           | yarn            |
| `bun.lockb`           | bun             |
| `bun.lock`            | bun             |
| `package-lock.json`   | npm             |
| `npm-shrinkwrap.json` | npm             |

## Limitations and scope

### Current support at a glance

| Area | Support |
| --- | --- |
| Direct React peer dependencies | Yes |
| `devDependencies` / `optionalDependencies` | With `--include-dev` / `--include-optional` |
| Installed transitive graph | `--deep` with `node_modules` present |
| Lockfiles | npm, pnpm, Yarn, and Bun's text `bun.lock` |
| Monorepos | npm/pnpm workspaces, aggregate and per-workspace reports |
| Overrides / resolutions | Read-only reporting and blocking warnings |
| Private registries and aliases | Not supported or partial |
| AST / codemods / framework migration | Not covered |

### Analysis scope

- By default, only **direct dependencies** in `package.json` are analyzed. `--deep` adds installed transitive packages, but does not fetch the full remote dependency graph.
- Deep scanning requires an installed `node_modules`. It reports transitive conflicts but does not auto-fix them.
- Only packages that declare `react` or `react-dom` as a peer dependency are analyzed, plus `@types/react` and `@types/react-dom` when `--include-dev` is enabled.
- `@types/react` and `@types/react-dom` are checked by major version only. TypeScript compiler compatibility and other type packages are not checked.
- `engines.node` is checked only for suggested target versions and is reported as a warning. It is not enforced.
- React itself is not upgraded; the target React version is used only for compatibility checking.
- React Native projects can be scanned at the dependency level, but native code, runtime APIs, and native build behavior are not analyzed.
- Compatibility is based on published peer dependency ranges. A package may work with a newer React version without declaring it yet.
- When npm metadata cannot confirm support, the report says **Manual review needed** and generates an AI review prompt instead of guessing. This is a safety choice, not proof that the package is incompatible.

### Lockfiles and registries

- Versions are resolved from `node_modules` first, then from `package-lock.json`, `pnpm-lock.yaml`, `yarn.lock`, or Bun's text `bun.lock`.
- Binary `bun.lockb` files are not read.
- Only the public npm registry (`registry.npmjs.org`) is used. Private registries, authentication, proxies, and offline mode are not supported; private packages usually appear as warnings.
- npm aliases (`npm:`), git URLs, tarballs, `catalog:`, and `workspace:`/`file:`/`link:` ranges are not reliably analyzed unless installed metadata is available. These non-registry ranges are skipped during automatic upgrades, so `--fix` never rewrites them.

### Monorepos

- Workspace detection supports `workspaces` in `package.json`, `pnpm-workspace.yaml`, simple `*`/`**` patterns, and `!` exclusions. Complex glob syntax and workspace aliases are not handled.
- `--workspaces` is report/aggregate-fix mode only and does not run the interactive per-package flow. Use `--workspace <name>` for interactive upgrades.
- Multi-workspace fixes update each affected workspace `package.json`, run one install from the monorepo root, and restore every changed file if install fails.
- Shared dependency ranges are not aligned across workspaces; each workspace is fixed independently against the target React version.

### Overrides, peers, and fixes

- npm `overrides`, Yarn `resolutions`, and pnpm overrides are read for reporting and warnings. They are not modified automatically, and their full effect on the installed graph is not simulated.
- If an override blocks a suggested target, update or remove the override manually before running `--fix`.
- Companion analysis uses declared ranges in `package.json`, not necessarily the exact installed companion version.
- Peer conflict detection evaluates the nearest upgrade targets only; it is not a full npm peer resolver. Use `npm ls` for the final installed graph.
- `--fix=nearest` picks the lowest version that supports the target React version. `--fix=latest` may cross major versions; prefer `nearest` for frameworks and review the diff.
- `--fix` backs up `package.json` and restores it if install fails. Keep the project under version control anyway.
- `--dry-run` requires `--fix=nearest` or `--fix=latest` and never writes `package.json` or runs install.

### Safety and CI

- Without `--strict`, unknown checks and warnings can still exit `0` if no **known** incompatibility was found. Use `--strict` for a hard CI gate.
- `--strict` treats unknown checks, analysis warnings, override warnings, and manual-review items as failures.
- The tool does not perform security, license, or vulnerability audits.

### Deferred and out of scope

Deferred candidates:

- Private registries, authentication, proxies, and offline mode.
- Full npm alias and git/tarball analysis.
- Binary `bun.lockb` reading.
- A full npm peer resolver and full override application.
- Security and license auditing.

Out of scope:

- AST parsing, codemods, and code analysis.
- Full framework migration such as Next.js App Router, Remix data APIs, or Gatsby APIs.
- Runtime behavior and native React Native analysis.

## Contributing

Contributions are welcome under the MIT license.

- Read [CONTRIBUTING.md](CONTRIBUTING.md) for setup, scripts, testing, and PR expectations.
- Follow [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
- Report vulnerabilities privately through [SECURITY.md](SECURITY.md), not a public issue.
- Use the issue forms for bugs and feature requests, and the pull request template for changes.

Before opening a PR:

```bash
npm run format
npm run lint
npm run typecheck
npm test
npm run build
npm run pack:check
```

CI runs on Linux and Windows for pull requests, tests macOS on `main`, covers Node 18, 20, and 22, and publishes releases with npm Trusted Publishing and provenance.

## Landing page

A static landing page lives in `docs/` and is ready for GitHub Pages. It uses plain HTML, CSS, and JavaScript with no build step.

```bash
# Preview locally
python3 -m http.server 8000 --directory docs
# Open http://localhost:8000
```

To deploy from GitHub:

1. Push the branch to GitHub.
2. Open **Settings → Pages**.
3. Choose **Deploy from a branch**.
4. Select `main` after merging (or the feature branch for a preview) and the `/docs` folder.
5. Save and wait for the Pages URL.

If you use a custom domain, update the canonical, Open Graph, and Twitter URLs in `docs/index.html`.

## License

MIT

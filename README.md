# react-compat-check

A CLI tool to analyze React project dependencies and determine compatibility with a target React version.

It checks the React peer dependency range of every React-related package, shows which packages need attention, suggests upgrade targets, and can apply the upgrades for you.

<p>
  <img src="https://raw.githubusercontent.com/HamzaBlala49/react-compat-check/main/assets/images/Screenshot_1.png" width="49%" />
  <img src="https://raw.githubusercontent.com/HamzaBlala49/react-compat-check/main/assets/images/Screenshot_2.png" width="49%" />
</p>

## Highlights

- Color-coded, responsive terminal report with status symbols and narrow-terminal support
- Exact installed versions from `node_modules` (falls back to the declared range)
- Nearest compatible and latest compatible upgrade targets
- Companion dependency detection (for example `react-final-form` → `final-form`)
- Strategy-first interactive flow instead of one prompt per package
- Machine-readable JSON output for CI
- Fast registry access: abbreviated npm metadata, gzip, bounded concurrency, retries, and a local cache
- Interactive upgrades return exit code `0` only when the upgrade succeeds

## Installation

```bash
# Run directly with npx (no installation required)
npx react-compat-check

# Or install globally
npm install -g react-compat-check

# Also works with yarn, pnpm, and bun
yarn dlx react-compat-check
pnpm dlx react-compat-check
bunx react-compat-check
```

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

### Command line options

| Option               | Description                                                       |
| -------------------- | ----------------------------------------------------------------- |
| `--react <version>`  | Target React version to check compatibility against               |
| `--include-dev`      | Include `devDependencies` in analysis                             |
| `--include-optional` | Include `optionalDependencies` in analysis                        |
| `--json`             | Output results as JSON (machine-readable, report-only)            |
| `--fix <mode>`       | Auto-fix mode: `nearest`, `latest` (latest compatible), or `none` |
| `--concurrency <n>`  | Maximum concurrent npm registry requests (default: `8`)           |
| `--no-cache`         | Disable the registry disk cache                                   |
| `--refresh`          | Ignore cached registry metadata and fetch fresh data              |
| `--compact`          | Print one line per package instead of a table                     |
| `--path <directory>` | Project directory to analyze (default: current directory)         |
| `-V, --version`      | Print the CLI version                                             |
| `-h, --help`         | Display help with examples                                        |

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

# Analyze another project directory
npx react-compat-check --path ../my-app --react 19
```

## Output

### Terminal report

```text
React Compatibility Report
Current React 18.2.0 (^18.2.0) → Target 19.2.0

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

| Code | Meaning                                                                                         |
| ---- | ----------------------------------------------------------------------------------------------- |
| `0`  | All dependencies are compatible, or every selected upgrade completed successfully               |
| `1`  | Incompatible dependencies remain, no compatible target was found, or the user skipped/cancelled |
| `2`  | Runtime, network, install, or validation error                                                  |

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

### JSON output

```json
{
  "schemaVersion": 2,
  "targetReactVersion": "19.2.0",
  "currentReact": {
    "version": "18.2.0",
    "range": "^18.2.0"
  },
  "summary": {
    "total": 17,
    "compatible": 8,
    "incompatible": 9,
    "unknown": 0,
    "withRequiredUpgrades": 2
  },
  "hasIncompatible": true,
  "hasUnknown": false,
  "hasRequiredUpgrades": true,
  "warnings": [],
  "dependencies": [
    {
      "name": "react-final-form",
      "declaredRange": "^6.5.9",
      "installedVersion": "6.5.9",
      "versionSource": "node_modules",
      "status": "incompatible",
      "supportedReactRange": "^16.8.0 || ^17.0.0 || ^18.0.0",
      "nearestCompatibleVersion": "7.0.0",
      "latestCompatibleVersion": "7.0.1",
      "latestVersion": "7.0.1",
      "latestVersionStatus": "compatible",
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
      "warnings": []
    }
  ]
}
```

## How it works

1. Reads your project's `package.json`.
2. Reads installed packages from `node_modules` when available. This gives exact installed versions and lets the tool skip registry requests for packages that are not React-related.
3. Fetches npm metadata for React-related packages using the abbreviated packument format.
4. Checks each package's `peerDependencies.react` (or `react-dom`) against the target React version.
5. Finds the nearest and latest compatible versions.
6. Detects existing companion packages that need upgrading.
7. Displays the report and offers upgrade options.
8. Updates `package.json` and runs the detected package manager's install command.

### Performance

- Registry requests use npm's abbreviated metadata format and gzip/brotli compression.
- Requests are limited by `--concurrency` (default `8`).
- Requests have a timeout and retry transient failures with backoff.
- Registry metadata is cached on disk for one hour. Use `--refresh` to force fresh data or `--no-cache` to disable the disk cache.
- When `node_modules` is present, packages without a React peer dependency are not fetched at all.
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

## Limitations

- Only analyzes packages that declare `react` or `react-dom` as a peer dependency.
- Uses the installed package's peer range when available; otherwise falls back to the declared range.
- Does not perform code analysis or AST parsing.
- Does not support React Native-specific analysis.
- Does not include framework-specific logic (Next.js, Remix, etc.).
- Does not upgrade React itself; the target React version is only used for compatibility checking.
- `workspace:`, `file:`, `link:`, and other non-registry ranges are skipped during upgrades instead of being rewritten.
- Companion analysis uses the ranges declared in `package.json`, not necessarily the exact installed companion version.
- Compatibility is based on published peer dependency ranges. A package may work with a newer React version without declaring it yet.

## License

MIT

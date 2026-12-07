# Manual examples

These fixtures are for manual CLI testing, not unit tests. They are not included in
the published npm package.

Build the CLI once from the repository root:

```bash
npm run build
```

Then run the commands below from the repository root. Most fixtures have a
`package-lock.json` and no `node_modules`, so they exercise lockfile fallback.

> Many commands intentionally exit with code `1` because incompatibilities remain.
> That is expected in report mode.

## Fixtures

| Fixture | What it demonstrates |
| --- | --- |
| `examples/basic-app` | Single project, compatible/incompatible packages, companion upgrades, Vite detection, `@types/react`, dev/optional dependencies, manual review, AI prompt |
| `examples/deep-app` | `--deep` transitive conflict (`reactstrap` → `react-popper`) — needs `npm install` |
| `examples/monorepo` | npm workspaces, aggregate report, `--workspace`, root overrides |
| `examples/bun-app` | Bun text `bun.lock` fallback without `node_modules` |
| `examples/engine-app` | Node engine warning and `--no-engine-check` |
| `examples/overrides/npm-app` | npm `overrides`, nested React override, blocking warning |
| `examples/overrides/yarn-app` | Yarn `resolutions`, `**/react` wildcard |
| `examples/overrides/pnpm-app` | pnpm `overrides` in `pnpm-workspace.yaml`, `parent>child:peer` and wildcard selectors |
| `examples/overrides/strict-app` | Override-only warning: non-strict succeeds, `--strict` fails |
| `examples/alias-app` | `npm:` alias skipped by `--fix` — run `node examples/alias-app/setup.js` first |

## Run all checks

```bash
bash examples/manual-test.sh
```

The script prints each command and its output. It also runs one successful
`--fix=nearest` install in an isolated temporary copy, so the committed fixtures
are never modified.

## Flags

### `--help` / `--version`

```bash
node dist/index.js --help
node dist/index.js --version
node dist/index.js -V
node dist/index.js -h
```

Expected: help includes the workspace examples; version is `1.5.0`.

### `--react <version>`

```bash
node dist/index.js --react 19.2.0 --path examples/basic-app
node dist/index.js --react 19 --path examples/basic-app
```

Expected: React 19.2.0 resolves to the exact release; `react-select` and
`react-final-form` are incompatible.

### `--include-dev`

```bash
node dist/index.js --react 19.2.0 --path examples/basic-app --include-dev --compact
```

Expected: `@types/react`, `@types/react-dom`, and `react-test-renderer` appear.
The `@types` packages report major-version mismatch warnings.

### `--include-optional`

```bash
node dist/index.js --react 19.2.0 --path examples/basic-app --include-optional --compact
```

Expected: `react-transition-group` is included and compatible.

### `--json`

```bash
node dist/index.js --react 19.2.0 --path examples/basic-app --json
```

Expected: schema version `2`, `lockfile: "package-lock.json"`, dependency
details, summary counts, and no `--fix` changes.

### `--fix=nearest --dry-run`

```bash
node dist/index.js --react 19.2.0 --path examples/basic-app --fix=nearest --dry-run
```

Expected: shows `react-select → 5.9.0`, `react-final-form → 7.0.0`, and
`final-form` companion output. No files change. A complete dry run exits `0`;
a dry run with skipped packages or remaining graph conflicts exits `1`.

### `--fix=latest --dry-run`

```bash
node dist/index.js --react 19.2.0 --path examples/basic-app --fix=latest --dry-run
```

Expected: shows the latest compatible targets instead of the nearest ones.

### `--fix=none`

```bash
node dist/index.js --react 19.2.0 --path examples/basic-app --fix=none
```

Expected: report only; no upgrade prompt.

### `--compact`

```bash
node dist/index.js --react 19.2.0 --path examples/basic-app --compact
```

Expected: one line per package.

### `--concurrency <n>`

```bash
node dist/index.js --react 19.2.0 --path examples/basic-app --concurrency 1
```

Expected: same report, slower registry requests.

### `--no-cache`

```bash
node dist/index.js --react 19.2.0 --path examples/basic-app --no-cache
```

Expected: same report; registry metadata is fetched without the disk cache.

### `--refresh`

```bash
node dist/index.js --react 19.2.0 --path examples/basic-app --refresh
```

Expected: same report; cached registry metadata is ignored.

### `--no-ai-prompt`

```bash
node dist/index.js --react 19.2.0 --path examples/basic-app \
  --include-dev --no-ai-prompt
```

Expected: the manual review section appears, but the copy-ready AI prompt does not.

### `--strict`

```bash
node dist/index.js --react 19.2.0 --path examples/overrides/strict-app
node dist/index.js --react 19.2.0 --path examples/overrides/strict-app --strict
```

Expected: the first command exits `0` with an information message about remaining
override warnings. The `--strict` command exits `1` and prints the strict-mode
warning.

### `--include-prerelease`

```bash
node dist/index.js --react 19.0.0-rc.1 --include-prerelease --path examples/basic-app
```

Expected: the RC target is accepted. Compare with the same command without
`--include-prerelease`.

### `--no-engine-check`

```bash
node dist/index.js --react 19.2.3 --path examples/engine-app
node dist/index.js --react 19.2.3 --path examples/engine-app --no-engine-check
```

Expected: the first run warns that the suggested `react-native` target requires a
newer Node version. The second run omits the `requires Node ...` warning.

### `--deep` / `--deep-depth`

```bash
cd examples/deep-app
npm install
node ../../dist/index.js --react 19.2.0 --deep --path .
node ../../dist/index.js --react 19.2.0 --deep --deep-depth 2 --path .
```

Expected: `reactstrap` is compatible, but transitive `react-popper@2.3.0` conflicts
with React 19. The conflict is reported, not auto-fixed.

### Validation errors

```bash
node dist/index.js --react 19.2.0 --path examples/basic-app --dry-run
node dist/index.js --react 19.2.0 --path examples/basic-app --json --fix=nearest
node dist/index.js --react 19.2.0 --path examples/monorepo --workspaces --workspace @example/web
node dist/index.js --react 19.2.0 --path examples/monorepo --workspace missing
```

Expected: each command exits with code `2` and explains the invalid combination or
missing workspace. `--dry-run` requires `--fix=nearest` or `--fix=latest`;
`--json` cannot be combined with `--fix`; workspace selection flags are mutually
exclusive.

### `--workspaces`

```bash
node dist/index.js --react 19.2.0 --workspaces --path examples/monorepo
node dist/index.js --react 19.2.0 --workspaces --compact --path examples/monorepo
node dist/index.js --react 19.2.0 --workspaces --json --path examples/monorepo
```

Expected: aggregate table/JSON with `@example/web` and `@example/ui`, plus the
root `react-select` override and its blocking warning.

### `--workspace <name>`

```bash
node dist/index.js --react 19.2.0 --workspace @example/web --path examples/monorepo
node dist/index.js --react 19.2.0 --workspace apps/web --path examples/monorepo
```

Expected: detailed single-workspace report, matching either package name or relative
path. The override source is shown as `../../package.json`.

### `--path <directory>`

```bash
node dist/index.js --react 19.2.0 --path examples/overrides/npm-app
```

Expected: analyzes the selected directory instead of `cwd`.

### `--workspaces --fix=nearest --dry-run`

```bash
node dist/index.js --react 19.2.0 --workspaces --fix=nearest --dry-run \
  --path examples/monorepo
```

Expected: a workspace plan with the root override warning; no files change.

## Features

### Lockfile resolution

```bash
node dist/index.js --react 19.2.0 --path examples/basic-app --json
node dist/index.js --react 19.2.0 --path examples/bun-app --json
```

Expected: `lockfile` is `package-lock.json` for the first project and `bun.lock`
for the second. `versionSource` is `lockfile` when `node_modules` is absent.

### Companion upgrades and new peers

```bash
node dist/index.js --react 19.2.0 --path examples/basic-app
```

Expected: `final-form 4.20.10 → ^5.0.0` is shown as a companion of
`react-final-form`.

### Framework detection

```bash
node dist/index.js --react 19.2.0 --path examples/basic-app
```

Expected: `Framework detected: Vite` with the official migration guide link.

### Package manager overrides

```bash
node dist/index.js --react 19.2.0 --path examples/overrides/npm-app
node dist/index.js --react 19.2.0 --path examples/overrides/yarn-app
node dist/index.js --react 19.2.0 --path examples/overrides/pnpm-app
```

Expected: a `Package manager overrides` section with the correct manager and source.
`react-select` warnings explain that `--fix` may not change the installed version.
Yarn shows the `**/react` wildcard; pnpm shows `selector: react-dom>react:peer`
and `@example/*`.

### Aliases are skipped by `--fix`

```bash
node examples/alias-app/setup.js
node dist/index.js --react 19.2.0 --path examples/alias-app
node dist/index.js --react 19.2.0 --fix=nearest --path examples/alias-app
git diff -- examples/alias-app/package.json
rm -rf examples/alias-app/node_modules
```

Expected: `react-select` is reported incompatible, then `--fix` prints
`Skipping react-select: non-registry range "npm:react-select@5.8.0"` and leaves
`package.json` unchanged.

### Monorepo root overrides

```bash
node dist/index.js --react 19.2.0 --workspaces --path examples/monorepo
```

Expected: the override appears once, with source `package.json`, and warns that
the `@example/web` fix may be blocked.

## Destructive `--fix` test

Never run this against a committed fixture. Copy it first:

```bash
rm -rf /tmp/react-compat-fix-example
cp -R examples/basic-app /tmp/react-compat-fix-example
node dist/index.js --react 19.2.0 --path /tmp/react-compat-fix-example --fix=nearest
```

Expected:

- `react-select` and `react-final-form` change in `package.json`.
- `final-form` companion changes.
- npm install runs.
- `final-form` and `react-select` upgrades are reflected in the file.
- On install failure, the original `package.json` is restored.

Check the changed file:

```bash
git diff --no-index examples/basic-app/package.json /tmp/react-compat-fix-example/package.json
```

## Interactive flow

Run without `--react` in a real terminal:

```bash
node dist/index.js --path /tmp/react-compat-fix-example
```

Expected:

- React version picker.
- Report.
- Strategy prompt: nearest / latest / review individually / skip.
- Confirmation before writing.
- Install and exit code `0` on success.

The non-interactive script cannot exercise the prompts; use a terminal for this step.

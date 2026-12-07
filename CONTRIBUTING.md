# Contributing to react-compat-check

Thanks for taking the time to contribute. This project is MIT licensed and welcomes issues, documentation fixes, bug reports, and pull requests.

By participating, you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Requirements

- Node.js 18 or newer
- npm 9 or newer
- Git

## Setup

```bash
git clone https://github.com/HamzaBlala49/react-compat-check.git
cd react-compat-check
npm ci
npm run build
npm test
```

## Project layout

| Path | Purpose |
| --- | --- |
| `src/cli.ts` | CLI flags and command entry |
| `src/run.ts` | Single-project analysis and fix flow |
| `src/run-workspaces.ts` | Monorepo aggregate flow |
| `src/utils/` | Analyzer, registry, lockfiles, overrides, workspaces, upgrades |
| `src/ui/` | Terminal reports, JSON output, theme |
| `examples/` | Runnable fixtures and manual CLI checks |
| `docs/` | Static landing page for GitHub Pages |

## Development commands

| Command | Purpose |
| --- | --- |
| `npm run build` | Compile TypeScript into `dist/` |
| `npm test` | Run the Vitest suite |
| `npm run typecheck` | Type-check without emitting |
| `npm run lint` | Run ESLint |
| `npm run format` | Format `src/**/*.ts` with Prettier |
| `npm run format:check` | Verify formatting in CI |
| `npm run pack:check` | Verify the published package contents |
| `bash examples/manual-test.sh` | Run CLI examples manually |
| `node examples/verify-cli.mjs` | Run the 41-check CLI integration verification |

Before opening a pull request, run:

```bash
npm run format
npm run lint
npm run typecheck
npm test
npm run build
npm run pack:check
```

For changes that affect CLI output, also run the examples:

```bash
bash examples/manual-test.sh
node examples/verify-cli.mjs
```

The deep-scan checks in `examples/verify-cli.mjs` require:

```bash
cd examples/deep-app
npm install
```

## Making changes

- Keep changes focused. Separate refactors from behavior changes.
- Add or update tests for every behavior change.
- Update `README.md`, `docs/`, and `examples/` when a flag or user-facing report changes.
- Do not commit `node_modules/`, `dist/`, coverage output, secrets, tokens, or local cache files.
- Keep JSON output backward compatible when possible. Add fields instead of renaming existing ones.
- Preserve the existing TypeScript style and terminal report formatting.
- Do not add dependencies unless they are necessary and maintained.

## Adding a CLI flag

1. Add the option in `src/cli.ts`.
2. Add the field to `CLIOptions` in `src/types/index.ts`.
3. Implement the behavior in the relevant flow (`src/run.ts`, `src/run-workspaces.ts`, or `src/utils/`).
4. Update terminal output and JSON output where needed.
5. Add tests.
6. Update `README.md`, `docs/index.html`, and the examples.
7. Run the full check suite.

## Commit style

Use clear, conventional commit messages:

```text
feat: add workspace-aware fix flow
fix: skip non-registry ranges in --fix
docs: update landing page screenshots
test: cover override reporting
```

## Pull requests

- Describe the problem and the solution.
- Link the related issue when one exists.
- Explain user-visible changes, breaking changes, and migration notes.
- Include screenshots for landing-page or terminal-output changes.
- Confirm that tests, typecheck, lint, build, and pack checks pass.

Use the pull request template for the full checklist.

## CI notes

- Pull requests run on Linux and Windows, with CLI tests on Node 18, 20, and 22.
- macOS tests run on pushes to `main` through the separate macOS workflow.
- Dependency review can be added after Dependency graph is enabled in repository settings.
- Release publishing verifies that the GitHub tag matches `package.json` and uses npm Trusted Publishing (OIDC), not a long-lived `NPM_TOKEN`.

## Reporting bugs

Open a GitHub issue with:

- The command you ran
- The target React version
- Your OS, Node version, package manager, and package versions
- The relevant `package.json` or workspace files, with secrets removed
- The full error or report output

For security issues, do **not** open a public issue. Follow [SECURITY.md](SECURITY.md).

## Release process (maintainers)

### One-time npm setup

Configure the package on npmjs.com:

```text
Packages → react-compat-check → Settings → Trusted Publisher
```

Choose **GitHub Actions** and enter:

| Field | Value |
| --- | --- |
| Organization or user | `HamzaBlala49` |
| Repository | `react-compat-check` |
| Workflow filename | `publish.yml` |
| Environment name | leave empty |
| Allowed actions | enable `npm publish` |

The first successful publish must happen within 2 days of creating the trusted publisher. Do not create an `NPM_TOKEN` secret; the workflow authenticates with a short-lived OIDC token.

### Publishing

1. Update the version in `package.json`, `package-lock.json`, and docs.
2. Run `npm run check`.
3. Merge to `main`.
4. Create a GitHub Release with a matching tag, for example `v1.5.0`.
5. The publish workflow verifies that the tag matches `package.json`, requests an OIDC token, and publishes with provenance.

Prerelease tags are published with their prerelease identifier as the npm dist-tag. For example, `v1.5.0-beta.0` publishes under `beta`, not `latest`.

The publish workflow runs on Node 24 because Trusted Publishing requires npm CLI 11.5.1 or newer.

## License

By contributing, you agree that your contribution is licensed under the project's [MIT License](LICENSE).

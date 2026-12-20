# Changelog

All notable changes to this project are documented here. The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project follows [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [1.5.0] - 2026-12-20

First stable release since `1.0.2`. Includes all changes from `1.5.0-beta.0`, plus final release hardening.

### Changed

- Version is now `1.5.0`.
- Release publishing uses npm Trusted Publishing (OIDC) with Node 24 and automatic provenance; no long-lived `NPM_TOKEN` is required.
- Normalized the `bin` path in `package.json` for clean npm publishing.
- Updated README and landing page for the stable release.

## [1.5.0-beta.0] - 2026-12-07

First public beta since `1.0.2`. This release includes the accumulated Phase 1–3 work and the trust, monorepo, override, Bun, and contributor improvements.

### Added

- Monorepo support with npm/pnpm workspace detection, `--workspaces`, `--workspace <name>`, aggregate terminal and JSON reports, and one root install with rollback.
- `--deep` and `--deep-depth` for installed transitive React peer conflicts.
- Peer dependency conflict detection between direct upgrade targets.
- npm `overrides`, Yarn `resolutions`, and pnpm overrides reporting, including `pnpm-workspace.yaml` overrides and blocking warnings.
- Bun text `bun.lock` version fallback without `node_modules`.
- `--dry-run` previews for safe fixes.
- `--strict`, Node engine checks, `--include-prerelease`, `@types/react` checks, framework detection, companion upgrades, new-peer detection, manual-review guidance, and copy-ready AI prompts.
- JSON schema fields for overrides, override warnings, workspaces, and graph conflicts.
- Example projects, a manual CLI checklist, and a 41-check CLI verification script.
- Contribution guide, code of conduct, security policy, issue forms, pull request template, Dependabot configuration, and editor configuration.
- CI coverage across Linux and Windows on pull requests, macOS on `main`, and Node 18/20/22.
- Release workflow validation for `package.json` version and prerelease-aware npm dist-tags.

### Changed

- Version is now `1.5.0-beta.0`.
- GitHub Actions updated to `actions/checkout@v5` and `actions/setup-node@v5`.
- Release publishing uses npm provenance and blocks mismatched release tags.
- README and landing page now include the beta installation path and updated screenshots.

### Fixed

- Non-registry ranges such as `npm:`, `catalog:`, and git-hosted dependencies are skipped by `--fix`.
- Windows test assertions now use the platform-aware ASCII/Unicode arrow symbols.
- Workspace and override reporting no longer loses exact selectors in the terminal output.
- README limitations are grouped into analysis scope, lockfiles, monorepos, overrides, safety, and out-of-scope sections.

### Known limitations

See [Limitations and scope](README.md#limitations-and-scope) for the complete list. In particular:

- Deep scanning requires `node_modules`.
- Overrides are reported but not modified automatically.
- Private registries, npm aliases, and git/tarball ranges are not fully supported.
- Security and license audits are out of scope.

[1.5.0]: https://github.com/HamzaBlala49/react-compat-check/releases/tag/v1.5.0
[1.5.0-beta.0]: https://github.com/HamzaBlala49/react-compat-check/releases/tag/v1.5.0-beta.0

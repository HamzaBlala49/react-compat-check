#!/usr/bin/env bash

# Read-only manual checks for every CLI flag. No successful --fix install is run.
# Build first: npm run build

set -u

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CLI="$ROOT/dist/index.js"

if [[ ! -f "$CLI" ]]; then
  echo "Missing dist/index.js. Run 'npm run build' first."
  exit 1
fi

run_cli() {
  local title="$1"
  shift

  printf '\n\033[1m### %s\033[0m\n' "$title"
  printf '$ node dist/index.js %s\n\n' "$*"
  (cd "$ROOT" && node "$CLI" "$@") || true
  printf '\033[2m(exit code above is expected for incompatible projects)\033[0m\n'
}

printf 'Repository: %s\n' "$ROOT"

run_cli "Help" --help
run_cli "Version" --version

run_cli "Basic report" --react 19.2.0 --path examples/basic-app
run_cli "Include dev + optional, compact" --react 19.2.0 --path examples/basic-app --include-dev --include-optional --compact
run_cli "JSON report" --react 19.2.0 --path examples/basic-app --json
run_cli "Strict override warning" --react 19.2.0 --path examples/overrides/strict-app --strict
run_cli "Fix none" --react 19.2.0 --path examples/basic-app --fix=none
run_cli "Fix nearest dry-run" --react 19.2.0 --path examples/basic-app --fix=nearest --dry-run
run_cli "Fix latest dry-run" --react 19.2.0 --path examples/basic-app --fix=latest --dry-run
run_cli "Dry-run without fix" --react 19.2.0 --path examples/basic-app --dry-run
run_cli "Invalid: JSON with fix" --react 19.2.0 --path examples/basic-app --json --fix=nearest
run_cli "Invalid: workspaces + workspace" --react 19.2.0 --path examples/monorepo --workspaces --workspace @example/web
run_cli "Invalid: missing workspace" --react 19.2.0 --path examples/monorepo --workspace missing
run_cli "Concurrency 1" --react 19.2.0 --path examples/basic-app --concurrency 1
run_cli "No cache" --react 19.2.0 --path examples/basic-app --no-cache
run_cli "Refresh cache" --react 19.2.0 --path examples/basic-app --refresh
run_cli "No AI prompt" --react 19.2.0 --path examples/basic-app --include-dev --no-ai-prompt
run_cli "Prerelease target" --react 19.0.0-rc.1 --include-prerelease --path examples/basic-app
run_cli "Engine warning" --react 19.2.3 --path examples/engine-app
run_cli "No engine check" --react 19.2.3 --path examples/engine-app --no-engine-check

run_cli "npm overrides" --react 19.2.0 --path examples/overrides/npm-app
run_cli "Yarn resolutions" --react 19.2.0 --path examples/overrides/yarn-app
run_cli "pnpm workspace overrides" --react 19.2.0 --path examples/overrides/pnpm-app

run_cli "Bun lockfile JSON" --react 19.2.0 --path examples/bun-app --json

run_cli "Workspaces aggregate" --react 19.2.0 --workspaces --path examples/monorepo
run_cli "Workspaces compact" --react 19.2.0 --workspaces --compact --path examples/monorepo
run_cli "Workspaces JSON" --react 19.2.0 --workspaces --json --path examples/monorepo
run_cli "Single workspace by name" --react 19.2.0 --workspace @example/web --path examples/monorepo
run_cli "Single workspace by path" --react 19.2.0 --workspace apps/web --path examples/monorepo
run_cli "Workspaces fix dry-run" --react 19.2.0 --workspaces --fix=nearest --dry-run --path examples/monorepo

node "$ROOT/examples/alias-app/setup.js"
run_cli "Alias report" --react 19.2.0 --path examples/alias-app
run_cli "Alias skipped by fix" --react 19.2.0 --fix=nearest --path examples/alias-app
rm -rf "$ROOT/examples/alias-app/node_modules"

if [[ -d "$ROOT/examples/deep-app/node_modules" ]]; then
  run_cli "Deep scan" --react 19.2.0 --path examples/deep-app --deep
  run_cli "Deep scan depth 2" --react 19.2.0 --path examples/deep-app --deep --deep-depth 2
else
  printf '\n\033[1m### Deep scan\033[0m\n'
  printf 'Skipped: run (cd examples/deep-app && npm install) first.\n'
fi

printf '\n\033[1m### Interactive flow\033[0m\n'
printf 'Run manually in a real terminal (no --react):\n'
printf '  node dist/index.js --path /tmp/react-compat-fix-example\n'
printf 'Copy examples/basic-app to that path before running --fix.\n'

#!/usr/bin/env bash
set -euo pipefail
npm run release:check
ledger="$(mktemp "${TMPDIR:-/tmp}/connector-consent-ledger-smoke.XXXXXX.jsonl")"
trap 'rm -f "$ledger"' EXIT
node src/cli.js record fixtures/mixed-actions.json --ledger "$ledger" --actor smoke --note validate >/dev/null
node src/cli.js summarize "$ledger" --format json >/dev/null

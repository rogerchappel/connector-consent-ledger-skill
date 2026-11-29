#!/usr/bin/env bash
set -euo pipefail
npm test
npm run check
npm run build
npm run smoke
npm run package:smoke
ledger="$(mktemp "${TMPDIR:-/tmp}/connector-consent-ledger-smoke.XXXXXX")"
trap 'rm -f -- "$ledger"' EXIT
node src/cli.js record fixtures/mixed-actions.json --ledger "$ledger" --actor smoke --note validate >/dev/null
node src/cli.js summarize "$ledger" --format json >/dev/null

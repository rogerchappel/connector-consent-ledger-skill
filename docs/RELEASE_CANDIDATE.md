# Release Candidate

## Classification

ship

## Verification

Recorded locally on 2026-12-07 against `origin/main` at `97de141` (Node.js v24.23.0, npm):

| Command | Outcome |
| --- | --- |
| `npm test` | PASS — 52 tests after addition of focused ledger tests; rerun result is recorded in the PR evidence. |
| `npm run check` | PASS — JavaScript syntax checks. |
| `npm run build` | PASS — JavaScript syntax checks. |
| `npm run smoke` | PASS — fixture review smoke test. |
| `npm run package:smoke` | PASS — package smoke test. |
| `npm run release:check` | PASS — full repository release-readiness suite. |

These checks cover reviewed ledger appends and summaries, repeated append counts, missing-ledger behavior, and empty review behavior. The optional ledger check below is write-producing; use a temporary ledger path and remove it afterward.

- Optional, **write-producing** ledger check: `node src/cli.js record fixtures/mixed-actions.json --ledger /tmp/consent-ledger.jsonl`. This appends consent entries to `/tmp/consent-ledger.jsonl` (creating the file if needed); it is not a read-only check. For a non-writing verification, run `node src/cli.js review fixtures/mixed-actions.json --format markdown` instead.

## Notes

The first public build is local-only, fixture-backed, and safe for agent approval-boundary rehearsals.
Action identifiers, connector/action/operation/target fields, and side-effect aliases are validated as non-empty strings. Evidence accepts a non-empty string or an array of non-empty strings. Malformed plans fail with an exact `actions[index].field` diagnostic before review output or ledger mutation.

# Tasks

## V1

- [x] Define consent states and policy defaults.
- [x] Parse local JSON and simple YAML action plans.
- [x] Review actions without performing connector calls.
- [x] Append JSONL ledger entries only through the `record` command.
- [x] Summarize ledger state for handoff notes.
- [x] Cover messaging, CRM, filesystem, browser, and dry-run fixtures.

## Later

- [ ] Add richer schema validation messages.
- [ ] Support signed ledger receipts.
- [ ] Add adapters for common dry-run plan shapes.

### Richer schema validation messages — current support and remaining work

The basic path-based schema diagnostics described below are already supported;
this task remains open for broader and more consistently actionable coverage.
Messages identify the source label and the invalid root, action index, or field
path, and describe the expected shape without printing the invalid input value.
For example, current behavior includes:

- Non-array `actions`: `plan.json: actions must be an array`.
- Invalid action entry: `plan.json: actions[1] must be an object`.
- Empty `connector` value: `plan.json: actions[0].connector must be a non-empty string`.
- Invalid policy list item: `policy.json: policy.blockedEffects[2] must be a non-empty string`.

These messages are emitted for wrong-type and empty values when the named field
is present; the validator does not currently require every action to include a
`connector`, or a policy to include `blockedEffects`. The messages also do not
all use the more explicit “is required and must be…” phrasing, and schema
coverage is not exhaustive. Improving required-field checks, consistency, and
coverage (with regression tests) remains planned. Validation errors should
continue to identify actionable paths without echoing sensitive input values.

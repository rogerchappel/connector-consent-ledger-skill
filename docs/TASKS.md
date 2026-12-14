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

### Richer schema validation messages — expected scope

When this enhancement is implemented, validation errors should identify the exact location and the expected shape without echoing sensitive input values. For example:

- Missing `actions`: `plan.actions is required and must be an array.`
- Invalid action entry: `plan.actions[1] must be an object.`
- Missing connector name: `plan.actions[0].connector is required and must be a non-empty string.`
- Invalid policy list: `policy.blockedEffects[2] must be a non-empty string.`

The eventual implementation should preserve actionable paths for nested fields, avoid dumping complete plans or evidence into errors, and include regression tests for each validation category. This documents the acceptance scope; it does not imply that the enhancement is implemented.

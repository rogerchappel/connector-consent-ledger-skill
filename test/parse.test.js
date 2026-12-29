import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizePlan, parsePlanText } from "../src/parse.js";
import { reviewPlan } from "../src/review.js";

test("accepts documented plan roots", () => {
  const action = { connector: "browser", action: "inspect", sideEffect: "read" };

  assert.deepEqual(parsePlanText(JSON.stringify([action])).actions, [action]);
  assert.deepEqual(parsePlanText(JSON.stringify({ actions: [action] })).actions, [action]);
  assert.deepEqual(parsePlanText(JSON.stringify(action)).actions, [action]);
  assert.deepEqual(parsePlanText("[]"), { actions: [] });
  assert.deepEqual(parsePlanText('{"actions":[]}'), { actions: [] });
});

test("parses a root YAML action sequence like the equivalent JSON array", () => {
  const yaml = parsePlanText("- connector: crm\n  action: inspect\n  sideEffect: read\n", "plan.yaml");
  const json = parsePlanText('[{"connector":"crm","action":"inspect","sideEffect":"read"}]', "plan.json");
  assert.deepEqual(yaml, json);
  assert.deepEqual(
    reviewPlan(yaml).actions.map(({ connector, action, sideEffect, state }) => ({ connector, action, sideEffect, state })),
    reviewPlan(json).actions.map(({ connector, action, sideEffect, state }) => ({ connector, action, sideEffect, state }))
  );
});

test("validates plan name and source envelope fields", () => {
  for (const field of ["name", "source"]) {
    for (const value of ["", "  ", 42, false, null, {}, [], "two\nlines", "nul\u0000byte", "tab\tvalue"]) {
      assert.throws(
        () => normalizePlan({ [field]: value, actions: [] }, "plan.json"),
        new RegExp(`plan\\.json: ${field} must be a non-empty single-line string without control characters`)
      );
    }
  }
  assert.equal(normalizePlan({ name: " release #42 ", actions: [] }).name, " release #42 ");
});

test("reports actionable location for malformed JSON plans", () => {
  assert.throws(
    () => parsePlanText('{\n  "actions": [\n    {"connector": "crm",}\n  ]\n}', "plan.json"),
    /plan\.json: invalid JSON at line 3, column 25:/
  );
  assert.throws(() => parsePlanText("{", "broken.json"), /broken\.json: invalid JSON at line 1, column 2:/);
});

test("rejects blank and unknown plan roots", () => {
  assert.throws(() => parsePlanText(" \n"), /input: plan is blank/);
  assert.throws(() => parsePlanText("null"), /input: plan root must be an object or array/);
  assert.throws(() => parsePlanText("42"), /input: plan root must be an object or array/);
  assert.throws(
    () => parsePlanText('{"actons":[{"connector":"crm","action":"send"}]}'),
    /input: unrecognized plan object/
  );
});

test("rejects malformed action collections and entries", () => {
  assert.throws(() => normalizePlan({ actions: null }), /actions must be an array/);
  assert.throws(() => normalizePlan({ actions: {} }), /actions must be an array/);
  assert.throws(() => normalizePlan({ actions: [null] }), /actions\[0\] must be an object/);
  assert.throws(() => normalizePlan({ actions: ["send"] }), /actions\[0\] must be an object/);
  assert.throws(() => normalizePlan({ actions: [{}] }), /actions\[0\] has no recognized action fields/);
});

test("requires connector on every action without echoing invalid values", () => {
  for (const action of [{ action: "inspect" }, { sideEffect: "read" }]) {
    assert.throws(
      () => normalizePlan({ actions: [action] }, "plan.json"),
      /plan\.json: actions\[0\]\.connector is required and must be a non-empty string/
    );
  }
  const secret = "PRIVATE-CONNECTOR-VALUE";
  assert.throws(
    () => normalizePlan({ actions: [{ connector: "", action: "inspect" }] }, "plan.json"),
    (error) => /actions\[0\]\.connector must be a non-empty string/.test(error.message) && !error.message.includes(secret)
  );
});

test("rejects malformed action field values with exact paths", () => {
  const fields = [
    "id", "connector", "action", "operation", "target", "sideEffect",
    "side_effect", "effect", "risk"
  ];
  for (const field of fields) {
    for (const value of ["", "  ", 42, false, null, {}, []]) {
      assert.throws(
        () => normalizePlan({ actions: [{ connector: "crm", [field]: value }] }),
        new RegExp(`actions\\[0\\]\\.${field} must be a non-empty string`)
      );
    }
  }
});

test("rejects conflicting side-effect aliases with indexed field diagnostics", () => {
  assert.throws(
    () => normalizePlan({ actions: [{ connector: "crm", sideEffect: "read", risk: "delete" }] }),
    /actions\[0\] has conflicting side-effect aliases: sideEffect, risk/
  );
});

test("accepts equivalent side-effect aliases after normalization", () => {
  const action = { connector: "crm", sideEffect: " READ ", side_effect: "read", effect: "Read", risk: " read " };
  assert.deepEqual(normalizePlan({ actions: [action] }).actions[0], action);
});

test("accepts documented evidence forms and rejects malformed entries", () => {
  assert.deepEqual(normalizePlan({ actions: [{ connector: "crm", evidence: "ticket:42" }] }).actions[0].evidence, "ticket:42");
  assert.deepEqual(normalizePlan({ actions: [{ connector: "crm", evidence: [] }] }).actions[0].evidence, []);
  assert.deepEqual(normalizePlan({ actions: [{ connector: "crm", evidence: ["ticket:42"] }] }).actions[0].evidence, ["ticket:42"]);

  for (const value of ["", " ", 42, false, null, {}]) {
    assert.throws(
      () => normalizePlan({ actions: [{ connector: "crm", evidence: value }] }),
      /actions\[0\]\.evidence must be a non-empty string or an array of non-empty strings/
    );
  }
  for (const value of ["", " ", 42, false, null, {}]) {
    assert.throws(
      () => normalizePlan({ actions: [{ connector: "crm", evidence: ["ticket:42", value] }] }),
      /actions\[0\]\.evidence\[1\] must be a non-empty string/
    );
  }
});

test("tiny YAML rejects malformed scalar action fields with exact paths", () => {
  assert.throws(
    () => parsePlanText("actions:\n  - connector: false\n    action: inspect", "plan.yaml"),
    /plan\.yaml: actions\[0\]\.connector must be a non-empty string/
  );
  assert.throws(
    () => parsePlanText("actions:\n  - connector: crm\n    evidence: 42", "plan.yaml"),
    /plan\.yaml: actions\[0\]\.evidence must be a non-empty string or an array of non-empty strings/
  );
});

test("tiny YAML rejects duplicate root mapping keys instead of discarding actions", () => {
  const repeatedActions = `actions:
  - connector: crm
    action: inspect
actions: []`;

  assert.throws(() => parsePlanText(repeatedActions, "plan.yaml"),
    /plan\.yaml: duplicate YAML mapping key "actions"/);
  assert.deepEqual(parsePlanText(`name: review
actions:
  - connector: crm
    action: inspect`, "valid.yaml").actions,
  [{ connector: "crm", action: "inspect" }]);
});

test("tiny YAML preserves nested evidence sequences in order", () => {
  const plan = parsePlanText(`actions:
  - connector: crm
    action: update
    sideEffect: crm-write
    evidence:
      - approval:ticket-42
      - reviewed-by:release-manager
`, "plan.yaml");

  assert.deepEqual(plan.actions[0].evidence, [
    "approval:ticket-42",
    "reviewed-by:release-manager"
  ]);
});

test("tiny YAML rejects malformed nested evidence entries with exact paths", () => {
  for (const [entry, index] of [["", 0], ["false", 1], ["42", 1]]) {
    const evidence = index === 0 ? `      - ${entry}` : `      - ticket:42\n      - ${entry}`;
    assert.throws(
      () => parsePlanText(`actions:\n  - connector: crm\n    evidence:\n${evidence}\n`, "plan.yaml"),
      new RegExp(`plan\\.yaml: actions\\[0\\]\\.evidence\\[${index}\\] must be a non-empty string`)
    );
  }
});

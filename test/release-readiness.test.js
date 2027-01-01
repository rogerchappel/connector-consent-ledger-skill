import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";

import { validateWorkflow } from "../scripts/release-readiness-workflow.mjs";

const checkoutV7 = "3d3c42e5aac5ba805825da76410c181273ba90b1";
const setupNodeV7 = "820762786026740c76f36085b0efc47a31fe5020";

function workflow({ checkout = checkoutV7, setupNode = setupNodeV7 } = {}) {
  return `permissions:\n  contents: read\nnode-version: [20, 22, 24]\n    timeout-minutes: 20\nuses: actions/checkout@${checkout} # v7.0.1\nuses: actions/setup-node@${setupNode} # v7.0.0\nrun: npm ci\n`;
}

test("accepts the reviewed checkout and setup-node v7 pins", () => {
  assert.deepEqual(validateWorkflow(workflow()), []);
});

test("rejects stale or substituted action pins", () => {
  const failures = validateWorkflow(workflow({
    checkout: "11d5960a326750d5838078e36cf38b85af677262",
    setupNode: "49933ea5288caeca8642d1e84afbd3f7d6820020"
  }));

  assert.deepEqual(failures, [
    "checkout must use the reviewed actions/checkout v7.0.1 commit",
    "setup-node must use the reviewed actions/setup-node v7.0.0 commit"
  ]);
});

test("requires a bounded CI job timeout", () => {
  assert.deepEqual(validateWorkflow(workflow().replace("    timeout-minutes: 20\n", "")), ["CI job must have a 20-minute timeout"]);
  assert.deepEqual(validateWorkflow(workflow().replace("    timeout-minutes: 20", "    timeout-minutes: 21")), ["CI job must have a 20-minute timeout"]);
});

test("reports a missing CI workflow as a deterministic validation failure", () => {
  const cwd = mkdtempSync(join(tmpdir(), "release-readiness-missing-workflow-"));
  const root = resolve(".");
  const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));

  writeFileSync(join(cwd, "package.json"), JSON.stringify(pkg));
  mkdirSync(join(cwd, "scripts"));
  writeFileSync(join(cwd, "scripts", "release-readiness-workflow.mjs"),
    readFileSync(join(root, "scripts", "release-readiness-workflow.mjs")));
  writeFileSync(join(cwd, "scripts", "validate-release-readiness.mjs"),
    readFileSync(join(root, "scripts", "validate-release-readiness.mjs")));

  const result = spawnSync(process.execPath, ["scripts/validate-release-readiness.mjs"], {
    cwd,
    encoding: "utf8"
  });

  assert.equal(result.status, 1);
  assert.match(result.stderr, /\.github\/workflows\/ci\.yml must be present for release review/);
  assert.doesNotMatch(result.stderr, /ENOENT|readFileSync/);
});


test("reports malformed workflow YAML as a bounded validation failure", () => {
  const cwd = mkdtempSync(join(tmpdir(), "release-readiness-malformed-workflow-"));
  const root = resolve(".");
  const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));

  writeFileSync(join(cwd, "package.json"), JSON.stringify(pkg));
  mkdirSync(join(cwd, "scripts"));
  mkdirSync(join(cwd, ".github", "workflows"), { recursive: true });
  writeFileSync(join(cwd, "scripts", "release-readiness-workflow.mjs"),
    readFileSync(join(root, "scripts", "release-readiness-workflow.mjs")));
  writeFileSync(join(cwd, "scripts", "validate-release-readiness.mjs"),
    readFileSync(join(root, "scripts", "validate-release-readiness.mjs")));
  writeFileSync(join(cwd, ".github", "workflows", "ci.yml"), "permissions: [\n  contents: read\n");

  const result = spawnSync(process.execPath, ["scripts/validate-release-readiness.mjs"], {
    cwd,
    encoding: "utf8"
  });

  assert.equal(result.status, 1);
  assert.match(result.stderr, /CI permissions must remain contents: read/);
  assert.doesNotMatch(result.stderr, /YAMLException|SyntaxError|stack| at /);
});

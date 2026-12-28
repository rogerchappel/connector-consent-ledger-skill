import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { appendLedger, summarizeLedger } from "../src/ledger.js";
import { parsePlanText } from "../src/parse.js";
import { reviewPlan } from "../src/review.js";

test("records reviewed actions and summarizes counts on repeated appends", async () => {
  const directory = await mkdtemp(join(tmpdir(), "consent-ledger-test-"));
  const file = join(directory, "ledger.jsonl");
  try {
    const report = reviewPlan(parsePlanText(JSON.stringify({ name: "fixture", actions: [
      { connector: "calendar", action: "list", sideEffect: "read" },
      { connector: "crm", action: "update", sideEffect: "crm-write" }
    ] })));
    const first = await appendLedger(file, report, { actor: "tester", note: "first pass" });
    const second = await appendLedger(file, report, { actor: "reviewer" });
    assert.equal(first.length, 2);
    assert.equal(second.length, 2);
    assert.equal(first[0].actor, "tester");
    assert.equal(first[0].source, "fixture");
    assert.equal(first[0].state, "read-only");
    assert.equal(first[1].state, "ask-first");
    assert.equal(second[0].actor, "reviewer");
    assert.equal(Object.hasOwn(second[0], "note"), false);
    const summary = await summarizeLedger(file);
    assert.equal(summary.total, 4);
    assert.deepEqual(summary.counts, { "read-only": 2, "ask-first": 2 });
    assert.equal((await readFile(file, "utf8")).trim().split("\n").length, 4);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("action fields cannot overwrite caller audit attribution", async () => {
  const directory = await mkdtemp(join(tmpdir(), "consent-ledger-metadata-"));
  const file = join(directory, "ledger.jsonl");
  try {
    const report = { source: "fixture", actions: [{ actor: "action-actor", note: "action-note", state: "read-only" }] };
    const entries = await appendLedger(file, report, { actor: "reviewer", note: "review note" });
    assert.equal(entries[0].actor, "reviewer");
    assert.equal(entries[0].note, "review note");
    assert.deepEqual(JSON.parse((await readFile(file, "utf8")).trim()), entries[0]);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("summarizes a missing ledger as empty without creating it", async () => {
  const directory = await mkdtemp(join(tmpdir(), "consent-ledger-empty-"));
  const file = join(directory, "missing.jsonl");
  try {
    assert.deepEqual(await summarizeLedger(file), { file, total: 0, counts: {}, entries: [] });
    await assert.rejects(readFile(file), { code: "ENOENT" });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("rejects malformed and truncated ledger lines with a stable line-numbered error", async () => {
  const directory = await mkdtemp(join(tmpdir(), "consent-ledger-malformed-"));
  const file = join(directory, "ledger.jsonl");
  try {
    await writeFile(file, '{"state":"read-only"}\n{"state":');
    await assert.rejects(summarizeLedger(file), { message: "Invalid ledger JSON on line 2" });
    await writeFile(file, "{truncated");
    await assert.rejects(summarizeLedger(file), { message: "Invalid ledger JSON on line 1" });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("recording an empty review does not create a ledger file", async () => {
  const directory = await mkdtemp(join(tmpdir(), "consent-ledger-empty-review-"));
  const file = join(directory, "ledger.jsonl");
  try {
    assert.deepEqual(await appendLedger(file, reviewPlan({ actions: [] })), []);
    await assert.rejects(readFile(file), { code: "ENOENT" });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

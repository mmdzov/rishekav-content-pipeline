import test from "node:test";
import assert from "node:assert/strict";
import { eligibleReviewerCandidates, parseReviewerProbe } from "../src/probe-reviewer-models.mjs";

const model = (id, overrides = {}) => ({
  id,
  name: id,
  context_length: 32768,
  pricing: { prompt: "0", completion: "0" },
  architecture: { input_modalities: ["text"], output_modalities: ["text"] },
  ...overrides
});

test("candidate discovery admits only new zero-priced text models with sufficient context", () => {
  const catalog = { data: [
    model("new/eligible:free"),
    model("meta/muse-ember-1.1:free"),
    model("google/gemma-4-26b-a4b-it:free"),
    model("new/paid:free", { pricing: { prompt: "0.000001", completion: "0" } }),
    model("new/image-only:free", { architecture: { input_modalities: ["image"], output_modalities: ["text"] } }),
    model("new/short-context:free", { context_length: 8192 })
  ] };
  const result = eligibleReviewerCandidates(catalog);
  assert.deepEqual(result.map(item => item.id), ["new/eligible:free"]);
});

test("candidate discovery is stable and respects a bounded limit", () => {
  const catalog = { data: Array.from({ length: 12 }, (_, i) => model("provider/model-" + i + ":free")) };
  const result = eligibleReviewerCandidates(catalog, new Set(["generator/model:free"]), new Set(), 3);
  assert.equal(result.length, 3);
  assert.deepEqual(result.map(item => item.id), ["provider/model-0:free", "provider/model-1:free", "provider/model-10:free"]);
});

test("reviewer response parser accepts the exact review contract", () => {
  const result = parseReviewerProbe(JSON.stringify({
    decision: "REJECT",
    issues: [{ severity: "major", description: "Unsupported factual claim." }],
    summary: "The claim is unsupported."
  }));
  assert.equal(result.decision, "REJECT");
});

test("reviewer response parser rejects malformed or incomplete output", () => {
  assert.throws(() => parseReviewerProbe("not json"), /valid JSON/);
  assert.throws(() => parseReviewerProbe(JSON.stringify({ decision: "PASS", issues: [], summary: 4 })), /schema/);
  assert.throws(() => parseReviewerProbe(JSON.stringify({ decision: "PASS", issues: [{ severity: "fatal", description: "x" }], summary: "x" })), /issue entry/);
});

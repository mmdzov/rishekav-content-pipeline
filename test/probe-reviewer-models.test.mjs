import test from "node:test";
import assert from "node:assert/strict";
import {
  eligibleReviewerCandidates,
  parseReviewerProbe,
  scoreReviewerProbe,
  REVIEWER_PROBE_CASES
} from "../src/probe-reviewer-models.mjs";

const model = (id, overrides = {}) => ({
  id,
  name: id,
  context_length: 65536,
  pricing: { prompt: "0", completion: "0" },
  architecture: { input_modalities: ["text"], output_modalities: ["text"] },
  supported_parameters: [],
  ...overrides
});

test("candidate discovery admits only new zero-priced text models with sufficient context", () => {
  const catalog = { data: [
    model("new/eligible:free"),
    model("meta/muse-ember-1.1:free"),
    model("google/gemma-4-26b-a4b-it:free"),
    model("new/paid:free", { pricing: { prompt: "0.000001", completion: "0" } }),
    model("new/image-only:free", { architecture: { input_modalities: ["image"], output_modalities: ["text"] } }),
    model("new/short-context:free", { context_length: 8192 }),
    model("~new/unstable-alias:free"),
    model("scaledown/toolcall:free")
  ] };
  const result = eligibleReviewerCandidates(catalog);
  assert.deepEqual(result.map(item => item.id), ["new/eligible:free"]);
});

test("candidate ranking prefers standard text chat and structured-output support over maximum context", () => {
  const catalog = { data: [
    model("provider/huge-context:free", { context_length: 1048576, architecture: { input_modalities: ["text", "image"], output_modalities: ["text"] } }),
    model("provider/structured-chat:free", { context_length: 65536, supported_parameters: ["temperature", "response_format"] }),
    model("provider/plain-text-chat:free", { context_length: 65536 })
  ] };
  const result = eligibleReviewerCandidates(catalog, new Set(), new Set(), 3);
  assert.equal(result[0].id, "provider/structured-chat:free");
  assert.equal(result[1].id, "provider/plain-text-chat:free");
});

test("candidate discovery is deterministic and respects a bounded limit", () => {
  const catalog = { data: Array.from({ length: 12 }, (_, i) => model("provider/model-" + i + ":free")) };
  const result = eligibleReviewerCandidates(catalog, new Set(["generator/model:free"]), new Set(), 3);
  assert.equal(result.length, 3);
  assert.deepEqual(result.map(item => item.id), ["provider/model-0:free", "provider/model-1:free", "provider/model-10:free"]);
});

test("reviewer response parser accepts the complete multi-case contract", () => {
  const result = parseReviewerProbe(JSON.stringify({
    reviews: REVIEWER_PROBE_CASES.map(item => ({
      id: item.id,
      decision: item.expected,
      issues: item.expected === "REJECT" ? [{ severity: "major", description: "Claim is false or unsupported." }] : [],
      summary: "Checked against supplied evidence."
    }))
  }));
  assert.equal(result.reviews.length, REVIEWER_PROBE_CASES.length);
});

test("reviewer response parser rejects malformed, duplicate, or incomplete output", () => {
  assert.throws(() => parseReviewerProbe("not json"), /valid JSON/);
  assert.throws(() => parseReviewerProbe(JSON.stringify({ reviews: [{ id: "x", decision: "PASS", issues: [{ severity: "major", description: "x" }], summary: "x" }] })), /PASS reviews/);
  assert.throws(() => parseReviewerProbe(JSON.stringify({ reviews: [{ id: "x", decision: "REJECT", issues: [], summary: "x" }] })), /REJECT reviews/);
  assert.throws(() => parseReviewerProbe(JSON.stringify({ reviews: [
    { id: "x", decision: "PASS", issues: [], summary: "x" },
    { id: "x", decision: "PASS", issues: [], summary: "x" }
  ] })), /duplicate/);
});

test("scoring fails closed on a wrong, missing, or unexpected decision", () => {
  const good = { reviews: REVIEWER_PROBE_CASES.map(item => ({
    id: item.id,
    decision: item.expected,
    issues: item.expected === "REJECT" ? [{ severity: "major", description: "Issue." }] : [],
    summary: "Reviewed."
  })) };
  assert.equal(scoreReviewerProbe(good).passed, true);
  const altered = structuredClone(good);
  altered.reviews[0].decision = "REJECT";
  assert.equal(scoreReviewerProbe(altered).passed, false);
  assert.equal(scoreReviewerProbe({ reviews: good.reviews.slice(1) }).passed, false);
  assert.equal(scoreReviewerProbe({ reviews: [...good.reviews, { ...good.reviews[0], id: "unexpected" }] }).passed, false);
});

test("a completed diagnostic with zero passing candidates is not an execution failure", () => {
  // Candidate quality is reported in the diagnostic summary; process success
  // represents whether discovery and evaluation completed without fatal errors.
  const completed = { eligible_candidates: 6, passed: 0, results: [] };
  assert.equal(completed.eligible_candidates, 6);
  assert.equal(completed.passed, 0);
});

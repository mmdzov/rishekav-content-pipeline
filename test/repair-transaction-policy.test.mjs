import test from "node:test";
import assert from "node:assert/strict";
import { planRepairTransaction, decideRepairTransaction } from "../src/repair-transaction-policy.mjs";
import { createInferenceBudget, reserveInferenceRequest } from "../src/inference-budget.mjs";

const post = { title: "عنوان", slides: [{ title: "پوشش", body: "متن یک", eyebrow: "" }, { title: "دوم", body: "متن دو", eyebrow: "" }] };
const localIssue = (overrides = {}) => ({ severity: "major", repairability: "local_text", slide_numbers: [2], target_fields: ["slides[1].body"], claim_ids: [], ...overrides });
const review = (issues = [localIssue()]) => ({ decision: "REJECT", issues, claim_assessments: [{ claim_id: "c1", verdict: "supported" }] });
const budget = () => createInferenceBudget({ maxRequests: 9, maxRequestedTokens: 52000 });

test("allows a major local-text issue when all claims remain supported", () => {
  const result = planRepairTransaction({ review: review(), post, budget: budget(), patchMaxTokens: 1800, reviewerMaxTokens: 4000 });
  assert.equal(result.allowed, true);
  assert.deepEqual(result.targets, ["slides[1].body"]);
  assert.equal(result.capacity.requiredRequests, 2);
});

test("critical local issue is rejected", () => {
  const result = planRepairTransaction({ review: review([localIssue({ severity: "critical" })]), post, budget: budget(), patchMaxTokens: 1800, reviewerMaxTokens: 4000 });
  assert.equal(result.reason, "critical_issue_blocks_transaction");
});

test("any non-local issue blocks text-only repair even when minor", () => {
  const result = planRepairTransaction({ review: review([localIssue({ severity: "minor", repairability: "global_argument", target_fields: [] })]), post, budget: budget(), patchMaxTokens: 1800, reviewerMaxTokens: 4000 });
  assert.equal(result.reason, "non_local_issue_blocks_transaction");
});

test("unsupported claims block text-only repair", () => {
  const result = planRepairTransaction({ review: review(), post, budget: budget(), patchMaxTokens: 1800, reviewerMaxTokens: 4000 });
  const unsupported = review(); unsupported.claim_assessments[0].verdict = "not_supported";
  assert.equal(planRepairTransaction({ review: unsupported, post, budget: budget(), patchMaxTokens: 1800, reviewerMaxTokens: 4000 }).reason, "unsupported_claim_blocks_text_only_repair");
});

test("target must exist and map to the declared one-based slide number", () => {
  const missing = localIssue({ target_fields: ["slides[7].body"] });
  assert.equal(planRepairTransaction({ review: review([missing]), post, budget: budget(), patchMaxTokens: 1800, reviewerMaxTokens: 4000 }).reason, "target_not_existing_reader_text");
  const mismatch = localIssue({ slide_numbers: [1] });
  assert.equal(planRepairTransaction({ review: review([mismatch]), post, budget: budget(), patchMaxTokens: 1800, reviewerMaxTokens: 4000 }).reason, "target_slide_mapping_mismatch");
});

test("duplicate/conflicting targets across findings are rejected", () => {
  const result = planRepairTransaction({ review: review([localIssue(), localIssue({ description: "تکرار" })]), post, budget: budget(), patchMaxTokens: 1800, reviewerMaxTokens: 4000 });
  assert.equal(result.reason, "conflicting_or_duplicate_targets");
});

test("both requests must fit before transaction is eligible", () => {
  const b = budget(); reserveInferenceRequest(b, 50000, "prior");
  const result = planRepairTransaction({ review: review(), post, budget: b, patchMaxTokens: 1800, reviewerMaxTokens: 4000 });
  assert.equal(result.reason, "insufficient_transaction_budget");
  assert.equal(b.requests, 1);
  assert.equal(b.requestedTokens, 50000);
});

test("a complete plan fitting budget does not mutate counters", () => {
  const b = budget();
  const before = structuredClone(b);
  const result = planRepairTransaction({ review: review(), post, budget: b, patchMaxTokens: 1800, reviewerMaxTokens: 4000 });
  assert.equal(result.allowed, true);
  assert.deepEqual(b, before);
});

test("patch/validation/review failures are terminal and never authorize another attempt", () => {
  for (const args of [
    { patchParsed: false, patchApplied: false, deterministicValidationPassed: false, secondReview: null, expectedClaimIds: ["c1"] },
    { patchParsed: true, patchApplied: false, deterministicValidationPassed: false, secondReview: null, expectedClaimIds: ["c1"] },
    { patchParsed: true, patchApplied: true, deterministicValidationPassed: false, secondReview: null, expectedClaimIds: ["c1"] },
    { patchParsed: true, patchApplied: true, deterministicValidationPassed: true, secondReview: { decision: "REJECT", claim_assessments: [{ claim_id: "c1", verdict: "supported" }], issues: [] }, expectedClaimIds: ["c1"] },
    { patchParsed: true, patchApplied: true, deterministicValidationPassed: true, secondReview: { decision: "PASS", claim_assessments: [{ claim_id: "c1", verdict: "not_supported" }], issues: [] }, expectedClaimIds: ["c1"] },
    { patchParsed: true, patchApplied: true, deterministicValidationPassed: true, secondReview: { decision: "PASS", claim_assessments: [{ claim_id: "c1", verdict: "supported" }], issues: [{ severity: "major" }] }, expectedClaimIds: ["c1"] }
  ]) {
    const result = decideRepairTransaction(args);
    assert.equal(result.accepted, false);
    assert.equal(result.terminal, true);
  }
});

test("transaction accepts only after every gate succeeds", () => {
  assert.deepEqual(decideRepairTransaction({ patchParsed: true, patchApplied: true, deterministicValidationPassed: true, secondReview: { decision: "PASS", claim_assessments: [{ claim_id: "c1", verdict: "supported" }], issues: [] }, expectedClaimIds: ["c1"] }), { accepted: true, terminal: true, reason: "repair_transaction_accepted" });
});

test("repair policy rejects missing claim assessments and unknown issue severity", () => {
  const empty = review(); empty.claim_assessments = [];
  assert.equal(planRepairTransaction({ review: empty, post, budget: budget(), patchMaxTokens: 1800, reviewerMaxTokens: 4000 }).reason, "unsupported_claim_blocks_text_only_repair");
  const invalidSeverity = localIssue({ severity: "urgent" });
  assert.equal(planRepairTransaction({ review: review([invalidSeverity]), post, budget: budget(), patchMaxTokens: 1800, reviewerMaxTokens: 4000 }).reason, "invalid_issue_severity");
});

test("second review must assess the exact expected claim ID set", () => {
  const base = { patchParsed: true, patchApplied: true, deterministicValidationPassed: true, expectedClaimIds: ["c1", "c2"] };
  const missing = { decision: "PASS", claim_assessments: [{ claim_id: "c1", verdict: "supported" }], issues: [] };
  const wrong = { decision: "PASS", claim_assessments: [{ claim_id: "c1", verdict: "supported" }, { claim_id: "other", verdict: "supported" }], issues: [] };
  const invalidSeverity = { decision: "PASS", claim_assessments: [{ claim_id: "c1", verdict: "supported" }, { claim_id: "c2", verdict: "supported" }], issues: [{ severity: "urgent" }] };
  for (const secondReview of [missing, wrong, invalidSeverity]) {
    const result = decideRepairTransaction({ ...base, secondReview });
    assert.equal(result.accepted, false);
    assert.equal(result.reason, "independent_second_review_failed");
  }
});

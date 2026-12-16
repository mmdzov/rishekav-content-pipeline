import test from "node:test";
import assert from "node:assert/strict";
import {
  createInferenceBudget,
  reserveInferenceRequest,
  inferenceBudgetSnapshot
} from "../src/inference-budget.mjs";

test("default budget covers the bounded worst-case structural-repair path", () => {
  const budget = createInferenceBudget();
  const requests = [
    ["generation", 12000],
    ["structured_output_repair", 7000],
    ["structural_repair", 7000],
    ["evidence_recovery", 8000],
    ["primary_review_attempt_1", 4000],
    ["primary_review_attempt_2", 4000],
    ["primary_review_attempt_3", 4000]
  ];
  for (const [stage, tokens] of requests) reserveInferenceRequest(budget, tokens, stage);
  assert.equal(budget.requests, 7);
  assert.equal(budget.requestedTokens, 46000);
  assert.equal(inferenceBudgetSnapshot(budget).maxRequests, 9);
});

test("default budget covers bounded two-pass Persian repair plus reviewer retries", () => {
  const budget = createInferenceBudget();
  const requests = [
    ["generation", 12000],
    ["structured_output_repair", 7000],
    ["persian_language_repair", 3000],
    ["persian_language_repair_retry", 2500],
    ["evidence_recovery", 8000],
    ["primary_review_attempt_1", 4000],
    ["primary_review_attempt_2", 4000],
    ["primary_review_attempt_3", 4000]
  ];
  for (const [stage, tokens] of requests) reserveInferenceRequest(budget, tokens, stage);
  assert.equal(budget.requests, 8);
  assert.equal(budget.requestedTokens, 44500);
});

test("request and requested-token ceilings remain hard limits", () => {
  const budget = createInferenceBudget();
  for (let i = 0; i < 9; i++) reserveInferenceRequest(budget, 1, "bounded");
  assert.throws(() => reserveInferenceRequest(budget, 1, "tenth_request"), /request budget exhausted/);
  const tokenBudget = createInferenceBudget();
  reserveInferenceRequest(tokenBudget, 52000, "at_limit");
  assert.throws(() => reserveInferenceRequest(tokenBudget, 1, "over_limit"), /requested-token budget exhausted/);
});


test("combined JSON, Persian, structural, evidence and reviewer recovery stays inside the hard ceiling", () => {
  const budget = createInferenceBudget();
  const requests = [
    ["generation", 12000],
    ["structured_output_repair", 7000],
    ["persian_language_repair", 3000],
    ["persian_language_repair_retry", 2500],
    ["structural_repair", 7000],
    ["evidence_recovery", 8000],
    ["primary_review_attempt_1", 4000],
    ["primary_review_attempt_2", 4000],
    ["primary_review_attempt_3", 4000]
  ];
  for (const [stage, tokens] of requests) reserveInferenceRequest(budget, tokens, stage);
  assert.equal(budget.requests, 9);
  assert.equal(budget.requestedTokens, 51500);
  assert.throws(() => reserveInferenceRequest(budget, 1, "tenth_request"), /request budget exhausted/);
  const tokenBound = createInferenceBudget({ maxRequests: 10 });
  for (const [stage, tokens] of requests) reserveInferenceRequest(tokenBound, tokens, stage);
  assert.throws(() => reserveInferenceRequest(tokenBound, 501, "unexpected_extra_repair"), /requested-token budget exhausted/);
});

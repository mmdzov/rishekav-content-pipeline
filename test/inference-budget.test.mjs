import test from "node:test";
import assert from "node:assert/strict";
import {
  createInferenceBudget,
  reserveInferenceRequest,
  inferenceBudgetSnapshot,
  classifyInferenceFailure,
  inspectInferencePlanCapacity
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


test("classifies inference failures distinctly without granting retry permission", () => {
  const cases = [
    [{ status: 429, message: "Too Many Requests" }, "quota_or_rate_limit"],
    [{ status: 403, metadata: { provider_code: "free-models-per-day" } }, "quota_or_rate_limit"],
    [{ name: "TimeoutError" }, "ambiguous_timeout"],
    [{ name: "AbortError" }, "ambiguous_timeout"],
    [{ status: 408 }, "ambiguous_timeout"],
    [{ name: "EmptyModelResponse" }, "empty_model_response"],
    [{ name: "SyntaxError", message: "Unexpected token" }, "malformed_model_output"],
    [{ status: 200, message: "OpenRouter returned non-JSON HTTP 200" }, "invalid_provider_response"],
    [{ status: 503, message: "upstream unavailable" }, "provider_server_error"],
    [{ name: "TypeError", message: "fetch failed", cause: { code: "ECONNRESET" } }, "network_failure_ambiguous"],
    [{ status: 400, message: "invalid request" }, "request_rejected"],
    [{ message: "unclassified failure" }, "unknown_failure"]
  ];
  for (const [error, expected] of cases) {
    assert.equal(classifyInferenceFailure(error), expected, JSON.stringify(error));
  }
});

test("classifier is diagnostic only and does not mutate or consume inference budget", () => {
  const budget = createInferenceBudget();
  const before = inferenceBudgetSnapshot(budget);
  assert.equal(classifyInferenceFailure({ status: 503 }), "provider_server_error");
  assert.deepEqual(inferenceBudgetSnapshot(budget), before);
});


// The preflight must cover the entire repair transaction, not just its first model call.
test("preflights the complete repair plus independent-review phase without consuming budget", () => {
  const budget = createInferenceBudget();
  reserveInferenceRequest(budget, 12000, "generation");
  reserveInferenceRequest(budget, 7000, "structured_output_repair");
  const before = inferenceBudgetSnapshot(budget);
  const plan = [
    { stage: "bounded_content_patch", maxTokens: 2500 },
    { stage: "independent_post_patch_review", maxTokens: 4000 }
  ];
  const result = inspectInferencePlanCapacity(budget, plan);
  assert.equal(result.allowed, true);
  assert.equal(result.requiredRequests, 2);
  assert.equal(result.requiredTokens, 6500);
  assert.deepEqual(inferenceBudgetSnapshot(budget), before);
});

test("rejects a repair plan if either request count or token capacity is insufficient", () => {
  const requestBound = createInferenceBudget({ maxRequests: 2, maxRequestedTokens: 10000 });
  reserveInferenceRequest(requestBound, 5000, "generation");
  const requestResult = inspectInferencePlanCapacity(requestBound, [
    { stage: "patch", maxTokens: 1000 },
    { stage: "review", maxTokens: 1000 }
  ]);
  assert.equal(requestResult.allowed, false);
  assert.deepEqual(requestResult.blockedBy, ["request_limit"]);

  const tokenBound = createInferenceBudget({ maxRequests: 5, maxRequestedTokens: 7000 });
  reserveInferenceRequest(tokenBound, 5000, "generation");
  const tokenResult = inspectInferencePlanCapacity(tokenBound, [
    { stage: "patch", maxTokens: 1500 },
    { stage: "review", maxTokens: 1000 }
  ]);
  assert.equal(tokenResult.allowed, false);
  assert.deepEqual(tokenResult.blockedBy, ["requested_token_limit"]);
});

test("rejects malformed inference plans before reporting capacity", () => {
  const budget = createInferenceBudget();
  assert.throws(() => inspectInferencePlanCapacity(budget, []), /at least one request/);
  assert.throws(() => inspectInferencePlanCapacity(budget, [{ stage: "patch", maxTokens: 0 }]), /positive integer/);
  assert.throws(() => inspectInferencePlanCapacity(budget, [{ maxTokens: 100 }]), /requires a stage/);
});

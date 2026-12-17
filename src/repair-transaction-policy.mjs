
import { inspectInferencePlanCapacity } from "./inference-budget.mjs";

const TARGET = /^slides\\[(\\d+)\\]\\.(title|body|eyebrow)$/;
const SEVERITIES = new Set(["critical", "major", "minor"]);

function resolveExistingText(post, path) {
  const match = typeof path === "string" ? path.match(TARGET) : null;
  if (!match) return false;
  const index = Number(match[1]);
  const slide = post?.slides?.[index];
  return Boolean(slide && typeof slide[match[2]] === "string");
}

/**
 * Decide whether a rejected post is eligible for exactly one bounded local-text
 * repair followed by exactly one independent whole-post review.
 * This function is policy only: it never dispatches inference or mutates data.
 */
export function planRepairTransaction({ review, post, budget, patchMaxTokens, reviewerMaxTokens }) {
  const reject = reason => ({ allowed: false, reason, targets: [], capacity: null, plan: [] });
  if (!review || review.decision !== "REJECT" || !Array.isArray(review.issues) || review.issues.length === 0) {
    return reject("no_repairable_rejection");
  }
  if (!post || !Array.isArray(post.slides) || post.slides.length === 0) return reject("invalid_post");
  if (!Array.isArray(review.claim_assessments) || review.claim_assessments.length === 0 ||
      review.claim_assessments.some(item => item?.verdict !== "supported")) {
    return reject("unsupported_claim_blocks_text_only_repair");
  }

  const targets = [];
  for (const issue of review.issues) {
    if (!SEVERITIES.has(issue?.severity)) return reject("invalid_issue_severity");
    if (issue?.repairability !== "local_text") return reject("non_local_issue_blocks_transaction");
    if (issue.severity === "critical") return reject("critical_issue_blocks_transaction");
    if (!Array.isArray(issue.slide_numbers) || issue.slide_numbers.length === 0 ||
        !Array.isArray(issue.target_fields) || issue.target_fields.length === 0) {
      return reject("local_issue_missing_targets");
    }
    for (const path of issue.target_fields) {
      const match = typeof path === "string" ? path.match(TARGET) : null;
      if (!match || !resolveExistingText(post, path)) return reject("target_not_existing_reader_text");
      if (!issue.slide_numbers.includes(Number(match[1]) + 1)) return reject("target_slide_mapping_mismatch");
      targets.push(path);
    }
  }
  if (new Set(targets).size !== targets.length) return reject("conflicting_or_duplicate_targets");

  const plan = [
    { stage: "bounded_content_patch", maxTokens: patchMaxTokens },
    { stage: "independent_post_patch_review", maxTokens: reviewerMaxTokens }
  ];
  let capacity;
  try {
    capacity = inspectInferencePlanCapacity(budget, plan);
  } catch {
    return reject("invalid_inference_plan");
  }
  if (!capacity.allowed) return { allowed: false, reason: "insufficient_transaction_budget", targets, capacity, plan: capacity.plan };
  return { allowed: true, reason: "eligible_local_text_transaction", targets, capacity, plan: capacity.plan };
}

/** A transaction succeeds only when every post-patch gate is explicitly true. */
export function decideRepairTransaction({ patchParsed, patchApplied, deterministicValidationPassed, secondReview, expectedClaimIds }) {
  if (!patchParsed) return { accepted: false, terminal: true, reason: "invalid_patch_response" };
  if (!patchApplied) return { accepted: false, terminal: true, reason: "patch_rejected" };
  if (!deterministicValidationPassed) return { accepted: false, terminal: true, reason: "post_patch_validation_failed" };
  const expected = Array.isArray(expectedClaimIds) ? expectedClaimIds : [];
  const assessments = secondReview?.claim_assessments;
  const actualIds = Array.isArray(assessments) ? assessments.map(item => item?.claim_id) : [];
  const exactClaimCoverage = expected.length > 0 && new Set(expected).size === expected.length &&
    actualIds.length === expected.length && new Set(actualIds).size === actualIds.length &&
    expected.every(id => actualIds.includes(id));
  const validIssues = Array.isArray(secondReview?.issues) &&
    secondReview.issues.every(issue => SEVERITIES.has(issue?.severity));
  const secondReviewPassed = secondReview?.decision === "PASS" && exactClaimCoverage &&
    assessments.every(item => item?.verdict === "supported") && validIssues &&
    !secondReview.issues.some(issue => issue.severity === "critical" || issue.severity === "major");
  if (!secondReviewPassed) return { accepted: false, terminal: true, reason: "independent_second_review_failed" };
  return { accepted: true, terminal: true, reason: "repair_transaction_accepted" };
}

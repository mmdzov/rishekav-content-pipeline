import test from "node:test";
import assert from "node:assert/strict";
import { validate, validatePersianLanguage } from "../src/content-guards.mjs";
import { validateReviewerResponse } from "../src/reviewer-contract.mjs";
import { createInferenceBudget } from "../src/inference-budget.mjs";
import { planRepairTransaction, decideRepairTransaction } from "../src/repair-transaction-policy.mjs";
import { parseContentPatchResponse } from "../src/content-patch-response.mjs";
import { applyBoundedContentPatch } from "../src/content-patch-contract.mjs";

const makePost = () => ({
  title: "چرا عادت‌ها همیشه با انگیزه ساخته نمی‌شوند؟",
  category: "روان‌شناسی و رفتار",
  goal: "آموزش",
  caption: "برای فهم عادت، فقط به انگیزه نگاه نکنیم؛ محیط و تکرار هم نقش دارند. این یک چارچوب برای تحلیل رفتار است.",
  slides: [
    { type: "cover", title: "عادت فقط محصول انگیزه نیست", body: "رفتار از تعامل فرد و محیط شکل می‌گیرد.", eyebrow: "یک پرسش مهم" },
    { type: "content", title: "نشانهٔ مبهم", body: "گاهی رفتار موردنظر در موقعیت مشخصی آغاز نمی‌شود.", eyebrow: "گام یک" },
    { type: "content", title: "نقش زمینه", body: "نشانه‌های محیطی می‌توانند احتمال تکرار رفتار را تغییر دهند.", eyebrow: "گام دو" },
    { type: "content", title: "تکرار در موقعیت", body: "تکرار رفتار در زمینه‌ای مشابه به شکل‌گیری الگو کمک می‌کند." },
    { type: "content", title: "انگیزه کافی نیست", body: "انگیزه می‌تواند نوسان کند؛ طراحی زمینه مانع وابستگی کامل به آن می‌شود." },
    { type: "content", title: "جمع‌بندی", body: "برای تغییر رفتار، رابطهٔ میان نشانه، زمینه و پاسخ را بررسی کن." }
  ],
  research: {
    claims: [
      { id: "C1", claim: "نشانه‌های محیطی در شکل‌گیری رفتارهای عادتی نقش دارند." },
      { id: "C2", claim: "تکرار رفتار در زمینهٔ مشابه می‌تواند به خودکارشدن آن کمک کند." }
    ],
    sources: [
      { title: "منبع پژوهشی یک", url: "https://example.org/one", claims_supported: ["C1"] },
      { title: "منبع پژوهشی دو", url: "https://example.org/two", claims_supported: ["C2"] },
      { title: "منبع پژوهشی سه", url: "https://example.org/three", claims_supported: ["C1", "C2"] }
    ],
    counterpoints: ["زمینه تنها عامل رفتار نیست."],
    limitations: ["تفاوت‌های فردی باید در تفسیر لحاظ شوند."],
    confidence: "medium",
    research_summary: "این خلاصه برای آزمون قرارداد ساختاری استفاده می‌شود."
  }
});

const sources = post => post.research.sources.map(source => ({
  title: source.title,
  claims_supported: source.claims_supported
}));
const claims = post => post.research.claims.map(claim => claim.id);
const firstReviewRaw = post => ({
  decision: "REJECT",
  summary: "یک اصلاح نگارشی محدود لازم است، بدون تغییر ادعا یا شواهد.",
  claim_assessments: [
    { claim_id: "C1", verdict: "supported", rationale: "شواهد منبع اول از این ادعای محدود پشتیبانی می‌کند.", source_titles: ["منبع پژوهشی یک"], slide_numbers: [3] },
    { claim_id: "C2", verdict: "supported", rationale: "منبع دوم رابطهٔ تکرار و زمینه را پشتیبانی می‌کند.", source_titles: ["منبع پژوهشی دو"], slide_numbers: [4] }
  ],
  issues: [{
    severity: "major",
    description: "عبارت اسلاید دوم از نظر نگارشی مبهم است و به بازنویسی محدود نیاز دارد.",
    claim_ids: [],
    slide_numbers: [2],
    repairability: "local_text",
    target_fields: ["slides[1].body"]
  }]
});
const secondReviewRaw = () => ({
  decision: "PASS",
  summary: "پس از اصلاح، استدلال و بیان روشن است و ایراد مسدودکننده‌ای باقی نمانده است.",
  claim_assessments: [
    { claim_id: "C1", verdict: "supported", rationale: "متن اصلاح‌شده همچنان در محدودهٔ شواهد منبع اول باقی مانده است.", source_titles: ["منبع پژوهشی یک"], slide_numbers: [3] },
    { claim_id: "C2", verdict: "supported", rationale: "صورت‌بندی ادعا با شواهد منبع دوم سازگار است.", source_titles: ["منبع پژوهشی دو"], slide_numbers: [4] }
  ],
  issues: []
});
const validateReview = (raw, post) => validateReviewerResponse(raw, {
  claimIds: claims(post),
  slideCount: post.slides.length,
  sources: sources(post)
});
const budget = () => createInferenceBudget({ maxRequests: 9, maxRequestedTokens: 52000 });
const runAcceptedTransaction = ({ patchRaw, secondReview = secondReviewRaw(), validation = true } = {}) => {
  const original = makePost();
  validate(original);
  validatePersianLanguage(original);
  const firstReview = validateReview(firstReviewRaw(original), original);
  const plan = planRepairTransaction({
    review: firstReview,
    post: original,
    budget: budget(),
    patchMaxTokens: 1800,
    reviewerMaxTokens: 4000
  });
  assert.equal(plan.allowed, true);
  const raw = patchRaw ?? JSON.stringify({
    patches: [{ target: "slides[1].body", value: "در موقعیت مشخص، نشانه‌ای روشن می‌تواند آغاز رفتار را آسان‌تر کند." }]
  });
  const parsedPatches = parseContentPatchResponse(raw, plan.targets);
  const patched = applyBoundedContentPatch(original, parsedPatches, plan.targets);
  let deterministicValidationPassed = true;
  try {
    if (validation) {
      validate(patched);
      validatePersianLanguage(patched);
    } else {
      const invalidPost = structuredClone(patched);
      invalidPost.slides[1].body = "Это кириллический текст с посторонней письменностью.";
      validate(invalidPost);
      validatePersianLanguage(invalidPost);
    }
  } catch {
    deterministicValidationPassed = false;
  }
  const checkedSecondReview = secondReview ? validateReview(secondReview, patched) : null;
  const outcome = decideRepairTransaction({
    patchParsed: true,
    patchApplied: true,
    deterministicValidationPassed,
    secondReview: checkedSecondReview,
    expectedClaimIds: claims(original)
  });
  return { original, patched, outcome, plan };
};

test("offline integration: review -> preflight -> strict patch -> clone -> deterministic validation -> independent PASS", () => {
  const { original, patched, outcome, plan } = runAcceptedTransaction();
  assert.deepEqual(outcome, { accepted: true, terminal: true, reason: "repair_transaction_accepted" });
  assert.equal(patched.slides[1].body, "در موقعیت مشخص، نشانه‌ای روشن می‌تواند آغاز رفتار را آسان‌تر کند.");
  assert.equal(original.slides[1].body, "گاهی رفتار موردنظر در موقعیت مشخصی آغاز نمی‌شود.");
  const restored = structuredClone(patched);
  restored.slides[1].body = original.slides[1].body;
  assert.deepEqual(restored, original, "only the explicitly authorized text leaf may differ");
  assert.deepEqual(plan.targets, ["slides[1].body"]);
});

test("malformed or incomplete Patch JSON terminates before application", () => {
  const original = makePost();
  const plan = planRepairTransaction({
    review: validateReview(firstReviewRaw(original), original),
    post: original,
    budget: budget(),
    patchMaxTokens: 1800,
    reviewerMaxTokens: 4000
  });
  for (const raw of ["not json", '{"patches":[]}', JSON.stringify({ patches: [{ target: "slides[1].body", value: "متن" }, { target: "slides[1].body", value: "تکرار" }] })]) {
    assert.throws(() => parseContentPatchResponse(raw, plan.targets));
  }
  assert.deepEqual(decideRepairTransaction({
    patchParsed: false, patchApplied: false, deterministicValidationPassed: false, secondReview: null
  }), { accepted: false, terminal: true, reason: "invalid_patch_response" });
});

test("unauthorized target cannot be parsed or applied", () => {
  const original = makePost();
  const plan = planRepairTransaction({
    review: validateReview(firstReviewRaw(original), original),
    post: original,
    budget: budget(),
    patchMaxTokens: 1800,
    reviewerMaxTokens: 4000
  });
  const raw = JSON.stringify({ patches: [{ target: "slides[0].title", value: "عنوان تازه و نامجاز" }] });
  assert.throws(() => parseContentPatchResponse(raw, plan.targets));
  assert.throws(() => applyBoundedContentPatch(original, [{ target: "slides[0].title", value: "عنوان تازه و نامجاز" }], plan.targets));
});

test("deterministic whole-post validation failure is terminal", () => {
  const { outcome } = runAcceptedTransaction({ validation: false });
  assert.deepEqual(outcome, { accepted: false, terminal: true, reason: "post_patch_validation_failed" });
});

test("independent second review rejection or unsupported evidence is terminal", () => {
  const rejected = secondReviewRaw();
  rejected.decision = "REJECT";
  assert.equal(runAcceptedTransaction({ secondReview: rejected }).outcome.reason, "independent_second_review_failed");
  const unsupported = secondReviewRaw();
  unsupported.claim_assessments[0].verdict = "not_supported";
  assert.equal(runAcceptedTransaction({ secondReview: unsupported }).outcome.reason, "independent_second_review_failed");
});

test("second review with a major or critical issue is terminal", () => {
  for (const severity of ["major", "critical"]) {
    const review = secondReviewRaw();
    review.issues = [{
      severity,
      description: "یک ایراد مهم پس از اصلاح باقی مانده است.",
      claim_ids: ["C1"],
      slide_numbers: [3],
      repairability: "global_argument",
      target_fields: []
    }];
    assert.equal(runAcceptedTransaction({ secondReview: review }).outcome.reason, "independent_second_review_failed");
  }
});

test("insufficient budget blocks the transaction without consuming budget", () => {
  const original = makePost();
  const review = validateReview(firstReviewRaw(original), original);
  const limited = createInferenceBudget({ maxRequests: 1, maxRequestedTokens: 52000 });
  const before = structuredClone(limited);
  const result = planRepairTransaction({
    review,
    post: original,
    budget: limited,
    patchMaxTokens: 1800,
    reviewerMaxTokens: 4000
  });
  assert.equal(result.allowed, false);
  assert.equal(result.reason, "insufficient_transaction_budget");
  assert.deepEqual(limited, before);
});

import test from "node:test";
import assert from "node:assert/strict";
import { applyBoundedContentPatch, buildSlideRepairContext } from "../src/content-patch-contract.mjs";

function fixture() {
  return {
    title: "عنوان محتوای آزمایشی",
    goal: "آموزش",
    caption: "این یک کپشن فارسی معتبر برای تست قرارداد ترمیم است.",
    slides: [
      { type: "cover", title: "پرسش اصلی", body: "شروع استدلال" },
      { type: "content", title: "علت نخست", body: "توضیح علت نخست" },
      { type: "content", title: "پیامد", body: "پیامد علت نخست" },
      { type: "content", title: "راهکار", body: "راهکار متناسب" },
      { type: "content", title: "جمع‌بندی", body: "نتیجه‌گیری" },
      { type: "content", title: "پایان", body: "دعوت به تأمل" }
    ],
    research: {
      counterpoints: ["نکته مخالف"],
      limitations: ["محدودیت شواهد"],
      claims: [{ id: "C1", claim: "ادعا" }],
      sources: [{ title: "منبع آزمایشی", claims_supported: ["C1"] }]
    }
  };
}

test("patch changes only its authorized leaf and preserves all unaffected content", () => {
  const post = fixture();
  const before = structuredClone(post);
  const next = applyBoundedContentPatch(post, [{ target: "slides[2].body", value: "پیامد اصلاح‌شده با حفظ پیوند استدلال" }], ["slides[2].body"]);
  assert.equal(next.slides[2].body, "پیامد اصلاح‌شده با حفظ پیوند استدلال");
  const unaffectedProjection = structuredClone(next);
  unaffectedProjection.slides[2].body = before.slides[2].body;
  assert.deepEqual(unaffectedProjection, before);
  assert.deepEqual(post, before);
});

test("rejects unauthorized targets even when the path exists", () => {
  assert.throws(() => applyBoundedContentPatch(fixture(), [{ target: "slides[1].body", value: "تغییر" }], ["slides[2].body"]), /unauthorized/);
});

test("rejects duplicate targets, empty values, missing paths, and non-text fields", () => {
  const post = fixture();
  assert.throws(() => applyBoundedContentPatch(post, [{ target: "slides[2].body", value: "اول" }, { target: "slides[2].body", value: "دوم" }], ["slides[2].body"]), /duplicate/);
  assert.throws(() => applyBoundedContentPatch(post, [{ target: "slides[2].body", value: " " }], ["slides[2].body"]), /non-empty/);
  assert.throws(() => applyBoundedContentPatch(post, [{ target: "slides[2].missing", value: "متن" }], ["slides[2].missing"]), /approved reader-facing text field/);
  assert.throws(() => applyBoundedContentPatch(post, [{ target: "slides[2].type", value: "متن" }], ["slides[2].type"]), /approved reader-facing text field/);
});

test("rejects unsafe or malformed path syntax, including missing separators", () => {
  const post = fixture();
  for (const target of ["slides[2].__proto__.polluted", "slides[2]body", "slides..body", "slides[2].body.extra"]) {
    assert.throws(() => applyBoundedContentPatch(post, [{ target, value: "x" }], [target]));
  }
});

test("builds repair context with thesis, target, neighbors, full sequence and evidence mappings", () => {
  const post = fixture();
  const context = buildSlideRepairContext(post, 2);
  assert.equal(context.thesis, post.title);
  assert.equal(context.targetSlide.title, "پیامد");
  assert.equal(context.previousSlide.title, "علت نخست");
  assert.equal(context.nextSlide.title, "راهکار");
  assert.equal(context.fullSequence.length, post.slides.length);
  assert.deepEqual(context.research, post.research);
  context.fullSequence[1].body = "mutated";
  context.research.claims[0].claim = "mutated";
  assert.equal(post.slides[1].body, "توضیح علت نخست");
  assert.equal(post.research.claims[0].claim, "ادعا");
});

test("uses an explicit thesis when present and never substitutes the generic content goal", () => {
  const post = fixture();
  post.thesis = "تز روشن درباره رابطه علت و پیامد";
  assert.equal(buildSlideRepairContext(post, 2).thesis, post.thesis);
  delete post.thesis;
  assert.equal(buildSlideRepairContext(post, 2).thesis, post.title);
});

test("rejects an invalid slide index rather than silently dropping context", () => {
  assert.throws(() => buildSlideRepairContext(fixture(), 99), /outside the post/);
});

import test from "node:test";
import assert from "node:assert/strict";
import { applyBoundedPatch, buildContextualPatchContext } from "../src/contextual-patch.mjs";

const fixture = {
  title: "چرا تصمیم‌های کوچک مسیر را تغییر می‌دهند؟",
  caption: "شرح کامل ایده و دعوت به گفت‌وگو.",
  slides: [
    { type: "cover", title: "یک انتخاب کوچک", body: "شروع استدلال" },
    { type: "content", title: "اثر انباشته", body: "هر تکرار احتمال تکرار بعدی را تغییر می‌دهد." },
    { type: "content", title: "بازخورد محیط", body: "محیط رفتار را تقویت یا تضعیف می‌کند." },
    { type: "content", title: "نتیجه", body: "پس باید چرخه را دید." }
  ],
  research: {
    claims: [{ id: "C1", claim: "ادعای نمونه" }],
    sources: [{ title: "منبع نمونه", url: "https://example.org", claims_supported: ["C1"] }],
    counterpoints: ["توضیح جایگزین"],
    limitations: ["محدودیت نمونه"]
  }
};

test("context includes thesis, full target, adjacent slides, argument outline and evidence mappings", () => {
  const context = buildContextualPatchContext(fixture, "slides[2].body");
  assert.equal(context.thesis, fixture.title);
  assert.equal(context.target.current_value, fixture.slides[2].body);
  assert.equal(context.neighbors.previous.body, fixture.slides[1].body);
  assert.equal(context.neighbors.next.body, fixture.slides[3].body);
  assert.equal(context.ordered_argument.length, fixture.slides.length);
  assert.equal(context.ordered_argument[0].body, undefined);
  assert.deepEqual(context.research.claims, fixture.research.claims);
  assert.deepEqual(context.research.sources, fixture.research.sources);
});

test("context handles first and last slides without inventing neighbors", () => {
  assert.equal(buildContextualPatchContext(fixture, "slides[0].body").neighbors.previous, null);
  assert.equal(buildContextualPatchContext(fixture, "slides[3].title").neighbors.next, null);
});

test("context rejects non-slide, missing, and out-of-range targets", () => {
  assert.throws(() => buildContextualPatchContext(fixture, "caption"), /must identify a slide/);
  assert.throws(() => buildContextualPatchContext(fixture, "slides[8].body"), /out of range/);
});

test("bounded patch changes only the authorized target and preserves every other field", () => {
  const before = structuredClone(fixture);
  const updated = applyBoundedPatch(fixture, [
    { path: "slides[2].body", value: "محیط می‌تواند این رفتار را تقویت کند یا مانع آن شود." }
  ], ["slides[2].body"]);
  assert.equal(updated.slides[2].body, "محیط می‌تواند این رفتار را تقویت کند یا مانع آن شود.");
  const expected = structuredClone(before);
  expected.slides[2].body = updated.slides[2].body;
  assert.deepEqual(updated, expected);
  assert.deepEqual(fixture, before, "the original input must not be mutated");
});

test("bounded patch rejects paths outside the explicit allowlist", () => {
  assert.throws(() => applyBoundedPatch(fixture, [
    { path: "slides[1].body", value: "متن جایگزین" }
  ], ["slides[2].body"]), /unauthorized path/);
});

test("bounded patch rejects duplicate paths and duplicate allowlist entries", () => {
  assert.throws(() => applyBoundedPatch(fixture, [
    { path: "slides[2].body", value: "الف" },
    { path: "slides[2].body", value: "ب" }
  ], ["slides[2].body"]), /duplicate target/);
  assert.throws(() => applyBoundedPatch(fixture, [
    { path: "slides[2].body", value: "الف" }
  ], ["slides[2].body", "slides[2].body"]), /duplicate paths/);
});

test("bounded patch rejects type changes, missing values, and missing targets", () => {
  assert.throws(() => applyBoundedPatch(fixture, [
    { path: "slides[2].body", value: { text: "متن" } }
  ], ["slides[2].body"]), /type does not match/);
  assert.throws(() => applyBoundedPatch(fixture, [
    { path: "slides[2].body" }
  ], ["slides[2].body"]), /type does not match/);
  assert.throws(() => applyBoundedPatch(fixture, [
    { path: "slides[2].missing", value: "x" }
  ], ["slides[2].missing"]), /does not exist/);
});

test("bounded patch blocks prototype-related path segments", () => {
  assert.throws(() => applyBoundedPatch(fixture, [
    { path: "slides[2].body.constructor", value: "x" }
  ], ["slides[2].body.constructor"]), /Invalid patch target path|Unsafe patch target path/);
});

test("bounded patch supports an explicitly authorized multi-field transaction", () => {
  const updated = applyBoundedPatch(fixture, [
    { path: "slides[2].title", value: "نقش محیط" },
    { path: "slides[2].body", value: "محیط می‌تواند رفتار را تغییر دهد." }
  ], ["slides[2].title", "slides[2].body"]);
  assert.equal(updated.slides[2].title, "نقش محیط");
  assert.equal(updated.slides[2].body, "محیط می‌تواند رفتار را تغییر دهد.");
  assert.equal(updated.slides[1].body, fixture.slides[1].body);
});

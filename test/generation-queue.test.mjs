import test from "node:test";
import assert from "node:assert/strict";
import { isGenerationCandidate, selectGenerationBatch } from "../src/generation-queue.mjs";

function page(id = "page-1", overrides = {}) {
  return { id, properties: {
    "وضعیت": { status: { name: "در حال تولید" } },
    "وضعیت انتشار": { select: { name: "آماده" } },
    "قالب": { select: { name: "اسلایدی" } },
    "شناسه رسانه": { rich_text: [] },
    "لینک انتشار": { url: null },
    ...overrides
  }};
}

test("accepts a fresh ChatGPT-generated carousel awaiting technical rendering", () => {
  assert.equal(isGenerationCandidate(page()), true);
});

test("accepts a fresh ChatGPT-generated single-image post awaiting technical rendering", () => {
  assert.equal(isGenerationCandidate(page("page-1", { "قالب": { select: { name: "تک‌تصویری" } } })), true);
});

test("rejects content that has not entered direct generation", () => {
  assert.equal(isGenerationCandidate(page("page-1", { "وضعیت": { status: { name: "ایده" } } })), false);
});

test("rejects content not marked ready for the publication queue", () => {
  assert.equal(isGenerationCandidate(page("page-1", { "وضعیت انتشار": { select: { name: "نیازمند بررسی" } } })), false);
});

test("rejects unsupported formats", () => {
  assert.equal(isGenerationCandidate(page("page-1", { "قالب": { select: { name: "استوری" } } })), false);
  assert.equal(isGenerationCandidate(page("page-1", { "قالب": { select: { name: "نامعتبر" } } })), false);
});

test("rejects already published or ambiguous records", () => {
  assert.equal(isGenerationCandidate(page("page-1", { "شناسه رسانه": { rich_text: [{ plain_text: "123" }] } })), false);
  assert.equal(isGenerationCandidate(page("page-1", { "لینک انتشار": { url: "https://instagram.com/p/example" } })), false);
});

test("selects at most five unique eligible pages in source order", () => {
  const pages = [
    page("a"), page("b"),
    page("not-ready", { "وضعیت": { status: { name: "ایده" } } }),
    page("a"), page("c"), page("d"), page("e"), page("f")
  ];
  assert.deepEqual(selectGenerationBatch(pages), ["a", "b", "c", "d", "e"]);
});

test("supports a smaller positive batch limit", () => {
  assert.deepEqual(selectGenerationBatch([page("a"), page("b")], 1), ["a"]);
});

test("rejects unsafe or unbounded batch limits", () => {
  for (const limit of [0, 6, -1, 1.5, "5"]) {
    assert.throws(() => selectGenerationBatch([page("a")], limit), RangeError);
  }
});

test("ignores rows without stable page IDs", () => {
  assert.deepEqual(selectGenerationBatch([{ properties: page().properties }, page("b")]), ["b"]);
});

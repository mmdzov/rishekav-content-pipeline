import test from "node:test";
import assert from "node:assert/strict";
import { isGenerationCandidate } from "../src/generation-queue.mjs";

function page(overrides = {}) {
  return { properties: {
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
  assert.equal(isGenerationCandidate(page({ "قالب": { select: { name: "تک‌تصویری" } } })), true);
});

test("rejects content that has not entered direct generation", () => {
  assert.equal(isGenerationCandidate(page({ "وضعیت": { status: { name: "ایده" } } })), false);
});

test("rejects content not marked ready for the publication queue", () => {
  assert.equal(isGenerationCandidate(page({ "وضعیت انتشار": { select: { name: "نیازمند بررسی" } } })), false);
});

test("rejects unsupported formats", () => {
  assert.equal(isGenerationCandidate(page({ "قالب": { select: { name: "استوری" } } })), false);
  assert.equal(isGenerationCandidate(page({ "قالب": { select: { name: "نامعتبر" } } })), false);
});

test("rejects already published or ambiguous records", () => {
  assert.equal(isGenerationCandidate(page({ "شناسه رسانه": { rich_text: [{ plain_text: "123" }] } })), false);
  assert.equal(isGenerationCandidate(page({ "لینک انتشار": { url: "https://instagram.com/p/example" } })), false);
});

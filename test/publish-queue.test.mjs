import test from "node:test";
import assert from "node:assert/strict";
import { isPublishCandidate, selectOldestPublishCandidate } from "../src/publish-queue.mjs";

const now = new Date("2026-12-17T20:00:00.000Z");
function page(id, overrides = {}) {
  return { id, properties: {
    "وضعیت": { status: { name: "آماده انتشار" } },
    "وضعیت انتشار": { select: { name: "آماده" } },
    "شناسه رسانه": { rich_text: [] },
    "لینک انتشار": { url: null },
    "تاریخ انتشار": { date: null },
    ...overrides
  }};
}

test("accepts an approved, ready, unpublished item with no future schedule", () => {
  assert.equal(isPublishCandidate(page("a"), now), true);
});

test("selects the oldest eligible item in the supplied creation order", () => {
  const future = page("future", { "تاریخ انتشار": { date: { start: "2026-12-18T09:00:00+03:30" } } });
  const published = page("published", { "شناسه رسانه": { rich_text: [{ plain_text: "123" }] } });
  const oldest = page("oldest");
  const next = page("next");
  assert.equal(selectOldestPublishCandidate([future, published, oldest, next], now).id, "oldest");
});

test("rejects records outside approved editorial or publication states", () => {
  assert.equal(isPublishCandidate(page("idea", { "وضعیت": { status: { name: "ایده" } } }), now), false);
  assert.equal(isPublishCandidate(page("blocked", { "وضعیت انتشار": { select: { name: "نیازمند بررسی" } } }), now), false);
});

test("rejects already published or ambiguous records", () => {
  assert.equal(isPublishCandidate(page("media", { "شناسه رسانه": { rich_text: [{ plain_text: "123" }] } }), now), false);
  assert.equal(isPublishCandidate(page("url", { "لینک انتشار": { url: "https://instagram.com/p/example" } }), now), false);
});

test("rejects future and malformed explicit publication dates", () => {
  assert.equal(isPublishCandidate(page("future", { "تاریخ انتشار": { date: { start: "2026-12-18T09:00:00+03:30" } } }), now), false);
  assert.equal(isPublishCandidate(page("bad", { "تاریخ انتشار": { date: { start: "2026-12-17" } } }), now), false);
});

test("normalizes bidirectional controls in status values", () => {
  const candidate = page("rtl", { "وضعیت": { status: { name: "\u200fآماده انتشار\u200f" } } });
  assert.equal(isPublishCandidate(candidate, now), true);
});

test("returns null when no item is eligible", () => {
  assert.equal(selectOldestPublishCandidate([page("future", { "تاریخ انتشار": { date: { start: "2026-12-18T09:00:00+03:30" } } })], now), null);
});

import test from "node:test";
import assert from "node:assert/strict";
import { buildGenerationQueueFilter } from "../src/generation-queue-query.mjs";
import { buildPublishQueueFilter } from "../src/publish-queue-query.mjs";

test("generation query prefilters states, supported formats, and unpublished identifiers", () => {
  const filter = buildGenerationQueueFilter();
  assert.deepEqual(filter.and[0], { property: "وضعیت", status: { equals: "در حال تولید" } });
  assert.deepEqual(filter.and[1], { property: "وضعیت انتشار", select: { equals: "آماده" } });
  assert.deepEqual(filter.and[2], { or: [
    { property: "قالب", select: { equals: "اسلایدی" } },
    { property: "قالب", select: { equals: "تک‌تصویری" } }
  ]});
  assert.deepEqual(filter.and[3], { property: "شناسه رسانه", rich_text: { is_empty: true } });
  assert.deepEqual(filter.and[4], { property: "لینک انتشار", url: { is_empty: true } });
});

test("publisher query prefilters approved, ready, unpublished records", () => {
  const filter = buildPublishQueueFilter();
  assert.deepEqual(filter, { and: [
    { property: "وضعیت", status: { equals: "آماده انتشار" } },
    { property: "وضعیت انتشار", select: { equals: "آماده" } },
    { property: "شناسه رسانه", rich_text: { is_empty: true } },
    { property: "لینک انتشار", url: { is_empty: true } }
  ]});
});

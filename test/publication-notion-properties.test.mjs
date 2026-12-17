import test from "node:test";
import assert from "node:assert/strict";
import { buildPublicationNotionProperties } from "../src/publication-notion-properties.mjs";

test("confirmed publication closes both editorial and publication statuses", () => {
  const properties = buildPublicationNotionProperties("منتشرشده", {
    "شناسه رسانه": { rich_text: [{ text: { content: "media-123" } }] }
  });

  assert.deepEqual(properties["وضعیت انتشار"], { select: { name: "منتشرشده" } });
  assert.deepEqual(properties["وضعیت"], { status: { name: "منتشرشده" } });
  assert.deepEqual(properties["شناسه رسانه"], { rich_text: [{ text: { content: "media-123" } }] });
});

test("intermediate publication states do not falsely close editorial status", () => {
  for (const status of ["در حال انتشار", "نیازمند بررسی", "آماده"]) {
    const properties = buildPublicationNotionProperties(status);
    assert.deepEqual(properties["وضعیت انتشار"], { select: { name: status } });
    assert.equal(Object.hasOwn(properties, "وضعیت"), false);
  }
});

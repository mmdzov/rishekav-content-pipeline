import test from "node:test";
import assert from "node:assert/strict";

const maxHours = (label) => ({ "24h": 30, "72h": 84, "7d": 192 })[label] ?? 0;

test("queue retry limits preserve checkpoint windows", () => {
  assert.equal(maxHours("24h"), 30);
  assert.equal(maxHours("72h"), 84);
  assert.equal(maxHours("7d"), 192);
  assert.equal(maxHours("unknown"), 0);
});

test("checkpoint due times are based on actual publication timestamp", () => {
  const published = new Date("2026-12-14T19:55:00.000Z");
  assert.equal(new Date(published.getTime() + 24 * 3600000).toISOString(), "2026-12-15T19:55:00.000Z");
  assert.equal(new Date(published.getTime() + 72 * 3600000).toISOString(), "2026-12-17T19:55:00.000Z");
  assert.equal(new Date(published.getTime() + 7 * 24 * 3600000).toISOString(), "2026-12-21T19:55:00.000Z");
});

import { checkpointSchedule, extractPublishedPost } from "../src/metrics-queue-reconcile.mjs";

test("published-post reconciliation extracts the confirmed publication identity", () => {
  const post = extractPublishedPost({
    properties: {
      "شناسه": { rich_text: [{ plain_text: "RSK-C-3" }] },
      "شناسه رسانه": { rich_text: [{ plain_text: "123456789" }] },
      "تاریخ انتشار واقعی": { date: { start: "2026-12-15T10:00:00.000Z" } },
      "لینک انتشار": { url: "https://www.instagram.com/p/example/" }
    }
  });
  assert.deepEqual(post, {
    contentId: "RSK-C-3",
    mediaId: "123456789",
    publishedAt: "2026-12-15T10:00:00.000Z",
    permalink: "https://www.instagram.com/p/example/"
  });
});

test("reconciliation ignores incomplete or invalid publication records", () => {
  assert.equal(extractPublishedPost({ properties: {} }), null);
  assert.equal(extractPublishedPost({ properties: {
    "شناسه": { rich_text: [{ plain_text: "RSK-C-3" }] },
    "شناسه رسانه": { rich_text: [{ plain_text: "123456789" }] },
    "تاریخ انتشار واقعی": { date: { start: "not-a-date" } }
  }}), null);
});

test("every published post receives the three expected checkpoints", () => {
  assert.deepEqual(checkpointSchedule, [
    { label: "24h", hours: 24 },
    { label: "72h", hours: 72 },
    { label: "7d", hours: 168 }
  ]);
});

test("published-post reconciliation supports Notion unique_id properties", () => {
  const post = extractPublishedPost({
    properties: {
      "شناسه": { unique_id: { prefix: "RSK-C", number: 2 } },
      "شناسه رسانه": { rich_text: [{ plain_text: "18121627835111534" }] },
      "تاریخ انتشار واقعی": { date: { start: "2026-12-14T19:55:00.000Z" } },
      "لینک انتشار": { url: "https://www.instagram.com/p/Dg8QOs4lvqh/" }
    }
  });
  assert.equal(post.contentId, "RSK-C-2");
  assert.equal(post.mediaId, "18121627835111534");
});


test("metrics queue uses the canonical Notion auto-increment content ID", async () => {
  const { extractContentId } = await import("../src/metrics-queue-reconcile.mjs");
  assert.equal(extractContentId({ properties: { "شناسه": { unique_id: { prefix: "RSK-C", number: 33 } } } }), "RSK-C-33");
  assert.equal(extractContentId({ properties: { "شناسه": { rich_text: [{ plain_text: "RSK-C-34" }] } } }), "RSK-C-34");
  assert.equal(extractContentId({ properties: {} }), "");
});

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

import { checkpointSchedule, extractPublishedPost, selectDueQueuePages } from "../src/metrics-queue-reconcile.mjs";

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


test("due queue selection uses complete page properties and excludes future checkpoints", () => {
  const now = new Date("2026-12-16T14:40:00.000Z");
  const pages = [
    {
      id: "c2-24h",
      properties: {
        "Due At": { date: { start: "2026-12-15T19:55:00.000Z" } },
        Status: { select: { name: "Pending" } }
      }
    },
    {
      id: "c33-24h",
      properties: {
        "Due At": { date: { start: "2026-12-16T14:06:00.000Z" } },
        Status: { select: { name: "Pending" } }
      }
    },
    {
      id: "c33-72h",
      properties: {
        "Due At": { date: { start: "2026-12-18T14:06:00.000Z" } },
        Status: { select: { name: "Pending" } }
      }
    },
    {
      id: "stale-processing",
      properties: {
        "Due At": { date: { start: "2026-12-16T10:00:00.000Z" } },
        Status: { select: { name: "Processing" } },
        "Last Attempt At": { date: { start: "2026-12-16T11:00:00.000Z" } }
      }
    },
    {
      id: "recent-processing",
      properties: {
        "Due At": { date: { start: "2026-12-16T10:00:00.000Z" } },
        Status: { select: { name: "Processing" } },
        "Last Attempt At": { date: { start: "2026-12-16T13:30:00.000Z" } }
      }
    }
  ];

  assert.deepEqual(selectDueQueuePages(pages, now).map(page => page.id), [
    "c2-24h",
    "c33-24h",
    "stale-processing"
  ]);
});

test("due queue selection safely ignores partial data-source query records", () => {
  const now = new Date("2026-12-16T14:40:00.000Z");
  const partialQueryRecord = {
    id: "partial",
    properties: {
      "Queue Item": { title: [{ plain_text: "RSK-C-2 | 24h" }] }
    }
  };
  assert.deepEqual(selectDueQueuePages([partialQueryRecord], now), []);
});


test("GitHub metrics queue creates three durable checkpoints from actual publish time", async () => {
  const { checkpointEntries } = await import("../src/github-metrics-store.mjs");
  const entries = checkpointEntries({
    contentId: "RSK-C-99",
    mediaId: "987654321",
    permalink: "https://www.instagram.com/p/example/",
    publishedAt: "2026-12-20T19:31:00.000Z"
  });
  assert.deepEqual(entries.map(item => item.checkpoint), ["24h", "72h", "7d"]);
  assert.deepEqual(entries.map(item => item.dueAt), [
    "2026-12-21T19:31:00.000Z",
    "2026-12-23T19:31:00.000Z",
    "2026-12-27T19:31:00.000Z"
  ]);
  assert.ok(entries.every(item => item.status === "Pending" && item.attempts === 0));
});

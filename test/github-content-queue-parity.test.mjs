import test from "node:test";
import assert from "node:assert/strict";
import {
  selectGitHubGenerationBatch,
  selectOldestGitHubGenerationLock,
  selectOldestGitHubPublishCandidate
} from "../src/github-content-queue.mjs";
import { selectGenerationBatch } from "../src/generation-queue.mjs";
import { selectOldestPublishCandidate } from "../src/publish-queue.mjs";

const now = new Date("2026-12-21T12:00:00.000Z");

function pair(id, createdAt, overrides = {}) {
  const record = {
    id: "RSK-C-" + id,
    title: "محتوا " + id,
    createdAt,
    editorialStatus: "ایده",
    publicationStatus: "آماده",
    format: "اسلایدی",
    scheduledAt: null,
    mediaId: null,
    permalink: null,
    source: { system: "notion", pageId: "page-" + id },
    ...overrides
  };
  const page = {
    id: "page-" + id,
    created_time: createdAt,
    properties: {
      "وضعیت": { status: { name: record.editorialStatus } },
      "وضعیت انتشار": { select: { name: record.publicationStatus } },
      "قالب": { select: { name: record.format } },
      "شناسه رسانه": { rich_text: record.mediaId ? [{ plain_text: record.mediaId }] : [] },
      "لینک انتشار": { url: record.permalink },
      "تاریخ انتشار": { date: record.scheduledAt ? { start: record.scheduledAt } : null }
    }
  };
  return { record, page };
}

function assertParity(pairs, { batchLimit = 5 } = {}) {
  const records = pairs.map(item => item.record);
  const pages = pairs.map(item => item.page);

  const githubPublish = selectOldestGitHubPublishCandidate(records, now)?.source?.pageId ?? "";
  const notionPublish = selectOldestPublishCandidate(pages, now)?.id ?? "";
  assert.equal(githubPublish, notionPublish, "publication candidate identity");

  const githubBatch = selectGitHubGenerationBatch(records, batchLimit)
    .map(id => records.find(record => record.id === id)?.source?.pageId ?? "");
  const notionBatch = selectGenerationBatch(pages, batchLimit);
  assert.deepEqual(githubBatch, notionBatch, "generation batch membership and order");

  const githubLock = selectOldestGitHubGenerationLock(records)?.source?.pageId ?? "";
  const notionLock = pages
    .filter(page => page.properties["وضعیت"].status.name === "در حال تولید")
    .sort((a, b) => Date.parse(a.created_time) - Date.parse(b.created_time))[0]?.id ?? "";
  assert.equal(githubLock, notionLock, "generation lock identity");
}

test("non-empty queue parity: approved publication, multiple generation candidates and lock", () => {
  const rows = [
    pair(1, "2026-12-01T10:00:00.000Z", { editorialStatus: "آماده انتشار" }),
    pair(2, "2026-12-02T10:00:00.000Z", { editorialStatus: "در حال تولید" }),
    pair(3, "2026-12-03T10:00:00.000Z", { editorialStatus: "در حال تولید", format: "تک‌تصویری" }),
    pair(4, "2026-12-04T10:00:00.000Z", { editorialStatus: "در حال تولید", publicationStatus: "نیازمند بررسی" }),
    pair(5, "2026-12-05T10:00:00.000Z", { editorialStatus: "آماده انتشار", scheduledAt: "2026-12-22T10:00:00.000Z" }),
    pair(6, "2026-12-06T10:00:00.000Z", { editorialStatus: "آماده انتشار", mediaId: "already-published" }),
    pair(7, "2026-12-07T10:00:00.000Z", { editorialStatus: "در حال تولید", format: "استوری" }),
    pair(8, "2026-12-08T10:00:00.000Z", { editorialStatus: "آماده انتشار", publicationStatus: "رد شده" })
  ];
  assertParity(rows, { batchLimit: 5 });
  assert.equal(selectOldestGitHubPublishCandidate(rows.map(x => x.record), now)?.id, "RSK-C-1");
  assert.deepEqual(selectGitHubGenerationBatch(rows.map(x => x.record), 5), ["RSK-C-2", "RSK-C-3"]);
  assert.equal(selectOldestGitHubGenerationLock(rows.map(x => x.record))?.id, "RSK-C-2");
});

test("non-empty queue parity preserves creation order and bounded generation batches", () => {
  const rows = [
    pair(9, "2026-12-09T10:00:00.000Z", { editorialStatus: "در حال تولید" }),
    pair(2, "2026-12-02T10:00:00.000Z", { editorialStatus: "در حال تولید" }),
    pair(4, "2026-12-04T10:00:00.000Z", { editorialStatus: "در حال تولید" }),
    pair(1, "2026-12-01T10:00:00.000Z", { editorialStatus: "در حال تولید" }),
    pair(3, "2026-12-03T10:00:00.000Z", { editorialStatus: "در حال تولید" }),
    pair(5, "2026-12-05T10:00:00.000Z", { editorialStatus: "در حال تولید" })
  ];
  assertParity(rows, { batchLimit: 3 });
  assert.deepEqual(selectGitHubGenerationBatch(rows.map(x => x.record), 3), ["RSK-C-1", "RSK-C-2", "RSK-C-3"]);
});

test("quarantined and already-published rows never become publication candidates", () => {
  const rows = [
    pair(1, "2026-12-01T10:00:00.000Z", { editorialStatus: "رد شده" }),
    pair(2, "2026-12-02T10:00:00.000Z", { editorialStatus: "آماده انتشار", publicationStatus: "نیازمند بررسی" }),
    pair(3, "2026-12-03T10:00:00.000Z", { editorialStatus: "آماده انتشار", permalink: "https://instagram.com/p/example" }),
    pair(4, "2026-12-04T10:00:00.000Z", { editorialStatus: "آماده انتشار", scheduledAt: "2026-12-21" })
  ];
  assertParity(rows);
  assert.equal(selectOldestGitHubPublishCandidate(rows.map(x => x.record), now), null);
});

test("Notion-origin page identity remains stable when record arrays are reordered", () => {
  const rows = [
    pair(1, "2026-12-01T10:00:00.000Z", { editorialStatus: "آماده انتشار" }),
    pair(2, "2026-12-02T10:00:00.000Z", { editorialStatus: "آماده انتشار" })
  ];
  assertParity(rows);
  assertParity([...rows].reverse());
});

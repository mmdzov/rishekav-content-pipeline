import test from "node:test";
import assert from "node:assert/strict";
import {
  hasGitHubGenerationLock,
  isGitHubGenerationCandidate,
  isGitHubPublicationDue,
  isGitHubPublishCandidate,
  selectGitHubGenerationBatch,
  selectOldestGitHubGenerationLock,
  selectOldestGitHubPublishCandidate
} from "../src/github-content-queue.mjs";

const record = (id, overrides = {}) => ({
  id: "RSK-C-" + id,
  title: "محتوا " + id,
  createdAt: new Date(Date.UTC(2026, 11, Number(id))).toISOString(),
  editorialStatus: "آماده انتشار",
  publicationStatus: "آماده",
  format: "اسلایدی",
  scheduledAt: null,
  mediaId: null,
  permalink: null,
  ...overrides
});

test("publication queue selects the oldest eligible stable content ID", () => {
  const records = [
    record(39),
    record(3),
    record(2, { mediaId: "already-published" }),
    record(1, { editorialStatus: "منتشرشده" })
  ];
  const reordered = [record(39, { createdAt: "2026-12-01T00:00:00.000Z" }), record(3, { createdAt: "2026-12-03T00:00:00.000Z" })];
  assert.equal(selectOldestGitHubPublishCandidate(reordered).id, "RSK-C-39");
  assert.equal(selectOldestGitHubPublishCandidate(records).id, "RSK-C-3");
});

test("publication queue fails closed for future, date-only, and malformed schedules", () => {
  const now = new Date("2026-12-21T12:00:00.000Z");
  assert.equal(isGitHubPublicationDue(record(1, { scheduledAt: "2026-12-21T13:00:00.000Z" }), now), false);
  assert.equal(isGitHubPublicationDue(record(2, { scheduledAt: "2026-12-21" }), now), false);
  assert.equal(isGitHubPublicationDue(record(3, { scheduledAt: "not-a-date" }), now), false);
  assert.equal(isGitHubPublicationDue(record(4, { scheduledAt: "2026-12-21T11:00:00.000Z" }), now), true);
  assert.equal(isGitHubPublicationDue(record(5, { scheduledAt: null }), now), true);
});

test("publishing requires both independent statuses and no prior Instagram identity", () => {
  assert.equal(isGitHubPublishCandidate(record(1)), true);
  assert.equal(isGitHubPublishCandidate(record(2, { editorialStatus: "در حال تولید" })), false);
  assert.equal(isGitHubPublishCandidate(record(3, { publicationStatus: "نیازمند بررسی" })), false);
  assert.equal(isGitHubPublishCandidate(record(4, { permalink: "https://www.instagram.com/p/example/" })), false);
  assert.equal(isGitHubPublishCandidate(record(5, { mediaId: "123" })), false);
});

test("generation queue uses supported formats, stable ordering, and a bounded batch", () => {
  const records = [
    record(8, { editorialStatus: "در حال تولید" }),
    record(2, { editorialStatus: "در حال تولید" }),
    record(3, { editorialStatus: "در حال تولید", format: "مقاله" }),
    record(4, { editorialStatus: "در حال تولید", publicationStatus: "نیازمند بررسی" }),
    record(5, { editorialStatus: "در حال تولید", format: "تک‌تصویری" })
  ];
  assert.equal(isGitHubGenerationCandidate(records[0]), true);
  assert.deepEqual(selectGitHubGenerationBatch(records, 2), ["RSK-C-2", "RSK-C-5"]);
  const chronological = [records[0], { ...records[1], createdAt: "2026-12-01T00:00:00.000Z" }];
  assert.deepEqual(selectGitHubGenerationBatch(chronological, 2), ["RSK-C-2", "RSK-C-8"]);
  assert.throws(() => selectGitHubGenerationBatch(records, 6), /between 1 and 5/);
});

test("generation lock is independent of publication eligibility", () => {
  assert.equal(hasGitHubGenerationLock([record(1)]), false);
  const first = record(8, { editorialStatus: "در حال تولید", createdAt: "2026-12-08T00:00:00.000Z" });
  const older = record(2, { editorialStatus: "در حال تولید", publicationStatus: "نیازمند بررسی", createdAt: "2026-12-02T00:00:00.000Z" });
  assert.equal(hasGitHubGenerationLock([first, older]), true);
  assert.equal(selectOldestGitHubGenerationLock([first, older]).id, "RSK-C-2");
});


test("Notion/GitHub queue parity holds with non-empty approved, generation, lock and quarantined fixtures", async () => {
  const { selectOldestPublishCandidate } = await import("../src/publish-queue.mjs");
  const { selectGenerationBatch } = await import("../src/generation-queue.mjs");
  const now = new Date("2026-12-21T12:00:00.000Z");
  const pairs = [
    { id: 1, createdAt: "2026-12-01T10:00:00.000Z", editorial: "آماده انتشار" },
    { id: 2, createdAt: "2026-12-02T10:00:00.000Z", editorial: "در حال تولید" },
    { id: 3, createdAt: "2026-12-03T10:00:00.000Z", editorial: "در حال تولید", format: "تک‌تصویری" },
    { id: 4, createdAt: "2026-12-04T10:00:00.000Z", editorial: "در حال تولید", publication: "نیازمند بررسی" },
    { id: 5, createdAt: "2026-12-05T10:00:00.000Z", editorial: "آماده انتشار", scheduled: "2026-12-22T10:00:00.000Z" },
    { id: 6, createdAt: "2026-12-06T10:00:00.000Z", editorial: "آماده انتشار", media: "already-published" },
    { id: 7, createdAt: "2026-12-07T10:00:00.000Z", editorial: "در حال تولید", format: "استوری" },
    { id: 8, createdAt: "2026-12-08T10:00:00.000Z", editorial: "رد شده" }
  ];
  const records = pairs.map(x => record(x.id, {
    createdAt: x.createdAt,
    editorialStatus: x.editorial,
    publicationStatus: x.publication || "آماده",
    format: x.format || "اسلایدی",
    scheduledAt: x.scheduled || null,
    mediaId: x.media || null,
    source: { system: "notion", pageId: "page-" + x.id }
  }));
  const pages = pairs.map(x => ({
    id: "page-" + x.id,
    created_time: x.createdAt,
    properties: {
      "وضعیت": { status: { name: x.editorial } },
      "وضعیت انتشار": { select: { name: x.publication || "آماده" } },
      "قالب": { select: { name: x.format || "اسلایدی" } },
      "شناسه رسانه": { rich_text: x.media ? [{ plain_text: x.media }] : [] },
      "لینک انتشار": { url: null },
      "تاریخ انتشار": { date: x.scheduled ? { start: x.scheduled } : null }
    }
  })).sort((a,b) => Date.parse(a.created_time)-Date.parse(b.created_time));

  const githubPublish = selectOldestGitHubPublishCandidate(records, now)?.source?.pageId ?? "";
  const notionPublish = selectOldestPublishCandidate(pages, now)?.id ?? "";
  assert.equal(githubPublish, notionPublish);
  assert.equal(githubPublish, "page-1");

  const githubGeneration = selectGitHubGenerationBatch(records, 5)
    .map(id => records.find(x => x.id === id).source.pageId);
  assert.deepEqual(githubGeneration, selectGenerationBatch(pages, 5));
  assert.deepEqual(githubGeneration, ["page-2", "page-3"]);

  const githubLock = selectOldestGitHubGenerationLock(records)?.source?.pageId ?? "";
  const notionLock = pages.find(page => page.properties["وضعیت"].status.name === "در حال تولید")?.id ?? "";
  assert.equal(githubLock, notionLock);
  assert.equal(githubLock, "page-2");
});

test("Notion/GitHub queue parity excludes quarantined and ambiguous publication records", async () => {
  const { selectOldestPublishCandidate } = await import("../src/publish-queue.mjs");
  const now = new Date("2026-12-21T12:00:00.000Z");
  const records = [
    record(1, { editorialStatus: "رد شده", source: { system: "notion", pageId: "p1" } }),
    record(2, { editorialStatus: "آماده انتشار", publicationStatus: "نیازمند بررسی", source: { system: "notion", pageId: "p2" } }),
    record(3, { editorialStatus: "آماده انتشار", permalink: "https://instagram.com/p/example", source: { system: "notion", pageId: "p3" } }),
    record(4, { editorialStatus: "آماده انتشار", scheduledAt: "2026-12-21", source: { system: "notion", pageId: "p4" } })
  ];
  const pages = records.map((r, i) => ({
    id: "p" + (i + 1),
    properties: {
      "وضعیت": { status: { name: r.editorialStatus } },
      "وضعیت انتشار": { select: { name: r.publicationStatus } },
      "شناسه رسانه": { rich_text: [] },
      "لینک انتشار": { url: r.permalink },
      "تاریخ انتشار": { date: r.scheduledAt ? { start: r.scheduledAt } : null }
    }
  }));
  assert.equal(selectOldestGitHubPublishCandidate(records, now), null);
  assert.equal(selectOldestPublishCandidate(pages, now), null);
});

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

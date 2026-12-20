import test from "node:test";
import assert from "node:assert/strict";
import { acquireGitHubPublicationLock, confirmGitHubPublication, markGitHubPublicationAmbiguous } from "../src/github-publication-state.mjs";

const base = { id: "RSK-C-40", editorialStatus: "آماده انتشار", publicationStatus: "آماده", scheduledAt: "2026-12-20T10:00:00.000Z", mediaId: null, permalink: null, publishedAt: null };

test("acquires a lock only for an approved, due, unpublished record", () => {
  assert.deepEqual(acquireGitHubPublicationLock(base, { runId: "run-1", now: "2026-12-21T10:00:00.000Z" }), {
    publicationStatus: "در حال انتشار", publishRunId: "run-1", publishAttemptedAt: "2026-12-21T10:00:00.000Z"
  });
});

test("fails closed for wrong states, future or malformed schedule, and existing publication metadata", () => {
  assert.throws(() => acquireGitHubPublicationLock({ ...base, editorialStatus: "منتشرشده" }, { runId: "r" }), /editorialStatus/);
  assert.throws(() => acquireGitHubPublicationLock({ ...base, publicationStatus: "نیازمند بررسی" }, { runId: "r" }), /never reset/);
  assert.throws(() => acquireGitHubPublicationLock({ ...base, scheduledAt: "2027-01-01T00:00:00Z" }, { runId: "r", now: "2026-12-21T00:00:00Z" }), /future/);
  assert.throws(() => acquireGitHubPublicationLock({ ...base, scheduledAt: "2027-01-01" }, { runId: "r" }), /future/);
  assert.throws(() => acquireGitHubPublicationLock({ ...base, mediaId: "123" }, { runId: "r" }), /Duplicate-publication/);
});

test("confirms only the active run with complete publication evidence", () => {
  const locked = { ...base, ...acquireGitHubPublicationLock(base, { runId: "run-1" }) };
  const patch = confirmGitHubPublication(locked, { runId: "run-1", mediaId: "12345", permalink: "https://www.instagram.com/p/ABC123/", publishedAt: "2026-12-21T11:00:00.000Z" });
  assert.equal(patch.editorialStatus, "منتشرشده");
  assert.equal(patch.publicationStatus, "منتشرشده");
  assert.equal(patch.mediaId, "12345");
  assert.throws(() => confirmGitHubPublication(locked, { runId: "other", mediaId: "12345", permalink: "https://www.instagram.com/p/ABC123/", publishedAt: "2026-12-21T11:00:00.000Z" }), /does not own/);
  assert.throws(() => confirmGitHubPublication(locked, { runId: "run-1", mediaId: "", permalink: "https://www.instagram.com/p/ABC123/", publishedAt: "2026-12-21T11:00:00.000Z" }), /media ID/);
});

test("ambiguous outcomes are held for manual reconciliation and cannot be auto-retried", () => {
  const locked = { ...base, ...acquireGitHubPublicationLock(base, { runId: "run-1" }) };
  const patch = markGitHubPublicationAmbiguous(locked, { runId: "run-1", reason: "timeout" });
  assert.equal(patch.publicationStatus, "نیازمند بررسی");
  assert.throws(() => acquireGitHubPublicationLock({ ...locked, ...patch }, { runId: "run-2" }), /never reset/);
  assert.throws(() => markGitHubPublicationAmbiguous(locked, { runId: "other" }), /does not own/);
});

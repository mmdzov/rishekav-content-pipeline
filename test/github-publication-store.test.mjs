import test from "node:test";
import assert from "node:assert/strict";
import { createGitHubPublicationAdapter } from "../src/github-publication-store.mjs";

function fixtureStore() {
  let sha = "snapshot-1";
  let data = {
    version: 1,
    records: [{
      id: "RSK-C-40",
      title: "Test post",
      createdAt: "2026-12-20T10:00:00.000Z",
      editorialStatus: "آماده انتشار",
      publicationStatus: "آماده",
      scheduledAt: "2026-12-20T10:00:00.000Z",
      mediaId: null,
      permalink: null,
      publishedAt: null,
      source: { system: "github", path: "data/content-records.json" }
    }]
  };
  return {
    api: {
      async readContent() { return { sha, store: structuredClone(data) }; },
      async writeContent(next, expectedSha) {
        if (expectedSha !== sha) throw new Error("GITHUB_CONTENT_STORE_CONFLICT");
        data = structuredClone(next);
        sha = "snapshot-" + (Number(sha.split("-")[1]) + 1);
        return { sha, commitSha: "commit-" + sha };
      }
    },
    inspect: () => ({ sha, data: structuredClone(data) }),
    makeConcurrentWrite() { sha = "concurrent-change"; }
  };
}

test("adapter acquires a lock through a SHA-protected store write", async () => {
  const fixture = fixtureStore();
  const adapter = createGitHubPublicationAdapter({ contentStore: fixture.api });
  const result = await adapter.acquireLock({ contentId: "RSK-C-40", runId: "gh-run-42", now: "2026-12-21T10:00:00.000Z" });
  assert.equal(result.record.publicationStatus, "در حال انتشار");
  assert.equal(result.record.publishRunId, "gh-run-42");
  assert.equal(fixture.inspect().data.records[0].publicationStatus, "در حال انتشار");
});

test("adapter confirms only the matching run and persists complete evidence", async () => {
  const fixture = fixtureStore();
  const adapter = createGitHubPublicationAdapter({ contentStore: fixture.api });
  await adapter.acquireLock({ contentId: "RSK-C-40", runId: "gh-run-42", now: "2026-12-21T10:00:00.000Z" });
  const result = await adapter.confirmPublication({
    contentId: "RSK-C-40", runId: "gh-run-42", mediaId: "123456",
    permalink: "https://www.instagram.com/p/ABC123/",
    publishedAt: "2026-12-21T10:02:00.000Z"
  });
  assert.equal(result.record.editorialStatus, "منتشرشده");
  assert.equal(result.record.publicationStatus, "منتشرشده");
  assert.equal(result.record.mediaId, "123456");
});

test("adapter holds ambiguous outcomes and refuses automatic reacquisition", async () => {
  const fixture = fixtureStore();
  const adapter = createGitHubPublicationAdapter({ contentStore: fixture.api });
  await adapter.acquireLock({ contentId: "RSK-C-40", runId: "gh-run-42", now: "2026-12-21T10:00:00.000Z" });
  const result = await adapter.markAmbiguous({ contentId: "RSK-C-40", runId: "gh-run-42", reason: "publish request timed out", checkedAt: "2026-12-21T10:03:00.000Z" });
  assert.equal(result.record.publicationStatus, "نیازمند بررسی");
  await assert.rejects(() => adapter.acquireLock({ contentId: "RSK-C-40", runId: "gh-run-43", now: "2026-12-21T10:04:00.000Z" }), /never reset/);
});

test("adapter refuses stale SHA writes and missing records", async () => {
  const staleAdapter = createGitHubPublicationAdapter({ contentStore: {
    async readContent() {
      return { sha: "snapshot-before-concurrent-write", store: { version: 1, records: [{
        id: "RSK-C-40", title: "Test", createdAt: "2026-12-20T10:00:00.000Z",
        editorialStatus: "آماده انتشار", publicationStatus: "آماده",
        scheduledAt: null, mediaId: null, permalink: null, publishedAt: null,
        source: { system: "github", path: "data/content-records.json" }
      }] } };
    },
    async writeContent() { throw new Error("GITHUB_CONTENT_STORE_CONFLICT: stale blob SHA"); }
  }});
  await assert.rejects(() => staleAdapter.acquireLock({ contentId: "RSK-C-40", runId: "gh-run-42", now: "2026-12-21T10:00:00.000Z" }), /GITHUB_CONTENT_STORE_CONFLICT/);

  const fixture = fixtureStore();
  const adapter = createGitHubPublicationAdapter({ contentStore: fixture.api });
  await assert.rejects(() => adapter.acquireLock({ contentId: "RSK-C-999", runId: "gh-run-42", now: "2026-12-21T10:00:00.000Z" }), /Unknown GitHub content record/);
});

test("adapter requires a SHA-bearing read before any write", async () => {
  const adapter = createGitHubPublicationAdapter({ contentStore: {
    async readContent() { return { sha: null, store: { version: 1, records: [] } }; },
    async writeContent() { throw new Error("must not write"); }
  }});
  await assert.rejects(() => adapter.acquireLock({ contentId: "RSK-C-40", runId: "r", now: "2026-12-21T10:00:00.000Z" }), /refusing a blind write/);
});

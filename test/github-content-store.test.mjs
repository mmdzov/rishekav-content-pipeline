import test from "node:test";
import assert from "node:assert/strict";
import {
  createGitHubContentStore,
  validateContentResearchRelations
} from "../src/github-content-store.mjs";

const contentRecord = (overrides = {}) => ({
  id: "RSK-C-1",
  title: "نمونه محتوا",
  createdAt: "2026-12-01T10:00:00.000Z",
  editorialStatus: "ایده",
  publicationStatus: "آماده",
  format: "اسلایدی",
  bodyMarkdown: "## متن",
  researchIds: ["RSK-R-1"],
  source: { system: "notion", pageId: "content-page-1", url: "https://notion.example/content-page-1" },
  ...overrides
});

const researchRecord = (overrides = {}) => ({
  id: "RSK-R-1",
  title: "نمونه پژوهش",
  createdAt: "2026-12-01T10:00:00.000Z",
  reviewStatus: "تأییدشده",
  bodyMarkdown: "## شواهد",
  relatedContentIds: ["RSK-C-1"],
  source: { system: "notion", pageId: "research-page-1", url: "https://notion.example/research-page-1" },
  ...overrides
});

function jsonResponse(status, value) {
  return { status, ok: status >= 200 && status < 300, text: async () => JSON.stringify(value) };
}

function encodedFile(store, sha = "blob-sha") {
  return { sha, content: Buffer.from(JSON.stringify(store), "utf8").toString("base64") };
}

test("reads and validates the GitHub content collection", async () => {
  const store = { version: 1, exportedAt: "2026-12-20", recordCount: 1, records: [contentRecord()] };
  let requestedUrl = "";
  const client = createGitHubContentStore({
    token: "test-token",
    branch: "migration/notion-to-github",
    fetchImpl: async (url, init) => {
      requestedUrl = url;
      assert.equal(init.headers.Authorization, "Bearer test-token");
      return jsonResponse(200, encodedFile(store));
    }
  });

  const result = await client.readContent();
  assert.equal(result.sha, "blob-sha");
  assert.deepEqual(result.store.records, [contentRecord()]);
  assert.match(requestedUrl, /ref=migration%2Fnotion-to-github$/);
});

test("updates one record with SHA protection and preserves independent publication state", async () => {
  const store = { version: 1, records: [contentRecord()] };
  let putBody;
  let calls = 0;
  const client = createGitHubContentStore({
    token: "test-token",
    fetchImpl: async (url, init = {}) => {
      calls += 1;
      if (init.method === "PUT") {
        putBody = JSON.parse(init.body);
        return jsonResponse(200, { content: { sha: "new-blob" }, commit: { sha: "new-commit" } });
      }
      return jsonResponse(200, encodedFile(store));
    }
  });

  const result = await client.updateContent("RSK-C-1", { editorialStatus: "منتشرشده" }, "Update content status");
  assert.equal(calls, 2);
  assert.equal(result.sha, "new-blob");
  assert.equal(result.commitSha, "new-commit");
  assert.equal(result.record.editorialStatus, "منتشرشده");
  assert.equal(result.record.publicationStatus, "آماده");
  assert.equal(putBody.sha, "blob-sha");
  assert.equal(putBody.branch, "main");
  assert.equal(Buffer.from(putBody.content, "base64").toString("utf8").endsWith("\n"), true);
});

test("does not retry or overwrite after a GitHub SHA conflict", async () => {
  const store = { version: 1, records: [contentRecord()] };
  let calls = 0;
  const client = createGitHubContentStore({
    token: "test-token",
    fetchImpl: async (url, init = {}) => {
      calls += 1;
      if (init.method === "PUT") return jsonResponse(409, { message: "sha does not match" });
      return jsonResponse(200, encodedFile(store));
    }
  });

  await assert.rejects(
    client.updateContent("RSK-C-1", { notes: "concurrent edit" }, "Update notes"),
    /GITHUB_CONTENT_STORE_CONFLICT/
  );
  assert.equal(calls, 2);
});

test("rejects duplicate IDs, missing independent statuses, and attempts to change stable IDs", async () => {
  const invalid = { version: 1, records: [contentRecord(), contentRecord()] };
  const client = createGitHubContentStore({ token: "test-token", fetchImpl: async () => jsonResponse(500, {}) });
  await assert.rejects(client.writeContent(invalid, "blob-sha", "Invalid"), /Duplicate content ID/);
  await assert.rejects(
    client.updateContent("RSK-C-1", { id: "RSK-C-2" }, "Change ID"),
    /Stable IDs, original creation timestamps, and source provenance cannot be changed/
  );
  await assert.rejects(
    client.updateContent("RSK-C-1", { createdAt: "2026-12-22T00:00:00.000Z" }, "Change creation time"),
    /Stable IDs, original creation timestamps, and source provenance cannot be changed/
  );
});

test("validates both directions of content-to-research relations", () => {
  const result = validateContentResearchRelations(
    { version: 1, records: [contentRecord()] },
    { version: 1, records: [researchRecord()] }
  );
  assert.equal(result.valid, true);
  assert.deepEqual(result.unresolvedContentToResearch, []);
  assert.deepEqual(result.unresolvedResearchToContent, []);

  const broken = validateContentResearchRelations(
    { version: 1, records: [contentRecord({ researchIds: ["RSK-R-404"] })] },
    { version: 1, records: [researchRecord({ relatedContentIds: ["RSK-C-404"] })] }
  );
  assert.equal(broken.valid, false);
  assert.equal(broken.unresolvedContentToResearch.length, 1);
  assert.equal(broken.unresolvedResearchToContent.length, 1);
});

test("requires an existing SHA before writing a canonical collection", async () => {
  const client = createGitHubContentStore({ token: "test-token", fetchImpl: async () => jsonResponse(500, {}) });
  await assert.rejects(
    client.writeContent({ version: 1, records: [contentRecord()] }, null, "Unsafe write"),
    /previously-read blob SHA is required/
  );
});


test("adds a new stable-ID record without replacing an existing record", async () => {
  const store = { version: 1, records: [contentRecord()] };
  let putBody;
  const client = createGitHubContentStore({
    token: "test-token",
    fetchImpl: async (url, init = {}) => {
      if (init.method === "PUT") {
        putBody = JSON.parse(init.body);
        return jsonResponse(200, { content: { sha: "new-blob" }, commit: { sha: "new-commit" } });
      }
      return jsonResponse(200, encodedFile(store));
    }
  });
  const created = contentRecord({ id: "RSK-C-2", title: "محتوای دوم", researchIds: [], source: { system: "github", path: "data/content-records.json" } });
  const result = await client.addContent(created, "Add RSK-C-2");
  assert.equal(result.record.id, "RSK-C-2");
  const persisted = JSON.parse(Buffer.from(putBody.content, "base64").toString("utf8"));
  assert.deepEqual(persisted.records.map(record => record.id), ["RSK-C-1", "RSK-C-2"]);
  assert.equal(putBody.sha, "blob-sha");
});


test("snapshot-bound updates write the exact validated snapshot and fail closed on concurrent changes", async () => {
  const snapshotStore = { version: 1, records: [contentRecord()] };
  let putBody;
  let calls = 0;
  const client = createGitHubContentStore({
    token: "test-token",
    fetchImpl: async (url, init = {}) => {
      calls += 1;
      if (init.method === "PUT") {
        putBody = JSON.parse(init.body);
        return jsonResponse(200, { content: { sha: "new-blob" }, commit: { sha: "new-commit" } });
      }
      return jsonResponse(200, encodedFile(snapshotStore, "snapshot-sha"));
    }
  });
  const result = await client.updateContentFromSnapshot(
    "RSK-C-1",
    { editorialStatus: "آماده انتشار" },
    { store: snapshotStore, sha: "snapshot-sha" },
    "Mark ready from validated snapshot"
  );
  assert.equal(calls, 1, "snapshot update must not re-read a newer version");
  assert.equal(putBody.sha, "snapshot-sha");
  assert.equal(result.record.editorialStatus, "آماده انتشار");
});

test("snapshot-bound update does not retry after stale SHA conflict", async () => {
  const snapshotStore = { version: 1, records: [contentRecord()] };
  let calls = 0;
  const client = createGitHubContentStore({
    token: "test-token",
    fetchImpl: async (url, init = {}) => {
      calls += 1;
      return jsonResponse(409, { message: "sha does not match" });
    }
  });
  await assert.rejects(
    client.updateContentFromSnapshot("RSK-C-1", { editorialStatus: "آماده انتشار" }, { store: snapshotStore, sha: "stale-sha" }, "Stale transition"),
    /GITHUB_CONTENT_STORE_CONFLICT/
  );
  assert.equal(calls, 1);
});

import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolveGitHubPayload } from "../src/github-payload-contract.mjs";

const snapshot = JSON.parse(await readFile(new URL("../data/content-records.json", import.meta.url), "utf8"));
const publishedFixture = snapshot.records.find(record => record.id === "RSK-C-39");
if (!publishedFixture) throw new Error("Expected RSK-C-39 fixture is missing.");

test("resolves and validates the renderer payload from a GitHub Markdown record", () => {
  const record = { ...publishedFixture, editorialStatus: "آماده انتشار", format: "اسلایدی" };
  const payload = resolveGitHubPayload({ record, expectedStatus: "آماده انتشار" });
  assert.equal(payload.postId, "RSK-C-39");
  assert.equal(payload.slides.length >= 6, true);
});

test("rejects a status mismatch before returning a payload", () => {
  assert.throws(
    () => resolveGitHubPayload({ record: publishedFixture, expectedStatus: "آماده انتشار" }),
    /editorialStatus must be/
  );
});

test("rejects duplicate renderer payloads and mismatched format", () => {
  const record = { ...publishedFixture, editorialStatus: "آماده انتشار", format: "اسلایدی" };
  const rendererFence = record.bodyMarkdown.match(/```json[\\s\\S]*?```/i)?.[0];
  assert.ok(rendererFence);
  assert.throws(
    () => resolveGitHubPayload({ record: { ...record, bodyMarkdown: record.bodyMarkdown + "\\n\\n" + rendererFence } }),
    /exactly one valid renderer JSON payload/
  );
    /exactly one valid renderer JSON payload/
  );
  assert.throws(
    () => resolveGitHubPayload({ record: { ...record, format: "unsupported" } }),
    /Unsupported or missing GitHub content format/
  );
});

test("rejects missing and malformed renderer payloads", () => {
  const record = { ...publishedFixture, editorialStatus: "آماده انتشار", format: "اسلایدی" };
  assert.throws(
    () => resolveGitHubPayload({ record: { ...record, bodyMarkdown: "## no payload" } }),
    /found 0/
  );
});

import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { validateContentResearchRelations } from "../src/github-content-store.mjs";

async function readJson(path) {
  return JSON.parse(await readFile(new URL(path, import.meta.url), "utf8"));
}

test("exported Notion content and research snapshots preserve complete, linked records", async () => {
  const [content, research, manifest] = await Promise.all([
    readJson("../data/content-records.json"),
    readJson("../data/research-records.json"),
    readJson("../data/migration/EXPORT-MANIFEST.json")
  ]);

  assert.equal(content.records.length, 39);
  assert.equal(content.recordCount, 39);
  assert.equal(research.records.length, 38);
  assert.equal(research.recordCount, 38);
  assert.equal(content.records.every(record => typeof record.bodyMarkdown === "string" && record.source?.pageId && Number.isFinite(Date.parse(record.createdAt))), true);
  assert.equal(research.records.every(record => typeof record.bodyMarkdown === "string" && record.source?.pageId && Number.isFinite(Date.parse(record.createdAt))), true);

  const relations = validateContentResearchRelations(content, research);
  assert.equal(relations.valid, true);
  assert.deepEqual(relations.unresolvedContentToResearch, []);
  assert.deepEqual(relations.unresolvedResearchToContent, []);

  assert.equal(manifest.datasets.content.metadataRows, 39);
  assert.equal(manifest.datasets.content.fullPageBodies, 39);
  assert.equal(manifest.datasets.research.metadataRows, 38);
  assert.equal(manifest.datasets.research.fullPageBodies, 38);
  assert.equal(manifest.datasets.metricsQueue.rows, 15);
  assert.equal(manifest.datasets.performanceSnapshots.rows, 6);
});

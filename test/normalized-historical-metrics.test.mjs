import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const archive = JSON.parse(await readFile(new URL("../data/migration/normalized-historical-metrics.json", import.meta.url), "utf8"));

test("normalized historical metrics archive is complete and isolated", () => {
  assert.equal(archive.version, 1);
  assert.equal(archive.source, "notion-export");
  assert.equal(archive.queue.length, 15);
  assert.equal(archive.snapshots.length, 6);
  assert.equal(archive.diagnostics.queueUniqueCheckpoints, 15);
  assert.equal(archive.diagnostics.legacyNumericIdsResolved, 5);
  assert.ok(archive.queue.every(row => row.migrationSource === "notion" && row.contentId.startsWith("RSK-C-")));
  assert.ok(archive.snapshots.every(row => row.migrationSource === "notion" && row.contentId.startsWith("RSK-C-")));
  assert.ok(archive.limitations.some(note => note.includes("date-only")));
});

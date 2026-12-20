import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { buildHistoricalMetricsMigration } from "../src/historical-metrics-migration.mjs";

const readJson = async path => JSON.parse(await readFile(new URL(path, import.meta.url), "utf8"));
const content = await readJson("../data/content-records.json");
const queueFiles = await Promise.all([1, 2, 3].map(n => readJson("../data/migration/notion-metrics-queue-0" + n + ".json")));
const snapshotFile = await readJson("../data/migration/notion-performance-snapshots.json");
const queueRows = queueFiles.flatMap(file => file.records.map(row => row.properties));
const snapshotRows = snapshotFile.records.map(row => row.properties);

test("reconciles all historical Notion metric checkpoints and snapshots to stable IDs", () => {
  const plan = buildHistoricalMetricsMigration({ contentRecords: content.records, queueRows, snapshotRows });
  assert.equal(plan.queue.length, 15);
  assert.equal(plan.diagnostics.queueUniqueCheckpoints, 15);
  assert.equal(plan.snapshots.length, 6);
  assert.ok(plan.queue.every(row => row.contentId.startsWith("RSK-C-")));
  assert.ok(plan.snapshots.every(row => row.contentId.startsWith("RSK-C-")));
  assert.equal(plan.queue.find(row => row.id === "RSK-C-25|24h").status, "Complete");
  assert.equal(plan.queue.find(row => row.id === "RSK-C-2|24h").status, "Unavailable");
  assert.equal(plan.diagnostics.legacyNumericIdsResolved, 3);
  assert.equal(plan.diagnostics.dateOnlyPublicationTimestamps, 1);
});

test("rejects mismatched media identity instead of importing corrupt history", () => {
  const altered = queueRows.map(row => ({ ...row }));
  altered[0]["Media ID"] = "999999999";
  assert.throws(() => buildHistoricalMetricsMigration({ contentRecords: content.records, queueRows: altered, snapshotRows }), /media ID does not match/);
});

test("rejects duplicate checkpoint identities", () => {
  const duplicated = [...queueRows, { ...queueRows[0] }];
  assert.throws(() => buildHistoricalMetricsMigration({ contentRecords: content.records, queueRows: duplicated, snapshotRows }), /Duplicate historical metrics checkpoint/);
});

test("rejects unresolved legacy content IDs", () => {
  const altered = queueRows.map(row => ({ ...row }));
  altered[0]["Content ID"] = "999";
  assert.throws(() => buildHistoricalMetricsMigration({ contentRecords: content.records, queueRows: altered, snapshotRows }), /No canonical content record/);
});

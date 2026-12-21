import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { buildHistoricalMetricsImportPlan } from "../src/historical-metrics-import-plan.mjs";

async function readJson(path) {
  return JSON.parse(await readFile(new URL(path, import.meta.url), "utf8"));
}

test("historical metrics import plan preserves current queue and adds all validated archive rows", async () => {
  const [currentStore, archive] = await Promise.all([
    readJson("../data/metrics-store.json"),
    readJson("../data/migration/normalized-historical-metrics.json")
  ]);
  const plan = buildHistoricalMetricsImportPlan({ currentStore, historicalArchive: archive });

  assert.equal(plan.writesPerformed, false);
  assert.equal(plan.externalCallsPerformed, false);
  assert.deepEqual(plan.current, { queueRows: 3, snapshots: 0 });
  assert.deepEqual(plan.historical, { queueRows: 15, snapshots: 6 });
  assert.deepEqual(plan.additions, { queueRows: 15, snapshots: 6 });
  assert.equal(plan.target.queue.length, 18);
  assert.equal(plan.target.snapshots.length, 6);
  assert.ok(currentStore.queue.every(row => plan.target.queue.some(candidate => candidate.id === row.id)));
  assert.ok(plan.target.queue.every(row => row.migrationSource === "notion" || row.contentId === "RSK-C-39"));
  assert.deepEqual(plan.unchangedDuplicateIds, { queue: [], snapshots: [] });
});

test("import planning is idempotent when an identical historical row already exists", () => {
  const row = { id: "RSK-C-1|24h", contentId: "RSK-C-1", checkpoint: "24h", dueAt: "2026-01-01T00:00:00.000Z" };
  const plan = buildHistoricalMetricsImportPlan({
    currentStore: { version: 1, queue: [row], snapshots: [] },
    historicalArchive: { version: 1, queue: [row], snapshots: [] }
  });
  assert.equal(plan.additions.queueRows, 0);
  assert.deepEqual(plan.unchangedDuplicateIds.queue, [row.id]);
  assert.equal(plan.target.queue.length, 1);
});

test("import planning fails closed on a conflicting historical identity", () => {
  const current = { id: "RSK-C-1|24h", contentId: "RSK-C-1", checkpoint: "24h", status: "Complete" };
  const imported = { ...current, status: "Pending" };
  assert.throws(() => buildHistoricalMetricsImportPlan({
    currentStore: { version: 1, queue: [current], snapshots: [] },
    historicalArchive: { version: 1, queue: [imported], snapshots: [] }
  }), /ID collision has different data/);
});

test("import planning rejects duplicate IDs already present in either source", () => {
  const row = { id: "RSK-C-1|24h" };
  assert.throws(() => buildHistoricalMetricsImportPlan({
    currentStore: { version: 1, queue: [row, row], snapshots: [] },
    historicalArchive: { version: 1, queue: [], snapshots: [] }
  }), /duplicate existing ID/);
});

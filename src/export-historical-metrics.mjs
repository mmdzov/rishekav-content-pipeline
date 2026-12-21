import { readFile, writeFile } from "node:fs/promises";
import { buildHistoricalMetricsMigration } from "./historical-metrics-migration.mjs";

const readJson = async path => JSON.parse(await readFile(new URL(path, import.meta.url), "utf8"));
const content = await readJson("../data/content-records.json");
const queueFiles = await Promise.all([1, 2, 3].map(n => readJson("../data/migration/notion-metrics-queue-0" + n + ".json")));
const snapshotFile = await readJson("../data/migration/notion-performance-snapshots.json");
const plan = buildHistoricalMetricsMigration({
  contentRecords: content.records,
  queueRows: queueFiles.flatMap(file => file.records.map(row => row.properties)),
  snapshotRows: snapshotFile.records.map(row => row.properties)
});
const archive = {
  version: 1,
  source: "notion-export",
  generatedFrom: [
    "data/migration/notion-metrics-queue-01.json",
    "data/migration/notion-metrics-queue-02.json",
    "data/migration/notion-metrics-queue-03.json",
    "data/migration/notion-performance-snapshots.json"
  ],
  generatedAt: "2026-12-21",
  ...plan,
  limitations: [
    "One historical snapshot stores Published At with date-only precision; the archive preserves that source value without inventing a time.",
    "This archive is historical and is intentionally not merged into data/metrics-store.json."
  ]
};
if (archive.queue.length !== 15 || archive.snapshots.length !== 6) throw new Error("Unexpected historical metrics totals.");
await writeFile(new URL("../data/migration/normalized-historical-metrics.json", import.meta.url), JSON.stringify(archive, null, 2) + "\n");
console.log("Wrote 15 historical queue rows and 6 snapshots.");

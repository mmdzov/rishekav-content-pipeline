import { readFile, writeFile } from "node:fs/promises";
import { buildHistoricalMetricsImportPlan } from "./historical-metrics-import-plan.mjs";

const readJson = async path => JSON.parse(await readFile(new URL(path, import.meta.url), "utf8"));
const [currentStore, historicalArchive] = await Promise.all([
  readJson("../data/metrics-store.json"),
  readJson("../data/migration/normalized-historical-metrics.json")
]);
const plan = buildHistoricalMetricsImportPlan({ currentStore, historicalArchive });
await writeFile(
  new URL("../data/migration/historical-metrics-import-plan.json", import.meta.url),
  JSON.stringify(plan, null, 2) + "\n"
);
console.log("Wrote a review-only plan: " + plan.additions.queueRows + " historical queue rows and " + plan.additions.snapshots + " snapshots; runtime store unchanged.");

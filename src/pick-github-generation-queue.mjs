import fs from "node:fs/promises";
import { createGitHubContentStore } from "./github-content-store.mjs";
import { selectGitHubGenerationBatch } from "./github-content-queue.mjs";

const outputFile = process.env.GITHUB_OUTPUT;
const rawLimit = process.env.GENERATION_BATCH_LIMIT || "5";
const batchLimit = Number(rawLimit);
if (!outputFile) throw new Error("GITHUB_OUTPUT is required.");
if (!Number.isInteger(batchLimit) || batchLimit < 1 || batchLimit > 5) {
  throw new RangeError("GENERATION_BATCH_LIMIT must be an integer between 1 and 5.");
}
const store = createGitHubContentStore();
const { store: content } = await store.readContent();
const ids = selectGitHubGenerationBatch(content.records, batchLimit);
const byId = new Map(content.records.map(record => [record.id, record]));
const matrix = ids.length
  ? { include: ids.map(record_id => ({ record_id, page_id: byId.get(record_id)?.source?.system === "notion" ? byId.get(record_id).source.pageId : "" })) }
  : { include: [{ record_id: "", page_id: "", skip: true }] };
await fs.appendFile(outputFile, "matrix=" + JSON.stringify(matrix) + "\nhas_candidates=" + String(ids.length > 0) + "\n");
console.log("GitHub shadow generation queue selected " + ids.length + " record(s): " + ids.join(", "));

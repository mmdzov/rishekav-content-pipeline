import fs from "node:fs/promises";
import { createGitHubContentStore } from "./github-content-store.mjs";
import { selectOldestGitHubPublishCandidate } from "./github-content-queue.mjs";

const outputFile = process.env.GITHUB_OUTPUT;
if (!outputFile) throw new Error("GITHUB_OUTPUT is required.");
const store = createGitHubContentStore();
const { store: content } = await store.readContent();
const selected = selectOldestGitHubPublishCandidate(content.records, new Date());
const pageId = selected?.source?.system === "notion" ? selected.source.pageId : "";
const output = [
  "has_candidate=" + String(Boolean(selected)),
  "record_id=" + (selected?.id ?? ""),
  "page_id=" + pageId,
  "source_system=" + (selected?.source?.system ?? "")
].join("\n") + "\n";
await fs.appendFile(outputFile, output);
if (selected) {
  console.log("GitHub shadow queue selected " + selected.id + " (" + selected.title.slice(0, 100) + ").");
} else {
  console.log("GitHub shadow queue found no eligible approved content.");
}

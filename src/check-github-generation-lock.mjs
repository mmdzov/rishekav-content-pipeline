import fs from "node:fs/promises";
import { createGitHubContentStore } from "./github-content-store.mjs";
import { selectOldestGitHubGenerationLock } from "./github-content-queue.mjs";

const outputFile = process.env.GITHUB_OUTPUT;
if (!outputFile) throw new Error("GITHUB_OUTPUT is required.");
const store = createGitHubContentStore();
const { store: content } = await store.readContent();
const locked = selectOldestGitHubGenerationLock(content.records);
const pageId = locked?.source?.system === "notion" ? locked.source.pageId : "";
await fs.appendFile(outputFile, [
  "has_in_progress=" + String(Boolean(locked)),
  "record_id=" + (locked?.id ?? ""),
  "page_id=" + pageId,
  "source_system=" + (locked?.source?.system ?? "")
].join("\n") + "\n");
if (locked) {
  console.log("GitHub generation lock found " + locked.id + " (" + locked.title.slice(0, 100) + ").");
} else {
  console.log("GitHub generation lock is clear.");
}

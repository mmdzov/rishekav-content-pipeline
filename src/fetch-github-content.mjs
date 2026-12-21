import fs from "node:fs/promises";
import path from "node:path";
import { createGitHubContentStore } from "./github-content-store.mjs";
import { resolveGitHubPayload } from "./github-payload-contract.mjs";

function arg(name, fallback = "") {
  const index = process.argv.indexOf(name);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

const recordId = process.env.RISHEKAV_CONTENT_ID?.trim() || process.env.RECORD_ID?.trim() || arg("--record-id");
const outputPath = path.resolve(arg("--out", "/tmp/rishekav-github-post.json"));
const expectedStatus = process.env.EXPECTED_CONTENT_STATUS?.trim() || "آماده انتشار";
if (!recordId) throw new Error("RISHEKAV_CONTENT_ID or RECORD_ID is required.");

const store = createGitHubContentStore();
const { store: content } = await store.readContent();
const record = content.records.find(item => item.id === recordId);
if (!record) throw new Error("Unknown GitHub content record: " + recordId);
const payload = resolveGitHubPayload({ record, expectedStatus });
await fs.mkdir(path.dirname(outputPath), { recursive: true });
await fs.writeFile(outputPath, JSON.stringify(payload, null, 2) + "\n", "utf8");
if (process.env.GITHUB_OUTPUT) {
  const legacyPageId = record.source?.system === "notion" ? record.source.pageId : "";
  await fs.appendFile(process.env.GITHUB_OUTPUT, "record_id=" + record.id + "\npage_id=" + legacyPageId + "\nformat=" + (payload.format || "carousel") + "\n");
}
console.log("Loaded GitHub payload: recordId=" + record.id + ", postId=" + payload.postId + ", format=" + (payload.format || "carousel") + ", expectedStatus=" + expectedStatus + ".");

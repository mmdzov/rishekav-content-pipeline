import fs from "node:fs/promises";
import { createGitHubContentStore } from "./github-content-store.mjs";
import { resolveGitHubPayload } from "./github-payload-contract.mjs";
import { validateGitHubRenderTransition } from "./github-render-transition.mjs";

const recordId = process.env.RISHEKAV_CONTENT_ID?.trim() || process.env.RECORD_ID?.trim();
const dist = process.env.DIST_DIR?.trim() || "dist";
if (!recordId) throw new Error("RISHEKAV_CONTENT_ID or RECORD_ID is required.");

const [payload, qa, render] = await Promise.all([
  fs.readFile(dist + "/post-payload.json", "utf8").then(JSON.parse),
  fs.readFile(dist + "/qa-report.json", "utf8").then(JSON.parse),
  fs.readFile(dist + "/render-report.json", "utf8").then(JSON.parse)
]);
const store = createGitHubContentStore();
const snapshot = await store.readContent();
const { store: content } = snapshot;
const record = content.records.find(item => item.id === recordId);
if (!record) throw new Error("Unknown GitHub content record: " + recordId);
const canonicalPayload = resolveGitHubPayload({ record, expectedStatus: "در حال تولید" });
const transition = validateGitHubRenderTransition({ record, payload, qa, render });
if (JSON.stringify(canonicalPayload) !== JSON.stringify(payload)) {
  throw new Error("Render input differs from the canonical GitHub renderer payload.");
}
const saved = await store.updateContentFromSnapshot(
  recordId,
  transition,
  { store: content, sha: snapshot.sha },
  "Mark " + recordId + " ready after verified render and JPEG QA"
);
if (process.env.GITHUB_OUTPUT) {
  await fs.appendFile(process.env.GITHUB_OUTPUT, "record_id=" + recordId + "\nready=true\n");
}
console.log("GitHub content marked ready after validated render and JPEG QA: " + recordId + "; commit=" + saved.commitSha);

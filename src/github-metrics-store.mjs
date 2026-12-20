const api = "https://api.github.com";
const repo = process.env.GITHUB_REPOSITORY || "mmdzov/rishekav-content-pipeline";
const token = process.env.GITHUB_TOKEN?.trim();
const branch = process.env.GITHUB_REF_NAME === "main" ? "main" : "main";
const storePath = "data/metrics-store.json";

function headers() {
  if (!token) throw new Error("GITHUB_TOKEN is required for the durable metrics store.");
  return { Authorization: "Bearer " + token, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" };
}
async function request(url, init) {
  const response = await fetch(url, { ...init, headers: { ...headers(), ...(init?.headers ?? {}) }, signal: AbortSignal.timeout(30000) });
  const raw = await response.text();
  let data = {};
  try { data = raw ? JSON.parse(raw) : {}; } catch { throw new Error("GitHub metrics store returned non-JSON (HTTP " + response.status + ")."); }
  if (!response.ok) throw new Error("GitHub metrics store failed (HTTP " + response.status + "): " + String(data.message || "unknown").slice(0, 300));
  return data;
}
export async function readMetricsStore() {
  const url = api + "/repos/" + repo + "/contents/" + storePath + "?ref=" + branch;
  const response = await fetch(url, { headers: headers(), signal: AbortSignal.timeout(30000) });
  if (response.status === 404) return { sha: null, store: { version: 1, queue: [], snapshots: [] } };
  const raw = await response.text();
  const data = JSON.parse(raw);
  if (!response.ok) throw new Error("Could not read GitHub metrics store (HTTP " + response.status + ").");
  const decoded = Buffer.from(data.content.split(String.fromCharCode(10)).join(""), "base64").toString("utf8");
  const store = JSON.parse(decoded);
  if (store.version !== 1 || !Array.isArray(store.queue) || !Array.isArray(store.snapshots)) throw new Error("GitHub metrics store schema is invalid.");
  return { sha: data.sha, store };
}
export async function writeMetricsStore(store, sha, message) {
  const body = { message, content: Buffer.from(JSON.stringify(store, null, 2) + String.fromCharCode(10)).toString("base64"), branch };
  if (sha) body.sha = sha;
  return request(api + "/repos/" + repo + "/contents/" + storePath, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
}
export function checkpointEntries({ contentId, mediaId, permalink, publishedAt }) {
  return [{ label: "24h", hours: 24 }, { label: "72h", hours: 72 }, { label: "7d", hours: 168 }].map(item => ({
    id: contentId + "|" + item.label,
    contentId, mediaId, permalink: permalink || null, publishedAt,
    checkpoint: item.label,
    dueAt: new Date(Date.parse(publishedAt) + item.hours * 3600000).toISOString(),
    status: "Pending", attempts: 0, lastAttemptAt: null, lastResult: null
  }));
}

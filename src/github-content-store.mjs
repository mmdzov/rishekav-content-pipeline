const API = "https://api.github.com";
const DATASETS = Object.freeze({
  content: { path: "data/content-records.json", idPattern: /^RSK-C-[0-9]+$/ },
  research: { path: "data/research-records.json", idPattern: /^RSK-R-[0-9]+$/ }
});

function assertDataset(kind, value) {
  const config = DATASETS[kind];
  if (!config) throw new TypeError("Unknown Rishekav dataset: " + kind);
  if (!value || value.version !== 1 || !Array.isArray(value.records)) {
    throw new Error("GitHub " + kind + " store has an invalid version-1 collection shape.");
  }
  const seen = new Set();
  for (const [index, record] of value.records.entries()) {
    const prefix = kind + " record at index " + index;
    if (!record || typeof record !== "object" || !config.idPattern.test(record.id || "")) {
      throw new Error(prefix + " has an invalid stable ID.");
    }
    if (seen.has(record.id)) throw new Error("Duplicate " + kind + " ID: " + record.id);
    seen.add(record.id);
    if (typeof record.title !== "string" || !record.title.trim()) throw new Error(prefix + " has no title.");
    if (typeof record.createdAt !== "string" || !Number.isFinite(Date.parse(record.createdAt))) throw new Error(prefix + " has no valid original createdAt timestamp.");
    if (typeof record.bodyMarkdown !== "string") throw new Error(prefix + " has no bodyMarkdown string.");
    const notionSource = record.source?.system === "notion" && typeof record.source.pageId === "string" && Boolean(record.source.pageId);
    const githubSource = record.source?.system === "github" && typeof record.source.path === "string" && Boolean(record.source.path);
    if (!notionSource && !githubSource) {
      throw new Error(prefix + " must retain valid Notion or GitHub origin provenance.");
    }
    if (kind === "content") {
      if (typeof record.editorialStatus !== "string" || typeof record.publicationStatus !== "string") {
        throw new Error(prefix + " must keep editorialStatus and publicationStatus as separate strings.");
      }
      if (!Array.isArray(record.researchIds) || record.researchIds.some(id => !/^RSK-R-[0-9]+$/.test(id))) {
        throw new Error(prefix + " has an invalid researchIds relation list.");
      }
    } else {
      if (typeof record.reviewStatus !== "string" || !Array.isArray(record.relatedContentIds) ||
          record.relatedContentIds.some(id => !/^RSK-C-[0-9]+$/.test(id))) {
        throw new Error(prefix + " has invalid reviewStatus or relatedContentIds.");
      }
    }
  }
  return value;
}

function decodeBase64Content(content) {
  if (typeof content !== "string" || !content.trim()) throw new Error("GitHub content response has no base64 content.");
  return Buffer.from(content.replace(/\s/g, ""), "base64").toString("utf8");
}

function safeMessage(message, fallback) {
  const value = typeof message === "string" ? message.trim() : "";
  if (!value || value.length > 200) throw new TypeError(fallback + " commit message must be 1–200 characters.");
  return value;
}

export function validateContentResearchRelations(contentStore, researchStore) {
  assertDataset("content", contentStore);
  assertDataset("research", researchStore);
  const contentIds = new Set(contentStore.records.map(record => record.id));
  const researchIds = new Set(researchStore.records.map(record => record.id));
  const unresolvedContentToResearch = [];
  const unresolvedResearchToContent = [];
  for (const record of contentStore.records) {
    for (const id of record.researchIds) if (!researchIds.has(id)) unresolvedContentToResearch.push({ contentId: record.id, researchId: id });
  }
  for (const record of researchStore.records) {
    for (const id of record.relatedContentIds) if (!contentIds.has(id)) unresolvedResearchToContent.push({ researchId: record.id, contentId: id });
  }
  return {
    valid: unresolvedContentToResearch.length === 0 && unresolvedResearchToContent.length === 0,
    unresolvedContentToResearch,
    unresolvedResearchToContent
  };
}

export function createGitHubContentStore({
  token = process.env.GITHUB_TOKEN,
  repository = process.env.GITHUB_REPOSITORY || "mmdzov/rishekav-content-pipeline",
  branch = process.env.RISHEKAV_DATA_BRANCH || "main",
  fetchImpl = fetch,
  timeoutMs = 30000
} = {}) {
  const accessToken = typeof token === "string" ? token.trim() : "";
  const repositoryParts = typeof repository === "string" ? repository.split("/") : [];
  if (!accessToken) throw new Error("GITHUB_TOKEN is required for the GitHub content store.");
  if (repositoryParts.length !== 2 || repositoryParts.some(part => !part)) throw new TypeError("repository must be owner/name.");
  if (!branch || typeof branch !== "string") throw new TypeError("A GitHub data branch is required.");
  if (typeof fetchImpl !== "function") throw new TypeError("fetchImpl must be a function.");

  const headers = {
    Authorization: "Bearer " + accessToken,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28"
  };

  async function request(url, init = {}) {
    const response = await fetchImpl(url, {
      ...init,
      headers: { ...headers, ...(init.headers || {}) },
      signal: AbortSignal.timeout(timeoutMs)
    });
    const raw = await response.text();
    let data;
    try { data = raw ? JSON.parse(raw) : {}; }
    catch { throw new Error("GitHub content store returned non-JSON (HTTP " + response.status + ")."); }
    if (!response.ok) {
      const detail = String(data.message || "unknown error").slice(0, 300);
      if (response.status === 409 || response.status === 422) {
        throw new Error("GITHUB_CONTENT_STORE_CONFLICT: " + detail + ". Re-read the latest file and reconcile; no automatic retry was performed.");
      }
      throw new Error("GitHub content store failed (HTTP " + response.status + "): " + detail);
    }
    return data;
  }

  async function read(kind) {
    const config = DATASETS[kind];
    if (!config) throw new TypeError("Unknown Rishekav dataset: " + kind);
    const url = API + "/repos/" + repository + "/contents/" + config.path + "?ref=" + encodeURIComponent(branch);
    const response = await fetchImpl(url, { headers, signal: AbortSignal.timeout(timeoutMs) });
    const raw = await response.text();
    let data;
    try { data = raw ? JSON.parse(raw) : {}; }
    catch { throw new Error("GitHub content store read returned non-JSON (HTTP " + response.status + ")."); }
    if (response.status === 404) throw new Error("GitHub " + kind + " store is missing at " + config.path + " on " + branch + ".");
    if (!response.ok) throw new Error("Could not read GitHub " + kind + " store (HTTP " + response.status + "): " + String(data.message || "unknown").slice(0, 300));
    let value;
    try { value = JSON.parse(decodeBase64Content(data.content)); }
    catch (error) { throw new Error("GitHub " + kind + " store JSON is invalid: " + error.message); }
    assertDataset(kind, value);
    return { sha: data.sha, store: value };
  }

  async function write(kind, store, sha, message) {
    const config = DATASETS[kind];
    if (!config) throw new TypeError("Unknown Rishekav dataset: " + kind);
    assertDataset(kind, store);
    if (typeof sha !== "string" || !sha) throw new Error("A previously-read blob SHA is required; creating or blind-overwriting a canonical store is forbidden.");
    const body = {
      message: safeMessage(message, "GitHub " + kind + " store"),
      content: Buffer.from(JSON.stringify(store, null, 2) + "\n", "utf8").toString("base64"),
      sha,
      branch
    };
    const result = await request(API + "/repos/" + repository + "/contents/" + config.path, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    return { sha: result.content?.sha || null, commitSha: result.commit?.sha || null };
  }

  async function update(kind, id, patch, message) {
    if (!patch || typeof patch !== "object" || Array.isArray(patch)) throw new TypeError("Record patch must be an object.");
    if (["id", "createdAt", "source"].some(key => Object.hasOwn(patch, key))) throw new Error("Stable IDs, original creation timestamps, and source provenance cannot be changed.");
    const current = await read(kind);
    const index = current.store.records.findIndex(record => record.id === id);
    if (index < 0) throw new Error("Unknown " + kind + " record: " + id);
    const records = current.store.records.slice();
    records[index] = { ...records[index], ...patch, id };
    const next = { ...current.store, records };
    assertDataset(kind, next);
    const result = await write(kind, next, current.sha, message || "Update " + id);
    return { ...result, record: records[index] };
  }

  async function updateFromSnapshot(kind, id, patch, snapshot, message) {
    if (!patch || typeof patch !== "object" || Array.isArray(patch)) throw new TypeError("Record patch must be an object.");
    if (["id", "createdAt", "source"].some(key => Object.hasOwn(patch, key))) throw new Error("Stable IDs, original creation timestamps, and source provenance cannot be changed.");
    if (!snapshot || typeof snapshot.sha !== "string" || !snapshot.sha || !snapshot.store) {
      throw new Error("A previously-read GitHub snapshot and blob SHA are required.");
    }
    const currentStore = assertDataset(kind, snapshot.store);
    const index = currentStore.records.findIndex(record => record.id === id);
    if (index < 0) throw new Error("Unknown " + kind + " record: " + id);
    const records = currentStore.records.slice();
    records[index] = { ...records[index], ...patch, id };
    const next = { ...currentStore, records };
    assertDataset(kind, next);
    const result = await write(kind, next, snapshot.sha, message || "Update " + id);
    return { ...result, record: records[index] };
  }

  async function insert(kind, record, message) {
    const current = await read(kind);
    if (!record || typeof record !== "object" || Array.isArray(record)) throw new TypeError("New record must be an object.");
    if (current.store.records.some(existing => existing.id === record.id)) {
      throw new Error("Duplicate " + kind + " record ID: " + record.id);
    }
    const next = { ...current.store, records: [...current.store.records, record] };
    assertDataset(kind, next);
    const result = await write(kind, next, current.sha, message || "Add " + record.id);
    return { ...result, record };
  }

  return Object.freeze({
    readContent: () => read("content"),
    readResearch: () => read("research"),
    writeContent: (store, sha, message) => write("content", store, sha, message),
    writeResearch: (store, sha, message) => write("research", store, sha, message),
    updateContent: (id, patch, message) => update("content", id, patch, message),
    updateContentFromSnapshot: (id, patch, snapshot, message) => updateFromSnapshot("content", id, patch, snapshot, message),
    updateResearch: (id, patch, message) => update("research", id, patch, message),
    addContent: (record, message) => insert("content", record, message),
    addResearch: (record, message) => insert("research", record, message)
  });
}

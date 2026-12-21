import {
  acquireGitHubPublicationLock,
  confirmGitHubPublication,
  markGitHubPublicationAmbiguous
} from "./github-publication-state.mjs";

function requireStore(store) {
  if (!store || typeof store.readContent !== "function" || typeof store.writeContent !== "function") {
    throw new TypeError("A GitHub content store with readContent and SHA-protected writeContent is required.");
  }
  return store;
}

export function createGitHubPublicationAdapter({ contentStore }) {
  const storeApi = requireStore(contentStore);

  async function transition(contentId, message, buildPatch) {
    if (typeof contentId !== "string" || !/^RSK-C-[0-9]+$/.test(contentId)) {
      throw new TypeError("A stable RSK-C content ID is required.");
    }

    // Compute the state transition from this exact snapshot and write with its
    // blob SHA. If another writer changes the store, GitHub rejects the write.
    const current = await storeApi.readContent();
    if (!current?.sha || !current.store || !Array.isArray(current.store.records)) {
      throw new Error("GitHub content read did not return a store and blob SHA; refusing a blind write.");
    }
    const index = current.store.records.findIndex(record => record.id === contentId);
    if (index < 0) throw new Error("Unknown GitHub content record: " + contentId);

    const record = current.store.records[index];
    const patch = buildPatch(record);
    const records = current.store.records.slice();
    records[index] = { ...record, ...patch, id: record.id, createdAt: record.createdAt, source: record.source };
    const next = { ...current.store, records };

    const result = await storeApi.writeContent(
      next,
      current.sha,
      message + " " + contentId
    );
    return { ...result, record: records[index] };
  }

  return Object.freeze({
    acquireLock: ({ contentId, runId, now }) => transition(
      contentId,
      "Acquire GitHub publication lock for",
      record => acquireGitHubPublicationLock(record, { runId, now })
    ),
    confirmPublication: ({ contentId, runId, mediaId, permalink, publishedAt }) => transition(
      contentId,
      "Confirm GitHub Instagram publication for",
      record => confirmGitHubPublication(record, { runId, mediaId, permalink, publishedAt })
    ),
    markAmbiguous: ({ contentId, runId, reason, checkedAt }) => transition(
      contentId,
      "Mark GitHub publication outcome ambiguous for",
      record => markGitHubPublicationAmbiguous(record, { runId, reason, checkedAt })
    )
  });
}

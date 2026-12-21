import { getField, normalizePermalink } from "./windsor-response.mjs";

export function findExactPublishedPost(rows, expectedCaption, attemptedAt, now = Date.now(), expectedMediaType = "CAROUSEL_ALBUM") {
  const attemptMs = Date.parse(attemptedAt);
  if (!Number.isFinite(attemptMs)) throw new Error("A valid publish-attempt timestamp is required.");
  const earliest = attemptMs - 5 * 60 * 1000;
  const latest = now + 5 * 60 * 1000;
  return rows.filter(row => {
    const caption = String(getField(row, "media_caption") ?? "");
    const mediaId = String(getField(row, "media_id") ?? "");
    const permalink = normalizePermalink(getField(row, "media_permalink"));
    const mediaType = String(getField(row, "media_type") ?? "");
    const timestamp = Date.parse(getField(row, "timestamp") ?? getField(row, "date") ?? "");
    return caption === expectedCaption &&
      /^\d+$/.test(mediaId) &&
      /^https:\/\/www\.instagram\.com\/p\/[^/?#]+$/i.test(permalink) &&
      mediaType === expectedMediaType &&
      Number.isFinite(timestamp) &&
      timestamp >= earliest &&
      timestamp <= latest;
  });
}

// Polls read-only Instagram reconciliation after a publish response may be delayed.
// It never retries the write/publish action.
export async function reconcileWithPolling(readOnce, delaysMs = [0, 2000, 5000, 10000, 15000]) {
  if (typeof readOnce !== "function") throw new Error("A read-only reconciliation function is required.");
  let lastError = null;
  for (const delay of delaysMs) {
    if (delay > 0) await new Promise(resolve => setTimeout(resolve, delay));
    try {
      const result = await readOnce();
      if (result) return result;
    } catch (error) {
      if (/Ambiguous publish recovery/.test(String(error?.message ?? error))) throw error;
      lastError = error;
    }
  }
  if (lastError) throw lastError;
  return null;
}


/**
 * Builds a read-only reconciliation report for a GitHub-native publication
 * attempt. A missing match is not proof that Instagram did not publish.
 * This function never mutates the content record or calls an external API.
 */
export function buildGitHubPublicationReconciliationReport({ record, rows, checkedAt = new Date().toISOString() } = {}) {
  if (!record || typeof record !== "object" || !/^RSK-C-[0-9]+$/.test(String(record.id || ""))) {
    throw new TypeError("A stable GitHub content record is required.");
  }
  if (!["در حال انتشار", "نیازمند بررسی"].includes(record.publicationStatus)) {
    throw new Error("Read-only reconciliation requires an active or ambiguous publication attempt.");
  }
  if (typeof record.publishRunId !== "string" || !record.publishRunId.trim()) {
    throw new Error("GitHub publication attempt is missing its owning run ID.");
  }
  if (!Number.isFinite(Date.parse(record.publishAttemptedAt || ""))) {
    throw new Error("GitHub publication attempt timestamp is missing or invalid.");
  }
  if (record.mediaId || record.permalink || record.publishedAt) {
    throw new Error("Record already contains confirmed publication metadata; reconciliation is not applicable.");
  }
  if (!Number.isFinite(Date.parse(checkedAt))) throw new Error("Reconciliation checkedAt must be a valid timestamp.");

  const payload = record.rendererPayload;
  if (!payload || typeof payload.caption !== "string" || !payload.caption.trim()) {
    throw new Error("Canonical renderer payload caption is required for exact reconciliation.");
  }
  const expectedMediaType = record.format === "تک‌تصویری"
    ? "IMAGE"
    : record.format === "اسلایدی"
      ? "CAROUSEL_ALBUM"
      : null;
  if (!expectedMediaType) throw new Error("Unsupported GitHub content format for Instagram reconciliation.");

  const matches = findExactPublishedPost(
    Array.isArray(rows) ? rows : [],
    payload.caption,
    record.publishAttemptedAt,
    Date.parse(checkedAt),
    expectedMediaType
  );
  const outcome = matches.length === 1
    ? "exact_match_found"
    : matches.length > 1
      ? "multiple_exact_matches"
      : "no_exact_match_found";

  return {
    version: 1,
    kind: "github-instagram-read-only-reconciliation",
    contentId: record.id,
    publishRunId: record.publishRunId,
    attemptedAt: record.publishAttemptedAt,
    checkedAt,
    expectedMediaType,
    outcome,
    matchCount: matches.length,
    matches: matches.map(row => ({
      mediaId: String(getField(row, "media_id")),
      permalink: normalizePermalink(getField(row, "media_permalink")),
      publishedAt: getField(row, "timestamp") ?? getField(row, "date") ?? null,
      mediaType: String(getField(row, "media_type") ?? "")
    })),
    writesPerformed: false,
    publishActionsPerformed: false,
    nextAction: matches.length === 1
      ? "Review the exact match, then separately confirm publication metadata."
      : matches.length > 1
        ? "Manual investigation required; do not retry publishing or auto-select a match."
        : "Outcome remains unresolved; absence of a match is not proof of non-publication. Recheck later or investigate manually."
  };
}

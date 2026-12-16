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

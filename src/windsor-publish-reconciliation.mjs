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

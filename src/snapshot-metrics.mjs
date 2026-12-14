import { getField } from "./windsor-response.mjs";
export const toNumber = value => value === null || value === undefined || value === "" || !Number.isFinite(Number(value)) || Number(value) < 0 ? null : Number(value);
export function mapMetrics(row) {
  const carousel = String(getField(row, "media_type") ?? "").toUpperCase() === "CAROUSEL_ALBUM";
  return {
    Views: toNumber(getField(row, "media_views")),
    Reach: toNumber(getField(row, carousel ? "carousel_album_reach" : "media_reach")),
    Likes: toNumber(getField(row, "media_total_like_count") ?? getField(row, "media_like_count")),
    Comments: toNumber(getField(row, "media_total_comments_count") ?? getField(row, "media_comments_count")),
    Saves: toNumber(getField(row, carousel ? "carousel_album_saved" : "media_saved")),
    Shares: toNumber(getField(row, "media_shares")),
    Engagement: toNumber(getField(row, carousel ? "carousel_album_engagement" : "media_engagement")),
    "Profile Visits": toNumber(getField(row, "media_profile_visits")),
    Follows: toNumber(getField(row, "media_follows"))
  };
}
export function freshResponse(cacheAge, metadata, notes = []) {
  const cached = /cache|cached|placeholder/i.test(notes.join(" | ")) || metadata?.cache_hit === true || metadata?.cached === true || metadata?.from_cache === true || /cached|placeholder/i.test(String(metadata?.cache_status ?? ""));
  const count = cacheAge && typeof cacheAge === "object" ? Object.keys(cacheAge).length : null;
  return !cached && Boolean((metadata && (metadata.cache_hit === false || metadata.cached === false || metadata.from_cache === false)) || count === 0);
}
export function classify({ matches, placeholder, fresh, metrics }) {
  if (placeholder || matches !== 1) return "Unavailable";
  if (!fresh) return "Cached";
  return Object.values(metrics).every(value => value !== null) ? "Valid" : "Partial";
}
export function ageHours(published, captured = new Date()) {
  if (!published) return null;
  const p = typeof published === "number" ? (published < 1e12 ? published * 1000 : published) : Date.parse(published);
  const c = captured instanceof Date ? captured.getTime() : Date.parse(captured);
  return Number.isFinite(p) && Number.isFinite(c) && p <= c ? Math.round((c-p)/36000)/100 : null;
}
export const snapshotTitle = (contentId, label, date) => `${contentId} | ${label} | ${date}`;

export function checkpointAgeValid(label, hours) {
  if (!Number.isFinite(hours)) return false;
  const windows = { "24h": [18, 30], "72h": [60, 84], "7d": [156, 192] };
  const window = windows[label];
  return Boolean(window && hours >= window[0] && hours <= window[1]);
}

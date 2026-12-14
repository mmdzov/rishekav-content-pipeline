import { writeFile } from "node:fs/promises";
import { collectNotes, findExactMediaRows, getField, getFieldKey, isPlanPlaceholder } from "./windsor-response.mjs";

const apiKey = process.env.WINDSOR_API_KEY?.trim();
const account = process.env.WINDSOR_INSTAGRAM_ACCOUNT?.trim();
const mediaId = process.env.WINDSOR_MEDIA_ID?.trim();
const expectedPermalink = process.env.WINDSOR_EXPECTED_PERMALINK?.trim();
const dateFrom = process.env.WINDSOR_DATE_FROM?.trim();
const dateTo = process.env.WINDSOR_DATE_TO?.trim();

for (const [name, value] of Object.entries({ WINDSOR_API_KEY: apiKey, WINDSOR_INSTAGRAM_ACCOUNT: account, WINDSOR_MEDIA_ID: mediaId, WINDSOR_EXPECTED_PERMALINK: expectedPermalink, WINDSOR_DATE_FROM: dateFrom, WINDSOR_DATE_TO: dateTo })) {
  if (!value) throw new Error(`${name} is missing.`);
}
if (!/^\d{4}-\d{2}-\d{2}$/.test(dateFrom) || !/^\d{4}-\d{2}-\d{2}$/.test(dateTo)) {
  throw new Error("Dates must use YYYY-MM-DD.");
}

const fields = [
  "date", "media_id", "media_caption", "media_permalink", "media_type",
  "media_views", "media_reach", "media_saved", "media_shares",
  "media_engagement", "media_like_count", "media_comments_count",
  "carousel_album_reach", "carousel_album_saved", "carousel_album_engagement",
  "profile_views"
];
const params = new URLSearchParams({
  api_key: apiKey,
  fields: fields.join(","),
  select_accounts: account,
  filter: JSON.stringify([["media_id", "eq", mediaId]]),
  date_from: dateFrom,
  date_to: dateTo,
  include_metadata: "true"
});

let response;
try {
  response = await fetch(`https://connectors.windsor.ai/instagram?${params.toString()}`, {
    signal: AbortSignal.timeout(60000),
    headers: { "User-Agent": "RishekavMetricsProbe/1.0" }
  });
} catch (error) {
  throw new Error(`Windsor request failed before receiving a response: ${error.name || "network error"}`);
}

const raw = await response.text();
let payload;
try {
  payload = JSON.parse(raw);
} catch {
  throw new Error(`Windsor returned non-JSON (HTTP ${response.status}); body suppressed to protect credentials.`);
}
if (!response.ok || payload.error || (payload.code && Number(payload.code) >= 400)) {
  const code = payload.code || payload.error_code || "unknown";
  const message = String(payload.message || payload.error_description || payload.error || `HTTP ${response.status}`).replaceAll(apiKey, "[REDACTED]").slice(0, 400);
  throw new Error(`Windsor API rejected the request (HTTP ${response.status}, code ${code}): ${message}`);
}

const rows = Array.isArray(payload.data) ? payload.data : Array.isArray(payload) ? payload : [];
const idMatched = rows.filter(row => String(getField(row, "media_id") ?? "") === String(mediaId));
const matched = findExactMediaRows(rows, mediaId, expectedPermalink);
const notes = collectNotes(payload, rows);
const metadata = payload.metadata ?? payload.meta ?? null;
const cacheAge = payload.cache_age ?? metadata?.cache_age ?? null;
const cacheAgeEntries = cacheAge && typeof cacheAge === "object" ? Object.keys(cacheAge).length : null;
const noteSaysCached = /cache|cached|placeholder/i.test(notes.join(" | "));
const explicitCache = Boolean(
  noteSaysCached ||
  metadata?.cache_hit === true ||
  metadata?.cached === true ||
  metadata?.from_cache === true ||
  /cached|placeholder/i.test(String(metadata?.cache_status ?? ""))
);
const placeholder = rows.some(isPlanPlaceholder);
const cacheExplicitlyMissed = Boolean(
  (metadata && (metadata.cache_hit === false || metadata.cached === false || metadata.from_cache === false)) ||
  (cacheAgeEntries === 0 && !explicitCache)
);
const refreshValue = metadata?.refreshed_at ?? metadata?.last_refreshed_at ?? metadata?.data_updated_at ?? metadata?.fetched_at;
const refreshTime = refreshValue ? Date.parse(refreshValue) : NaN;
const refreshRecent = Number.isFinite(refreshTime) && Date.now() - refreshTime >= 0 && Date.now() - refreshTime <= 15 * 60 * 1000;
const freshnessCandidate = Boolean(cacheExplicitlyMissed && !placeholder && !explicitCache);
const status = placeholder
  ? "Plan-placeholder"
  : matched.length === 0 && idMatched.length > 0
    ? "Identity-mismatch"
    : matched.length === 0
    ? "Unavailable"
    : explicitCache
      ? "Cached"
      : freshnessCandidate
        ? "Fresh-candidate"
        : "Matched-freshness-unverified";

const matchedRow = matched[0] ?? null;
const report = {
  checked_at: new Date().toISOString(),
  connector: "instagram",
  account_id: account,
  requested_media_id: mediaId,
  date_from: dateFrom,
  date_to: dateTo,
  http_status: response.status,
  returned_rows: rows.length,
  media_id_matches: idMatched.length,
  exact_media_matches: matched.length,
  media_id_key_detected: matchedRow ? getFieldKey(matchedRow, "media_id") : idMatched[0] ? getFieldKey(idMatched[0], "media_id") : null,
  matched_permalink: matchedRow ? getField(matchedRow, "media_permalink") ?? null : idMatched[0] ? getField(idMatched[0], "media_permalink") ?? null : null,
  expected_permalink_matches: matched.length > 0,
  matched_media_type: matchedRow ? getField(matchedRow, "media_type") ?? null : null,
  status,
  cache_age_metadata_present: cacheAge !== null,
  cache_age_entry_count: cacheAgeEntries,
  freshness_metadata_present: Boolean(metadata || cacheAge !== null || refreshValue),
  refresh_timestamp: refreshValue || null,
  refresh_timestamp_recent: refreshRecent,
  notes: notes.map(note => note.replaceAll(apiKey, "[REDACTED]").slice(0, 500)),
  metrics_written: false,
  reason: placeholder
    ? "Windsor returned a plan/quota placeholder row; do not use its metrics."
    : matched.length === 0 && idMatched.length > 0
      ? "The media ID matched but the permalink did not; refusing to treat it as the requested post."
      : matched.length === 0
      ? "No exact media_id match was returned."
      : explicitCache
        ? "The response indicates cached data; metric values intentionally omitted."
        : freshnessCandidate
          ? "Exact media matched and no cache age was reported; candidate for a fresh read, but metrics still require a later verified capture."
          : "The media matched, but freshness could not be proven. Metric values intentionally omitted."
};

await writeFile("windsor-readonly-report.json", JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));

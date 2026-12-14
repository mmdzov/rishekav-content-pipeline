const apiKey = process.env.WINDSOR_API_KEY?.trim();
const account = process.env.WINDSOR_INSTAGRAM_ACCOUNT?.trim();
const mediaId = process.env.WINDSOR_MEDIA_ID?.trim();
const dateFrom = process.env.WINDSOR_DATE_FROM?.trim();
const dateTo = process.env.WINDSOR_DATE_TO?.trim();

for (const [name, value] of Object.entries({ WINDSOR_API_KEY: apiKey, WINDSOR_INSTAGRAM_ACCOUNT: account, WINDSOR_MEDIA_ID: mediaId, WINDSOR_DATE_FROM: dateFrom, WINDSOR_DATE_TO: dateTo })) {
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
  include_metadata: "true",
  _field_headers: "names"
});
const endpoint = `https://connectors.windsor.ai/instagram?${params.toString()}`;

let response;
try {
  response = await fetch(endpoint, { signal: AbortSignal.timeout(60000) });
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
if (!response.ok || payload.error || payload.code && Number(payload.code) >= 400) {
  const code = payload.code || payload.error_code || "unknown";
  const message = String(payload.message || payload.error_description || payload.error || `HTTP ${response.status}`).replaceAll(apiKey, "[REDACTED]").slice(0, 400);
  throw new Error(`Windsor API rejected the request (HTTP ${response.status}, code ${code}): ${message}`);
}

const rows = Array.isArray(payload.data) ? payload.data : Array.isArray(payload) ? payload : [];
const matched = rows.filter(row => String(row.media_id ?? row.mediaId ?? "") === mediaId);
const notes = [
  payload.note,
  payload.metadata?.note,
  ...rows.map(row => row.note)
].filter(value => typeof value === "string" && value.trim());
const cacheAge = payload.cache_age ?? payload.metadata?.cache_age ?? null;
const metadata = payload.metadata ?? payload.meta ?? null;
const noteSaysCached = /cache|cached|placeholder/i.test(notes.join(" | "));
const explicitCache = Boolean(noteSaysCached || metadata?.cache_hit === true || metadata?.cached === true || metadata?.from_cache === true || /cached|placeholder/i.test(String(metadata?.cache_status ?? "")));
const cacheExplicitlyMissed = metadata && (
  metadata.cache_hit === false ||
  metadata.cached === false ||
  metadata.from_cache === false
);
const refreshValue = metadata?.refreshed_at ?? metadata?.last_refreshed_at ?? metadata?.data_updated_at ?? metadata?.fetched_at;
const refreshTime = refreshValue ? Date.parse(refreshValue) : NaN;
const refreshRecent = Number.isFinite(refreshTime) && Date.now() - refreshTime >= 0 && Date.now() - refreshTime <= 15 * 60 * 1000;
const freshnessProven = Boolean(cacheExplicitlyMissed && refreshRecent && !explicitCache);
const status = matched.length === 0 ? "Unavailable" : freshnessProven ? "Fresh-candidate" : "Cached-or-unverified";

const report = {
  checked_at: new Date().toISOString(),
  connector: "instagram",
  account_id: account,
  requested_media_id: mediaId,
  date_from: dateFrom,
  date_to: dateTo,
  http_status: response.status,
  returned_rows: rows.length,
  exact_media_matches: matched.length,
  status,
  cache_age_metadata_present: cacheAge !== null,
  freshness_metadata_present: Boolean(metadata || refreshValue),
  refresh_timestamp: refreshValue || null,
  notes: notes.map(note => note.replaceAll(apiKey, "[REDACTED]").slice(0, 500)),
  metrics_written: false,
  reason: matched.length === 0
    ? "No exact media_id match was returned."
    : freshnessProven
      ? "Metadata indicates a recent non-cache response; still requires human review before metrics are persisted."
      : "Freshness could not be proven. Metric values intentionally omitted."
};
await import("node:fs/promises").then(fs => fs.writeFile("windsor-readonly-report.json", JSON.stringify(report, null, 2)));
console.log(JSON.stringify(report, null, 2));

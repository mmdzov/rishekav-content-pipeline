const normalizeKey = value => String(value).toLowerCase().replace(/[^a-z0-9]/g, "");

export function getField(row, fieldId) {
  if (!row || typeof row !== "object") return undefined;
  const target = normalizeKey(fieldId);
  const entry = Object.entries(row).find(([key]) => normalizeKey(key) === target);
  return entry?.[1];
}

export function getFieldKey(row, fieldId) {
  if (!row || typeof row !== "object") return null;
  const target = normalizeKey(fieldId);
  return Object.keys(row).find(key => normalizeKey(key) === target) ?? null;
}

export function normalizePermalink(value) {
  return String(value ?? "").trim().replace(/\/+$/, "").split("?")[0];
}

export function findExactMediaRows(rows, mediaId, expectedPermalink) {
  return rows.filter(row =>
    String(getField(row, "media_id") ?? "") === String(mediaId) &&
    normalizePermalink(getField(row, "media_permalink")) === normalizePermalink(expectedPermalink)
  );
}

export function isPlanPlaceholder(row) {
  const text = Object.values(row ?? {}).filter(value => typeof value === "string").join(" ");
  return /plan.{0,30}(quota|limit|history)|quota.{0,30}(exceed|limit)|placeholder row|data history.{0,30}(limit|available)/i.test(text);
}

export function collectNotes(payload, rows) {
  return [
    payload?.note,
    payload?.metadata?.note,
    payload?.meta?.note,
    ...rows.map(row => getField(row, "note"))
  ].filter(value => typeof value === "string" && value.trim());
}

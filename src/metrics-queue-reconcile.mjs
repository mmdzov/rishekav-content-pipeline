export const checkpointSchedule = Object.freeze([
  { label: "24h", hours: 24 },
  { label: "72h", hours: 72 },
  { label: "7d", hours: 168 }
]);

function propertyText(property) {
  if (!property) return "";
  if (typeof property === "string" || typeof property === "number") return String(property);
  if (Array.isArray(property)) return property.map(propertyText).join("");
  if (Array.isArray(property.rich_text)) return property.rich_text.map(item => item.plain_text ?? item.text?.content ?? "").join("");
  if (Array.isArray(property.title)) return property.title.map(item => item.plain_text ?? item.text?.content ?? "").join("");
  if (typeof property.number === "number") return String(property.number);
  if (typeof property.formula?.string === "string") return property.formula.string;
  if (Number.isFinite(property.unique_id?.number)) return (property.unique_id.prefix ? property.unique_id.prefix + "-" : "") + property.unique_id.number;
  return "";
}

export function extractContentId(page) {
  return propertyText(page?.properties?.["شناسه"]).trim();
}

export function extractPublishedPost(page) {
  const properties = page?.properties ?? {};
  const contentId = extractContentId(page);
  const mediaId = propertyText(properties["شناسه رسانه"]).trim();
  const publishedAt = properties["تاریخ انتشار واقعی"]?.date?.start ?? null;
  const permalink = properties["لینک انتشار"]?.url ?? null;
  if (!contentId || !mediaId || !publishedAt || !Number.isFinite(Date.parse(publishedAt))) return null;
  return { contentId, mediaId, publishedAt, permalink };
}

/**
 * Select due queue records only after their complete Notion page properties
 * have been fetched. Data-source query results may omit non-title properties.
 */
export function selectDueQueuePages(pages, now = new Date()) {
  const nowMs = now.getTime();
  const staleBefore = nowMs - 2 * 60 * 60 * 1000;
  return pages.filter(page => {
    const properties = page?.properties ?? {};
    const dueAt = properties["Due At"]?.date?.start;
    const dueMs = Date.parse(dueAt ?? "");
    if (!Number.isFinite(dueMs) || dueMs > nowMs) return false;

    const status = properties.Status?.select?.name;
    if (status === "Pending" || status === "Retry") return true;
    if (status !== "Processing") return false;

    const lastAttempt = properties["Last Attempt At"]?.date?.start;
    const lastAttemptMs = Date.parse(lastAttempt ?? "");
    return Number.isFinite(lastAttemptMs) && lastAttemptMs <= staleBefore;
  });
}

function dateStart(page) {
  const property = page?.properties?.["تاریخ انتشار"];
  return property?.date?.start ?? null;
}

/**
 * A missing planned date preserves legacy queue behavior (eligible immediately).
 * Explicit planned datetimes must include a timezone and are eligible only at/after
 * their instant. Date-only or malformed values fail closed to avoid early posting.
 */
export function isPublicationDue(page, now = new Date()) {
  const scheduledAt = dateStart(page);
  if (scheduledAt === null || scheduledAt === "") return true;
  if (typeof scheduledAt !== "string" || !/T.*(?:Z|[+-]\d{2}:\d{2})$/i.test(scheduledAt)) return false;
  const timestamp = Date.parse(scheduledAt);
  const current = now instanceof Date ? now.getTime() : Date.parse(now);
  if (!Number.isFinite(timestamp) || !Number.isFinite(current)) return false;
  return timestamp <= current;
}

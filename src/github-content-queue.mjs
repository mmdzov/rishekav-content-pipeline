const SUPPORTED_FORMATS = new Set(["اسلایدی", "تک‌تصویری"]);

function numericId(record) {
  const match = /^RSK-C-([0-9]+)$/.exec(String(record?.id ?? ""));
  return match ? Number(match[1]) : Number.MAX_SAFE_INTEGER;
}

function compareCreationOrder(a, b) {
  const aTime = Date.parse(a?.createdAt ?? "");
  const bTime = Date.parse(b?.createdAt ?? "");
  if (Number.isFinite(aTime) && Number.isFinite(bTime) && aTime !== bTime) return aTime - bTime;
  return numericId(a) - numericId(b);
}

export function isGitHubPublicationDue(record, now = new Date()) {
  const scheduledAt = record?.scheduledAt;
  if (scheduledAt === null || scheduledAt === undefined || scheduledAt === "") return true;
  if (typeof scheduledAt !== "string" || !/T.*(?:Z|[+-]\d{2}:\d{2})$/i.test(scheduledAt)) return false;
  const timestamp = Date.parse(scheduledAt);
  const current = now instanceof Date ? now.getTime() : Date.parse(now);
  if (!Number.isFinite(timestamp) || !Number.isFinite(current)) return false;
  return timestamp <= current;
}

export function isGitHubPublishCandidate(record, now = new Date()) {
  return record?.editorialStatus === "آماده انتشار"
    && record?.publicationStatus === "آماده"
    && !String(record?.mediaId ?? "").trim()
    && !String(record?.permalink ?? "").trim()
    && isGitHubPublicationDue(record, now);
}

export function selectOldestGitHubPublishCandidate(records, now = new Date()) {
  return [...(records ?? [])]
    .filter(record => isGitHubPublishCandidate(record, now))
    .sort(compareCreationOrder)[0] ?? null;
}

export function isGitHubGenerationCandidate(record) {
  return record?.editorialStatus === "در حال تولید"
    && record?.publicationStatus === "آماده"
    && SUPPORTED_FORMATS.has(record?.format)
    && !String(record?.mediaId ?? "").trim()
    && !String(record?.permalink ?? "").trim();
}

export function selectGitHubGenerationBatch(records, limit = 5) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 5) {
    throw new RangeError("Generation batch limit must be an integer between 1 and 5.");
  }
  const seen = new Set();
  return [...(records ?? [])]
    .filter(record => {
      if (!isGitHubGenerationCandidate(record) || seen.has(record.id)) return false;
      seen.add(record.id);
      return true;
    })
    .sort(compareCreationOrder)
    .slice(0, limit)
    .map(record => record.id);
}

export function selectOldestGitHubGenerationLock(records) {
  return [...(records ?? [])]
    .filter(record => record?.editorialStatus === "در حال تولید")
    .sort(compareCreationOrder)[0] ?? null;
}

export function hasGitHubGenerationLock(records) {
  return selectOldestGitHubGenerationLock(records) !== null;
}

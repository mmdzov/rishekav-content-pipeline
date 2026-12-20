function validTimestamp(value) {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}

function scheduledAndDue(record, now) {
  if (record.scheduledAt == null || record.scheduledAt === "") return true;
  if (!validTimestamp(record.scheduledAt) || !/(?:Z|[+-]\d{2}:\d{2})$/i.test(record.scheduledAt)) return false;
  return Date.parse(record.scheduledAt) <= Date.parse(now);
}

export function acquireGitHubPublicationLock(record, { runId, now = new Date().toISOString() } = {}) {
  if (!record || typeof record !== "object") throw new Error("A GitHub content record is required.");
  if (typeof runId !== "string" || !runId.trim() || runId.length > 200) throw new Error("A non-empty publish run ID is required.");
  if (!validTimestamp(now)) throw new Error("Lock timestamp must be valid.");
  if (record.editorialStatus !== "آماده انتشار") throw new Error('Publication lock requires editorialStatus "آماده انتشار".');
  if (record.publicationStatus !== "آماده") throw new Error('Publication lock requires publicationStatus "آماده"; never reset an existing lock automatically.');
  if (record.mediaId || record.permalink || record.publishedAt) throw new Error("Duplicate-publication guard: existing publication metadata is present.");
  if (!scheduledAndDue(record, now)) throw new Error("Scheduled publication time is invalid or still in the future.");
  return { publicationStatus: "در حال انتشار", publishRunId: runId.trim(), publishAttemptedAt: now };
}

export function confirmGitHubPublication(record, { runId, mediaId, permalink, publishedAt } = {}) {
  assertOwnedAttempt(record, runId);
  if (typeof mediaId !== "string" || !mediaId.trim()) throw new Error("A confirmed Instagram media ID is required.");
  if (typeof permalink !== "string" || !/^https:\/\/www\.instagram\.com\/(?:p|reel|tv)\/[^\s]+\/?$/i.test(permalink)) throw new Error("A confirmed Instagram permalink is required.");
  if (!validTimestamp(publishedAt)) throw new Error("A valid publication timestamp is required.");
  return { editorialStatus: "منتشرشده", publicationStatus: "منتشرشده", mediaId: mediaId.trim(), permalink, publishedAt, publishRunId: runId };
}

export function markGitHubPublicationAmbiguous(record, { runId, reason, checkedAt = new Date().toISOString() } = {}) {
  assertOwnedAttempt(record, runId);
  if (!validTimestamp(checkedAt)) throw new Error("Ambiguous-state timestamp must be valid.");
  const note = typeof reason === "string" ? reason.trim().slice(0, 500) : "";
  return { publicationStatus: "نیازمند بررسی", publishRunId: runId, publishCheckedAt: checkedAt, publishCheckNote: note || "Publish outcome is ambiguous; reconcile with Instagram before any retry." };
}

function assertOwnedAttempt(record, runId) {
  if (!record || record.publicationStatus !== "در حال انتشار") throw new Error('Transition requires publicationStatus "در حال انتشار".');
  if (typeof runId !== "string" || !runId || record.publishRunId !== runId) throw new Error("Publish run does not own the active publication lock.");
  if (record.mediaId || record.permalink || record.publishedAt) throw new Error("Publication metadata already exists; refusing a second transition.");
}

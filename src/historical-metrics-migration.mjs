import { resolveCanonicalContentId } from "./legacy-content-id-map.mjs";

const CHECKPOINTS = new Set(["24h", "72h", "7d"]);
const QUEUE_STATUSES = new Set(["Pending", "Processing", "Complete", "Retry", "Unavailable"]);

function requiredText(value, label) {
  const text = value == null ? "" : String(value).trim();
  if (!text) throw new Error("Historical metrics row is missing " + label + ".");
  return text;
}

function parseDate(value, label) {
  const text = requiredText(value, label);
  if (!Number.isFinite(Date.parse(text))) throw new Error("Historical metrics row has invalid " + label + ".");
  return text;
}

function samePublishedDay(left, right) {
  const a = Date.parse(left), b = Date.parse(right);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
  const leftDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(left);
  const rightDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(right);
  return leftDateOnly || rightDateOnly
    ? new Date(a).toISOString().slice(0, 10) === new Date(b).toISOString().slice(0, 10)
    : a === b;
}

function assertMediaIdentity(record, mediaId, permalink, publishedAt, label) {
  if (String(record.mediaId || "") !== String(mediaId || "")) throw new Error(label + " media ID does not match canonical content " + record.id + ".");
  if (permalink && record.permalink && permalink !== record.permalink) throw new Error(label + " permalink does not match canonical content " + record.id + ".");
  if (publishedAt && record.publishedAt && !samePublishedDay(publishedAt, record.publishedAt)) {
    throw new Error(label + " publication date does not match canonical content " + record.id + ".");
  }
}

export function buildHistoricalMetricsMigration({ contentRecords, queueRows, snapshotRows }) {
  if (!Array.isArray(queueRows) || !Array.isArray(snapshotRows)) throw new TypeError("Historical queue and snapshot rows must be arrays.");
  const byId = new Map(contentRecords.map(record => [record.id, record]));
  const queueIds = new Set();
  const queue = queueRows.map((row, index) => {
    const rawId = requiredText(row["Content ID"], "Content ID");
    const contentId = resolveCanonicalContentId(contentRecords, rawId);
    const record = byId.get(contentId);
    const checkpoint = requiredText(row.Checkpoint, "Checkpoint");
    if (!CHECKPOINTS.has(checkpoint)) throw new Error("Unsupported checkpoint " + checkpoint + " at queue row " + index + ".");
    const status = requiredText(row.Status, "Status");
    if (!QUEUE_STATUSES.has(status)) throw new Error("Unsupported queue status " + status + " at queue row " + index + ".");
    const mediaId = requiredText(row["Media ID"], "Media ID");
    const publishedAt = parseDate(row["date:Published At:start"], "Published At");
    const dueAt = parseDate(row["date:Due At:start"], "Due At");
    const permalink = row.Permalink ? String(row.Permalink).trim() : null;
    assertMediaIdentity(record, mediaId, permalink, publishedAt, "Queue row " + index);
    const id = contentId + "|" + checkpoint;
    if (queueIds.has(id)) throw new Error("Duplicate historical metrics checkpoint: " + id);
    queueIds.add(id);
    return {
      id, contentId, mediaId, permalink, publishedAt, checkpoint, dueAt, status,
      attempts: Number.isInteger(Number(row.Attempts)) && Number(row.Attempts) >= 0 ? Number(row.Attempts) : 0,
      lastAttemptAt: row["date:Last Attempt At:start"] || null,
      lastResult: row["Last Result"] ? String(row["Last Result"]).slice(0, 1200) : null,
      migrationSource: "notion"
    };
  });

  const snapshots = snapshotRows.map((row, index) => {
    const rawId = requiredText(row["Content ID"], "snapshot Content ID");
    const contentId = resolveCanonicalContentId(contentRecords, rawId);
    const record = byId.get(contentId);
    const mediaId = requiredText(row["Media ID"], "snapshot Media ID");
    const publishedAt = parseDate(row["date:Published At:start"], "snapshot Published At");
    const capturedAt = parseDate(row["date:Captured At:start"], "snapshot Captured At");
    const permalink = row.Permalink ? String(row.Permalink).trim() : null;
    assertMediaIdentity(record, mediaId, permalink, publishedAt, "Snapshot " + index);
    return {
      id: contentId + "|" + mediaId + "|" + capturedAt,
      contentId, mediaId, permalink, publishedAt, capturedAt,
      ageHours: Number.isFinite(Number(row["Age Hours"])) ? Number(row["Age Hours"]) : null,
      format: row.Format || null,
      status: row["Data Status"] || "Unknown",
      metrics: {
        views: row.Views ?? null,
        reach: row.Reach ?? null,
        likes: row.Likes ?? null,
        comments: row.Comments ?? null,
        saves: row.Saves ?? null,
        shares: row.Shares ?? null,
        engagement: row.Engagement ?? null,
        profileVisits: row["Profile Visits"] ?? null,
        follows: row.Follows ?? null
      },
      notes: row.Notes || null,
      migrationSource: "notion"
    };
  });

  return {
    queue,
    snapshots,
    diagnostics: {
      queueRows: queueRows.length,
      queueUniqueCheckpoints: queueIds.size,
      snapshots: snapshots.length,
      legacyNumericIdsResolved: queueRows.filter(row => /^\d+$/.test(String(row["Content ID"]))).length
        + snapshotRows.filter(row => /^\d+$/.test(String(row["Content ID"]))).length,
      dateOnlyPublicationTimestamps: snapshotRows.filter(row => /^\d{4}-\d{2}-\d{2}$/.test(String(row["date:Published At:start"] || ""))).length
    }
  };
}

import { readFile, rm, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { readMetricsStore, writeMetricsStore } from "./github-metrics-store.mjs";

const e = process.env;
const windsorKey = e.WINDSOR_API_KEY?.trim();
const account = e.WINDSOR_INSTAGRAM_ACCOUNT?.trim();
const now = new Date();
const maxItems = 12;
if (!windsorKey || !account) throw new Error("WINDSOR_API_KEY and WINDSOR_INSTAGRAM_ACCOUNT are required.");

const dateOnly = value => new Date(value).toISOString().slice(0, 10);
const checkpointMaxHours = label => ({ "24h": 30, "72h": 84, "7d": 192 })[label] ?? 0;
const current = await readMetricsStore();
const due = current.store.queue.filter(item => {
  const dueAt = Date.parse(item.dueAt || "");
  if (!Number.isFinite(dueAt) || dueAt > now.getTime()) return false;
  if (item.status === "Pending" || item.status === "Retry") return true;
  if (item.status !== "Processing") return false;
  const last = Date.parse(item.lastAttemptAt || "");
  return Number.isFinite(last) && last <= now.getTime() - 2 * 3600000;
}).slice(0, maxItems);

console.log("GitHub metrics queue: total=" + current.store.queue.length + ", due=" + due.length);
for (const item of due) {
  const attempts = (item.attempts || 0) + 1;
  item.status = "Processing";
  item.attempts = attempts;
  item.lastAttemptAt = now.toISOString();
  try {
    if (!item.contentId || !item.mediaId || !item.publishedAt || !item.checkpoint) throw new Error("Queue item identity is incomplete.");
    let permalink = item.permalink;
    if (!permalink) {
      const params = new URLSearchParams({
        api_key: windsorKey, fields: "media_id,media_permalink,timestamp",
        select_accounts: account, filter: JSON.stringify([["media_id", "eq", item.mediaId]]),
        date_from: dateOnly(item.publishedAt), date_to: dateOnly(now), include_metadata: "true"
      });
      const response = await fetch("https://connectors.windsor.ai/instagram?" + params, { signal: AbortSignal.timeout(60000) });
      const payload = await response.json();
      const rows = Array.isArray(payload.data) ? payload.data : Array.isArray(payload) ? payload : [];
      const matches = rows.filter(row => String(row.media_id ?? "") === String(item.mediaId));
      const permalinkCandidate = String(matches[0]?.media_permalink ?? "");
      const parsedPermalink = new URL(permalinkCandidate);
      if (!response.ok || payload.error || matches.length !== 1 || parsedPermalink.hostname !== "www.instagram.com" || !["p", "reel", "tv"].includes(parsedPermalink.pathname.split("/").filter(Boolean)[0])) {
        throw new Error("Windsor did not return one verified permalink for this media ID.");
      }
      permalink = matches[0].media_permalink;
      item.permalink = permalink;
    }

    await rm("windsor-snapshot-report.json", { force: true });
    const child = spawnSync(process.execPath, ["src/windsor-snapshot.mjs"], {
      encoding: "utf8", timeout: 120000,
      env: {
        ...e, WINDSOR_MEDIA_ID: item.mediaId, WINDSOR_EXPECTED_PERMALINK: permalink,
        CONTENT_ID: item.contentId, SNAPSHOT_LABEL: item.checkpoint,
        PUBLISHED_DATE: dateOnly(item.publishedAt), WINDSOR_DATE_FROM: dateOnly(item.publishedAt),
        WINDSOR_DATE_TO: dateOnly(now), WRITE_TO_NOTION: "false"
      }
    });
    let report = null;
    try { report = JSON.parse(await readFile("windsor-snapshot-report.json", "utf8")); } catch {}
    if (child.error) throw child.error;
    if (child.status !== 0 || !report || !["Valid", "Partial"].includes(report.status) || report.checkpoint_age_valid !== true) {
      throw new Error(report?.notes?.join(" | ") || child.stderr?.slice(-1000) || child.stdout?.slice(-1000) || "Snapshot was not validated.");
    }
    current.store.snapshots = current.store.snapshots.filter(s => s.id !== item.id);
    current.store.snapshots.push({ id: item.id, ...report });
    item.status = "Complete";
    item.lastResult = "Saved " + report.status + " metrics snapshot in GitHub; age=" + report.age_hours + "h.";
    console.log(item.id + ": complete");
  } catch (error) {
    const ageHours = (now.getTime() - Date.parse(item.publishedAt || "")) / 3600000;
    item.status = Number.isFinite(ageHours) && ageHours <= checkpointMaxHours(item.checkpoint) && attempts < maxItems ? "Retry" : "Unavailable";
    item.lastResult = String(error.message || error).replaceAll(windsorKey, "[REDACTED]").slice(0, 1200);
    console.log(item.id + ": " + item.status + " — " + item.lastResult);
  }
}
if (due.length) {
  await writeMetricsStore(current.store, current.sha, "Update Instagram metrics queue and snapshots");
  console.log("GitHub metrics store saved.");
} else {
  console.log("No due metrics checkpoints.");
}

import { readFile, rm } from "node:fs/promises";
import { spawnSync } from "node:child_process";

const e = process.env;
const token = e.NOTION_API_KEY?.trim();
const windsorKey = e.WINDSOR_API_KEY?.trim();
const account = e.WINDSOR_INSTAGRAM_ACCOUNT?.trim();
const queueId = "4365db9b-2d46-81a7-8849-000bdab91826";
const snapshotsId = "4365db9b-2d46-81a2-b776-000bad10c36b";
const notionVersion = "2026-12-01";
const now = new Date();
const maxItems = 12;

for (const [name, value] of Object.entries({ NOTION_API_KEY: token, WINDSOR_API_KEY: windsorKey, WINDSOR_INSTAGRAM_ACCOUNT: account })) {
  if (!value) throw new Error(name + " is missing.");
}

async function notion(method, endpoint, body) {
  const response = await fetch("https://api.notion.com/v1" + endpoint, {
    method,
    headers: { Authorization: "Bearer " + token, "Notion-Version": notionVersion, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30000)
  });
  const raw = await response.text();
  let data;
  try { data = JSON.parse(raw); } catch { throw new Error("Notion returned non-JSON (HTTP " + response.status + ")."); }
  if (!response.ok) throw new Error("Notion API failed (HTTP " + response.status + "): " + String(data.message || data.code || "unknown").slice(0, 300));
  return data;
}

const rich = (p) => p?.rich_text?.map(x => x.plain_text ?? x.text?.content ?? "").join("") ?? "";
const title = (p) => p?.title?.map(x => x.plain_text ?? x.text?.content ?? "").join("") ?? "";
const date = (p) => p?.date?.start ?? null;
const select = (p) => p?.select?.name ?? null;
const number = (p) => Number.isFinite(p?.number) ? p.number : 0;
const dateOnly = (value) => new Date(value).toISOString().slice(0, 10);

async function updateQueue(pageId, values) {
  const properties = {};
  if (values.status) properties.Status = { select: { name: values.status } };
  if (values.attempts !== undefined) properties.Attempts = { number: values.attempts };
  if (values.lastAttemptAt) properties["Last Attempt At"] = { date: { start: values.lastAttemptAt } };
  if (values.lastResult !== undefined) properties["Last Result"] = { rich_text: [{ text: { content: String(values.lastResult).slice(0, 1800) } }] };
  if (values.permalink) properties.Permalink = { url: values.permalink };
  await notion("PATCH", "/pages/" + pageId, { properties });
}

async function queryDue() {
  const stale = new Date(now.getTime() - 2 * 60 * 60 * 1000).toISOString();
  const response = await notion("POST", "/data_sources/" + queueId + "/query", {
    page_size: 100,
    filter: {
      and: [
        { property: "Due At", date: { on_or_before: now.toISOString() } },
        { or: [
          { property: "Status", select: { equals: "Pending" } },
          { property: "Status", select: { equals: "Retry" } },
          { and: [
            { property: "Status", select: { equals: "Processing" } },
            { property: "Last Attempt At", date: { on_or_before: stale } }
          ] }
        ] }
      ]
    }
  });
  return response.results ?? [];
}

async function windsorRows(mediaId, publishedAt) {
  const params = new URLSearchParams({
    api_key: windsorKey,
    fields: "media_id,media_permalink,timestamp,media_type",
    select_accounts: account,
    filter: JSON.stringify([["media_id", "eq", mediaId]]),
    date_from: dateOnly(publishedAt),
    date_to: dateOnly(now),
    include_metadata: "true",
    refresh_since: "3d",
    refresh_interval: "1h"
  });
  let response = await fetch("https://connectors.windsor.ai/instagram?" + params, { signal: AbortSignal.timeout(60000) });
  let raw = await response.text();
  if (response.status === 403) {
    params.delete("refresh_since");
    params.delete("refresh_interval");
    response = await fetch("https://connectors.windsor.ai/instagram?" + params, { signal: AbortSignal.timeout(60000) });
    raw = await response.text();
  }
  let payload;
  try { payload = JSON.parse(raw); } catch { throw new Error("Windsor permalink lookup returned non-JSON (HTTP " + response.status + ")."); }
  if (!response.ok || payload.error) throw new Error("Windsor permalink lookup failed (HTTP " + response.status + "): " + String(payload.error || payload.message || "unknown").replaceAll(windsorKey, "[REDACTED]").slice(0, 300));
  const rows = Array.isArray(payload.data) ? payload.data : Array.isArray(payload) ? payload : [];
  const matches = rows.filter(row => String(row.media_id ?? row["Media ID"] ?? "") === mediaId);
  if (matches.length !== 1) throw new Error("Windsor has not returned exactly one row for this media ID yet.");
  const permalink = matches[0].media_permalink ?? matches[0]["Media Permalink"];
  if (!/^https:\/\/www\.instagram\.com\/(p|reel|tv)\//.test(String(permalink ?? ""))) throw new Error("Windsor row does not contain a valid Instagram permalink yet.");
  return String(permalink);
}

function checkpointMaxHours(label) {
  return ({ "24h": 30, "72h": 84, "7d": 192 })[label] ?? 0;
}

const pages = await queryDue();
console.log("Due metrics queue items: " + pages.length);
for (const page of pages.slice(0, 20)) {
  const p = page.properties ?? {};
  const id = page.id;
  const checkpoint = select(p.Checkpoint);
  const contentId = rich(p["Content ID"]);
  const mediaId = rich(p["Media ID"]);
  const publishedAt = date(p["Published At"]);
  const attempts = number(p.Attempts) + 1;
  let permalink = p.Permalink?.url ?? null;
  let resultMessage = "Started";
  await updateQueue(id, { status: "Processing", attempts, lastAttemptAt: now.toISOString(), lastResult: "Processing attempt " + attempts });

  try {
    if (!checkpoint || !contentId || !mediaId || !publishedAt) throw new Error("Queue item is missing required identity or publication fields.");
    if (!permalink) {
      permalink = await windsorRows(mediaId, publishedAt);
      await updateQueue(id, { permalink, lastResult: "Resolved permalink from Windsor." });
    }

    await rm("windsor-snapshot-report.json", { force: true });
    const child = spawnSync(process.execPath, ["src/windsor-snapshot.mjs"], {
      encoding: "utf8",
      timeout: 120000,
      env: {
        ...e,
        WINDSOR_MEDIA_ID: mediaId,
        WINDSOR_EXPECTED_PERMALINK: permalink,
        CONTENT_ID: contentId,
        SNAPSHOT_LABEL: checkpoint,
        PUBLISHED_DATE: dateOnly(publishedAt),
        WINDSOR_DATE_FROM: dateOnly(publishedAt),
        WINDSOR_DATE_TO: dateOnly(now),
        WRITE_TO_NOTION: "true"
      }
    });
    let report = null;
    try { report = JSON.parse(await readFile("windsor-snapshot-report.json", "utf8")); } catch {}
    if (child.error) throw child.error;
    if (child.status === 0 && report?.notion_write_completed === true && ["Valid", "Partial"].includes(report.status)) {
      resultMessage = "Saved " + report.status + " snapshot; age=" + report.age_hours + "h; Notion=" + (report.notion_page_url || "upserted");
      await updateQueue(id, { status: "Complete", lastResult: resultMessage });
      console.log(checkpoint + " " + contentId + ": complete");
      continue;
    }
    const detail = report?.notes?.join(" | ") || child.stderr?.slice(-1000) || child.stdout?.slice(-1000) || "Collector did not confirm a Notion write.";
    throw new Error(detail);
  } catch (error) {
    resultMessage = String(error.message || error).replaceAll(windsorKey, "[REDACTED]").slice(0, 1500);
    const ageHours = (now.getTime() - Date.parse(publishedAt || "")) / 3600000;
    const canRetry = Number.isFinite(ageHours) && ageHours <= checkpointMaxHours(checkpoint) && attempts < maxItems;
    const status = canRetry ? "Retry" : "Unavailable";
    await updateQueue(id, { status, lastResult: resultMessage });
    console.log(checkpoint + " " + (contentId || id) + ": " + status + " — " + resultMessage);
  }
}

import { readFile, rm } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { extractPublishedPost, checkpointSchedule } from "./metrics-queue-reconcile.mjs";

const e = process.env;
const token = e.NOTION_API_KEY?.trim();
const windsorKey = e.WINDSOR_API_KEY?.trim();
const account = e.WINDSOR_INSTAGRAM_ACCOUNT?.trim();
const queueId = "4365db9b-2d46-81a7-8849-000bdab91826";
const contentDataSourceId = "42d5db9b-2d46-811a-9b6f-000bcab45cd1";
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
    filter: { property: "Due At", date: { on_or_before: now.toISOString() } }
  });
  return (response.results ?? []).filter(page => {
    const properties = page.properties ?? {};
    const status = select(properties.Status);
    if (status === "Pending" || status === "Retry") return true;
    if (status !== "Processing") return false;
    const lastAttempt = date(properties["Last Attempt At"]);
    return Boolean(lastAttempt && Date.parse(lastAttempt) <= Date.parse(stale));
  });
}


async function reconcilePublishedPosts() {
  let cursor;
  let scanned = 0;
  let eligible = 0;
  let created = 0;
  let repaired = 0;
  do {
    const body = {
      page_size: 100,
      filter: {
        and: [
          { property: "وضعیت انتشار", select: { equals: "منتشرشده" } },
          { property: "شناسه رسانه", rich_text: { is_not_empty: true } },
          { property: "تاریخ انتشار واقعی", date: { is_not_empty: true } }
        ]
      },
      ...(cursor ? { start_cursor: cursor } : {})
    };
    const result = await notion("POST", "/data_sources/" + contentDataSourceId + "/query", body);
    for (const page of result.results ?? []) {
      scanned++;
      const post = extractPublishedPost(page);
      if (!post) {
        const props = page.properties ?? {};
        const describe = (name) => {
          const value = props[name];
          return value && typeof value === "object"
            ? { type: value.type ?? null, keys: Object.keys(value), valueKeys: value[value.type] && typeof value[value.type] === "object" ? Object.keys(value[value.type]) : [] }
            : { type: typeof value, keys: [] };
        };
        console.log("Reconciliation candidate rejected; response diagnostics=" + JSON.stringify({
          pageKeys: Object.keys(page ?? {}),
          propertiesPresent: Object.prototype.hasOwnProperty.call(page ?? {}, "properties"),
          propertiesKeys: Object.keys(props),
          nestedKeys: Object.fromEntries(Object.entries(page ?? {}).filter(([, value]) => value && typeof value === "object" && !Array.isArray(value)).map(([key, value]) => [key, Object.keys(value).slice(0, 20)])),
          contentId: describe("شناسه"),
          mediaId: describe("شناسه رسانه"),
          publishedAt: describe("تاریخ انتشار واقعی"),
          permalink: describe("لینک انتشار")
        }));
        continue;
      }
      eligible++;
      for (const checkpoint of checkpointSchedule) {
        const queueTitle = post.contentId + " | " + checkpoint.label;
        const existing = await notion("POST", "/data_sources/" + queueId + "/query", {
          filter: { property: "Queue Item", title: { equals: queueTitle } },
          page_size: 10
        });
        if ((existing.results ?? []).length > 1) {
          throw new Error("Duplicate metrics queue entries exist for " + queueTitle + ".");
        }
        if ((existing.results ?? []).length === 1) {
          const row = existing.results[0];
          const currentPermalink = row.properties?.Permalink?.url ?? null;
          if (!currentPermalink && post.permalink) {
            await updateQueue(row.id, { permalink: post.permalink, lastResult: "Permalink repaired by published-post reconciliation." });
            repaired++;
          }
          continue;
        }
        const dueAt = new Date(Date.parse(post.publishedAt) + checkpoint.hours * 3600000).toISOString();
        await notion("POST", "/pages", {
          parent: { type: "data_source_id", data_source_id: queueId },
          properties: {
            "Queue Item": { title: [{ text: { content: queueTitle } }] },
            "Content ID": { rich_text: [{ text: { content: post.contentId } }] },
            "Media ID": { rich_text: [{ text: { content: post.mediaId } }] },
            "Permalink": { url: post.permalink },
            "Published At": { date: { start: post.publishedAt } },
            "Checkpoint": { select: { name: checkpoint.label } },
            "Due At": { date: { start: dueAt } },
            "Status": { select: { name: "Pending" } },
            "Attempts": { number: 0 }
          }
        });
        created++;
      }
    }
    cursor = result.has_more ? result.next_cursor : undefined;
  } while (cursor);
  console.log("Published-post reconciliation: scanned=" + scanned + ", eligible=" + eligible + ", queue_items_created=" + created + ", permalinks_repaired=" + repaired);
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

await reconcilePublishedPosts();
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

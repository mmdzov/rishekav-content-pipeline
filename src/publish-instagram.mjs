import fs from "node:fs/promises";
import path from "node:path";
import { validateCarouselPayload } from "./content-guards.mjs";
import { findExactPublishedPost, reconcileWithPolling } from "./windsor-publish-reconciliation.mjs";
import { extractContentId } from "./metrics-queue-reconcile.mjs";
import { buildInstagramPublishAction } from "./instagram-publish-plan.mjs";
import { isPublicationDue } from "./publication-schedule.mjs";
import { readMetricsStore, writeMetricsStore, checkpointEntries } from "./github-metrics-store.mjs";

const token = process.env.NOTION_API_KEY?.trim();
const windsorKey = process.env.WINDSOR_API_KEY?.trim();
const pageId = process.env.NOTION_PAGE_ID?.trim();
const account = process.env.WINDSOR_INSTAGRAM_ACCOUNT?.trim();
const runId = process.env.GITHUB_RUN_ID?.trim() || "local";
const dist = path.resolve(process.env.DIST_DIR || "dist");
const notionVersion = "2026-12-01";
const metricsQueueId = "4365db9b-2d46-81a7-8849-000bdab91826";

for (const [name, value] of Object.entries({
  NOTION_API_KEY: token,
  WINDSOR_API_KEY: windsorKey,
  NOTION_PAGE_ID: pageId,
  WINDSOR_INSTAGRAM_ACCOUNT: account
})) {
  if (!value) throw new Error(`${name} is missing; refusing to publish.`);
}

async function notionRequest(method, endpoint, body) {
  const response = await fetch(`https://api.notion.com/v1${endpoint}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      "Notion-Version": notionVersion,
      "Content-Type": "application/json"
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30000)
  });
  const raw = await response.text();
  let data;
  try { data = JSON.parse(raw); } catch {
    throw new Error(`Notion returned non-JSON (HTTP ${response.status}) for ${endpoint}.`);
  }
  if (!response.ok) {
    throw new Error(`Notion API failed (HTTP ${response.status}, ${data.code || "unknown"}): ${data.message || "no message"}`);
  }
  return data;
}

import { buildPublicationNotionProperties } from "./publication-notion-properties.mjs";

async function updateNotion(status, extras = {}) {
  const properties = buildPublicationNotionProperties(status, extras);
  return notionRequest("PATCH", `/pages/${pageId}`, { properties });
}

function collectUrls(value, out = []) {
  if (typeof value === "string") {
    if (/^https:\/\//i.test(value) && /\.(?:jpe?g)(?:[?#]|$)/i.test(value)) out.push(value);
    return out;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectUrls(item, out);
  } else if (value && typeof value === "object") {
    for (const [key, item] of Object.entries(value)) {
      if (/url|image|file|link/i.test(key) || typeof item === "object") collectUrls(item, out);
    }
  }
  return out;
}

function findInstagramPermalink(value) {
  if (typeof value === "string") {
    const match = value.match(/https:\/\/www\.instagram\.com\/(?:p|reel|tv)\/[^\s"<>]+/i);
    return match?.[0]?.replace(/[),.]+$/, "") ?? null;
  }
  if (!value || typeof value !== "object") return null;
  for (const item of Array.isArray(value) ? value : Object.values(value)) {
    const found = findInstagramPermalink(item);
    if (found) return found;
  }
  return null;
}

async function registerMetricsQueue({ postId, mediaId, permalink, publishedAt }) {
  if (!mediaId) throw new Error("Cannot enqueue metrics without the confirmed Instagram media ID.");
  const checkpoints = [{ label: "24h", hours: 24 }, { label: "72h", hours: 72 }, { label: "7d", hours: 168 }];
  for (const checkpoint of checkpoints) {
    const queueTitle = `${postId} | ${checkpoint.label}`;
    const existing = await notionRequest("POST", `/data_sources/${metricsQueueId}/query`, {
      filter: { property: "Queue Item", title: { equals: queueTitle } },
      page_size: 10
    });
    if ((existing.results ?? []).length > 1) throw new Error(`Duplicate metrics queue entries exist for ${queueTitle}.`);
    if ((existing.results ?? []).length === 1) continue;
    const dueAt = new Date(new Date(publishedAt).getTime() + checkpoint.hours * 3600000).toISOString();
    const properties = {
      "Queue Item": { title: [{ text: { content: queueTitle } }] },
      "Content ID": { rich_text: [{ text: { content: postId } }] },
      "Media ID": { rich_text: [{ text: { content: mediaId } }] },
      "Permalink": { url: permalink || null },
      "Published At": { date: { start: publishedAt } },
      "Checkpoint": { select: { name: checkpoint.label } },
      "Due At": { date: { start: dueAt } },
      "Status": { select: { name: "Pending" } },
      "Attempts": { number: 0 }
    };
    await notionRequest("POST", "/pages", { parent: { type: "data_source_id", data_source_id: metricsQueueId }, properties });
  }
  console.log("Metrics queue registered: 24h, 72h and 7d checkpoints.");
}

function findMediaId(value) {
  if (!value || typeof value !== "object") return null;
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findMediaId(item);
      if (found) return found;
    }
    return null;
  }
  for (const [key, item] of Object.entries(value)) {
    if (/^(media_id|mediaId|post_id|postId)$/i.test(key) && (typeof item === "string" || typeof item === "number")) {
      return String(item);
    }
  }
  for (const item of Object.values(value)) {
    const found = findMediaId(item);
    if (found) return found;
  }
  return null;
}

async function windsorRequest(url, init, timeoutMs = 180000) {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  const raw = await response.text();
  let data;
  try { data = JSON.parse(raw); } catch {
    throw new Error(`Windsor returned non-JSON (HTTP ${response.status}); response body omitted for safety.`);
  }
  if (!response.ok || data.error) {
    const message = String(data.error || `HTTP ${response.status}`).slice(0, 500);
    throw new Error(`Windsor action failed: ${message}`);
  }
  return data;
}

async function reconcilePublishedPost(caption, attemptedAt, expectedMediaType = "CAROUSEL_ALBUM") {
  const fields = ["date", "media_id", "media_caption", "media_permalink", "media_type", "timestamp"];
  const dateFrom = new Date(attemptedAt).toISOString().slice(0, 10);
  const dateTo = new Date().toISOString().slice(0, 10);
  const params = new URLSearchParams({
    api_key: windsorKey,
    fields: fields.join(","),
    select_accounts: account,
    filter: JSON.stringify([["media_caption", "eq", caption]]),
    date_from: dateFrom,
    date_to: dateTo,
    include_metadata: "true"
  });
  const response = await fetch(`https://connectors.windsor.ai/instagram?${params.toString()}`, {
    signal: AbortSignal.timeout(30000),
    headers: { "User-Agent": "RishekavPublishReconciliation/1.0" }
  });
  const raw = await response.text();
  let payload;
  try { payload = JSON.parse(raw); } catch {
    throw new Error(`Windsor reconciliation returned non-JSON (HTTP ${response.status}).`);
  }
  if (!response.ok || payload.error || (payload.code && Number(payload.code) >= 400)) {
    throw new Error(`Windsor reconciliation failed (HTTP ${response.status}).`);
  }
  const rows = Array.isArray(payload.data) ? payload.data : Array.isArray(payload) ? payload : [];
  const matches = findExactPublishedPost(rows, caption, attemptedAt, Date.now(), expectedMediaType);
  if (matches.length > 1) {
    throw new Error("Ambiguous publish recovery: multiple recent Instagram posts match this exact caption. Manual review is required.");
  }
  if (matches.length === 0) return null;
  const row = matches[0];
  return {
    mediaId: String(row.media_id),
    permalink: String(row.media_permalink),
    publishedAt: row.timestamp || row.date || new Date().toISOString()
  };
}

let locked = false;
let publicationConfirmed = false;
let notionPublishedStatusSaved = false;
try {
  const page = await notionRequest("GET", `/pages/${pageId}`);
  const editorialStatus = page.properties?.["وضعیت"]?.select?.name
    ?? page.properties?.["وضعیت"]?.status?.name
    ?? null;
  const publishStatus = page.properties?.["وضعیت انتشار"]?.select?.name ?? null;
  if (editorialStatus !== "آماده انتشار") {
    throw new Error(`Editorial status is not approved: ${editorialStatus || "missing"}.`);
  }
  if (publishStatus !== "آماده") {
    throw new Error(`Publish lock rejected: expected "آماده", found "${publishStatus || "missing"}". Never reset this automatically.`);
  }
  if (!isPublicationDue(page)) {
    throw new Error("Planned publication time is in the future or invalid; refusing early publication.");
  }
  const existingMediaId = page.properties?.["شناسه رسانه"]?.rich_text
    ?.map((part) => part.plain_text ?? part.text?.content ?? "").join("").trim() ?? "";
  const existingPermalink = page.properties?.["لینک انتشار"]?.url?.trim() ?? "";
  if (existingMediaId || existingPermalink) {
    throw new Error("Duplicate-publication guard rejected this page: a media ID or Instagram permalink is already recorded.");
  }
  const payloadPath = path.join(dist, "post-payload.json");
  const payload = JSON.parse(await fs.readFile(payloadPath, "utf8"));
  const singleImage = payload?.format === "single_image";
  const notionFormat = page.properties?.["قالب"]?.select?.name ?? null;
  if ((singleImage && notionFormat !== "تک‌تصویری") || (!singleImage && notionFormat !== "اسلایدی")) throw new Error("Notion قالب does not match the renderer payload; refusing to publish.");
  if (singleImage) {
    const { validateSingleImagePayload } = await import("./single-image-contract.mjs");
    validateSingleImagePayload(payload);
  } else validateCarouselPayload(payload);
  const expectedMediaType = singleImage ? "IMAGE" : "CAROUSEL_ALBUM";
  const postId = payload.postId.trim();
  const metricsContentId = extractContentId(page);
  if (!metricsContentId) throw new Error("Notion auto-increment content ID is missing; refusing to register ambiguous metrics checkpoints.");
  const imageCount = singleImage ? 1 : payload.slides.length;
  if (typeof payload.caption !== "string" || payload.caption.length > 2200) {
    throw new Error("Caption is missing or exceeds Instagram's 2200-character limit.");
  }

  const qa = JSON.parse(await fs.readFile(path.join(dist, "qa-report.json"), "utf8"));
  const render = JSON.parse(await fs.readFile(path.join(dist, "render-report.json"), "utf8"));
  if (singleImage) {
    if (qa.passed !== true || qa.format !== "single_image" || qa.imageCount !== 1 || render.postId !== postId || render.format !== "single_image" || render.file !== "image.jpg" || render.width !== 1080 || render.height !== 1350) throw new Error("Single-image render/QA reports do not pass the publication gate.");
  } else if (qa.passed !== true || qa.slideCount !== imageCount || render.postId !== postId || render.slideCount !== imageCount) throw new Error("Carousel render/QA reports do not pass the publication gate.");

  await updateNotion("در حال انتشار", {
    "شناسه اجرای انتشار": { rich_text: [{ text: { content: runId } }] }
  });
  locked = true;
  console.log(`Notion publication lock acquired for ${postId}; workflow run ${runId}.`);

  const form = new FormData();
  form.append("account", account);
  form.append("action", "upload_image");
  form.append("params", "{}");
  if (singleImage) {
    const bytes = await fs.readFile(path.join(dist, "image.jpg"));
    form.append("file", new Blob([bytes], { type: "image/jpeg" }), "image.jpg");
  } else {
    for (let i = 1; i <= imageCount; i++) {
      const filename = `slide-${String(i).padStart(2, "0")}.jpg`;
      const bytes = await fs.readFile(path.join(dist, filename));
      form.append("file", new Blob([bytes], { type: "image/jpeg" }), filename);
    }
  }

  const uploadUrl = `https://connectors.windsor.ai/instagram/actions?api_key=${encodeURIComponent(windsorKey)}`;
  const uploadResult = await windsorRequest(uploadUrl, { method: "POST", body: form }, 60000);
  const imageUrls = [...new Set(collectUrls(uploadResult.data ?? uploadResult))];
  if (imageUrls.length !== imageCount) throw new Error("Windsor image upload returned " + imageUrls.length + " JPEG URLs; expected " + imageCount + ". Nothing was published.");
  console.log("Windsor accepted all " + imageCount + " image(s); temporary URLs are ready.");

  const publishUrl = `https://connectors.windsor.ai/instagram/actions?api_key=${encodeURIComponent(windsorKey)}`;
  const publishAttemptedAt = new Date().toISOString();
  let publishResult;
  let reconciledPublishedAt = null;
  try {
    publishResult = await windsorRequest(publishUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(buildInstagramPublishAction(payload, imageUrls, account))
    }, 180000);
  } catch (publishError) {
    console.error("Windsor publish response failed; checking Instagram read-only before treating this as a failed publication.");
    const reconciled = await reconcileWithPolling(() => reconcilePublishedPost(payload.caption, publishAttemptedAt, expectedMediaType));
    if (!reconciled) throw publishError;
    reconciledPublishedAt = reconciled.publishedAt;
    publishResult = {
      data: { media_id: reconciled.mediaId, permalink: reconciled.permalink },
      result: "Publication confirmed by exact caption/media reconciliation after an ambiguous Windsor response."
    };
  }

  let mediaId = findMediaId(publishResult.data ?? publishResult) || "";
  let permalink = findInstagramPermalink(publishResult.data ?? publishResult);
  if (!mediaId || !permalink) {
    console.error("Windsor returned incomplete publication metadata; attempting exact read-only reconciliation.");
    const reconciled = await reconcileWithPolling(() => reconcilePublishedPost(payload.caption, publishAttemptedAt, expectedMediaType));
    if (reconciled) {
      mediaId = reconciled.mediaId;
      permalink = reconciled.permalink;
      reconciledPublishedAt = reconciled.publishedAt;
    }
  }
  if (!mediaId || !permalink) {
    throw new Error("Windsor did not return a confirmed media ID and permalink; do not retry until Instagram is reconciled.");
  }
  const publishedAt = reconciledPublishedAt || new Date().toISOString();
  publicationConfirmed = true;
  const resultText = String(publishResult.result || "Published; Windsor returned no textual result.").slice(0, 1800);
  const extras = {
    "شناسه اجرای انتشار": { rich_text: [{ text: { content: runId } }] },
    "تاریخ انتشار واقعی": { date: { start: publishedAt } }
  };
  if (mediaId) extras["شناسه رسانه"] = { rich_text: [{ text: { content: mediaId } }] };
  if (permalink) extras["لینک انتشار"] = { url: permalink };
  await updateNotion("منتشرشده", extras);
  notionPublishedStatusSaved = true;
  try {
    const current = await readMetricsStore();
    const entries = checkpointEntries({ contentId: metricsContentId, mediaId, permalink, publishedAt });
    const known = new Set(current.store.queue.map(item => item.id));
    for (const entry of entries) if (!known.has(entry.id)) current.store.queue.push(entry);
    await writeMetricsStore(current.store, current.sha, "Queue Instagram metrics checkpoints for " + metricsContentId);
    console.log("GitHub metrics queue registered: 24h, 72h and 7d.");
  } catch (queueError) {
    // Instagram publication is already confirmed and Notion is marked published.
    // Metrics scheduling is a recoverable side task and must never turn a real post into a failed publish run.
    console.error("WARNING: Instagram post is published, but GitHub metrics queue registration needs recovery: " + String(queueError.message || queueError).slice(0, 500));
  }

  console.log(JSON.stringify({
    status: "published",
    postId,
    mediaId: mediaId || null,
    workflowRunId: runId,
    result: resultText
  }, null, 2));
} catch (error) {
  if (locked && !notionPublishedStatusSaved) {
    try {
      await updateNotion(publicationConfirmed ? "منتشرشده" : "نیازمند بررسی", {
        "شناسه اجرای انتشار": { rich_text: [{ text: { content: runId } }] }
      });
      console.error(publicationConfirmed ? "Instagram publication is confirmed; metrics queue registration needs recovery." : "Notion status moved to needs-review. Check Instagram manually before retrying.");
    } catch (notionError) {
      console.error(`CRITICAL: Could not mark Notion as needs-review: ${notionError.message}`);
    }
  }
  throw error;
}

import fs from "node:fs/promises";
import { validateCarouselPayload } from "./content-guards.mjs";
import { validateSingleImagePayload } from "./single-image-contract.mjs";

const token = process.env.NOTION_API_KEY?.trim();
const pageId = process.env.NOTION_PAGE_ID?.trim();
const dist = process.env.DIST_DIR?.trim() || "dist";
if (!token || !pageId) throw new Error("NOTION_API_KEY and NOTION_PAGE_ID are required.");

const rawPayload = JSON.parse(await fs.readFile(dist + "/post-payload.json", "utf8"));
const single = rawPayload?.format === "single_image";
const payload = single ? validateSingleImagePayload(rawPayload) : validateCarouselPayload(rawPayload);
const qa = JSON.parse(await fs.readFile(dist + "/qa-report.json", "utf8"));
const render = JSON.parse(await fs.readFile(dist + "/render-report.json", "utf8"));
if (single) {
  if (qa.passed !== true || qa.format !== "single_image" || qa.imageCount !== 1) throw new Error("Cannot mark ready: single-image JPEG QA report is missing, failed, or invalid.");
  if (render.postId !== payload.postId || render.format !== "single_image" || render.file !== "image.jpg" || render.width !== 1080 || render.height !== 1350) throw new Error("Cannot mark ready: single-image render report does not match the payload or expected canvas.");
} else {
  if (qa.passed !== true || qa.slideCount !== payload.slides.length) throw new Error("Cannot mark ready: JPEG QA report is missing, failed, or does not match the payload.");
  if (render.postId !== payload.postId || render.slideCount !== payload.slides.length || render.width !== 1080 || render.height !== 1350) throw new Error("Cannot mark ready: render report does not match the payload or expected canvas.");
}

const headers = { Authorization: "Bearer " + token, "Notion-Version": "2026-12-01", "Content-Type": "application/json" };
const getResponse = await fetch("https://api.notion.com/v1/pages/" + pageId, { headers, signal: AbortSignal.timeout(25000) });
const getRaw = await getResponse.text();
let page;
try { page = JSON.parse(getRaw); } catch { throw new Error("Notion returned non-JSON while reading page state."); }
if (!getResponse.ok) throw new Error("Could not read Notion page before readiness transition: HTTP " + getResponse.status + " " + String(page.message || "").slice(0, 250));
const current = page.properties?.["وضعیت"]?.status?.name ?? page.properties?.["وضعیت"]?.select?.name ?? null;
const notionFormat = page.properties?.["قالب"]?.select?.name ?? null;
const expectedFormat = single ? "تک‌تصویری" : "اسلایدی";
if (notionFormat !== expectedFormat) throw new Error("Readiness transition rejected: Notion قالب does not match the validated payload (" + (notionFormat || "missing") + " vs " + expectedFormat + ").");
if (current !== "در حال تولید") throw new Error('Readiness transition requires current status "در حال تولید"; found ' + (current || "missing") + ".");

const response = await fetch("https://api.notion.com/v1/pages/" + pageId, {
  method: "PATCH", headers,
  body: JSON.stringify({ properties: { "وضعیت": { status: { name: "آماده انتشار" } } } }),
  signal: AbortSignal.timeout(25000)
});
const raw = await response.text();
let data; try { data = JSON.parse(raw); } catch { throw new Error("Notion returned non-JSON while marking content ready."); }
if (!response.ok) throw new Error("Could not mark content ready: HTTP " + response.status + " " + String(data.message || "").slice(0, 250));
console.log("Content marked ready only after matching payload, render report, and passing JPEG QA were verified.");

import fs from "node:fs/promises";
import { isPublicationDue } from "./publication-schedule.mjs";

const token = process.env.NOTION_API_KEY?.trim();
const dataSourceId = process.env.NOTION_CONTENT_DATA_SOURCE_ID?.trim() || "42d5db9b-2d46-811a-9b6f-000bcab45cd1";
const outputFile = process.env.GITHUB_OUTPUT;
const notionVersion = "2026-12-01";

if (!token) throw new Error("NOTION_API_KEY is required.");
if (!outputFile) throw new Error("GITHUB_OUTPUT is required.");

function normalize(value) {
  return String(value ?? "").normalize("NFKC").replaceAll("\u200e", "").replaceAll("\u200f", "").replaceAll("\u202a", "").replaceAll("\u202b", "").replaceAll("\u202c", "").replaceAll("\u202d", "").replaceAll("\u202e", "").trim();
}

function propertyValue(property) {
  if (property === null || property === undefined) return "";
  if (typeof property === "string" || typeof property === "number") return normalize(property);
  const selected = property.status?.name ?? property.status ?? property.select?.name ?? property.select;
  if (typeof selected === "string") return normalize(selected);
  if (property.url !== undefined) return normalize(property.url);
  if (Array.isArray(property.title)) return normalize(property.title.map(part => part.plain_text || part.text?.content || "").join(""));
  if (Array.isArray(property.rich_text)) return normalize(property.rich_text.map(part => part.plain_text || part.text?.content || "").join(""));
  if (property.formula?.string !== undefined) return normalize(property.formula.string);
  if (property.number !== undefined && property.number !== null) return String(property.number);
  return "";
}

async function queryAllPages() {
  const pages = [];
  let cursor = null;
  do {
    const body = { page_size: 100, sorts: [{ timestamp: "created_time", direction: "ascending" }] };
    if (cursor) body.start_cursor = cursor;
    const response = await fetch(`https://api.notion.com/v1/data_sources/${dataSourceId}/query`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Notion-Version": notionVersion,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30000)
    });
    const raw = await response.text();
    let data;
    try { data = JSON.parse(raw); } catch { throw new Error(`Notion returned non-JSON (HTTP ${response.status}).`); }
    if (!response.ok) {
      throw new Error(`Notion queue query failed (HTTP ${response.status}, ${data.code || "unknown"}): ${data.message || "no message"}`);
    }
    pages.push(...(data.results || []));
    if (data.has_more && !data.next_cursor) throw new Error("Notion pagination reported more pages but returned no next_cursor.");
    cursor = data.has_more ? data.next_cursor : null;
  } while (cursor);
  return pages;
}

const queriedPages = await queryAllPages();

async function fetchPageDetails(pageId) {
  const response = await fetch(`https://api.notion.com/v1/pages/${pageId}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      "Notion-Version": notionVersion
    },
    signal: AbortSignal.timeout(30000)
  });
  const raw = await response.text();
  let data;
  try { data = JSON.parse(raw); } catch { throw new Error(`Notion page lookup returned non-JSON (HTTP ${response.status}).`); }
  if (!response.ok) {
    throw new Error(`Notion page lookup failed for ${pageId} (HTTP ${response.status}, ${data.code || "unknown"}): ${data.message || "no message"}`);
  }
  return data;
}

// Data-source query results currently expose only the title property for this database.
// Hydrate each page before evaluating publication eligibility; never infer readiness from title-only rows.
const pages = [];
for (let index = 0; index < queriedPages.length; index += 1) {
  const page = queriedPages[index];
  if (index > 0) await new Promise(resolve => setTimeout(resolve, 350));
  const detailed = await fetchPageDetails(page.id);
  pages.push(detailed);
}

const target = pages.find(page => page.id?.replaceAll("-", "") === "42e5db9b2d468110beba c6de4d8bf958".replaceAll(" ", ""));
if (target) {
  const properties = target.properties || {};
  console.log("Queue diagnostic for RSK-C-25:", JSON.stringify({
    pageId: target.id,
    propertyKeys: Object.keys(properties),
    values: Object.fromEntries(["وضعیت", "وضعیت انتشار", "شناسه رسانه", "لینک انتشار"].map(key => [key, {
      type: properties[key]?.type || null,
      value: propertyValue(properties[key]),
      raw: properties[key] || null
    }]))
  }));
}

const candidates = pages.filter(page => {
  const properties = page.properties || {};
  const editorial = propertyValue(properties["وضعیت"]);
  const publication = propertyValue(properties["وضعیت انتشار"]);
  const mediaId = propertyValue(properties["شناسه رسانه"]);
  const permalink = propertyValue(properties["لینک انتشار"]);
  return editorial === "آماده انتشار" && publication === "آماده" && !mediaId && !permalink && isPublicationDue(page);
});

if (candidates.length === 0) {
  await fs.appendFile(outputFile, "page_id=\nhas_candidate=false\n");
  console.log(`No eligible approved content is waiting for publication. Scanned ${pages.length} Notion pages across all query pages. Editorial-ready count=${pages.filter(page => propertyValue(page.properties?.["وضعیت"]) === "آماده انتشار").length}; publication-ready count=${pages.filter(page => propertyValue(page.properties?.["وضعیت انتشار"]) === "آماده").length}.`);
} else {
  const selected = candidates[0];
  const title = propertyValue(selected.properties?.["عنوان محتوا"]) || "untitled";
  await fs.appendFile(outputFile, `page_id=${selected.id}\nhas_candidate=true\n`);
  console.log(`Selected oldest eligible item: ${title.slice(0, 120)}; queued candidates=${candidates.length}; scanned pages=${pages.length}.`);
}

import fs from "node:fs/promises";
import { isGenerationCandidate, selectGenerationBatch } from "./generation-queue.mjs";

const token = process.env.NOTION_API_KEY?.trim();
const dataSourceId = process.env.NOTION_CONTENT_DATA_SOURCE_ID?.trim() || "42d5db9b-2d46-811a-9b6f-000bcab45cd1";
const outputFile = process.env.GITHUB_OUTPUT;
const notionVersion = "2026-12-01";
const rawLimit = process.env.GENERATION_BATCH_LIMIT || "5";
const batchLimit = Number(rawLimit);

if (!token) throw new Error("NOTION_API_KEY is required.");
if (!outputFile) throw new Error("GITHUB_OUTPUT is required.");
if (!Number.isInteger(batchLimit) || batchLimit < 1 || batchLimit > 5) {
  throw new RangeError("GENERATION_BATCH_LIMIT must be an integer between 1 and 5.");
}

const headers = {
  Authorization: `Bearer ${token}`,
  "Notion-Version": notionVersion,
  "Content-Type": "application/json"
};

async function notion(path, init = {}) {
  const response = await fetch(`https://api.notion.com/v1${path}`, {
    ...init,
    headers: { ...headers, ...(init.headers || {}) },
    signal: AbortSignal.timeout(30000)
  });
  const raw = await response.text();
  let data;
  try { data = JSON.parse(raw); } catch { throw new Error(`Notion returned non-JSON (HTTP ${response.status}).`); }
  if (!response.ok) throw new Error(`Notion request failed (HTTP ${response.status}, ${data.code || "unknown"}): ${data.message || "no message"}`);
  return data;
}

async function queryCandidates() {
  const pages = [];
  let cursor = null;
  do {
    const body = {
      page_size: 100,
      sorts: [{ timestamp: "created_time", direction: "ascending" }],
      filter: {
        and: [
          { property: "وضعیت", status: { equals: "در حال تولید" } },
          { property: "وضعیت انتشار", select: { equals: "آماده" } }
        ]
      }
    };
    if (cursor) body.start_cursor = cursor;
    const data = await notion(`/data_sources/${dataSourceId}/query`, {
      method: "POST",
      body: JSON.stringify(body)
    });
    pages.push(...(data.results || []));
    if (data.has_more && !data.next_cursor) throw new Error("Notion pagination returned has_more without next_cursor.");
    cursor = data.has_more ? data.next_cursor : null;
  } while (cursor);
  return pages;
}

const rows = await queryCandidates();
const eligiblePages = [];
const seen = new Set();
for (const row of rows) {
  if (!row?.id || seen.has(row.id)) continue;
  seen.add(row.id);
  const page = await notion(`/pages/${row.id}`);
  if (isGenerationCandidate(page)) eligiblePages.push(page);
  if (eligiblePages.length === batchLimit) break;
}
const pageIds = selectGenerationBatch(eligiblePages, batchLimit);
const matrix = pageIds.length
  ? { include: pageIds.map(page_id => ({ page_id })) }
  : { include: [{ page_id: "", skip: true }] };

await fs.appendFile(outputFile, `matrix=${JSON.stringify(matrix)}\nhas_candidates=${pageIds.length > 0}\n`);
console.log(`Selected ${pageIds.length} unique rendering candidate(s), limit=${batchLimit}; hydrated ${eligiblePages.length} Notion rows.`);

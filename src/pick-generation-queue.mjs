import fs from "node:fs/promises";
import { isGenerationCandidate } from "./generation-queue.mjs";

const token = process.env.NOTION_API_KEY?.trim();
const dataSourceId = process.env.NOTION_CONTENT_DATA_SOURCE_ID?.trim() || "42d5db9b-2d46-811a-9b6f-000bcab45cd1";
const outputFile = process.env.GITHUB_OUTPUT;
const notionVersion = "2026-12-01";

if (!token) throw new Error("NOTION_API_KEY is required.");
if (!outputFile) throw new Error("GITHUB_OUTPUT is required.");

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
for (const row of rows) {
  const page = await notion(`/pages/${row.id}`);
  if (!isGenerationCandidate(page)) continue;
  const pageId = page.id;
  await fs.appendFile(outputFile, `page_id=${pageId}\nhas_candidate=true\n`);
  const title = page.properties?.["عنوان محتوا"]?.title?.map(part => part.plain_text || "").join("") || "untitled";
  console.log(`Selected oldest ChatGPT-generated candidate: ${title.slice(0, 120)}; scanned=${rows.length}.`);
  process.exit(0);
}

await fs.appendFile(outputFile, "page_id=\nhas_candidate=false\n");
console.log(`No ChatGPT-generated candidate is waiting for rendering. Scanned ${rows.length} matching Notion rows.`);

import fs from "node:fs/promises";
import { selectOldestPublishCandidate } from "./publish-queue.mjs";

const token = process.env.NOTION_API_KEY?.trim();
const dataSourceId = process.env.NOTION_CONTENT_DATA_SOURCE_ID?.trim() || "42d5db9b-2d46-811a-9b6f-000bcab45cd1";
const outputFile = process.env.GITHUB_OUTPUT;
const notionVersion = "2026-12-01";

if (!token) throw new Error("NOTION_API_KEY is required.");
if (!outputFile) throw new Error("GITHUB_OUTPUT is required.");

async function queryPotentialCandidates() {
  const pages = [];
  let cursor = null;
  do {
    const body = {
      page_size: 100,
      sorts: [{ timestamp: "created_time", direction: "ascending" }],
      filter: {
        and: [
          { property: "وضعیت", status: { equals: "آماده انتشار" } },
          { property: "وضعیت انتشار", select: { equals: "آماده" } }
        ]
      }
    };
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
    try { data = JSON.parse(raw); } catch { throw new Error(`Notion queue query returned non-JSON (HTTP ${response.status}).`); }
    if (!response.ok) {
      throw new Error(`Notion queue query failed (HTTP ${response.status}, ${data.code || "unknown"}): ${data.message || "no message"}`);
    }
    pages.push(...(data.results || []));
    if (data.has_more && !data.next_cursor) throw new Error("Notion pagination reported more pages but returned no next_cursor.");
    cursor = data.has_more ? data.next_cursor : null;
  } while (cursor);
  return pages;
}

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

const queriedPages = await queryPotentialCandidates();
const pages = [];
for (let index = 0; index < queriedPages.length; index += 1) {
  if (index > 0) await new Promise(resolve => setTimeout(resolve, 350));
  pages.push(await fetchPageDetails(queriedPages[index].id));
}

const selected = selectOldestPublishCandidate(pages);
if (!selected) {
  await fs.appendFile(outputFile, "page_id=\nhas_candidate=false\n");
  console.log(`No eligible approved content is waiting for publication. Notion pre-filter returned ${queriedPages.length} candidate-shaped row(s); detailed records checked=${pages.length}.`);
} else {
  const title = selected.properties?.["عنوان محتوا"]?.title?.map(part => part.plain_text || "").join("") || "untitled";
  await fs.appendFile(outputFile, `page_id=${selected.id}\nhas_candidate=true\n`);
  console.log(`Selected oldest eligible item: ${title.slice(0, 120)}; filtered rows=${queriedPages.length}; detailed records checked=${pages.length}.`);
}

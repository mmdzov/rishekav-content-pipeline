import fs from "node:fs/promises";

const token = process.env.NOTION_API_KEY?.trim();
const dataSourceId = process.env.NOTION_CONTENT_DATA_SOURCE_ID?.trim() || "42d5db9b-2d46-811a-9b6f-000bcab45cd1";
const outputFile = process.env.GITHUB_OUTPUT;
const notionVersion = "2026-12-01";

if (!token) throw new Error("NOTION_API_KEY is required.");
if (!outputFile) throw new Error("GITHUB_OUTPUT is required.");

const response = await fetch(`https://api.notion.com/v1/data_sources/${dataSourceId}/query`, {
  method: "POST",
  headers: {
    Authorization: `Bearer ${token}`,
    "Notion-Version": notionVersion,
    "Content-Type": "application/json"
  },
  body: JSON.stringify({
    filter: {
      and: [
        { property: "وضعیت", status: { equals: "آماده انتشار" } },
        { property: "وضعیت انتشار", select: { equals: "آماده" } },
        { property: "شناسه رسانه", rich_text: { is_empty: true } },
        { property: "لینک انتشار", url: { is_empty: true } }
      ]
    },
    sorts: [{ timestamp: "created_time", direction: "ascending" }],
    page_size: 25
  }),
  signal: AbortSignal.timeout(30000)
});

const raw = await response.text();
let data;
try { data = JSON.parse(raw); } catch { throw new Error(`Notion returned non-JSON (HTTP ${response.status}).`); }
if (!response.ok) {
  throw new Error(`Notion queue query failed (HTTP ${response.status}, ${data.code || "unknown"}): ${data.message || "no message"}`);
}

const candidates = (data.results || []).filter(page => {
  const editorial = page.properties?.["وضعیت"]?.status?.name ?? page.properties?.["وضعیت"]?.select?.name;
  const publication = page.properties?.["وضعیت انتشار"]?.select?.name;
  const mediaId = page.properties?.["شناسه رسانه"]?.rich_text?.map(x => x.plain_text || "").join("").trim();
  const permalink = page.properties?.["لینک انتشار"]?.url;
  return editorial === "آماده انتشار" && publication === "آماده" && !mediaId && !permalink;
});

if (candidates.length === 0) {
  await fs.appendFile(outputFile, "page_id=\nhas_candidate=false\n");
  console.log("No eligible approved content is waiting for publication.");
} else {
  const selected = candidates[0];
  const title = selected.properties?.["عنوان محتوا"]?.title?.map(x => x.plain_text || "").join("") || "untitled";
  await fs.appendFile(outputFile, `page_id=${selected.id}\nhas_candidate=true\n`);
  console.log(`Selected oldest eligible item: ${title.slice(0, 120)}; queued candidates=${candidates.length}.`);
}

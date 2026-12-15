import fs from "node:fs/promises";

const token = process.env.NOTION_API_KEY?.trim();
const dataSourceId = "42d5db9b-2d46-811a-9b6f-000bcab45cd1";
const outputFile = process.env.GITHUB_OUTPUT;
if (!token || !outputFile) throw new Error("NOTION_API_KEY and GITHUB_OUTPUT are required.");

const response = await fetch(`https://api.notion.com/v1/data_sources/${dataSourceId}/query`, {
  method: "POST",
  headers: {
    Authorization: `Bearer ${token}`,
    "Notion-Version": "2026-12-01",
    "Content-Type": "application/json"
  },
  body: JSON.stringify({
    filter: { property: "وضعیت", status: { equals: "در حال تولید" } },
    sorts: [{ timestamp: "created_time", direction: "ascending" }],
    page_size: 1
  }),
  signal: AbortSignal.timeout(30000)
});
const raw = await response.text();
let data;
try { data = JSON.parse(raw); } catch { throw new Error(`Notion returned non-JSON (HTTP ${response.status}).`); }
if (!response.ok) throw new Error(`Notion generation-lock query failed (HTTP ${response.status}): ${data.message || data.code || "unknown"}`);
const page = data.results?.[0] ?? null;
await fs.appendFile(outputFile, `has_in_progress=${page ? "true" : "false"}\npage_id=${page?.id ?? ""}\n`);
if (page) {
  const title = page.properties?.["عنوان محتوا"]?.title?.map(x => x.plain_text || "").join("") || "untitled";
  console.log(`Generation blocked by unfinished candidate: ${title.slice(0, 120)}. Recover render/QA before generating another post.`);
} else {
  console.log("No unfinished generation candidate found.");
}

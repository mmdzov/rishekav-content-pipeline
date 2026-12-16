import fs from "node:fs/promises";

const token = process.env.NOTION_API_KEY?.trim();
const dataSourceId = process.env.NOTION_CONTENT_DATA_SOURCE_ID?.trim() || "42d5db9b-2d46-811a-9b6f-000bcab45cd1";
const outputFile = process.env.GITHUB_OUTPUT;
const notionVersion = "2026-12-01";

if (!token) throw new Error("NOTION_API_KEY is required.");
if (!outputFile) throw new Error("GITHUB_OUTPUT is required.");

function propertyValue(property) {
  if (!property) return "";
  if (typeof property === "string" || typeof property === "number") return String(property).trim();
  if (property.status?.name) return property.status.name.trim();
  if (property.select?.name) return property.select.name.trim();
  if (property.url) return String(property.url).trim();
  if (property.title) return property.title.map(part => part.plain_text || part.text?.content || "").join("").trim();
  if (property.rich_text) return property.rich_text.map(part => part.plain_text || part.text?.content || "").join("").trim();
  if (property.formula?.string) return property.formula.string.trim();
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

const pages = await queryAllPages();
const candidates = pages.filter(page => {
  const properties = page.properties || {};
  const editorial = propertyValue(properties["وضعیت"]);
  const publication = propertyValue(properties["وضعیت انتشار"]);
  const mediaId = propertyValue(properties["شناسه رسانه"]);
  const permalink = propertyValue(properties["لینک انتشار"]);
  return editorial === "آماده انتشار" && publication === "آماده" && !mediaId && !permalink;
});

if (candidates.length === 0) {
  await fs.appendFile(outputFile, "page_id=\nhas_candidate=false\n");
  console.log(`No eligible approved content is waiting for publication. Scanned ${pages.length} Notion pages across all query pages.`);
} else {
  const selected = candidates[0];
  const title = propertyValue(selected.properties?.["عنوان محتوا"]) || "untitled";
  await fs.appendFile(outputFile, `page_id=${selected.id}\nhas_candidate=true\n`);
  console.log(`Selected oldest eligible item: ${title.slice(0, 120)}; queued candidates=${candidates.length}; scanned pages=${pages.length}.`);
}

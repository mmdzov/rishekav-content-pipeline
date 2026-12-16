import fs from "node:fs/promises";
import path from "node:path";
import { resolveNotionPayload } from "./notion-payload-contract.mjs";

function arg(name, fallback) {
  const index = process.argv.indexOf(name);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

const token = process.env.NOTION_API_KEY?.trim();
const pageId = process.env.NOTION_PAGE_ID?.trim() || arg("--page-id", "");
const outputPath = path.resolve(arg("--out", "/tmp/rishekav-notion-post.json"));
const expectedStatus = process.env.EXPECTED_CONTENT_STATUS?.trim() || "آماده انتشار";
const allowedStatuses = new Set(["در حال تولید", "آماده انتشار"]);
const notionVersion = "2026-12-01";

if (!token) throw new Error("NOTION_API_KEY is missing. Add a dedicated Notion PAT with the Notion API capability as a GitHub Actions secret.");
if (!pageId) throw new Error("NOTION_PAGE_ID is missing. Provide the Notion content page ID.");
if (!allowedStatuses.has(expectedStatus)) throw new Error("EXPECTED_CONTENT_STATUS must be one of the two explicitly supported states.");

async function notionGet(endpoint) {
  const response = await fetch(`https://api.notion.com/v1${endpoint}`, {
    method: "GET",
    headers: { Authorization: `Bearer ${token}`, "Notion-Version": notionVersion },
    signal: AbortSignal.timeout(30000)
  });
  const raw = await response.text();
  let data;
  try { data = JSON.parse(raw); } catch { throw new Error(`Notion returned a non-JSON response (HTTP ${response.status}) for ${endpoint}.`); }
  if (!response.ok) {
    const detail = `HTTP ${response.status}, code=${data.code || "unknown_error"}, message=${data.message || "No message"}`;
    if (response.status === 401) throw new Error(`Notion authentication failed: ${detail}. Check NOTION_API_KEY.`);
    if (response.status === 403) throw new Error(`Notion access denied: ${detail}. Check integration capabilities and page/data-source sharing.`);
    if (response.status === 404) throw new Error(`Notion resource not found or not shared: ${detail}. Endpoint: ${endpoint}`);
    throw new Error(`Notion API request failed for ${endpoint}: ${detail}`);
  }
  return data;
}

async function listAllChildren(blockId) {
  const results = [];
  let cursor = null;
  do {
    const params = new URLSearchParams({ page_size: "100" });
    if (cursor) params.set("start_cursor", cursor);
    const response = await notionGet(`/blocks/${blockId}/children?${params.toString()}`);
    results.push(...(response.results || []));
    if (response.has_more && !response.next_cursor) throw new Error("Notion pagination reported more blocks but returned no next_cursor.");
    cursor = response.has_more ? response.next_cursor : null;
  } while (cursor);
  return results;
}

const identity = await notionGet("/users/me");
const identityName = identity.name || identity.bot?.owner?.workspace?.name || "unnamed integration";
console.log(`Authenticated Notion identity: type=${identity.type || "unknown"}, id=${identity.id || "unknown"}, name=${identityName}.`);

const page = await notionGet(`/pages/${pageId}`);
const blocks = await listAllChildren(pageId);
const post = resolveNotionPayload({ page, blocks, expectedStatus });
await fs.mkdir(path.dirname(outputPath), { recursive: true });
await fs.writeFile(outputPath, JSON.stringify(post, null, 2) + "\n", "utf8");
console.log(`Loaded Notion payload: postId=${post.postId}, format=${post.format || "carousel"}, captionChars=${post.caption.length}, expectedStatus=${expectedStatus}.`);

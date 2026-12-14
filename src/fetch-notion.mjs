import fs from "node:fs/promises";
import path from "node:path";

function arg(name, fallback) {
  const index = process.argv.indexOf(name);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

const token = process.env.NOTION_API_KEY?.trim();
const pageId = process.env.NOTION_PAGE_ID?.trim() || arg("--page-id", "");
const outputPath = path.resolve(arg("--out", "/tmp/rishekav-notion-post.json"));
const notionVersion = "2026-12-01";

if (!token) {
  throw new Error("NOTION_API_KEY is missing. Add a dedicated Notion PAT with the Notion API capability as a GitHub Actions secret.");
}
if (!pageId) {
  throw new Error("NOTION_PAGE_ID is missing. Provide the Notion content page ID.");
}

async function notionGet(endpoint) {
  const response = await fetch(`https://api.notion.com/v1${endpoint}`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      "Notion-Version": notionVersion
    },
    signal: AbortSignal.timeout(30000)
  });

  const raw = await response.text();
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error(`Notion returned a non-JSON response (HTTP ${response.status}) for ${endpoint}.`);
  }

  if (!response.ok) {
    const detail = `HTTP ${response.status}, code=${data.code || "unknown_error"}, message=${data.message || "No message"}`;
    if (response.status === 401) {
      throw new Error(`Notion authentication failed: ${detail}. The NOTION_API_KEY secret is missing, invalid, or revoked.`);
    }
    if (response.status === 403) {
      throw new Error(`Notion access denied: ${detail}. Check the integration capabilities and page/data-source sharing.`);
    }
    if (response.status === 404) {
      throw new Error(`Notion resource not found or not shared with this integration: ${detail}. Endpoint: ${endpoint}. Verify the page ID and share the parent data source with the integration that owns NOTION_API_KEY.`);
    }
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

    if (response.has_more && !response.next_cursor) {
      throw new Error("Notion pagination reported more blocks but returned no next_cursor.");
    }
    cursor = response.has_more ? response.next_cursor : null;
  } while (cursor);

  return results;
}

function getCodeText(block) {
  return (block.code?.rich_text || [])
    .map((part) => part.plain_text ?? part.text?.content ?? "")
    .join("");
}

function validatePayload(post) {
  if (!post || typeof post !== "object") throw new Error("The Notion JSON payload is not an object.");
  if (typeof post.postId !== "string" || !post.postId.trim()) throw new Error("The Notion payload is missing postId.");
  if (typeof post.title !== "string" || !post.title.trim()) throw new Error("The Notion payload is missing title.");
  if (typeof post.caption !== "string" || !post.caption.trim()) throw new Error("The Notion payload is missing the final caption.");
  if (!Array.isArray(post.slides) || post.slides.length < 2 || post.slides.length > 10) {
    throw new Error("The Notion payload must contain between 2 and 10 slides.");
  }

  if (post.slides[0]?.type !== "cover") {
    throw new Error("The first slide must be the cover.");
  }

  const visualTypes = new Set(["flow", "metric", "grid", "network", "numbered"]);
  for (const [index, slide] of post.slides.entries()) {
    if (!slide || typeof slide.title !== "string" || !slide.title.trim()) {
      throw new Error(`Slide ${index + 1} is missing a title.`);
    }
    if (index > 0 && slide.type !== "content") {
      throw new Error(`Slide ${index + 1} must use type "content".`);
    }
    if (slide.visual && !visualTypes.has(slide.visual.type)) {
      throw new Error(`Slide ${index + 1} uses an unsupported visual type: ${slide.visual.type}`);
    }
    if (slide.visual?.type === "flow" &&
        slide.visual.direction &&
        !["horizontal", "vertical"].includes(slide.visual.direction)) {
      throw new Error(`Slide ${index + 1} has an unsupported flow direction.`);
    }
  }
}

// Verify the GitHub secret before requesting the content page. Never print the token.
const identity = await notionGet("/users/me");
const identityName = identity.name || identity.bot?.owner?.workspace?.name || "unnamed integration";
console.log(`Authenticated Notion identity: type=${identity.type || "unknown"}, id=${identity.id || "unknown"}, name=${identityName}.`);

const page = await notionGet(`/pages/${pageId}`);
const statusProperty = page.properties?.["وضعیت"];
const status = statusProperty?.select?.name ?? statusProperty?.status?.name ?? null;

if (status !== "آماده انتشار") {
  throw new Error(`Notion page status must be "آماده انتشار"; current status is ${status || "missing"}.`);
}

const blocks = await listAllChildren(pageId);
const jsonBlocks = blocks.filter((block) =>
  block.type === "code" && String(block.code?.language || "").toLowerCase() === "json"
);

const validPayloads = [];
for (const block of jsonBlocks) {
  const source = getCodeText(block).trim();
  if (!source) continue;

  try {
    const parsed = JSON.parse(source);
    if (parsed && typeof parsed.postId === "string" && Array.isArray(parsed.slides)) {
      validPayloads.push(parsed);
    }
  } catch {
    // Ignore unrelated JSON code blocks; a matching renderer payload is validated below.
  }
}

if (validPayloads.length !== 1) {
  throw new Error(`Expected exactly one valid renderer JSON block on the Notion page; found ${validPayloads.length}.`);
}

const post = validPayloads[0];
validatePayload(post);

await fs.mkdir(path.dirname(outputPath), { recursive: true });
await fs.writeFile(outputPath, JSON.stringify(post, null, 2) + "\n", "utf8");

console.log(`Loaded approved Notion payload: postId=${post.postId}, slides=${post.slides.length}, captionChars=${post.caption.length}.`);

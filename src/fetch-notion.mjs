import fs from "node:fs/promises";
import path from "node:path";
import { resolveNotionPayload } from "./notion-payload-contract.mjs";
import { createNotionClient } from "./notion-api-client.mjs";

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

const notionClient = createNotionClient({ token });

const identity = await notionClient.get("/users/me");
const identityName = identity.name || identity.bot?.owner?.workspace?.name || "unnamed integration";
console.log(`Authenticated Notion identity: type=${identity.type || "unknown"}, id=${identity.id || "unknown"}, name=${identityName}.`);

const page = await notionClient.get(`/pages/${pageId}`);
const blocks = await notionClient.listAllChildren(pageId);
const post = resolveNotionPayload({ page, blocks, expectedStatus });
await fs.mkdir(path.dirname(outputPath), { recursive: true });
await fs.writeFile(outputPath, JSON.stringify(post, null, 2) + "\n", "utf8");
console.log(`Loaded Notion payload: postId=${post.postId}, format=${post.format || "carousel"}, captionChars=${post.caption.length}, expectedStatus=${expectedStatus}.`);

const DEFAULT_NOTION_VERSION = "2026-12-01";

export function createNotionClient({
  token,
  fetchImpl = fetch,
  notionVersion = DEFAULT_NOTION_VERSION,
  timeoutMs = 30000,
  maxPages = 100
} = {}) {
  if (!token || typeof token !== "string") {
    throw new Error("NOTION_API_KEY is missing. Add a dedicated Notion PAT with the Notion API capability as a GitHub Actions secret.");
  }
  if (typeof fetchImpl !== "function") throw new TypeError("fetchImpl must be a function.");

  async function get(endpoint) {
    const response = await fetchImpl(`https://api.notion.com/v1${endpoint}`, {
      method: "GET",
      headers: { Authorization: `Bearer ${token}`, "Notion-Version": notionVersion },
      signal: AbortSignal.timeout(timeoutMs)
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
      if (response.status === 401) throw new Error(`Notion authentication failed: ${detail}. Check NOTION_API_KEY.`);
      if (response.status === 403) throw new Error(`Notion access denied: ${detail}. Check integration capabilities and page/data-source sharing.`);
      if (response.status === 404) throw new Error(`Notion resource not found or not shared: ${detail}. Endpoint: ${endpoint}`);
      throw new Error(`Notion API request failed for ${endpoint}: ${detail}`);
    }
    return data;
  }

  async function listAllChildren(blockId) {
    const results = [];
    const seenCursors = new Set();
    let cursor = null;
    let pageCount = 0;
    do {
      pageCount += 1;
      if (pageCount > maxPages) throw new Error(`Notion pagination exceeded the safety limit of ${maxPages} pages for block ${blockId}.`);
      const params = new URLSearchParams({ page_size: "100" });
      if (cursor) params.set("start_cursor", cursor);
      const response = await get(`/blocks/${blockId}/children?${params.toString()}`);
      if (!Array.isArray(response.results)) throw new Error("Notion children response did not contain a results array.");
      results.push(...response.results);
      if (!response.has_more) break;
      if (!response.next_cursor) throw new Error("Notion pagination reported more blocks but returned no next_cursor.");
      if (seenCursors.has(response.next_cursor)) throw new Error("Notion pagination returned a repeated next_cursor; stopping to avoid an infinite loop.");
      seenCursors.add(response.next_cursor);
      cursor = response.next_cursor;
    } while (cursor);
    return results;
  }

  return Object.freeze({ get, listAllChildren });
}

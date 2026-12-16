import test from "node:test";
import assert from "node:assert/strict";
import { createNotionClient } from "../src/notion-api-client.mjs";

const response = (body, status = 200) => new Response(
  typeof body === "string" ? body : JSON.stringify(body),
  { status, headers: { "content-type": "application/json" } }
);

test("requires a Notion token and a callable fetch implementation", () => {
  assert.throws(() => createNotionClient(), /NOTION_API_KEY is missing/);
  assert.throws(() => createNotionClient({ token: "secret", fetchImpl: null }), /fetchImpl must be a function/);
});

test("sends the configured authorization and Notion version headers", async () => {
  let observed;
  const client = createNotionClient({
    token: "test-token",
    notionVersion: "2026-12-01",
    fetchImpl: async (url, init) => {
      observed = { url, headers: init.headers, method: init.method };
      return response({ id: "page-1" });
    }
  });
  const result = await client.get("/pages/page-1");
  assert.equal(result.id, "page-1");
  assert.equal(observed.url, "https://api.notion.com/v1/pages/page-1");
  assert.equal(observed.method, "GET");
  assert.equal(observed.headers.Authorization, "Bearer test-token");
  assert.equal(observed.headers["Notion-Version"], "2026-12-01");
});

test("classifies authentication, permission, missing-resource and server errors clearly", async () => {
  const cases = [
    [401, /authentication failed.*NOTION_API_KEY/],
    [403, /access denied.*integration capabilities/],
    [404, /resource not found or not shared.*Endpoint/],
    [503, /API request failed.*HTTP 503/]
  ];
  for (const [status, expected] of cases) {
    const client = createNotionClient({
      token: "test-token",
      fetchImpl: async () => response({ code: "test_error", message: "controlled failure" }, status)
    });
    await assert.rejects(client.get("/pages/missing"), expected);
  }
});

test("rejects non-JSON provider responses with their HTTP status", async () => {
  const client = createNotionClient({
    token: "test-token",
    fetchImpl: async () => response("<html>proxy error</html>", 502)
  });
  await assert.rejects(client.get("/users/me"), /non-JSON response \(HTTP 502\)/);
});

test("propagates ambiguous network failures without retrying", async () => {
  let calls = 0;
  const networkError = new TypeError("fetch failed");
  const client = createNotionClient({
    token: "test-token",
    fetchImpl: async () => { calls += 1; throw networkError; }
  });
  await assert.rejects(client.get("/users/me"), error => error === networkError);
  assert.equal(calls, 1);
});

test("retrieves every page of Notion child blocks in order", async () => {
  const calls = [];
  const client = createNotionClient({
    token: "test-token",
    fetchImpl: async (url) => {
      calls.push(new URL(url));
      if (calls.length === 1) return response({ results: [{ id: "a" }], has_more: true, next_cursor: "cursor-1" });
      return response({ results: [{ id: "b" }], has_more: false, next_cursor: null });
    }
  });
  const blocks = await client.listAllChildren("page-id");
  assert.deepEqual(blocks.map(item => item.id), ["a", "b"]);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].searchParams.get("page_size"), "100");
  assert.equal(calls[1].searchParams.get("start_cursor"), "cursor-1");
});

test("fails closed when pagination claims more data without a cursor", async () => {
  const client = createNotionClient({
    token: "test-token",
    fetchImpl: async () => response({ results: [{ id: "a" }], has_more: true, next_cursor: null })
  });
  await assert.rejects(client.listAllChildren("page-id"), /no next_cursor/);
});

test("stops when Notion repeats a pagination cursor", async () => {
  let calls = 0;
  const client = createNotionClient({
    token: "test-token",
    fetchImpl: async () => {
      calls += 1;
      return response({ results: [{ id: String(calls) }], has_more: true, next_cursor: "same-cursor" });
    }
  });
  await assert.rejects(client.listAllChildren("page-id"), /repeated next_cursor/);
  assert.equal(calls, 2);
});

test("enforces the configured pagination safety limit", async () => {
  let calls = 0;
  const client = createNotionClient({
    token: "test-token",
    maxPages: 1,
    fetchImpl: async () => {
      calls += 1;
      return response({ results: [{ id: "a" }], has_more: true, next_cursor: "cursor-1" });
    }
  });
  await assert.rejects(client.listAllChildren("page-id"), /safety limit of 1 pages/);
  assert.equal(calls, 1);
});

test("rejects malformed child-block responses", async () => {
  const client = createNotionClient({
    token: "test-token",
    fetchImpl: async () => response({ has_more: false })
  });
  await assert.rejects(client.listAllChildren("page-id"), /results array/);
});

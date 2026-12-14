import test from "node:test";
import assert from "node:assert/strict";
import { collectNotes, findExactMediaRows, getField, getFieldKey, isPlanPlaceholder, normalizePermalink } from "../src/windsor-response.mjs";

const mediaId = "18121627835111534";
const permalink = "https://www.instagram.com/p/Dg8QOs4lvqh/";

test("matches Windsor API field IDs and exact permalink", () => {
  const row = { media_id: mediaId, media_permalink: permalink };
  assert.equal(getField(row, "media_id"), mediaId);
  assert.equal(getFieldKey(row, "media_id"), "media_id");
  assert.equal(findExactMediaRows([row], mediaId, permalink).length, 1);
});

test("matches human-readable headers and normalizes trailing slash", () => {
  const row = { "Media ID": mediaId, "Media permalink": permalink + "/" };
  assert.equal(getField(row, "media_id"), mediaId);
  assert.equal(getFieldKey(row, "media_id"), "Media ID");
  assert.equal(findExactMediaRows([row], mediaId, permalink).length, 1);
  assert.equal(normalizePermalink(permalink + "/?utm_source=test"), normalizePermalink(permalink));
});

test("rejects mismatched media IDs and permalinks", () => {
  assert.equal(findExactMediaRows([{ "Media ID": "different", "Media permalink": permalink }], mediaId, permalink).length, 0);
  assert.equal(findExactMediaRows([{ "Media ID": mediaId, "Media permalink": "https://www.instagram.com/p/wrong/" }], mediaId, permalink).length, 0);
});

test("detects Windsor plan/quota placeholder rows", () => {
  assert.equal(isPlanPlaceholder({ note: "Your plan quota limit has been reached" }), true);
  assert.equal(isPlanPlaceholder({ media_caption: "A normal post caption" }), false);
});

test("collects top-level and row notes", () => {
  assert.deepEqual(collectNotes({ note: "cached" }, [{ note: "placeholder" }]), ["cached", "placeholder"]);
});

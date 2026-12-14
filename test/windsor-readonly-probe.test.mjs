import test from "node:test";
import assert from "node:assert/strict";
import { collectNotes, findExactMediaRows, getField, getFieldKey, isPlanPlaceholder } from "../src/windsor-response.mjs";

test("matches Windsor API field IDs", () => {
  const row = { media_id: "18121627835111534", media_permalink: "https://www.instagram.com/p/Dg8QOs4lvqh/" };
  assert.equal(getField(row, "media_id"), "18121627835111534");
  assert.equal(getFieldKey(row, "media_id"), "media_id");
  assert.equal(findExactMediaRows([row], "18121627835111534").length, 1);
});

test("matches Windsor human-readable field headers", () => {
  const row = { "Media ID": "18121627835111534", "Media permalink": "https://www.instagram.com/p/Dg8QOs4lvqh/" };
  assert.equal(getField(row, "media_id"), "18121627835111534");
  assert.equal(getFieldKey(row, "media_id"), "Media ID");
  assert.equal(findExactMediaRows([row], "18121627835111534").length, 1);
});

test("does not match a different media ID", () => {
  assert.equal(findExactMediaRows([{ "Media ID": "different" }], "18121627835111534").length, 0);
});

test("detects Windsor plan/quota placeholder rows", () => {
  assert.equal(isPlanPlaceholder({ note: "Your plan quota limit has been reached" }), true);
  assert.equal(isPlanPlaceholder({ media_caption: "A normal post caption" }), false);
});

test("collects top-level and row notes", () => {
  assert.deepEqual(collectNotes({ note: "cached" }, [{ note: "placeholder" }]), ["cached", "placeholder"]);
});

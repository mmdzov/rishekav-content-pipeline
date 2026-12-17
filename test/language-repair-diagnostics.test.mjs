import test from "node:test";
import assert from "node:assert/strict";
import { summarizeLanguageRepairResponse } from "../src/language-repair-diagnostics.mjs";

test("summarizes the expected Persian repair response without exposing generated text", () => {
  const summary = summarizeLanguageRepairResponse('{"replacements":[{"id":"F1","text":"متن اصلاح‌شده"}]}');
  assert.equal(summary.json_parseable, true);
  assert.equal(summary.top_level_type, "object");
  assert.deepEqual(summary.top_level_keys, ["replacements"]);
  assert.equal(summary.replacements_type, "array");
  assert.equal(summary.replacement_count, 1);
  assert.deepEqual(summary.first_replacement_keys, ["id", "text"]);
  assert.equal("متن اصلاح‌شده" in summary, false);
});

test("identifies a valid but mismatched object shape without accepting it", () => {
  const summary = summarizeLanguageRepairResponse('{"result":{"id":"F1","text":"متن"}}');
  assert.equal(summary.json_parseable, true);
  assert.deepEqual(summary.top_level_keys, ["result"]);
  assert.equal(summary.replacements_type, "missing");
  assert.equal(summary.replacement_count, null);
});

test("reports malformed and non-string responses safely", () => {
  const malformed = summarizeLanguageRepairResponse('{"replacements":');
  assert.equal(malformed.json_parseable, false);
  assert.deepEqual(malformed.top_level_keys, []);
  const nonString = summarizeLanguageRepairResponse(null);
  assert.equal(nonString.content_type, "object");
  assert.equal(nonString.content_length, null);
});

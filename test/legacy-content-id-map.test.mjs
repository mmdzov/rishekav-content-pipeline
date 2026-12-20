import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolveCanonicalContentId, buildLegacyContentIdMap } from "../src/legacy-content-id-map.mjs";

const canonical = JSON.parse(await readFile(new URL("../data/content-records.json", import.meta.url), "utf8"));

test("resolves legacy numeric IDs to canonical stable IDs", () => {
  assert.equal(resolveCanonicalContentId(canonical.records, "39"), "RSK-C-39");
  assert.equal(resolveCanonicalContentId(canonical.records, "25"), "RSK-C-25");
  assert.equal(resolveCanonicalContentId(canonical.records, "RSK-C-33"), "RSK-C-33");
});

test("all 39 migrated content records have unique legacy Notion IDs", () => {
  const map = buildLegacyContentIdMap(canonical.records);
  assert.equal(canonical.records.length, 39);
  assert.equal(map.legacyToStable.size, 39);
  for (const record of canonical.records) {
    assert.equal(map.legacyToStable.get(record.legacyNotionContentId), record.id);
  }
});

test("rejects unknown, malformed, and ambiguous identifiers", () => {
  assert.throws(() => resolveCanonicalContentId(canonical.records, "999"), /No canonical/);
  assert.throws(() => resolveCanonicalContentId(canonical.records, "RSK-C-999"), /Unknown canonical/);
  assert.throws(() => resolveCanonicalContentId(canonical.records, "25x"), /Unsupported/);
  assert.throws(() => buildLegacyContentIdMap([
    { id: "RSK-C-1", legacyNotionContentId: "7" },
    { id: "RSK-C-2", legacyNotionContentId: "7" }
  ]), /multiple canonical/);
});

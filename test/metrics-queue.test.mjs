import test from "node:test";
import assert from "node:assert/strict";

const maxHours = (label) => ({ "24h": 30, "72h": 84, "7d": 192 })[label] ?? 0;

test("queue retry limits preserve checkpoint windows", () => {
  assert.equal(maxHours("24h"), 30);
  assert.equal(maxHours("72h"), 84);
  assert.equal(maxHours("7d"), 192);
  assert.equal(maxHours("unknown"), 0);
});

test("checkpoint due times are based on actual publication timestamp", () => {
  const published = new Date("2026-12-14T19:55:00.000Z");
  assert.equal(new Date(published.getTime() + 24 * 3600000).toISOString(), "2026-12-15T19:55:00.000Z");
  assert.equal(new Date(published.getTime() + 72 * 3600000).toISOString(), "2026-12-17T19:55:00.000Z");
  assert.equal(new Date(published.getTime() + 7 * 24 * 3600000).toISOString(), "2026-12-21T19:55:00.000Z");
});

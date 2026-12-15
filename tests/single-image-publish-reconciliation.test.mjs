import test from "node:test";
import assert from "node:assert/strict";
import { findExactPublishedPost } from "../src/windsor-publish-reconciliation.mjs";

const attempted = "2026-12-16T10:00:00.000Z";
const row = (media_type) => ({
  media_caption: "exact caption",
  media_id: "123456789",
  media_permalink: "https://www.instagram.com/p/ABC123/",
  media_type,
  timestamp: "2026-12-16T10:01:00.000Z"
});

test("reconciles an exact single-image publication as IMAGE", () => {
  assert.equal(findExactPublishedPost([row("IMAGE")], "exact caption", attempted, Date.parse("2026-12-16T10:03:00.000Z"), "IMAGE").length, 1);
});
test("does not mistake an image post for a carousel", () => {
  assert.equal(findExactPublishedPost([row("IMAGE")], "exact caption", attempted, Date.parse("2026-12-16T10:03:00.000Z")).length, 0);
});
test("retains carousel reconciliation behavior", () => {
  assert.equal(findExactPublishedPost([row("CAROUSEL_ALBUM")], "exact caption", attempted, Date.parse("2026-12-16T10:03:00.000Z")).length, 1);
});

// Format-specific recovery is intentionally strict to prevent duplicate retries.

import test from "node:test";
import assert from "node:assert/strict";
import { findExactPublishedPost } from "../src/windsor-publish-reconciliation.mjs";

const caption = "Exact approved carousel caption";
const attemptedAt = "2026-12-15T14:05:00.000Z";
const matching = {
  media_id: "18106150481183764",
  media_caption: caption,
  media_permalink: "https://www.instagram.com/p/Dg-NByajIm_/",
  media_type: "CAROUSEL_ALBUM",
  timestamp: "2026-12-15T14:06:20+0000"
};

test("reconciles one exact recent carousel after an ambiguous publish response", () => {
  const result = findExactPublishedPost([matching], caption, attemptedAt, Date.parse("2026-12-15T14:07:00Z"));
  assert.equal(result.length, 1);
  assert.equal(result[0].media_id, matching.media_id);
});

test("rejects a different caption, media type, missing permalink, or old post", () => {
  const rows = [
    { ...matching, media_caption: "Different caption" },
    { ...matching, media_type: "IMAGE" },
    { ...matching, media_permalink: "" },
    { ...matching, timestamp: "2026-12-15T13:00:00Z" }
  ];
  assert.equal(findExactPublishedPost(rows, caption, attemptedAt, Date.parse("2026-12-15T14:07:00Z")).length, 0);
});

test("returns all exact matches so caller can reject duplicate ambiguous posts", () => {
  assert.equal(findExactPublishedPost([matching, { ...matching, media_id: "18106150481183765" }], caption, attemptedAt, Date.parse("2026-12-15T14:07:00Z")).length, 2);
});

test("rejects an invalid attempt timestamp", () => {
  assert.throws(() => findExactPublishedPost([matching], caption, "not-a-date"), /valid publish-attempt timestamp/);
});

import { reconcileWithPolling } from "../src/windsor-publish-reconciliation.mjs";

test("polls read-only reconciliation until a delayed Instagram record appears", async () => {
  let reads = 0;
  const result = await reconcileWithPolling(async () => {
    reads += 1;
    return reads < 3 ? null : { mediaId: "123456789", permalink: "https://www.instagram.com/p/AbCdEf/" };
  }, [0, 0, 0, 0]);
  assert.equal(reads, 3);
  assert.equal(result.mediaId, "123456789");
});

test("does not retry an ambiguous reconciliation result", async () => {
  let reads = 0;
  await assert.rejects(
    reconcileWithPolling(async () => {
      reads += 1;
      throw new Error("Ambiguous publish recovery: multiple exact matches.");
    }, [0, 0, 0]),
    /Ambiguous publish recovery/
  );
  assert.equal(reads, 1);
});

test("returns null when no matching Instagram record appears within the bounded window", async () => {
  let reads = 0;
  const result = await reconcileWithPolling(async () => {
    reads += 1;
    return null;
  }, [0, 0, 0]);
  assert.equal(reads, 3);
  assert.equal(result, null);
});

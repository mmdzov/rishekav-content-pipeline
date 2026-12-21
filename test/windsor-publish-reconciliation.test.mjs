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


import { buildGitHubPublicationReconciliationReport } from "../src/windsor-publish-reconciliation.mjs";

const githubAttempt = {
  id: "RSK-C-40",
  format: "اسلایدی",
  publicationStatus: "نیازمند بررسی",
  publishRunId: "run-40",
  publishAttemptedAt: attemptedAt,
  mediaId: null,
  permalink: null,
  publishedAt: null,
  rendererPayload: { caption }
};

test("builds a read-only exact-match report for a GitHub-native ambiguous attempt", () => {
  const report = buildGitHubPublicationReconciliationReport({
    record: githubAttempt,
    rows: [matching],
    checkedAt: "2026-12-15T14:07:00.000Z"
  });
  assert.equal(report.outcome, "exact_match_found");
  assert.equal(report.matchCount, 1);
  assert.equal(report.matches[0].mediaId, matching.media_id);
  assert.equal(report.writesPerformed, false);
  assert.equal(report.publishActionsPerformed, false);
  assert.match(report.nextAction, /separately confirm/);
});

test("never treats no exact match as proof that Instagram did not publish", () => {
  const report = buildGitHubPublicationReconciliationReport({
    record: githubAttempt,
    rows: [],
    checkedAt: "2026-12-15T14:07:00.000Z"
  });
  assert.equal(report.outcome, "no_exact_match_found");
  assert.match(report.nextAction, /not proof of non-publication/);
  assert.equal(report.writesPerformed, false);
});

test("requires manual investigation when multiple exact Instagram matches exist", () => {
  const report = buildGitHubPublicationReconciliationReport({
    record: githubAttempt,
    rows: [matching, { ...matching, media_id: "18106150481183765" }],
    checkedAt: "2026-12-15T14:07:00.000Z"
  });
  assert.equal(report.outcome, "multiple_exact_matches");
  assert.equal(report.matchCount, 2);
  assert.match(report.nextAction, /Manual investigation/);
});

test("rejects reconciliation for records without a valid owned attempt", () => {
  assert.throws(() => buildGitHubPublicationReconciliationReport({
    record: { ...githubAttempt, publicationStatus: "آماده" }, rows: []
  }), /active or ambiguous/);
  assert.throws(() => buildGitHubPublicationReconciliationReport({
    record: { ...githubAttempt, publishRunId: "" }, rows: []
  }), /owning run ID/);
  assert.throws(() => buildGitHubPublicationReconciliationReport({
    record: { ...githubAttempt, publishAttemptedAt: "bad" }, rows: []
  }), /timestamp/);
});

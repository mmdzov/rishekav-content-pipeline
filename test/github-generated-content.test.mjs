import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolveGitHubPayload } from "../src/github-payload-contract.mjs";
import { buildGitHubGeneratedContentRecord, nextGitHubContentId } from "../src/github-generated-content.mjs";

const snapshot = JSON.parse(await readFile(new URL("../data/content-records.json", import.meta.url), "utf8"));
const sourceRecord = snapshot.records.find(record => record.id === "RSK-C-39");
const rendererPayload = resolveGitHubPayload({ record: { ...sourceRecord, editorialStatus: "آماده انتشار" }, expectedStatus: "آماده انتشار" });

test("allocates the next stable ID without assuming records are array-sorted", () => {
  assert.equal(nextGitHubContentId(snapshot.records), "RSK-C-40");
  assert.equal(nextGitHubContentId([{ id: "RSK-C-8" }, { id: "RSK-C-41" }, { id: "invalid" }]), "RSK-C-42");
});

test("builds a complete GitHub-native record while preserving review and renderer evidence", () => {
  const post = {
    title: rendererPayload.title,
    category: "روان‌شناسی و رفتار",
    goal: "آموزش",
    research: {
      research_summary: "خلاصه پژوهش",
      claims: [{ id: "C1", claim: "ادعای نمونه" }],
      sources: [{ title: "منبع نمونه", url: "https://example.org/source", claims_supported: ["C1"] }],
      counterpoints: ["توضیح رقیب"],
      limitations: ["محدودیت"]
    }
  };
  const reviewAudit = {
    postId: rendererPayload.postId,
    decision: "approve",
    passed: true,
    summary: "بازبینی مستقل",
    claimAssessments: [{ claim_id: "C1", verdict: "supported", source_titles: ["منبع نمونه"], slide_numbers: [2], rationale: "دلیل" }],
    issues: []
  };
  const record = buildGitHubGeneratedContentRecord({
    id: "RSK-C-40",
    post,
    payload: rendererPayload,
    disposition: { editorialStatus: "در حال تولید", publicationStatus: "آماده", ready: true, shadow: false },
    reviewAudit,
    evidence: [{ title: "منبع نمونه", url: "https://example.org/source", excerpt: "شاهد" }],
    generationModel: "approved-generator:free",
    reviewerModel: "approved-reviewer:free",
    createdAt: "2026-12-21T12:00:00.000Z"
  });
  assert.equal(record.id, "RSK-C-40");
  assert.equal(record.source.system, "github");
  assert.equal(record.editorialStatus, "در حال تولید");
  assert.equal(record.publicationStatus, "آماده");
  assert.equal(record.rendererPayload.postId, rendererPayload.postId);
  assert.deepEqual(record.reviewAudit, reviewAudit);
  assert.equal(record.verifiedEvidence.length, 1);
  assert.match(record.bodyMarkdown, /خلاصه پژوهش/);
  assert.match(record.bodyMarkdown, /Renderer payload/);
  assert.deepEqual(resolveGitHubPayload({ record, expectedStatus: "در حال تولید" }), rendererPayload);
});

test("shadow generation creates a non-publishable GitHub-native record", () => {
  const post = {
    title: rendererPayload.title,
    category: "روان‌شناسی و رفتار",
    goal: "آموزش",
    research: { research_summary: "", claims: [], sources: [], counterpoints: [], limitations: [] }
  };
  const record = buildGitHubGeneratedContentRecord({
    id: "RSK-C-40",
    post,
    payload: rendererPayload,
    disposition: { editorialStatus: "نیازمند بازنگری", publicationStatus: "نیازمند بررسی", ready: false, shadow: true },
    reviewAudit: { decision: "reject", passed: false, summary: "shadow", issues: [], claimAssessments: [] },
    shadow: true
  });
  assert.equal(record.editorialStatus, "نیازمند بازنگری");
  assert.equal(record.publicationStatus, "نیازمند بررسی");
  assert.match(record.title, /^\[SHADOW\]/);
  assert.match(record.notes, /^SHADOW_NO_PUBLISH/);
});

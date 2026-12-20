import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolveGitHubPayload } from "../src/github-payload-contract.mjs";
import { validateGitHubRenderTransition } from "../src/github-render-transition.mjs";

const snapshot = JSON.parse(await readFile(new URL("../data/content-records.json", import.meta.url), "utf8"));
const source = snapshot.records.find(record => record.id === "RSK-C-39");
const payload = resolveGitHubPayload({ record: { ...source, editorialStatus: "آماده انتشار" }, expectedStatus: "آماده انتشار" });
const record = {
  ...source,
  id: "RSK-C-40",
  editorialStatus: "در حال تولید",
  publicationStatus: "آماده",
  rendererPayload: payload,
  format: "اسلایدی"
};
const render = { postId: payload.postId, slideCount: payload.slides.length, width: 1080, height: 1350 };
const qa = { passed: true, slideCount: payload.slides.length };

test("marks GitHub content ready only after matching renderer and passing QA reports", () => {
  const patch = validateGitHubRenderTransition({ record, payload, qa, render, renderedAt: "2026-12-21T12:00:00.000Z" });
  assert.equal(patch.editorialStatus, "آماده انتشار");
  assert.equal(patch.renderedAt, "2026-12-21T12:00:00.000Z");
  assert.deepEqual(patch.renderReport, render);
  assert.deepEqual(patch.qaReport, qa);
});

test("rejects wrong lifecycle state or publication status", () => {
  assert.throws(() => validateGitHubRenderTransition({ record: { ...record, editorialStatus: "آماده انتشار" }, payload, qa, render }), /requires editorialStatus/);
  assert.throws(() => validateGitHubRenderTransition({ record: { ...record, publicationStatus: "نیازمند بررسی" }, payload, qa, render }), /requires publicationStatus/);
});

test("rejects a payload mismatch, failed QA, and render geometry mismatch", () => {
  assert.throws(() => validateGitHubRenderTransition({ record, payload: { ...payload, title: "different" }, qa, render }), /does not exactly match/);
  assert.throws(() => validateGitHubRenderTransition({ record, payload, qa: { ...qa, passed: false }, render }), /QA report is missing, failed/);
  assert.throws(() => validateGitHubRenderTransition({ record, payload, qa, render: { ...render, width: 1000 } }), /expected canvas/);
});

test("does not mutate the editorial state if the format is unknown", () => {
  assert.throws(() => validateGitHubRenderTransition({ record: { ...record, format: "unknown" }, payload, qa, render }), /Unsupported GitHub record format/);
  assert.equal(record.editorialStatus, "در حال تولید");
});

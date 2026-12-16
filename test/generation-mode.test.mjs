import test from "node:test";
import assert from "node:assert/strict";
import { resolveGenerationDisposition } from "../src/generation-mode.mjs";

test("shadow mode is never eligible for the publication queue, even after a PASS", () => {
  assert.deepEqual(resolveGenerationDisposition({ passed: true, shadow: true }), {
    editorialStatus: "نیازمند بازنگری",
    publicationStatus: "نیازمند بررسی",
    ready: false,
    shadow: true
  });
});

test("a rejected shadow candidate remains non-publishable", () => {
  const state = resolveGenerationDisposition({ passed: false, shadow: true });
  assert.equal(state.ready, false);
  assert.equal(state.publicationStatus, "نیازمند بررسی");
});

test("normal production readiness remains unchanged for a passing review", () => {
  assert.deepEqual(resolveGenerationDisposition({ passed: true }), {
    editorialStatus: "در حال تولید",
    publicationStatus: "آماده",
    ready: true,
    shadow: false
  });
});

test("normal production rejection remains non-publishable", () => {
  const state = resolveGenerationDisposition({ passed: false });
  assert.equal(state.ready, false);
  assert.equal(state.publicationStatus, "نیازمند بررسی");
});

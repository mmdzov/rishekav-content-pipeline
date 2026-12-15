import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const fixtureUrl = new URL("../fixtures/editorial-review/RSK-REAL-001.json", import.meta.url);
const fixture = JSON.parse(await readFile(fixtureUrl, "utf8"));

test("editorial benchmark fixture has a unique identity and remains provisional", () => {
  assert.equal(fixture.benchmark_id, "RSK-REAL-001");
  assert.equal(
    fixture.adjudication_status,
    "provisional_pending_second_independent_adjudicator"
  );
  assert.equal(fixture.expected_decision, "REJECT");
  assert.match(fixture.scope_note, /provisional/i);
});

test("editorial benchmark scoring is internally consistent", () => {
  const dimensions = [
    "evidence_fit",
    "claim_calibration",
    "causal_reasoning",
    "counter_explanations",
    "logical_coherence",
    "persian_editorial_quality",
    "originality_and_depth",
    "audience_value"
  ];
  const scores = dimensions.map((key) => fixture.provisional_scoring[key]);

  assert.ok(scores.every((score) => Number.isInteger(score) && score >= 0 && score <= 2));
  assert.equal(fixture.provisional_scoring.maximum, 16);
  assert.equal(scores.reduce((sum, score) => sum + score, 0), fixture.provisional_scoring.total);
  assert.equal(fixture.provisional_scoring.total, 11);
});

test("claim and finding identifiers are unique and evidence references resolve", () => {
  const claimIds = fixture.claim_adjudication.map((claim) => claim.claim_id);
  const evidenceIds = fixture.evidence_packet.map((source) => source.id);
  const findingIds = fixture.provisional_findings.map((finding) => finding.id);

  assert.equal(new Set(claimIds).size, claimIds.length);
  assert.equal(new Set(evidenceIds).size, evidenceIds.length);
  assert.equal(new Set(findingIds).size, findingIds.length);

  for (const claim of fixture.claim_adjudication) {
    assert.ok(claim.mapped_evidence.length > 0);
    for (const evidenceId of claim.mapped_evidence) {
      assert.ok(evidenceIds.includes(evidenceId), `Unknown evidence ID: ${evidenceId}`);
    }
  }
});

test("provisional findings carry a location, severity, and required revision", () => {
  assert.ok(fixture.provisional_findings.length > 0);
  for (const finding of fixture.provisional_findings) {
    assert.ok(finding.location);
    assert.ok(["critical", "major", "minor"].includes(finding.severity));
    assert.ok(finding.required_revision);
  }
});

test("benchmark protocol preserves repeated runs and production separation", () => {
  assert.equal(fixture.protocol_notes.run_repetitions, 3);
  assert.equal(fixture.protocol_notes.require_exact_model_identity, true);
  assert.equal(fixture.protocol_notes.never_allow_screening_only_model_to_approve, true);
  assert.equal(fixture.protocol_notes.do_not_promote_automatically, true);
});

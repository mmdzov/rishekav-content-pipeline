## Operational separation (2026-12-16)

The human-labelled benchmark in this document is an **optional research measurement**, not a prerequisite for routine content generation, review, or publication. No employee or external reviewer is required for each post. The production path uses deterministic evidence/contract checks plus the primary claim-level reviewer and fails closed on missing evidence, malformed output, or material uncertainty.

Gemma is not independently validated for semantic accuracy on a representative human-labelled corpus. Do not claim otherwise. Historical PASS/REJECT outputs and model-generated labels are not gold.

A manual shadow-only workflow is available at `.github/workflows/shadow-review-pilot.yml`. It runs the real generation, evidence retrieval, primary review, rendering, and visual QA path, but writes the Notion candidate with editorial status `نیازمند بازنگری` and publication status `نیازمند بررسی`. It never runs `mark-ready` and contains no publishing step. Thus even a model PASS cannot enter the publication queue. Use the resulting artifact for operational QA; this is not a statistical benchmark.

The separate `benchmark:reviewer:live` command remains restricted to a genuinely human-labelled optional research dataset. Its two-adjudicator, sample-size, and unsupported-claim requirements apply only to that benchmark. They do not gate the normal content pipeline.

---

## Initial calibration seed recovered from Notion

The regression fixture itself omits research metadata, but the archived Notion page for the published post **RSK-C-33 — «چرا از شکست یاد نمی‌گیریم؟»** preserves its claims, source mappings, evidence excerpts, counterpoints, and reviewer note:
https://app.notion.com/p/4375db9b2d4681acbfb1e59416f1a98b

The archived packet contains:
- C1: psychological safety is associated with team learning behaviors; mapped to Edmondson, *Psychological Safety and Learning Behavior in Work Teams* (DOI: 10.2307/2666999; abstract excerpt only).
- C3: error-management training can improve learning/performance in some contexts; mapped to Keith & Frese, *Effectiveness of error management training: A meta-analysis* (DOI: 10.1037/0021-9010.93.1.59; abstract excerpt only).
- C5: organizations may fail to learn from success; mapped to Gino & Pisano, *Why Leaders Don't Learn from Success* (HBR page excerpt).

This is a valuable **real-world calibration seed**, not a gold-labeled benchmark answer. The archived page records a PASS, but the production history indicates the generation/review model identity was not independent in that run. Therefore, do not treat its old PASS as evidence that the reviewer was correct. An independent adjudication must inspect the full preserved evidence excerpts, exact slide wording, and source scope before assigning expected labels.

The JSON fixture can still be used for language, coherence, depth, and audience-value calibration. Use the Notion archive as the evidence packet when constructing a full evidence-fit case; do not score evidence fit from the fixture alone.


## First real-world case: RSK-REAL-001

A structured, provisional case is stored at `fixtures/editorial-review/RSK-REAL-001.json`. It includes the published Persian carousel, its three mapped claims, compact source excerpts and provenance, claim-level expectations, location-specific findings, provisional dimension scores, and the repeated-run protocol.

### Provisional adjudication

- Post-level decision: **REJECT** (provisional; second independent adjudicator required before gold-set admission).
- Provisional score: **11/16**.
- The three mapped core claims are mostly defensible when correctly scoped: Edmondson (1999) supports an association in 51 manufacturing-company teams; Keith & Frese (2008) report a positive mean effect for error-management training with moderators; Gino & Pisano (2011) present an HBR argument about learning from success.
- The major problems are the causal chain in slide 4 and broad, uncited claims across the caption and early slides. The packet does not support presenting the entire chain as a demonstrated result.
- The case deliberately distinguishes claim-level PASS from post-level REJECT: several core claims can be accurate while the complete post still fails the editorial gate.
- The old production PASS is retained only as historical metadata, never as the gold label.

### Gold-set admission rule

Do not use this case in aggregate candidate scores until a second adjudicator independently confirms the decision, severity, and dimension scores. If adjudicators disagree, preserve both rationales and resolve the disagreement explicitly; do not silently average or overwrite labels.

## Claim-level benchmark scorer (2026-12-16)

The production reviewer contract is now versioned and requires one evidence-mapped assessment for every research claim. See `src/reviewer-contract.mjs` and the offline scorer `src/reviewer-benchmark.mjs`.

The scorer measures claim accuracy, unsupported-claim recall, unsupported false acceptance, false PASS, decision accuracy, and assessment coverage against a human-labelled dataset. It makes no model/API calls. Run it with:

```bash
npm run benchmark:reviewer -- --input path/to/human-labelled-benchmark.json
```

This complements rather than replaces the eight-dimension editorial rubric above. The pilot threshold and the existing real-content candidate inventory are documented in [the Persian benchmark protocol](reviewer-benchmark-protocol.fa.md).

**Current status:** no Gemma semantic benchmark has been run. Eight real Notion posts currently provide a candidate pool of approximately 30 claims: four auto-generated posts (RSK-C-32 through RSK-C-35) and four archived research-backed posts. The archived set still needs excerpt normalization and claim-to-source mapping. RSK-REAL-001 remains provisional pending independent adjudication. Historical reviewer decisions are not gold labels and are not Gemma outputs. Do not populate expected labels from historical model decisions.

No **live benchmark inference** is permitted until the optional human-labelled corpus is frozen and a one-shot request/token budget is recorded in advance. This restriction applies only to the research benchmark runner, not to the normal production generation/review path.

## One-shot live Gemma runner

A separate runner is prepared for the eventual human-labelled benchmark:

```bash
npm run benchmark:reviewer:live -- --input path/to/gold-benchmark.json --out path/to/gemma-results.json --max-tokens 6000
```

It refuses to send inference unless every case is marked gold with at least two independent adjudicators, the dataset contains at least 8 posts / 30 claims / 5 unsupported claims, all claims have mapped evidence excerpts, and the exact primary reviewer model is advertised as zero-priced and JSON-capable. It checks the model catalog, then sends exactly one chat-completions request for the entire batch. There are no retries, repairs, fallbacks, or stability repeats. Gold labels and adjudication metadata are excluded from the model prompt. The hard output-token cap is 6,000. Quota, timeout, malformed output, truncation, or identity mismatch fails closed without a second inference request.

The runner is only prepared, not executed. Do not run it until the gold set is independently adjudicated and frozen. Afterward, use the offline scorer above to calculate metrics.

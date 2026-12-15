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

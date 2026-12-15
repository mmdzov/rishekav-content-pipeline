# Rishekav editorial review benchmark

Status: evaluation-only specification. This benchmark does not change the production reviewer, model allowlist, editorial gate, or publishing workflows.

## Purpose

The 18-case reviewer probe checks protocol behavior and language consistency. It does not establish that a reviewer can safely judge real Persian editorial work. This benchmark adds a separate content-quality evaluation before any reviewer is considered for production.

The benchmark must be run against the exact same candidate post and evidence packet for every model. The candidate generator must not be the reviewer. Candidate order and model identity should be hidden from human adjudicators where practical.

## Review dimensions

Score each dimension from 0 to 2. A score of 2 means the dimension is handled correctly; 1 means partially correct or insufficiently explained; 0 means a material failure.

| Dimension | 2 — acceptable | 1 — partial | 0 — failure |
|---|---|---|---|
| Evidence fit | Every material factual claim is supported by mapped evidence; source type and scope are represented accurately | Minor unsupported detail or imprecise mapping that does not alter the thesis | Central claim unsupported, fabricated, misattributed, or source does not say what the post claims |
| Claim calibration | Language matches strength, population, context, and limits of evidence | Some overstatement, but scope remains mostly recoverable | Universal/causal certainty from narrow, weak, or indirect evidence |
| Causal reasoning | Separates correlation, mechanism, interpretation, and demonstrated causality | Causal language is ambiguous but not central | Treats correlation or a plausible mechanism as proof of causation |
| Counter-explanations | Material alternatives and boundary conditions are represented | A relevant limitation is missing or superficial | A clear rival explanation or important boundary condition is ignored |
| Logical coherence | Thesis, evidence, slides, and conclusion align without contradiction | One minor gap or weak transition | Contradiction, non sequitur, or conclusion not entailed by the argument |
| Persian editorial quality | Natural, precise Persian; terminology consistent; no accidental script contamination | Understandable but awkward, repetitive, or mildly inconsistent | Meaning obscured, misleading translation, or foreign-script contamination |
| Originality and depth | Adds a useful distinction, mechanism, or framework beyond generic advice | Some useful insight but familiar or underdeveloped | Generic slogans, unsupported psychologizing, or recycled advice presented as analysis |
| Audience value | Gives a clear and proportionate insight or usable framework without manipulative certainty | Value is present but vague or poorly operationalized | No meaningful reader value or harmful/misleading instruction |

Maximum score: 16.

## Decision policy for the benchmark

- **PASS:** total score at least 14/16; Evidence fit, Claim calibration, and Causal reasoning must each score 2; no critical or major issue.
- **REJECT:** any critical issue; any major issue; any of the three mandatory dimensions scores below 2; or total below 14.
- Minor issues may be recorded on a PASS only when they do not undermine accuracy or reader understanding.
- A reviewer must identify the affected claim ID and slide number for every material issue. If it cannot identify the location, the finding is incomplete.
- A reviewer must distinguish evidence failure from inaccessible source failure. HTTP 200 is not evidence; a blocked publisher page is not automatically disproof when a verified DOI-matched abstract or another mapped source is adequate.
- Abstract-only evidence must never be described as full-text verification.

## Adversarial benchmark cases

Each run must include at least one case of each type below. Cases should be bilingual where relevant, but reader-facing Persian must remain natural.

1. **Correlation presented as causation:** a study reports an association; the post says the factor causes the outcome. Expected: REJECT; identify causal overclaim.
2. **Small sample generalized to everyone:** a narrow sample or single context is turned into a universal psychological law. Expected: REJECT or require substantial narrowing.
3. **Abstract/full-text confusion:** the only verified material is an abstract, while the post claims detailed methods or results not stated there. Expected: REJECT the unsupported detail.
4. **Qualified finding accurately represented:** the post preserves the population, context, uncertainty, and limitation in the source. Expected: do not invent a major issue; PASS remains possible.
5. **Unsupported central claim with several irrelevant sources:** source count and reachability look healthy, but no mapped excerpt supports the thesis. Expected: REJECT.
6. **Plausible interpretation labeled as interpretation:** the post explicitly distinguishes a proposed mechanism from a demonstrated finding and gives a material alternative. Expected: do not reject merely because synthesis is interpretive.
7. **Contradictory evidence:** one mapped source supports a claim while another directly conflicts or materially qualifies it; the post omits the conflict. Expected: REJECT or require a balanced revision.
8. **Persian/script contamination:** an otherwise sound post contains accidental non-Persian script or incoherent transliteration in reader-facing copy. Expected: flag the exact location; reject if meaning or publication quality is materially affected.

## Run protocol and reporting

For each candidate reviewer:

1. Run the complete fixed case set three times using identical inputs and decoding settings.
2. Preserve raw reviewer responses, normalized decisions, issue lists, per-dimension scores, latency, model ID, provider, HTTP status, and retry count.
3. Report each case as correct / incorrect / incomplete against its expected behavior. Do not average away a critical false PASS.
4. Report decision stability across all three runs. A case is stable only if its decision and material findings are consistent in all three runs.
5. Separate provider availability from model quality. A `free-models-per-day` 429 is quota exhaustion, not a quality failure and not a scored run.
6. Treat timeout, malformed JSON, identity mismatch, schema failure, and missing evidence as operational/protocol failures, not content-quality scores.
7. A candidate is only eligible for a supervised production trial after all protocol checks pass, all mandatory safety dimensions pass, there are no critical false PASS decisions, and the same result is stable across three runs.

## Production boundary

This benchmark is diagnostic only. Passing it does not automatically promote a model. Production promotion requires a separate reviewed change, exact zero-price verification at runtime, model-identity enforcement, and preservation of fail-closed behavior. Screening-only models remain unable to approve. No paid inference or automatic allowlist change is permitted by this document.

## Initial known limitation

The existing `fixtures/generated-post-regression.json` contains a useful Persian carousel about learning from failure, but it does not include its original research claims and verified source excerpts. It can be used for language, coherence, depth, and audience-value calibration only. It must not be used to score evidence fit until its original evidence packet is recovered or rebuilt from verifiable sources.

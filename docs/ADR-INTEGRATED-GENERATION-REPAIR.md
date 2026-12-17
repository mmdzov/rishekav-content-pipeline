# ADR: Integrated content generation with context-aware bounded repair

**Status:** Proposed for implementation; no production behavior changed.
**Date:** 2026-12-17
**Evidence:** Shadow Pilot #16–#18; main commit `70153d39c22a2d691e21ff479eb89d5a82da48ae`.

## Decision

Retain one integrated post-level narrative as the semantic source of truth. Do not split slide writing into independent batches in this iteration. Introduce explicit contracts around the integrated draft, deterministic assembly, and context-aware bounded repair.

The key distinction is between **semantic coherence** and **serialization**:
- The model may reason over the whole post and its slide sequence.
- Application code owns the final JSON object, schema normalization, stable IDs, and serialization.
- A repair may change only a bounded target, but must receive the full relevant context needed to preserve the argument.

## Why this decision

The live failures show three different symptoms in the same fragile boundary:
- #16: generated content existed, but targeted Persian repairs failed at the provider/response-contract boundary.
- #17: a local research field was malformed, but the fallback attempted a full-object repair and was truncated.
- #18: the initial model output was malformed JSON; repairing the entire payload with the same model timed out.

A pure full-post retry wastes good content and repeats the expensive failure mode. A blind local patch risks breaking transitions, argument progression, or source-to-claim relationships. Independent slide batches reduce payload size but can fracture narrative continuity.

## Options considered

| Option | Benefit | Main risk | Decision |
|---|---|---|---|
| A. Stronger integrated generation with structured output | Preserves narrative; reduces syntax defects | Model/provider support varies; whole-call failure remains | Adopt as a capability preference, not a hard dependency |
| B. Model emits a simpler intermediate representation; code serializes JSON | Code owns syntax and schema | Extraction protocol can become its own brittle format | Adopt selectively, only if the representation is simpler and testable |
| C. Second model repairs the entire post | Full context available | Repeats large-output risk; may rewrite good content | Reject as default |
| D. Context-aware bounded patch | Preserves unaffected content while retaining global context | Patch contract and full revalidation required | Adopt for localized semantic/field defects |
| E. Multi-stage outline plus independent slide batches | Explicit argument plan | More calls, complexity, drift between stages | Defer; not the first intervention |
| F. Error-classified recovery policy | Routes each defect to a suitable recovery or rejection path | Misclassification could authorize unsafe repair | Adopt as control layer; classification never implies retry permission |

## Target contract

1. **Integrated draft:** retain one complete post-level semantic draft for now. It must include a stable thesis, ordered slide roles, claims, source mappings, counterpoints, limitations, and caption.
2. **Parse/serialization boundary:** prefer provider-enforced structured output when the exact model endpoint has passed a live capability probe. Otherwise use a deliberately simple, versioned intermediate representation with unambiguous record boundaries. Do not assume prompt-only JSON compliance.
3. **Deterministic assembly:** application code builds the final `title/category/goal/caption/slides/research` object and serializes it. Model output must never be trusted as the final transport envelope.
4. **Context-aware patch:** for a localized defect, send the complete thesis/argument map, target field or slide, adjacent slides, relevant claims and mapped evidence, plus the exact validator error. The model returns only a typed patch with target IDs and replacement values.
5. **Coherence protection:** after a patch, run deterministic transition/role/claim-link checks and a second whole-post coherence review. A patch is not accepted merely because its field validates.
6. **Full revalidation:** rerun schema, Persian, evidence mapping, source verification, and reviewer gates after every accepted patch.
7. **Fail closed:** unparseable intermediate output, ambiguous target identity, invalid patch, failed coherence check, exhausted budget, or provider ambiguity stops candidate creation. Never silently fall back to a full rewrite.

## Recovery matrix

| Failure class | Recovery | Never do |
|---|---|---|
| Transport/timeout/5xx/ambiguous network | Stop; record diagnostic; a retry requires an independently approved policy and idempotent semantics | Blindly replay generation |
| Syntax/serialization | Reconstruct from the intermediate representation; if boundaries cannot be recovered, reject and regenerate only under a separately tested bounded policy | Send an arbitrarily large malformed blob to the same model as the default |
| Local schema defect | Deterministic normalization if semantics are unaffected; otherwise bounded context-aware patch | Replace the whole post for one malformed field |
| Persian contamination | Existing field-level repair, with thesis/slide role and neighboring text added to context; preserve exact field identity | Repair isolated text without its surrounding argument |
| Cross-slide coherence | Patch with full argument map and adjacent slides, then whole-post coherence review | Treat slides as independent units |
| Unsupported evidence | Remove/narrow affected claim and dependent slide wording using verified evidence only; otherwise reject | Invent or substitute sources |
| Foundational thesis/argument failure | Reject draft; a new integrated draft is allowed only as a separately budgeted new attempt | Patch many local symptoms into a broken argument |

## Test-first implementation plan

Create deterministic fixtures from the real failure classes and test them without network calls:
- #18 malformed/truncated transport output and recoverability limits.
- #17 valid payload with malformed `research.counterpoints`.
- #16 one contaminated Persian field plus provider/response-shape failure.
- One local patch that would break a transition unless adjacent context is supplied.
- One unsupported claim whose dependent slide sentence must be narrowed or removed.
- Two simultaneous defects to verify budget accounting and fail-closed behavior.

For every fixture measure:
- syntax/schema recovery success;
- preservation of every unaffected field (exact equality where no change is authorized);
- target-only mutation and stable IDs;
- narrative coherence before and after repair;
- claim/source mapping integrity;
- Persian language gate;
- inference request/token budget and elapsed time;
- correct rejection when recovery is ambiguous or unsafe.

## Acceptance criteria

- No live model call is needed for unit/integration fixture tests.
- No repair can mutate fields outside its declared target set.
- Every patch is applied by code and followed by full validation.
- Coherence checks include the whole sequence, not only the repaired field.
- No test can turn a timeout, malformed output, or classifier label into an implicit retry.
- Cost ceilings are explicit and enforced before each request.
- Shadow candidate persistence remains downstream of all gates; Gate C and publishing remain closed.

## Implementation boundary

This ADR does not authorize a wholesale rewrite, independent slide-batch generation, relaxed editorial/evidence gates, live Shadow reruns, or publishing. The first implementation PR should add fixtures, pure patch-contract helpers, deterministic assembly tests, and failure-matrix coverage. Only after those pass should the production generator be refactored in small steps.

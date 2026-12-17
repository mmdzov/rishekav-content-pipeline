# ADR: Integrated content generation with context-aware bounded repair

**Status:** Bounded local-text repair wired in `generate-post.mjs`; live Shadow validation still pending.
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


## Repairability classification — required before production integration

The current reviewer output identifies affected claims/slides and severity, but it does not declare whether an issue is safe to repair locally. Severity alone is not a repair policy. A major issue may be locally repairable, while a minor issue may expose a global thesis problem.

Before the generator may invoke bounded semantic repair, the reviewer contract must add an explicit, testable classification:

- `local_text`: a bounded reader-facing text correction is sufficient; the issue must identify one or more exact slide numbers and must not require changing evidence, claim meaning, slide order, or the thesis.
- `evidence_dependent`: wording is unsupported or overstates mapped evidence; do not use a generic prose patch. The evidence/claim relationship must be corrected under a separate evidence-constrained policy, or the draft is rejected.
- `global_argument`: the thesis, progression, transitions across multiple sections, or conclusion is structurally unsound; reject the draft rather than patching isolated symptoms.
- `not_repairable`: ambiguous target, insufficient context, conflicting review findings, or any other uncertainty; fail closed.

The reviewer must also return an explicit repair target set limited to existing reader-facing text paths. Application code must independently verify that every target corresponds to the declared slide numbers and the permitted field allowlist. The model cannot authorize arbitrary paths by returning them.

### Repair loop acceptance rules

1. Only `local_text` issues are candidates for the first bounded patch implementation.
2. Any `critical` issue, `evidence_dependent`, `global_argument`, or `not_repairable` classification blocks automatic patching.
3. Patch context must include the complete ordered post, thesis/title, target and neighboring slides, caption, research claims, mapped source excerpts, counterpoints and limitations. Evidence may be read as context but may not be changed by this patch type.
4. The patch output must be a typed replacement list. Code checks exact target identity, existing string leaf, allowlist membership, duplicate targets, non-empty replacement, and target-to-slide correspondence.
5. Apply patch to a clone. Re-run the complete deterministic schema, Persian, source/claim mapping, and evidence gates. Any change to claims, sources, counterpoints, limitations, slide structure, visuals, or metadata is rejected.
6. Re-run the independent whole-post reviewer on the complete patched post. The patch is accepted only if the second review passes and reports no critical/major issue. A second failed review ends the run; no repair loop or repeated patching.
7. Budget for patch generation and second review must be reserved before making the first request. If the run's request/token ceiling cannot accommodate both, do not start repair.
8. No deterministic lexical-overlap score is represented as semantic-coherence validation. Whole-post coherence remains an explicit independent reviewer judgment, backed by deterministic structural/evidence gates.

### Required offline tests before integration

- Severity and repairability are independent: a major `local_text` issue may be considered only under policy; a minor `global_argument` issue must still block.
- Any critical issue blocks patching regardless of classification.
- Evidence-dependent issues cannot be routed to text-only patch.
- Returned target paths must map to the declared slide numbers and approved fields.
- A patch cannot modify claims, sources, source mappings, counterpoints, limitations, slide order, visual payloads, or metadata.
- Second-review rejection and exhausted budget stop candidate creation without a third attempt.
- No patch request is sent unless both patch and second-review budget are pre-reserved.


## Budget preflight implementation foundation

Added `inspectInferencePlanCapacity(budget, plan)` as a pure preflight helper. It checks the combined request count and requested-token total for a multi-stage phase without mutating or consuming the live budget. Individual inference calls continue to reserve their own request immediately before dispatch.

Offline tests cover:
- a patch + independent second-review plan that fits;
- request-count exhaustion;
- requested-token exhaustion;
- malformed plans;
- proof that preflight itself does not mutate budget counters.

This is only the reservation primitive. Production repair is still not wired: the caller must invoke preflight before dispatching the first patch request, and the reviewer schema/prompt must first provide typed repairability and exact targets. The current 9-request/52,000-token limits remain unchanged.


## Reviewer repairability contract — implemented foundation

Reviewer contract version `2.3.0` now requires each issue to declare:
- `repairability`: `local_text`, `evidence_dependent`, `global_argument`, or `not_repairable`;
- `target_fields`: exact existing slide text paths, or an empty array for non-local issues.

Only `slides[n].title`, `slides[n].body`, and `slides[n].eyebrow` are eligible local targets. The target's zero-based array index must map exactly to one of the declared one-based slide numbers. Critical issues cannot be local_text. Non-local classifications cannot authorize targets. Unsupported claim findings created by deterministic normalization are explicitly classified `evidence_dependent`.

The independent reviewer system prompt now requires these fields and defines the distinctions. Offline tests cover valid local targets, missing/unsafe/mismatched targets, severity/classification independence, critical blocking, and non-local target rejection.

This is still a contract foundation only. The generation pipeline does not yet invoke Patch, does not reserve a live repair transaction, and does not create a candidate after patching. Full-post validation and second independent review remain mandatory future integration gates.


## Implementation update — 2026-12-17

The bounded local-text transaction is now wired into `src/generate-post.mjs` on PR #92. It is invoked only after a contract-valid primary reviewer REJECT and a successful policy/budget preflight.

Execution order:
1. Preflight exactly two requests against the shared inference budget.
2. Dispatch one bounded Patch request using the generation model; reserve through the existing `infer()` immediately before dispatch.
3. Parse strict raw JSON and require exact one-to-one coverage of authorized slide-text targets.
4. Apply replacements to a clone only; validate the complete post and Persian language.
5. Dispatch one independent full-post review using the approved primary reviewer and the original claim/source context.
6. Accept only PASS with exact claim-ID coverage, all claims supported, and no major/critical issue.

No Patch or post-patch review retry is added. Truncation, malformed output, timeout, validation failure, or review failure terminates the run before output files and Notion candidate persistence. The review audit records Patch usage, second-review usage, and the transaction outcome.

Offline end-to-end tests cover the successful sequence and key terminal failure paths. CI passed on implementation head `c0720e373930375bbb4c3f38e990438301b0720e` (Unit Tests `50054037604`, Content pipeline validation `50054037421`, Metrics queue validation `50054037377`).

This implementation has not yet been exercised against a live inference response. PR #92 remains Draft. Do not run Shadow or open Gate C until final code review confirms this wiring; any later Shadow must remain no-publish.

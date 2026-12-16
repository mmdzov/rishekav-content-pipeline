# Rishekav pipeline robustness and release-readiness matrix

This document replaces one-off "rerun until green" debugging with explicit scenario coverage.
A green workflow proves only the scenarios that actually ran. It is not a blanket readiness claim.

## Operating principles

1. Every failure class has a deterministic test where possible; live provider tests are supplemental, not the only proof.
2. Recovery is bounded by stage-specific allowances, a per-run request/token ceiling, and explicit timeouts.
3. A recoverable error must either recover within its declared budget or stop with a structured reason. No infinite retry, silent content truncation, silent visual loss, paid fallback, or publication after a failed gate.
4. Test the complete path from generated payload to rendered images and QA report, not only isolated helpers.
5. A skipped step is not a passing step. Report `success`, `failed`, `skipped`, and `not exercised` separately.
6. Shadow workflows remain non-publishing. A successful Shadow candidate is evidence for review, not publication authorization.

## Scenario matrix

| Area | Scenario / boundary | Required proof | Expected behavior | Current coverage / gap |
|---|---|---|---|---|
| Carousel contract | 6, 8, 9, and 12 slides; reject 5 and 13 | Contract unit tests + render fixture | Accept 6–12; reject outside range before render/publish | PR adds 6–12 contract and 12-slide render regression |
| Text layout | Long Persian title/body, mixed established English terms, half-spaces, punctuation, multi-line text | Playwright render + geometric overflow checks | Render only if no clipping, overlap, horizontal overflow, or footer collision | Positive 12-slide long-copy fixture passes; PR #79 adds a deliberate overflow fixture that must fail specifically at slide 2 |
| Visual payloads | Every supported visual, maximum item count, optional fields, malformed visual | Unit tests + render fixtures | Supported visual renders; malformed visual is rejected or removed only under explicit documented normalization | Partial unit/regression coverage; full visual matrix remains |
| RTL and scripts | Persian RTL, Arabic/Persian letter variants, Latin technical terms, foreign-script contamination | Unit tests + rendered fixtures | Persian remains readable; known technical terms allowed; unexpected scripts repaired once or fail closed | Existing script tests; mixed-script visual stress remains |
| JSON/model output | Valid JSON, fenced JSON, prose-wrapped JSON, truncated JSON, empty output, wrong response shape, wrong model identity | Unit tests with captured responses / mocked fetch | One syntax repair when eligible; invalid or identity-mismatched output stops | Parser and policy tests exist; broad mocked end-to-end response matrix remains |
| Repair composition | JSON repair + Persian repair + Persian retry + structural repair in one run | Budget/allowance unit tests | Each repair stage has its own single-use allowance; total run remains within 9 requests / 52,000 requested tokens | PR separates syntax from content repair, separates Persian and structural allowances, and tests combined worst case |
| Provider resilience | Shared-pool 429, account quota 429, 403, 5xx, timeout, network reset, empty response, malformed JSON, non-JSON provider response | Deterministic classifier/retry tests + limited live Shadow observation | Classify each failure distinctly; classification is diagnostic only. Retry only the explicitly allowed transient reviewer shared-pool 429; other ambiguous failures stop or use separately bounded content repair | PR #80 adds a deterministic failure-classification matrix; live provider fault injection and end-to-end mocked response tests remain |
| Evidence | DOI metadata, abstract fallback, redirects, interstitial pages, duplicate URLs, inaccessible source, fewer than 3 verified sources | Fixture tests + mocked HTTP + live source check | Keep only verified sources; recover missing evidence within budget; unsupported claims never proceed to reviewer approval | Existing evidence tests and live checks; redirect/interstitial and failure permutations need expansion |
| Independent review | PASS, FAIL, malformed JSON, missing fields, wrong reviewer identity, transient shared-pool 429, exhausted retries | Reviewer contract tests + mocked inference | Only exact valid PASS is accepted; reviewer unavailable means no candidate approval | Reviewer contract and bounded retry exist; full malformed-response suite remains |
| Notion integration | Fetch approved source page, schema/property drift, missing page, permission denied, non-JSON response, pagination cursor failure/repetition, duplicate candidate, create/update failure | Pure payload-contract tests + injected-fetch API tests + explicit Notion QA workflow | No silent success; exactly one valid payload, approved status and matching format; paginate fully or stop with actionable diagnostic | PR #81 covers payload contract; PR #82 adds injected-fetch tests for 401/403/404/5xx, malformed response, network failure, multi-page retrieval and pagination safety. Historical read-only Notion single-image QA run #49643628253 succeeded with one 1080×1350 JPEG; carousel-specific live Notion fetch remains unverified. |
| Renderer | 6–12 slides, no visual, each visual type, dense copy, missing font, Chromium failure, bad dimensions, oversized JPEG, invalid slide count | Playwright fixture suite + output-contract unit tests + artifact inspection | Every slide gets one 1080×1350 JPEG under 8 MB; overflow, wrong dimensions, oversized files, and invalid counts fail QA | 12-slide long-copy positive fixture and deliberate text-overflow negative gate pass; PR #83 adds deterministic 8 MB, JPEG signature/dimension, and 6/12 boundary tests; missing-font/Chromium failure injection remains |
| Publisher safety | Shadow flag, non-ready candidate, duplicate publish request, retry after ambiguous network outcome, partial carousel failure | Unit tests + mocked publisher API; never use live publish in tests | Shadow never publishes; production publishing requires ready state and idempotency/reconciliation | Shadow disposition tests exist; broader publish failure/idempotency tests remain |
| Workflow operations | PR CI, push CI, skipped conditional steps, artifact missing, concurrency, rerun behavior | Workflow assertions + run/artifact inspection | A required gate cannot be skipped and still be called passed; evidence artifact must identify what ran | Existing CI and artifacts; workflow-level required-step assertions remain |

## Release gates

### Gate A — deterministic regression
- Unit tests cover contracts, repair allowances, retry eligibility, budget boundaries, source evidence rules, reviewer response rules, and Shadow non-publication.
- Boundary values include the minimum, maximum, one below, and one above each configured limit.
- Every repair/retry path is tested both alone and in combination.

### Gate B — render robustness
- Render 6-, 8-, and 12-slide fixtures.
- Include dense Persian copy, long headings, mixed technical terms, all supported visual types, and slides without visuals.
- Validate image count, 1080×1350 dimensions, 8 MB limit, fonts, clipping, overlaps, and footer boundaries.
- Include negative fixtures that are expected to fail for overflow or malformed layout. PR #79 adds an overflow case whose failure reason is asserted explicitly.

### Gate C — real integration, non-publishing
- Run Shadow against the actual Notion data source and current model catalog.
- Confirm source verification, independent reviewer, Notion candidate creation, rendering, QA report, and evidence artifact.
- Record skipped stages explicitly. A fixture-only render cannot satisfy this gate.
- Verify Shadow remains non-publishing even when reviewer returns PASS.

### Gate D — controlled production readiness
- Only after A–C pass: use one explicitly selected candidate, confirm its rendered slides and metadata, then test the production handoff with publication disabled or a dry-run/reconciliation path.
- Actual publishing is a separate, explicitly authorized operation and must never be part of Shadow Pilot.

## Current known limits

- The renderer's geometric overflow checks are valuable but do not yet constitute a complete visual-quality assessment (contrast, typographic hierarchy, readability, awkward line breaks, and semantic fit still need a visual review protocol).
- The latest main-branch Render workflow succeeded on regression fixtures, but its Notion fetch and Notion-payload render steps were skipped. That run does not prove Gate C.
- External providers can change behavior without a code change. Record model ID, provider, finish reason, usage, stage, retry classification, and artifact for every live run.
- Passing deterministic tests does not guarantee that a free model or reviewer provider is available at runtime.

## Definition of done for this readiness effort

Do not declare the pipeline production-ready because one Shadow run succeeds. Declare readiness only when all release gates have explicit evidence, no required stage was skipped, the 12-slide and dense-copy fixtures pass, combined recovery remains bounded, and the non-publishing guarantee is verified.

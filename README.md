# Rishekav content pipeline

Current release: **0.4.0**.

A ChatGPT-led Persian content workflow. Notion is the source of truth for ideas, research, editorial decisions, and publication state. GitHub provides deterministic rendering, technical QA, guarded Instagram publishing, and post-publication metrics scheduling.

## Architecture

- **Notion:** content database, research evidence, publication state, and metrics queue.
- **ChatGPT:** ideation, research synthesis, claim-level evidence review, writing, visual direction, and editorial approval.
- **GitHub Actions:** render, JPEG validation, publication locking, Windsor upload/publish, and scheduled metrics checkpoints.
- **Windsor.ai:** connected Instagram account for carousel media upload, publication, and read-only metrics retrieval.

## Active workflows

| Workflow | Purpose |
|---|---|
| `.github/workflows/ci.yml` | Unit tests and targeted read-only queue preflight after deployment |
| `.github/workflows/render.yml` | Fixture-based rendering regression on pushes |
| `.github/workflows/render-notion-qa.yml` | Read-only render/QA of an approved Notion page; no publishing |
| `.github/workflows/render-approved-content.yml` | Manual render/QA for a page in `در حال تولید`, then mark it ready |
| `.github/workflows/daily-content-generator.yml` | Generate one candidate per day using the free-only OpenRouter policy, research/review it, render and QA it, then mark ready only after passing checks |
| `.github/workflows/daily-approved-publisher.yml` | Publish at most one oldest eligible approved item per day |
| `.github/workflows/publish.yml` | Manual publication of an explicitly selected page |
| `.github/workflows/windsor-readonly-probe.yml` | Read-only Windsor account/media identity check |
| `.github/workflows/queue-preflight.yml` | Read-only check of the Notion publication queue |

## Daily content generation and publishing

The content generator runs daily at **08:00 UTC / 11:30 Asia/Tehran**. It first checks whether an approved post is already waiting for publication; if so, it skips generation to avoid creating a backlog.

When the queue is empty, it uses the exact zero-priced OpenRouter model allowlist with provider fallbacks disabled, generates one Persian carousel, retrieves and validates source evidence, and performs a second-pass review using a distinct free-model allowlist. Gemma 4 26B is the primary reviewer; Nemotron 3.5 Lightning is a screening-only fallback that may reject but can never approve. If neither free reviewer completes the review, generation fails closed. A rejected candidate is saved to Notion as `نیازمند بازنگری` / `نیازمند بررسی` and is never marked ready. A passing candidate is rendered and JPEG-validated; only then does `src/mark-ready.mjs` move it to `آماده انتشار`.

The publisher runs separately at **16:15 UTC / 19:45 Asia/Tehran** and publishes at most one oldest eligible item. Generation and publication therefore remain separate fail-closed stages.

Required additional secret: `OPENROUTER_API_KEY`. The generator enforces an exact allowlist of zero-priced models and disables provider fallbacks; no paid model fallback is permitted.

## Daily publishing

The daily publisher runs at **16:15 UTC / 19:45 Asia/Tehran**.

It selects at most one oldest Notion page meeting all of these conditions:

- Editorial status: `آماده انتشار`
- Publication status: `آماده`
- No existing media ID
- No existing Instagram permalink

An empty queue is a successful no-op. The workflow fetches the exact Notion payload, renders the carousel, validates all JPEGs and the QA report, acquires a Notion publication lock, uploads all slides to Windsor, publishes one carousel, records the media ID/permalink/timestamp, and registers 24h, 72h, and 7d metrics checkpoints.

Manual publication remains available through `publish.yml` and requires an explicit Notion page ID. Both manual and scheduled paths use the same publisher and safety checks.

## Publication safety

- A page must be editorially approved and have publication status `آماده`.
- A page with an existing media ID or permalink is rejected as a duplicate.
- The publisher requires a passing `qa-report.json` and matching render report.
- The Notion state moves to `در حال انتشار` before the Windsor upload/publish operation.
- If a Windsor response is ambiguous, the publisher performs a read-only reconciliation against recent Instagram media using exact caption, carousel type, media ID, permalink, and timestamp. It does not blindly retry.
- If publication cannot be confirmed, the page is moved to `نیازمند بررسی`; inspect Instagram before any retry.
- The publication workflow uses a concurrency group to prevent overlapping runs.
- Metrics queue registration uses the canonical Notion auto-increment ID (`RSK-C-<n>`) rather than the generated payload ID, matching the hourly reconciliation worker; registration is idempotent and existing checkpoints are not duplicated.

Windsor upload URLs expire, so upload and publication occur in the same workflow run.

## Required GitHub Actions secrets

- `NOTION_API_KEY`: dedicated Notion API token shared with the content and research data sources.
- `OPENROUTER_API_KEY`: inference key for the free-only content generation workflow; the source code enforces zero-priced model allowlisting and disables provider fallbacks.
- `WINDSOR_API_KEY`: Windsor.ai key for the connected Instagram account.

The Instagram account ID is pinned in the workflows. Never put tokens in source code, workflow inputs, logs, or chat. Do not reuse the ChatGPT Notion connector credential as the GitHub Actions secret.

## Rendering and validation

- Canvas: **1080×1350 (4:5)**.
- Output: JPEG, 6–8 slides, maximum 8 MB per slide.
- Fonts: Estedad for headlines, Vazirmatn for body text.
- Persian RTL, Warm Editorial visual system.
- `src/render.mjs`: Playwright rendering and layout checks.
- `src/validate.mjs`: JPEG signature, dimensions, file size, and slide-count validation.
- `src/fetch-notion.mjs`: strict retrieval of one valid renderer payload.
- `src/publish-instagram.mjs`: publication lock, duplicate guard, Windsor upload/publish, ambiguous-response reconciliation, and metrics registration.

## Local development

```bash
npm install
npx playwright install --with-deps chromium
npm run render -- --input fixtures/post-01.json --out dist
npm run validate -- --dir dist
node --test
```

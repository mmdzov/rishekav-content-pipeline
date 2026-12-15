# ریشه‌کاو | Content Pipeline

Current pipeline release: **0.3.0**.\n\nCI verifies the free-only content generator before activation.

An automated Persian carousel production and publishing pipeline for Rishekav.

## Current scope
- Render an 8-slide (or 2–10 slide) Instagram carousel from JSON.
- Read an approved renderer payload directly from a Notion page when manually dispatched.
- Persian RTL layout with Estedad for headlines and Vazirmatn for body text.
- Warm Editorial visual system with reusable metric, flow, hypothesis, network, and numbered-step visuals.
- Export 1080×1350 JPEGs.
- Validate dimensions, file size, slide count, fonts, and text overflow.
- Publish an approved Instagram carousel through a separate, manually dispatched workflow with a Notion state lock.

## Run locally
```bash
npm install
npx playwright install --with-deps chromium
npm run render -- --input fixtures/post-01.json --out dist
npm run validate -- --dir dist
```

## GitHub Actions
The workflow runs on pushes to `main` using the local fixture. It can also be started manually with either:
- `source=fixture` to render a fixture JSON file.
- `source=notion` to read the approved payload from a Notion page, then render it.

### One-time Notion connection
1. Create a dedicated **Notion Personal Access Token (PAT)** with the **Notion API** capability in the Developer portal.
2. Add that token to this repository as an Actions secret named `NOTION_API_KEY`.
3. Run the workflow manually, choose `source=notion`, and use the Notion page ID (the Post 01 page is the default).

The integration must be explicitly shared with the content page. The Notion page must have editorial status `آماده انتشار` and exactly one valid JSON code block containing `postId`, `title`, `caption`, and `slides`. The current canonical payload is stored on the Post 01 Notion page. The local fixture remains available for offline rendering and regression tests.

Never put the Notion token in source code, workflow inputs, logs, or chat. Use a dedicated PAT for this workflow; do not reuse the ChatGPT Notion connector credential.

### Guarded Instagram publication
A separate workflow, `.github/workflows/publish.yml`, is manually dispatched from the Actions tab. It uses these repository Actions secrets:
- `NOTION_API_KEY`: the Notion PAT described above.
- `WINDSOR_API_KEY`: the Windsor.ai API key for the account that has Instagram write actions enabled.

The Instagram account is pinned to the connected Rishekav account ID in the workflow. The publisher renders the current approved Notion payload, validates all JPEGs, then changes `وضعیت انتشار` from `آماده` to `در حال انتشار` before uploading. It uploads all slide images to Windsor in one multipart request and publishes one carousel. On success it records `منتشرشده`, the workflow run ID, the available media ID, and the publication timestamp in Notion. If an error occurs after the lock is acquired, it marks the page `نیازمند بررسی`; it never resets the state automatically. A human must inspect Instagram and Notion before any retry.

The workflow has a concurrency group to prevent overlapping publication runs. It is not triggered by pushes and does not publish automatically. Do not manually reset a page from `در حال انتشار` or `نیازمند بررسی` to `آماده` until the Instagram account has been checked for an existing post. Windsor upload links expire after approximately 30 minutes, so upload and publish happen in the same run.

## Design tokens
- Ivory: `#F3F0E9`
- Charcoal: `#25282A`
- Brick: `#A94F38`
- Neutral: `#D8D1C5`
- Secondary text: `#77736D`

Canvas: 1080×1350 (4:5). RTL. Warm Editorial.

## Content contract
See `fixtures/post-01.json`. Each slide has `type` (`cover` or `content`), `title`, optional `body` and `eyebrow`, and optional `visual` data. The caption is stored separately and is used for future publication work, not rendered onto slides.


## OpenRouter daily content line (0.3.0)

The scheduled workflow `.github/workflows/daily-content.yml` creates one new carousel per run at eight UTC times per day (06:15, 08:15, 10:15, 12:15, 14:15, 16:15, 18:15, 20:15). Scheduled runs publish automatically only after every gate passes. Manual dispatch defaults to a non-publishing render/QA run; publication requires explicitly setting `publish=true`.

### Required repository secrets

- `OPENROUTER_API_KEY`: API key created by the owner in OpenRouter.
- `NOTION_API_KEY`: existing dedicated Notion API token.
- `WINDSOR_API_KEY`: existing Windsor.ai key.

Never paste a key into chat, commit it, put it in a workflow input, or print it in logs. Add it under GitHub repository Settings → Secrets and variables → Actions → New repository secret. The generator needs the Notion integration to have access to the content data source.

### Hard free-only policy

- Inference uses an explicit allowlist of model IDs; it never delegates model choice to `openrouter/free`.
- The currently approved candidate is `meta/muse-ember-1.1:free`. It is eligible only while the live catalog confirms the exact ID, `:free` suffix, zero input/output prices, text input/output, and at least 16K context.
- Every inference response must report the exact selected model ID. Provider fallbacks are disabled, so the request cannot silently move to another provider/model.
- The allowlist is a conservative operational gate, not a claim that a model is permanently reliable. Provider outages or an unavailable approved model stop the run; they do not trigger an untested model or paid fallback.
- Free-model selection is not the same as quality certification. Keep editorial review, source verification, render and JPEG QA as mandatory gates.
- No paid fallback, credit purchase, plan upgrade, or automatic top-up is configured.
- The free-model tier is subject to provider availability and daily request caps. The current documented limit for accounts with less than $10 lifetime credits purchased is 50 free-model requests/day and 20/minute. Eight posts with one generation and one independent review use at least 16 requests/day before retries or other usage; daily quota exhaustion stops generation rather than switching to paid models.

### Research, review and publication gates

1. Read recent Notion titles to reduce repetition.
2. Generate one Persian carousel and structured research record.
3. Require 3–6 HTTPS sources; fetch public HTML/text excerpts with redirect checks. A reachable source is not proof of a claim.
4. Run a separate second-pass model review against the supplied excerpts. This is an automated quality filter, not a guarantee of scientific correctness.
5. Create a Notion content record with claims, sources, evidence excerpts, counterpoints, limitations, reviewer verdict and the exact renderer JSON.
6. Mark the page `در حال تولید` until Playwright render and JPEG validation pass. Only then mark it `آماده انتشار`.
7. The existing publisher acquires the Notion publication lock, uploads images to Windsor, publishes, records media identifiers and creates metrics checkpoints. Failed or ambiguous publication is not retried blindly.

Rejected content is saved as `نیازمند بازنگری` and is not published. Renderer or QA failures leave content in `در حال تولید`, not ready for publication.

### Limitations and owner controls

- Research is generated by a language model and source excerpts are checked for reachability and reviewed in a separate second-pass inference. The free router may select the same model again, so this is not guaranteed independent-model or expert verification. High-stakes or disputed claims require human review.
- Eight daily posts is the requested operating target, not a guaranteed delivery SLA. Provider outages, quota exhaustion, source failures, QA failures, Notion rate limits or Windsor failures will reduce the number published.
- The repository is public. Generated audit artifacts are retained for 7 days and may contain generated content; do not put private personal data or confidential source material into prompts.
- No paid services, new storage provider, or changes to brand identity are introduced by this workflow.

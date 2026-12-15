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

The workflow has a concurrency group to prevent overlapping publication runs. It is manually dispatched only and requires an explicit page ID. Do not manually reset a page from `در حال انتشار` or `نیازمند بررسی` to `آماده` until Instagram has been checked for an existing post. Windsor upload links expire after approximately 30 minutes, so upload and publish happen in the same run.

## Design tokens
- Ivory: `#F3F0E9`
- Charcoal: `#25282A`
- Brick: `#A94F38`
- Neutral: `#D8D1C5`
- Secondary text: `#77736D`

Canvas: 1080×1350 (4:5). RTL. Warm Editorial.

## Content contract
See `fixtures/post-01.json`. Each slide has `type` (`cover` or `content`), `title`, optional `body` and `eyebrow`, and optional `visual` data. The caption is stored separately and is used for future publication work, not rendered onto slides.


## ChatGPT-led content workflow

Content ideation, research, writing and editorial approval are owned by ChatGPT. GitHub is limited to deterministic rendering, technical QA, guarded publishing and metrics collection. Notion remains the source of truth.

### Content handoff contract

1. ChatGPT creates/updates a content record in the Notion database and links claim-level research records in the research database.
2. Every material claim must have traceable source evidence, evidence type (full text vs abstract), limitations and a defensible interpretation. A model-generated source mapping is not itself proof of support.
3. At least three usable and relevant sources are required. Abstracts must never be represented as full text. Unsupported claims block approval.
4. The renderer payload is stored as exactly one JSON code block containing `postId`, `title`, `caption` and `slides`.
5. After ChatGPT's editorial approval, the content status is set to `در حال تولید`.
6. Manually dispatch `.github/workflows/render-approved-content.yml` from `main` with the Notion `page_id`. It accepts only `در حال تولید`, fetches the unique payload, renders JPEGs, validates output, and marks the Notion page `آماده انتشار` only after the matching render report and passing QA report are verified.
7. Publishing remains a separate manual action through `.github/workflows/publish.yml`. It requires the approved Notion state and publication lock. It is not triggered by rendering.
8. Metrics checkpoints (24h, 72h, 7d) remain scheduled in GitHub Actions and stored in Notion; ChatGPT performs interpretation and feeds findings into future editorial decisions.

### Required GitHub repository secrets

- `NOTION_API_KEY`: dedicated Notion API token shared with the content and research databases.
- `WINDSOR_API_KEY`: Windsor.ai key for the connected Instagram account.

Do not put tokens in source code, workflow inputs, logs or chat. Do not reuse the ChatGPT Notion connector credential as a GitHub Actions secret.

### Retained GitHub responsibilities

- `src/render.mjs`: Playwright rendering, Persian RTL, fonts and visual layout checks.
- `src/validate.mjs`: JPEG dimensions, file size and slide-count validation.
- `src/fetch-notion.mjs`: strict retrieval of exactly one valid renderer payload; default expected status remains `آماده انتشار` for the publisher, while the render workflow explicitly expects `در حال تولید`.
- `src/mark-ready.mjs`: checks payload identity, slide count, 1080×1350 render report and successful JPEG QA before transitioning the page to `آماده انتشار`.
- `src/publish-instagram.mjs`: separate Windsor publication with a Notion lock and ambiguous-failure protection.
- `src/metrics-queue-worker.mjs`: scheduled 24h/72h/7d metrics collection and reconciliation.

### Migration safeguards

- The old GitHub-side OpenRouter generation and eight-times-daily auto-publishing workflow are removed from the active workflow set in this migration branch.
- The old generator source and tests are retained temporarily for audit/history; they are not the active content path.
- No minimum-source, editorial, visual-QA or publication-lock gate is relaxed.
- No paid model fallback or new paid service is introduced.
- Do not merge this migration until the new render workflow passes CI and a real Notion page in status `در حال تولید` completes render/QA without publishing.


## Daily approved-content queue

The scheduled workflow `.github/workflows/daily-approved-publisher.yml` checks the existing Notion content data source once per day (16:15 UTC / 19:45 Asia/Tehran). It selects at most the oldest page whose editorial status is `آماده انتشار` and publication status is `آماده`, with no recorded media ID or permalink. It then fetches that page, renders and validates every JPEG, and delegates publication to the existing Windsor publisher with its Notion publication lock. Only one carousel can be published by this schedule per day. An empty queue is a successful no-op. Failed or ambiguous publication is moved to `نیازمند بررسی` and must never be retried blindly.

The workflow requires the repository Actions secrets `NOTION_API_KEY` and `WINDSOR_API_KEY`. New Notion records created by the connected integration in the existing content data source are eligible; no per-page sharing action is required. The daily schedule is active at 16:15 UTC (19:45 Asia/Tehran), publishes at most one oldest approved item per day, and treats an empty queue as a successful no-op. Manual dispatch remains available for an explicitly selected page. Both paths use the same editorial-status check, renderer, JPEG QA, Notion publication lock, duplicate-publication guard, and metrics queue registration. Ambiguous Windsor responses are reconciled against recent exact-caption Instagram media before the workflow decides whether publication failed; retries are never blind.

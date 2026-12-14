# ریشه‌کاو | Content Pipeline

Current renderer release: **0.2.5**.

A deliberately small first version of the Rishekav publishing pipeline.

## Current scope
- Render an 8-slide (or 2–10 slide) Instagram carousel from JSON.
- Read an approved renderer payload directly from a Notion page when manually dispatched.
- Persian RTL layout with Estedad for headlines and Vazirmatn for body text.
- Warm Editorial visual system with reusable metric, flow, hypothesis, network, and numbered-step visuals.
- Export 1080×1350 JPEGs.
- Validate dimensions, file size, slide count, fonts, and text overflow.
- Keep Instagram publishing disabled; this workflow only renders and validates.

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

A PAT uses the creator's existing Notion page permissions, so no separate page-sharing step is needed. The Notion page must have status `آماده انتشار` and exactly one valid JSON code block containing `postId`, `title`, `caption`, and `slides`. The current canonical payload is stored on the Post 01 Notion page. The local fixture remains available for offline rendering and regression tests.

Never put the Notion token in source code, workflow inputs, logs, or chat. Use a dedicated PAT for this workflow; do not reuse the ChatGPT Notion connector credential.

## Design tokens
- Ivory: `#F3F0E9`
- Charcoal: `#25282A`
- Brick: `#A94F38`
- Neutral: `#D8D1C5`
- Secondary text: `#77736D`

Canvas: 1080×1350 (4:5). RTL. Warm Editorial.

## Content contract
See `fixtures/post-01.json`. Each slide has `type` (`cover` or `content`), `title`, optional `body` and `eyebrow`, and optional `visual` data. The caption is stored separately and is used for future publication work, not rendered onto slides.

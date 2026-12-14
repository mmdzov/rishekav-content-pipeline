# ریشه‌کاو | Content Pipeline

A deliberately small first version of the Rishekav publishing pipeline.

## Current scope
- Render an 8-slide (or 2–10 slide) Instagram carousel from JSON.
- Persian RTL layout using Vazirmatn.
- Export 1080×1350 JPEGs.
- Validate dimensions, file size, slide count, and text overflow.
- Keep publishing disabled until the renderer is visually accepted against the existing Figma template.

## Run locally
```bash
npm ci
npx playwright install --with-deps chromium
npm run render -- --input fixtures/post-01.json --out dist
npm run validate -- --dir dist
```

## GitHub Actions
The workflow is manual and render-only. It uploads the JPEGs and QA report as an artifact. It does not publish to Instagram.

## Design tokens
- Ivory: `#F3F0E9`
- Charcoal: `#25282A`
- Brick: `#A94F38`
- Neutral: `#D8D1C5`
- Secondary text: `#77736D`

Canvas: 1080×1350 (4:5). RTL. Warm Editorial.

## Content contract
See `fixtures/post-01.json`. Each slide has `type` (`cover` or `content`), `title`, optional `body`, and optional `eyebrow` / `note`. The caption is stored separately and is not rendered onto slides.

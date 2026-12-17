# Single Image Renderer — v1

This is an isolated first implementation of the Rishekav single-image format. It does not modify the existing carousel renderer, validator, or publishing workflow.

## Contract

- `format` must be `single_image`.
- One output file: `image.jpg`.
- Canvas: 1080×1350 (4:5), JPEG, maximum 8 MB.
- Required metadata: `postId`, `title`, `caption`, `image.headline`, `image.altText`, and `image.designBrief`.
- `designBrief` must explicitly set `independent: true` and define `concept`, `takeaway`, `visualMechanism`, `layout`, and `essentialText`.
- Single-image content must be authored as a standalone composition. The builder rejects missing independent image content; it never extracts or condenses carousel slides.
- The visual object is mandatory. Select a visual structure that matches the idea; do not force a chart, metric, or causal claim when the evidence does not support it.
- Supported visual treatments: `statement`, `quote`, `metric`, `comparison`, `timeline`, `flow`, and `cause_effect`.
- Structured visuals are real information layouts, not decorative cards: comparison uses two opposing panels; timeline shows 2–4 ordered events; flow shows 2–4 process steps; cause_effect connects a stated cause to an effect through an explicit mechanism.
- The renderer uses Persian-first typography, a restrained ink/stone/terracotta palette, and fixed 1080×1350 output. QA rejects clipping, overflow, missing fonts, and structural visuals that render too small.
- Reader-facing text is inserted with DOM `textContent`, not HTML interpolation.

## Run locally

```bash
npm run render:single -- --input fixtures/single-image-01.json --out dist-single
npm run validate:single -- --dir dist-single
```

The renderer writes `image.jpg` and `render-report.json`. The validator writes `qa-report.json` only after checking the JPEG signature, dimensions, size, and report consistency.

## Example payload

See `fixtures/single-image-01.json`.

## Explicitly out of scope

- Notion content fetching or database schema changes.
- Instagram/Windsor publishing.
- Automatic format selection.
- Story format.
- Changes to carousel rendering, validation, or scheduling.

## Acceptance checks

- Contract unit tests pass.
- Existing carousel tests remain unchanged.
- Single-image fixture renders one 1080×1350 JPEG.
- Visual QA detects overflow and missing fonts.
- Standalone validator passes and reports exactly one image.

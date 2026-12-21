# Notion → GitHub migration

Status: **Phase 1 export complete; Phase 2 runtime foundation underway; production cutover not started. See [2026-12-21 checkpoint](./STATUS-2026-12-21.md).**

## Decisions

- Repository: `mmdzov/rishekav-content-pipeline` (Public).
- Migration branch: `migration/notion-to-github`; do not merge until parity and CI checks pass.
- GitHub is the canonical source of truth after cutover.
- Notion remains read-only as the legacy source during migration; do not delete or modify source records.
- Figma and Canva are not dependencies. Visual templates, HTML/CSS, renderer components, fonts, fixtures and design tokens remain in this repository.
- No paid services, databases, dashboards, or admin UI will be introduced.
- Secrets remain in GitHub Actions Secrets and must never be committed.

## Inventory snapshot

Captured from the connected Notion workspace on 2026-12-20:
- Content database: 39 rows.
- Research database: 38 rows.
- Documents database: 4 rows.
- Known core pages: command center, current state, production architecture, brand manual, content architecture, content pipeline, research guide, metrics guide, and operating instructions.

The raw property snapshots are staged in:
- `data/migration/notion-content-index.json`
- `data/migration/notion-research-index.json`
- `data/migration/notion-documents-index.json`

## Target repository layout

- `docs/brand/` — brand identity and editorial rules.
- `docs/strategy/` — content pillars, audience, positioning and strategy.
- `docs/operations/` — operating guide, workflow and current state.
- `docs/architecture/` — architecture decisions and technical contracts.
- `research/records/` — one Markdown file per research record.
- `content/records/` — one Markdown file per content record, keyed by stable content ID.
- `data/content-index.json` — compact canonical content metadata and workflow state.
- `data/research-index.json` — research metadata and relations.
- `data/metrics-store.json` — existing durable metrics queue and snapshots.
- `data/publications.json` — canonical publication ledger (to be introduced after reconciliation).
- `schemas/` — JSON Schemas for content, research and publication records.

## Canonical data rules

1. Preserve the original Notion page ID and URL as migration provenance, not as runtime identifiers.
2. Preserve content IDs such as `RSK-C-39`; never derive new IDs from row order.
3. Keep editorial status separate from publication status.
4. Preserve original record creation timestamps for queue ordering, plus exact scheduled and actual publication timestamps, media ID, permalink and workflow run ID.
5. Preserve relations between content records and research records using stable repository IDs.
6. Do not infer or silently repair missing or contradictory publication metadata.
7. Preserve quarantined, rejected and test records; label them clearly so they cannot enter the publish queue.
8. Store full page content, claims, captions, slides, source excerpts and locators; metadata-only transfer is not a complete migration.
9. Record source counts, exported counts, content hashes and unresolved items in a migration manifest.
10. No workflow may read or write Notion after cutover.

## Dependency cutover plan

1. Export and validate all Notion documents, content records, research records, relations and historical notes.
2. Implement GitHub-backed content/research stores with schema validation and safe atomic commits.
3. Migrate generation, recovery, render handoff, ready-state transitions and publish queue selection.
4. Migrate publication reconciliation and status writes while preserving duplicate-publication protections.
5. Keep the existing GitHub metrics store; reconcile all historical Notion checkpoints and metrics snapshots into it.
6. Update all workflows, tests, documentation and secrets references.
7. Run read-only parity tests against the legacy Notion data and GitHub export.
8. Run non-publishing end-to-end tests; do not publish a test post.
9. Cut over production workflows only after all parity checks pass.
10. Retain Notion as an untouched archival copy until the new pipeline has completed successful production cycles.

## Public repository safety

This repository remains public by decision. Only brand/content material intended to be public may be migrated. Never commit API keys, access tokens, credentials, private account details, unpublished personal information or customer data. All secrets stay in GitHub Actions Secrets. Review the diff for accidental secrets before every merge.

## Current known runtime dependencies to remove

- `NOTION_API_KEY`
- `NOTION_CONTENT_DATA_SOURCE_ID`
- `src/notion-api-client.mjs`
- `src/fetch-notion.mjs`
- `src/mark-ready.mjs`
- Notion API calls in `src/generate-post.mjs`, queue selectors, publisher, reconciliation and snapshot code.
- Workflow steps that fetch or update Notion pages or require Notion secrets.

Do not remove these until their GitHub replacements exist and pass tests.

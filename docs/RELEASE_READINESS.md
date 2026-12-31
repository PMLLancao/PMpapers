# PaperScope release readiness

## Reliability and reading-list fixes (31 December 2026)

- PubMed and Europe PMC transient errors use bounded 5/15/45-second backoff; HTTP 429 Retry-After is respected (long waits defer the update). Permanent errors fail immediately. Required-source failure aborts before any briefing, metadata, audit or RSS is overwritten.
- A successful empty PubMed result is distinct from a malformed result. A failed Europe PMC preprint query no longer disappears silently.
- The reader uses stable, same-origin GitHub Pages data URLs and caches the last valid feed. A failed refresh does not discard data already displayed. Invalid JSON must not overwrite the last valid cache.
- Saved papers keep their card metadata locally even when they leave the rolling briefing. Legacy saved IDs can be migrated only if those papers are still available in the current feed. Device storage remains local; no new telemetry or remote personal data store.
- Scientific ranking, relevance gates and topic definitions remain unchanged.

## Checks

- `PAPERSCOPE_SEMANTIC=0 PAPERSCOPE_FULLTEXT=0 python tests/test_gates.py` (105 existing tests).
- `PAPERSCOPE_SEMANTIC=0 PAPERSCOPE_FULLTEXT=0 python tests/test_reliability.py` (9 outage/rollback cases).
- `node tests/test_frontend.cjs` (dependency-free simulated browser/storage/network/service-worker regression checks).
- `python tests/qa_offline.py` on the actual published corpus for ongoing scientific output QA.
- A real GitHub Pages publish and live updater run, and browser/device PWA verification, remain release acceptance checks. Offline logic regressions are not a substitute for a real browser check.

## Remaining release criteria

**Personal reader:** verify successful live update and Pages deployment; inspect the resulting audit and representative section cards; verify offline reopening and installation on desktop Chromium, Android Chrome and iOS Safari; add a private saved-reading-list backup/import with validation.

**Public product:** generic default profile and user-editable, versioned topic profiles; real retrieval for custom topics (not merely filtering the existing neuroscience feed); a measured field-agnostic relevance and provenance layer; clear public/personal separation; local settings import/export; tested rate limits and graceful source failure.

Do not mark the public product complete until custom profiles drive actual retrieval and have been validated across distinct disciplines. Preserve topic-first ranking and avoid author/lab/seed-paper bias. Do not publish private profile data or private feedback.

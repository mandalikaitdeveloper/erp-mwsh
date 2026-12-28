# L674 — Read every text block of a live QA screenshot, not only the step target

Date: 2026-12-28 · Area: review · Source: browser · Status: active
Keywords: live QA, screenshot, Haiku, raw JSON, Riwayat, history, slug, empty row, browser, purchase draft PO

## Symptom

The first live QA run of the PU1 Draft PO slice saved screenshot 13 (the detail "more" menu). The orchestrator checked the menu only. The same screenshot showed the "Draft dibuat" Riwayat row with raw values. It held a JSON item, `[]` charges and terms, a supplier slug, and empty "— → —" rows. The QA report worker found it later.

## Cause

The orchestrator judged each screenshot against the Expected sentence of its step only. Text outside the step target was not read, so a defect in a neighbor section passed two QA runs.

## Rule

Check every visible text of a QA screenshot for raw JSON, slugs, English, or empty rows.

## Guard

`frontend-testing` step 7 (live QA spec) now names this check for the orchestrator's screenshot recheck.

## Evidence

Screenshot `.design-board/qa/purchase-draft-po-core/13-detail-more-menu.png` (run 1, `6c53d7b374`); fix commits `c5ca623c3a` and `8ca9ee87d7`; review `docs/reviews/2026-12-28-purchase-draft-po-core-code-history-r1.md`.

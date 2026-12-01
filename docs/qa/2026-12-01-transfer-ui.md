# Transfer UI QA evidence

Scope: frontend transfer list, wizard, detail, preparation and receipt. Stock validation is deferred.

## Black-box evidence

Automated component cases cover list status views, next steps, wizard navigation, warehouse selection, changed-source confirmation, receipt suggestions, stale edits, and leave confirmation. Focused transfer UI suite: 120 tests passed before final fixes; affected suites passed after each fix. The complete frontend UI suite passed 3,141 tests before the final focused changes.

Live QA: Codex Luna used Orca on desktop and mobile 390×844 with isolated, uniquely marked local QA data. Transfer TRF-202612-00001 completed through draft, submit, preparation, approval, send, receipt and receipt approval: Good 8 and Reject 4 were received. An over-prepared Reject quantity was rejected. A second QA transfer verified the approval buttons on desktop and mobile. Empty destination validation shows “Pilih gudang tujuan”.

## White-box evidence

Existing route and mutation permissions remain in place. Next-step links use actionable server steps. Receipt suggestions use free quantity, and the server remains authoritative. Existing idempotency hooks remain in use. Security scan passed; see `docs/reviews/2026-12-01-transfer-ui-fe-security.md`.

## Status

Result: PENDING (user black-box sign-off). Live QA passed the tested transfer flow. A dedicated note-error navigation test and real-router leave-flow verification remain open. QA transfer TRF-202612-00002 remains pending send approval. Both test transactions, stock movements, QA warehouses, item and temporary QA accounts remain in the local database.

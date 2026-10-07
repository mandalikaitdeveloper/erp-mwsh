# FG and RM import blank slug correction

Scope: apps/api/src/modules/application/inventory/fg/import/import.service.ts and queue/import.worker.ts; apps/api/src/modules/application/inventory/rm/import/import.service.ts and queue/rm-import.worker.ts; associated service and worker regression tests.
Skills: systematic-debugging, backend-import-pipeline, backend-service, backend-type-safety, backend-testing, test-driven-development, backend-security-review, backend-code-review, verification-before-completion.

Findings: User CSV contains 217 valid rows with empty-string SLUG. Preview treated
empty strings as missing, while worker nullish deduplication collapsed them into
one key and bulk upsert classified that key as an existing slug. No new security
finding in the scoped diff; route authorization, cache ownership, payload Zod
validation, upload bounds and tagged SQL remain in place.

Remediation: Normalize empty/whitespace slugs to null at preview and worker cache
boundaries. Existing cached previews are covered before deduplication. No shared
contract, schema/migration, route, transaction or SQL changes are required.

Re-review: Inline code/security review of the final diff found no actionable
issue. Normalization retains typed DTOs and routes blank slugs to CODE matching.
Tests prove separate inserts and unique generated slugs for both skip/update,
with existing nonempty-slug and CODE matching behavior retained.

Verification: Fast path on feature/forecast-finalized-freeze. Root owned the
exclusive PostgreSQL flamboyan_test / Redis DB 2 slot. The existing backup/restore
runner reproduced RED (30 pass, 3 fail), then all FG import service/worker/route
tests passed (46 pass, 0 fail, 96 assertions). Each runner restored both stores
and released the slot with restore exit 0. API gate passed conventions,
21 architecture tests and typecheck; git diff --check passed. Logs:
/tmp/fg-blank-slug-red.log, /tmp/fg-blank-slug-green.log,
/tmp/fg-blank-slug-gate.log. Browser remains declined; K6 not requested.
No upload into the user's live database was performed.

RM follow-up: Empty-string upload cells already normalized to null in RM preview,
but whitespace-only cells failed slug lookup and cached empty strings could
collapse worker deduplication. Added tests confirmed RED: 60 pass, 3 fail (the
ordinary empty-string preview case passed). Apply trimming/null normalization in
RM preview and worker, retaining BARCODE matching and the unchanged bulk SQL.
Final combined FG/RM import service/worker/route tests passed: 109 pass, 0 fail,
233 assertions across 6 files. Runner restored both stores, exit 0, slot released.
Logs: /tmp/rm-blank-slug-red.log and /tmp/fg-rm-blank-slug-green.log.
Inline RM code/security re-review confirmed no new authorization, SQL, payload,
ownership or response exposure issue in these corrections.

Status: PASS

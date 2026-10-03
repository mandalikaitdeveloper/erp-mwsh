# FG Builder continuation review

Base content: `feature/master-fg-full` at `e4d43f70`; reviewed the current
continuation diff, not the entire original branch. Mode: FULL EXECUTION;
executor: Inline. Independent read-only reviewer inspected code and evidence;
the controller ran all commands and reconciled documentation.

## Frontend security and code review

Skills: frontend-security-review, frontend-code-review, frontend-testing,
frontend-type-safety. Result: no blocking findings.

Next's synchronous `event.preventDefault()` cancels native activation before
async validation changes the button into Save. Explicit Save still submits.
The durable regression checks canceled activation, reaching Review and zero
create calls; existing success/error tests still exercise explicit Save.
No new token storage, redirect, HTML rendering, permissions, schema, service
imports or layer-direction changes. Existing route/backend guards remain.

Files: `apps/web/src/features/inventory/fg/builder/components/index.tsx` and
`apps/web/src/test/inventory/fg/builder/builder-wizard.test.tsx`.
RED: 1 failed / 2 passed without the fix; GREEN: 3 passed. Full frontend gate
790 logic tests and 687 UI tests pass; build succeeds. Browser desktop/mobile
light/dark passes available read-only cases with real seeded grouping, zero
errors and zero application mutation attempts.

## Backend test review

Skills: backend-testing, backend-type-safety, backend-code-review.
Result: no blocking findings. No backend production change; no new backend
security boundary to review in this continuation.

`apps/api/src/test/purchase/po/po.routes.test.ts` adds ID as a tie-breaker after
`created_at ASC` in the unpay activity query. PostgreSQL supplies timestamps
through `now()`; Bun's frozen clock does not freeze the DB clock. Timestamp-only
sorting has undefined ties; auto-increment IDs resolve those ties. The earlier
causal description was incorrect. Status/count/UPDATE-description assertions remain intact.
Final full regression: 2411 passed, zero failed, 5385 assertions.

## Limits

Subsequent authorized isolated live acceptance verified four explicit Save
requests (201, redirect/reload), grouping/Mirror source, paired RM, inline and
existing supplier persistence, duplicate 400 and denied 403. January issuance
50 produces demand 50/100 for recipe quantities 1/2; February forecast persists
50/100 with the documented December/January history and supplier lead time.
Rendered restricted-user Dashboard redirect passed in a focused follow-up.
Owned DB/Redis cleanup is complete. See the report for exact browser coverage.

Final consolidated toolbar additional UIT remains skipped. This original focused
review did not certify the entire branch. Subsequent independent whole-range
review and closure of the two frontend findings are recorded in
[current security evidence](2026-10-03-fg-continuation-security-evidence.md).
The frozen-install failure on PR #59's earlier head was reproduced and fixed
with Bun 1.3.14. User authorized delivery; newly pushed CI must pass before merge.
See
[verification and environment incident](../../testing/fg-builder-uit.md).

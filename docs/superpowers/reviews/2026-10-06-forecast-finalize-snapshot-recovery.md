# Forecast finalize snapshot recovery

Cause: old Percentage drafts had null snapshots, and finalization changed only
status. The mapper then correctly marked finalized snapshot history unavailable.
A scoped integration regression failed (EDAR expected 60, received null/0).

Fix: the existing locked transaction captures displayed Master percentages for
DRAFT/ADJUSTED Percentage rows in one parameterized batch UPDATE. Finalized rows
are excluded, preserving idempotency, Forecast quantities and Safety Stock.
No schema migration, per-FG database query, auth or queue change.

Whole-period state: shared optional list metadata period_finalized is computed
by one aggregate, using the exact General/Others finalization scopes regardless
of pagination/search/status filters. Existing count guard increased from eight
fixed reads to nine; the one-row versus many-row equality assertion remains.
CSV skips this extra UI-state aggregate. FG/Others primary buttons use server
metadata to disable and show Sudah Finalized.

Local September recovery: the user explicitly confirmed Master parameters had
not changed after finalization. Exactly 14 local erp_v1 September 2026 rows had
all three snapshots null. The repair backed up rows, guarded IDs/status/period,
timestamps and unchanged Master values, and updated only snapshot fields in one
transaction. Verification proved every other Forecast field remained equal;
no Safety Stock write was issued. A fresh service read confirms 14 available
snapshots and period_finalized=true. No automatic legacy backfill added.

Reviews: backend service/security and frontend code/security diff review found
no blocking issue. Existing finalized row locks and permission gates retained;
SQL values remain parameterized, aggregate count remains constant with FG count,
and shared response parsing validates the optional boolean. UI gating is not
entrusted with server authorization or finalized-write enforcement.

Verification so far: 258 backend tests passed on the four affected files;
one fixed-query-count assertion initially expected 8 and saw 9. Its scoped
rerun passes with the required aggregate explicitly counted and the unchanged
one-row/many-row equality assertion. Shared list/report tests: 6 passed.
Frontend service: 18 passed. Main list UI/button regression: 29 passed.
Shared/API check/typecheck and API build passed. Frontend conventions and architecture passed; first frontend typecheck found two unused imports and a duplicate query key in a test fixture. Those were fixed, frontend service tests rerun (18 passed), and scoped frontend typecheck passed. Frontend final build passed (exit 0). Security-quality, workflow and diff checks passed. Final status: PASS for the scoped change; interrupted/failed checks are excluded from pass evidence. Full unrelated suites were not rerun.
Browser remains excluded by user instruction; service-read proof is not browser proof.

Test database restored from task backup: pg_restore exit 0; Redis DB 1 has zero keys. September development snapshot recovery is retained.

# Candidate correction: monotonic version and DRAFT Work Order guard

Scope: apps/api (forecast/rm/internal/rm-work-order.shared.ts `saveCorrectionWithClient` / `deleteCorrectionWithClient` plus the new `lockDraftWorkOrder` / `lastCorrectionVersion` helpers; tests under src/test/forecast/rm and src/test/purchase/po/candidates; docs). Backend only; frontend and shared contracts untouched.
Skills: backend-security-review.
Review basis: bugfix/candidate-correction-version-draft-guard against main (3323dcba). Source: external review findings F1 (version reset after hard delete lets a stale `expected_version` act on a recreated proposal) and F2 (DELETE ignored Work Order status).

## Checklist results

Authorization: no new permission keys or routes. `PUT`/`DELETE .../:rm_slug/correction` stay behind `purchase:po:<category>:candidate-correction` and `assertCategoryPermission`; the RM bucket lock (`assertCandidateScope(..., "UPDATE")`) still runs before any correction read, so the new 400/404 answers are only reachable after the 403 scope check.
Input handling: unchanged Zod boundaries (`.strict()`, bounded month/year, `expected_version` int).
Raw SQL: the new Work Order lock is `Prisma.sql` with bound `rm_id`/`month`/`year` and fixed identifiers, identical in shape to the existing approve lock.
Transactions/concurrency: both correction writers now take the Work Order row `FOR UPDATE` inside the caller's transaction, after the RM row lock, in the same order as `approveWorkOrderWithClient` (RM → Work Order), so an approval cannot interleave with a correction write and lock order stays deadlock-free. The optimistic guard is strengthened: a recreated proposal's version continues from the highest `before.version`/`after.version` across all of the period's `CORRECTION_*` history rows (parsed with a type guard, `0` fallback); round-2 review F1 showed that picking the newest row by `created_at` (millisecond transaction-start timestamp) could tie or invert write order, so the lookup no longer depends on timestamps, so a stale pre-delete `expected_version` is rejected with 409 after delete→recreate instead of overwriting or deleting the new proposal (F1). Corrections require a DRAFT Work Order; APPROVED returns 400 and a missing Work Order 404, for both PUT and DELETE (F2), aligning the backend with the DRAFT-only candidate panel.
Data exposure: no response shape change. Error messages are generic Indonesian domain messages without identifiers.
Frontend: no change; the panel already sends `correction?.version ?? 0` and hides the correction step once APPROVED.

Findings: 0 open findings. F1 and F2 from the external review are remediated here; round-2 F1 (timestamp-ordered lookup) is remediated by the max-over-history change.
Remediation: `lockDraftWorkOrder` on both writers; `lastCorrectionVersion` on the create path; regression tests for delete → recreate → stale PUT/DELETE (409), tied/reversed history timestamps still continuing from the highest version, DELETE/PUT after APPROVED (400), PUT without Work Order (404).
Re-review: re-read `saveCorrectionWithClient`/`deleteCorrectionWithClient` after the change; lock order (RM → Work Order), the 403 → 404 → 400/409 ordering, and the single-transaction history write hold.
Status: PASS

Verification: apps/api `rm-forecast.work-order-correction.service.test.ts` + `buckets.routes.test.ts` 33/33 (4 new assertions red before the round-1 fix, the timestamp-tie test red before the round-2 fix, all green after); regression src/test/forecast/rm + src/test/purchase/po/candidates + po.routes 320/320; `tsc` 0 error; `check:conventions` 0 error, `check:arch` 21/21.

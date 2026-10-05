# Forecast percentage history review

Scope: apps/api/prisma Forecast model/migration; apps/api/src/modules/application/forecast run batch and response mapper; packages/shared/src/forecast schema/report; apps/web/src/features/forecast percentage table columns and regression tests.
Skills: backend-database, backend-service, backend-schema-dto,
backend-code-review, backend-security-review, frontend-code-review,
frontend-security-review, frontend-ui-design, verification-before-completion.

Findings: Finalized percentage display previously read mutable Master values. No unresolved security finding remains in the reviewed change; legacy missing snapshot history remains explicitly unavailable.
Remediation: Capture parameter snapshots within the existing guarded forecast batch, retain finalized-write protection, and display snapshot availability across table/report consumers. Details and verification follow.
Re-review: backend-security-review and frontend-security-review checked parameterized SQL, finalized guards, row locks, transaction boundaries, constant query count and unchanged authorization. Reviewed diff contains no new credential, permission, route or queue operation.
Status: PASS

## Findings and resolution

Changing EDAR from 60 to 70 after finalization changed the displayed historical
percentage because the mapper read current FG parameters. A failing integration
test reproduced that issue before snapshot persistence was added.

Run now captures ACUAN/EDAR/SAFETY in the same existing forecast batch and
transaction. The existing finalized upsert guard protects quantities and
snapshots. Safety Stock updates still use only actually affected Forecast keys.
No queries inside item loops, added database round trips, new auth path or new
queue operation. SQL remains a parameterized Prisma tagged template.

Nullable columns support legacy records without inventing historical values.
The optional shared boolean distinguishes missing legacy snapshots; table and
shared CSV/PDF projection show unavailable values. Zero EDAR/SAFETY and null
ACUAN remain valid. MODEL clears snapshots only when updating unlocked rows.

No new route, request, permission, environment variable or credential.
Existing finalized guards, row locks, transaction boundaries, unique period keys
and chunk sizes remain intact. Repeated runs cannot overwrite finalized rows.
No change to Need Produce, stock allocation, M1 selection or horizon persistence.

## Code Review Summary

No blocking issue found in the reviewed diff. Existing historical limitations
remain explicit: legacy percentage values cannot be reconstructed; legacy API
numeric fields retain master fallback and consumers must respect the false flag.

## Verification

Final-source shared suite: 473 passed, 0 failed. API full suite: 2,621 passed,
0 failed across 196 files, host-access run exit 0. All eight serialized API/frontend gates completed with exit 0. Focused integration verifies finalized
PERCENTAGE and MODEL origins across both engines, exact persisted Forecast and
Safety Stock equality, unlocked parameter refresh, selected anchor list/detail
and CSV snapshots. Mapper tests cover zero/null and legacy availability; frontend
column test verifies master percentages are not displayed for unavailable history.

Browser verification remains excluded by the user's instruction.

## Local database migration note

The first Prisma CLI deploy loaded development `.env` despite `NODE_ENV=test`.
It applied only the intended three nullable columns to local `erp_v1`; no stock
or forecast values were changed. This was disclosed during execution. Test
migration was subsequently deployed with explicit child environment and guards
for loopback `flamboyan_test`. Both local schemas now have the additive migration.
Test-data restoration follows completion of database tests, then reapplies only
the additive migration so test schema remains compatible with generated client.


Unfinalized DRAFT/ADJUSTED Percentage rows display current Master percentages,
including legacy rows without snapshots. Only FINALIZED Percentage rows select
stored parameter history and expose snapshot availability. Filtering another
month selects that month's status/history; table, CSV and PDF share this source.


Verification limitations: an interrupted sandbox run could not access local Redis;
its output is excluded from pass evidence. The host-access full suite completed
with exit 0 and 2,621 passing tests. No remote CI, deployment or browser pass is
claimed. A draft/read-source correction was followed by the fresh full API run.


Final status: PASS. API conventions/architecture and typecheck/build passed.
Frontend conventions/architecture/typecheck and production build passed.
Frontend logic: 855 passed; frontend UI: 805 passed.
Shared check/typecheck: 0 errors, 0 warnings. Security-quality, workflow and
parity scans passed. git diff --check passed. No code changed after these gates.
Test PostgreSQL data restored with pg_restore exit 0; Redis DB 1 has zero keys.
The additive snapshot migration was reapplied to the restored test schema.

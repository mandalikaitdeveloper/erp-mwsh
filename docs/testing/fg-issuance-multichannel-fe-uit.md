# FG Issuance Multi-channel Frontend UIT

Status: planned case matrix; **not executed**. User declined browser verification
at 21:17 WIB, 2026-10-07. Do not open browsers/start servers or mutate development
issuance for this scope. Future execution requires explicit authorization.

## Environment and fixtures

Route: `/inventory/issuance/fg/import`; API base:
`/api/app/inventory/issuance/fg/import`. Use separate authorized UIT PostgreSQL /
Redis pair and full app/worker processes if this matrix is later executed.
Credentials remain external; use existing login helper. Root assigns exclusive
resource ownership. Record exact test period, two FG codes, two active channel
codes, inactive channel, locked row, prior quantities and cleanup backup before
any write. Never assume seed examples equal current master data.

## Matrix

| ID | Actor/precondition | Actions | Observable UI/API proof | Write/cleanup |
| --- | --- | --- | --- | --- |
| FGI-01 | Authorized importer, two eligible FG/two active channels | Upload wide CSV, inspect preview, select period, execute | Correct SKU/channel/source-row entries, no channel picker, execute request omits channel_code, 201/202/200, four distinct saved pairs | Isolated period; restore fixture |
| FGI-02 | Existing nonzero pair, another channel and period | Upload blank/0/omitted channel cells | Blank/omitted qty unchanged; zero saved; other period unchanged; empty-cell and applied counts accurate | Isolated period; restore fixture |
| FGI-03 | Duplicate SKU, unknown/PENDING FG, invalid qty cells plus valid entry | Upload and inspect errors; execute valid subset | Indonesian per-entry errors, accurate valid/invalid summary; only valid entries saved | Isolated fixtures; restore |
| FGI-04 | Unknown/inactive/ALL/duplicate/empty/mixed headers | Upload each invalid file | Structural 400, clear error, no executable preview and no writes | No writes |
| FGI-05 | Malformed CSV/row width, header-only/all-empty, exceeded limits | Upload invalid/bounded files | 400/413 or zero-valid preview; execute disabled; limit error visible | No writes |
| FGI-06 | Legacy CODE,QTY file | Upload, choose channel and period, execute | Channel picker remains; selected channel_code in request; existing workflow/result compatible | Isolated period; restore |
| FGI-07 | Reference channel becomes inactive after preview | Execute/process queued import | Channel failure before writes; safe error/progress state; retry/back controls work | Authorized fixture state change; restore |
| FGI-08 | Existing locked pair; another writable pair | Execute wide file | Locked qty remains; other pair applied; warnings/applied/skipped match | Isolated lock fixture; restore |
| FGI-09 | Foreign/expired preview or duplicate execute | Fetch/execute owner and nonowner previews; concurrent submit | Owner isolation 404/400, execution lock409, pending button disabled, no second job | Isolated users/jobs; cleanup |
| FGI-10 | Missing auth / import permission | Navigate/import and call endpoints | Auth guard/permission UX and actual 401/403 responses; no protected data leak | Read-only |
| FGI-11 | Completed import and list/rekap data cached | Return to list/rekap; reload | Correct selected period/channel quantities, invalidated cache, retained data after reload | Fixture write already owned FGI-01 |
| FGI-12 | Loading/error/failed/no-result/unknown state | Observe/retry/back | Clear actionable status, safe IMPORT_FAILED, no fabricated ALL summary | Controlled isolated jobs; cleanup |
| FGI-13 | Desktop 1440px / mobile 390px, keyboard | Upload/preview/submit navigation and horizontal table scroll | All columns/actions reachable, labels/focus readable, no clipped errors, no page overflow | Read-only preview |
| FGI-14 | Retry after first chunk committed (>500 entries) | Retry same import | Replacement idempotency across chunks, distinct channel pairs preserved, no qty accumulation | Dedicated large fixture; restore |
| FGI-15 | Authorized writer; today in month M (Asia/Jakarta) | Open Pengeluaran FG → Catat, Kunci, and Import preview; open each period picker | Default period is M−1; months after M−1 and the next-year button are disabled; the list filter pickers stay unlimited; the default list range is the 7 months that end at M−1 (plan `docs/plans/2026-11-12-issuance-period-closed-month.md`) | Read-only |
| FGI-16 | Same as FGI-15, Pengeluaran RM | Repeat FGI-15 on the RM screens | Same as FGI-15 | Read-only |
| FGI-17 | API client sends month M or later | `PUT /issuance/{fg,rm}`, `POST .../lock` (lock and unlock), `POST .../import/execute` | 400 `PERIOD_NOT_CLOSED`, message `Periode hanya boleh sampai bulan lalu`; no row written; no import lock taken | No writes |

For every executed case capture URL, viewport, relevant request URL/body/status,
rendered result, console/page errors, exact fixture before/after and cleanup.
Use one browser/server lifecycle and rerun only affected cases after diagnosis.

## Sign-off

| Evidence | State |
| --- | --- |
| Browser/visual matrix | Skipped — explicit user instruction |
| Unit/integration tests | See implementation verification report |
| Business acceptance | Approved design; runtime acceptance not asserted |

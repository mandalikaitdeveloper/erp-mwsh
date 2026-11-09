# Plan: PO quantity below the Work Order, with a gap marker in Forecast RM

Date: 2026-11-06 · Branch: `feature/po-wo-qty-gap` (flow §2.0) · Tier: Standard
Modules: [purchase / wo-single-approval](../modules/purchase/wo-single-approval/README.md), [forecast](../modules/forecast/README.md)

## Change brief

The PO form refuses a line whose `Qty Pesan` is below the total Work Order allocation
(`apps/web/src/features/purchase/po/components/form/po.form.schema.ts:71`). The user decision of
2026-11-06 removes that block. The PO keeps the ordered quantity as the user typed it. The Work
Order row never changes. Forecast RM marks the Open PO cell of a month when the PO quantity
of that month's Work Order differs from the Work Order quantity.

Non-goals: no change to the Work Order rows, to the amend drawer, to "Tambah ke PO", to the
CSV/print report of Forecast RM, or to the BR6 reason rule.

### Design note

- **Approach, PO form (fe only).** When `ordered_qty` < Σ `allocated_qty`, the payload builder
  cuts the allocations down to `ordered_qty`, newest Work Order first (highest `work_order_id`),
  and drops an allocation that reaches 0. Then `manual_qty` = 0. This is the same cut order as
  the quantity amend (wo-single-approval Decisions 2026-11-04). The form shows an info hint,
  not an error. See N1.
- **Approach, gap marker (contract + be + fe).** The Forecast RM read path returns, per RM,
  the months in the Open PO window where an `APPROVED` Work Order and its PO quantity differ.
  PO quantity = Σ (`allocated_qty` − `cancelled_qty`) over the approved POs: status `ORDERED`,
  `PARTIALLY_RECEIVED`, or `RECEIVED`. `DRAFT` and `PENDING_APPROVAL` are not orders yet, and
  `CANCELLED` is void. This is `OPEN_PO_STATUS` (`rm-open-po.shared.ts:10`) plus `RECEIVED`, so a
  fully received PO still covers its Work Order. A Work Order with PO quantity 0 has no marker:
  "no PO yet" already shows as "Perlu beli" and as a PO candidate. A gap = PO quantity > 0 and
  PO quantity ≠ Work Order quantity. See N2.
- **Permissions.** None new. The field rides on the existing Forecast RM read endpoints.
- **Data change.** None. No Prisma schema or migration. Inspected models: `RMWorkOrder`
  (`rm_id`, `month`, `year`, `quantity`, `status`), `PoWorkOrderAllocation` (`work_order_id`,
  `po_item_id`, `allocated_qty`, `cancelled_qty`).
- **Contract change.** Additive optional field `work_order_po_gaps` on `ResponseForecastRmSchema`
  (not `.strict()`, L034 does not apply): `{ month, year, work_order_quantity, po_quantity }[]`,
  max 36, sparse (gap months only).

### Codebase findings

| Finding | Evidence |
|---|---|
| Only the frontend blocks Qty < allocation | `po.form.schema.ts:71` |
| The payload sends `manual_qty = ordered − allocated`; a negative value fails the contract (`manual_qty` nonnegative) | `po-form-payload.ts:60`, `packages/shared/src/purchase/po/po.schema.ts:108` |
| The server needs `ordered = manual + Σ allocated` | `po.service.ts:953` |
| BR6 already allows a partial take (80 of 100) with a reason | `docs/modules/purchase/wo-single-approval/README.md` BR6 |
| Open PO monthly buckets open quantity by `po_date` month, window −`OPEN_PO_HISTORY_MONTHS` … +12 | `rm-forecast.read.shared.ts:68` |
| The read path loads only the anchor-month Work Order | `rm-forecast.read.shared.ts:484` |
| `feature/prodev-new-launching` (not merged) edits `rm-forecast.read.shared.ts`, `rm-forecast.schema.ts`, `recommendation-columns.tsx` | `git diff main...feature/prodev-new-launching` |

Risks:
- **[Likely]** The cut leaves the rest of the Work Order open. It appears again as a PO candidate.
  This follows from "WO does not change"; the gap marker shows it.
- **[Certain]** Merge conflict with the prodev branch in three files (small, additive). Merge or
  rebase after prodev lands. T1 places the new field away from `prodev_reservation`.
- The marker sits on the Open PO cell of the Work Order month. User decision 2026-11-06: the
  Work Order of month M is ordered by the POs of month M ("WO Januari sudah pasti untuk PO
  Januari"), so the Work Order month and the `po_date` month of the Open PO cell are the same
  month. The code does not enforce this (`validateDraftItems` checks no month). If a PO of
  another month covers the Work Order, it still counts for the Work Order month (N2). A gap
  month without a visible Open PO cell shows no marker.

## Tasks

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | contract | shared contract | `packages/shared/src/forecast/rm/rm-forecast.schema.ts`, `packages/shared/src/forecast/rm/rm-forecast.schema.test.ts` | `backend-endpoint`, `backend-testing` | H01, H06 | `cd packages/shared && bun test src/forecast/rm/rm-forecast.schema.test.ts` (new cases fail first: accepts gaps, rejects negative qty, max 36); `bun run --cwd packages/shared gate` | – |
| T2 | be | service | `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts`, `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.mapper.utils.ts`, `apps/api/src/test/forecast/rm/rm-forecast.read.shared.test.ts`, `apps/api/src/test/forecast/rm/rm-forecast.mapper.test.ts` | `backend-database`, `backend-testing` | D04, D07, D09, A05 | `bun run --cwd apps/api test src/test/forecast/rm/rm-forecast.read.shared.test.ts` fails first on: WO 100 + allocation 40 → gap `{100, 40}`; equal → no entry; `CANCELLED`, `DRAFT`, and `PENDING_APPROVAL` POs not counted; `RECEIVED` PO counted; PO quantity 0 → no entry; allocation `cancelled_qty` subtracted; `DRAFT` WO ignored; month outside the window ignored; list and single-RM read both return it. One batched query, no `await` in a loop (see N2) | T1 |
| T3 | fe | form | `apps/web/src/features/purchase/po/components/form/po-form-payload.ts`, `apps/web/src/features/purchase/po/components/form/po.form.schema.ts`, `apps/web/src/features/purchase/po/components/form/po-line-editor.tsx`, `apps/web/src/test/purchase/po/form/po-form-wo-cut.test.ts` | `frontend-forms`, `frontend-testing` | FF01, FD01 | `bun run --cwd apps/web test:logic src/test/purchase/po/form/po-form-wo-cut.test.ts` fails first on: ordered 50 000 with one allocation 500 000 → allocation 50 000, `manual_qty` 0; two WOs (id 7: 30, id 9: 40), ordered 50 → id 9 cut to 20, id 7 stays 30; ordered 20 → id 9 dropped, id 7 = 20; ordered ≥ allocated → unchanged; schema no longer raises "Qty Pesan tidak boleh lebih kecil…". `visual: PO form line hint` (see N1) | – |
| T4 | fe | ui | `apps/web/src/features/forecast/rm/components/recommendation-columns.tsx`, `apps/web/src/features/forecast/rm/components/work-order-po-gap.ts`, `apps/web/src/test/forecast/rm/work-order-po-gap.test.ts`, `apps/web/src/test/forecast/rm/components/recommendation-columns.test.tsx` | `frontend-ui`, `frontend-testing` | FU01, DS-N04, FD01 | `bun run --cwd apps/web test:logic src/test/forecast/rm/work-order-po-gap.test.ts` (gap lookup per month, label text; fails first); `bun run --cwd apps/web test:ui src/test/forecast/rm/components/recommendation-columns.test.tsx` (cell has the marker and its accessible label only in a gap month); `visual: Forecast RM rekomendasi, Open PO cell` (see N3) | T1 |
| T6 | be | endpoint (bugfix) | `apps/api/src/modules/application/purchase/po/po.route.ts`, `apps/api/src/test/purchase/po/po.routes.test.ts` | `bug-fix`, `backend-endpoint`, `backend-testing` | A01, H02 | `bun run --cwd apps/api test src/test/purchase/po/po.routes.test.ts` fails first: POST create and PUT replace of a draft without `destination_warehouse_slug` return 400 `VALIDATION_ERROR` today; after the fix they return 201 and 200. A warehouse in trash or without a destination kind is still refused (existing tests stay green). See N4 | – |
| T7 | fe | ui (fix) | `apps/web/src/features/purchase/po/components/form/po-line-editor.tsx`, `apps/web/src/test/purchase/po/form/` | `frontend-ui`, `frontend-testing` | FU01 | Hint shows the formatted quantity (`5.000`, the formatter the line already uses), not `5000`. `visual: PO form line hint` (Playwright run of the coordinator) | T3 |
| T5 | docs | docs | `docs/modules/purchase/wo-single-approval/README.md`, `docs/modules/forecast/README.md`, `docs/plans/2026-11-06-po-wo-qty-gap.md` (ledger) | `module-documentation` | – | Decision 2026-11-06 recorded in wo-single-approval Decisions; Forecast RM gap marker rule recorded with status `implemented`; links resolve; runs before the CODE review | T2, T3, T4, T6, T7 |

Notes:
- N1: The cut lives only in `toPurchaseOrderRequest`; the server rule `ordered = manual + Σ allocated`
  stays. The line editor shows a muted hint under `Qty Pesan` when ordered < allocated:
  "Alokasi Work Order dipotong menjadi <ordered>. Sisa Work Order tetap terbuka." The BR6 reason
  field keeps its current behavior (`lineReasonKind`).
- N2: One raw SQL query per read: `rm_work_orders` (status `APPROVED`, `rm_id = ANY(...)`, month
  in the Open PO window) JOIN the allocation sum per Work Order (PO status `IN ('ORDERED', 'PARTIALLY_RECEIVED', 'RECEIVED')`),
  keep rows where the sum > 0 and the sum ≠ `quantity`. Tagged template only (`Prisma.sql`). The forecast module
  writes its own query; it does not import the purchase service (no cross-feature service import).
- N3: The marker uses warning tokens from `src/styles.css` (border + small "≠ WO" pill) on the
  existing Open PO button. A tooltip (shadcn `Tooltip`, no `title`) and the `aria-label` say
  "PO <po> · WO <wo> · selisih <po − wo>". The cell click behavior does not change.
- N4: Bug found in the T3 visual check (2026-11-06). Hotfix `9cec12c0` (2026-11-04) made an unset destination
  warehouse optional in the service, the web form, and `@erp/shared`, but `po.route.ts:60` and `:76` still list
  `destination_warehouse_slug` in `.required(...)`. A draft from "Tambah ke PO" without a warehouse cannot be saved
  (PUT 400). User decision 2026-11-06: fix it on this branch. Remove the key from both `.required(...)` lists only.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | claude:sonnet subagent | `feature/po-wo-qty-gap` | `packages/shared/src/forecast/rm/` | `apps/web/`, `apps/api/src/` |
| be | claude:sonnet subagent | `feature/po-wo-qty-gap` | `apps/api/src/modules/application/forecast/rm/internal/`, `apps/api/src/test/forecast/rm/`, T6: `apps/api/src/modules/application/purchase/po/po.route.ts`, `apps/api/src/test/purchase/po/po.routes.test.ts` | `apps/web/`, `packages/` |
| fe | claude:sonnet subagent | `feature/po-wo-qty-gap-fe` (worktree `../ERP-FLAMBOYAN-po-wo-qty-gap-fe`), merged with `--no-ff` | `apps/web/src/features/purchase/po/components/form/`, `apps/web/src/features/forecast/rm/components/`, `apps/web/src/test/purchase/po/form/`, `apps/web/src/test/forecast/rm/` | `apps/api/`, `packages/` |
| docs | claude:opus-5.5 (plan owner, coordinator) | `feature/po-wo-qty-gap`, after T2–T4 | `docs/modules/purchase/wo-single-approval/README.md`, `docs/modules/forecast/README.md`, this plan's ledger | `apps/*/src/`, `packages/` |

## Execution Context

- Execution mode: `1` (Full execution), user approval 2026-11-06
- Transport: `inline` (coordinator: this session; executors run as in-session Agent subagents, `model: sonnet`)
- Orchestrator: `none`
- Doc author: `claude:opus-5.5`
- Doc reviewer: `codex:gpt-6-luna` effort `medium`
- Main executor (contract + be): `claude:sonnet` subagent (user choice 2026-11-06)
- Parallel executors (fe, be-<module>, or `none`): fe = `claude:sonnet` subagent (user choice 2026-11-06)
- Code reviewer: `codex:gpt-6-luna` effort `medium`
- Review cap: `5`
- Finish: `stop before push`
- GitHub tracking: `no`
- Team mode: `solo`
- Contract SHA: `PENDING` (T1 commit; the fe worktree forks from it)
- Fork SHA (track worktrees start here): `PENDING` (= Contract SHA)
- Base commit: `4d3bb092` (main)
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): contract + be in `../ERP-FLAMBOYAN-po-wo-qty-gap` (`feature/po-wo-qty-gap`): dev `flamboyan_po_wo_gap` (`REDIS_DB` 7), test `flamboyan_po_wo_gap_test` (`REDIS_DB` 6), no server. fe in `../ERP-FLAMBOYAN-po-wo-qty-gap-fe` (`feature/po-wo-qty-gap-fe`): Vitest only, no database, no server

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| task | T1 | claude:sonnet | 8b6d2810 → 029170dd | `cd packages/shared && bun test src/forecast/rm/rm-forecast.schema.test.ts`; shared gate; api gate; check:parity | 1 (RED) → 0; 0; 0; 0 | RED: field stripped (`undefined`); GREEN 27 pass. Worker web typecheck exit 2 (32 errors in ../api/src) was L024 (no dist); coordinator: after `apps/api build` in the fe worktree, web typecheck 0. no lesson (L024 covers it) |
| task | T2 | claude:sonnet | 029170dd → 49ab1bef | `bun run --cwd apps/api test src/test/forecast/rm/`; api gate; api build + web typecheck; check:parity | baseline 1 → 0; RED 1 (4 fail) → 0; 0; 0; 0 | Baseline failed `TableDoesNotExist`: `test:setup` migrates only `flamboyan_test` → L091; GREEN 505 pass. Worker did not read backend-database/SKILL.md in full (deviation, reported) |
| security | be | claude:sonnet | 49ab1bef → 73c20c5c | backend-security-review on `029170dd..49ab1bef` | 0 | `docs/reviews/2026-11-06-po-wo-qty-gap-be-security.md`, Status: PASS, L1 low accepted |
| task | T3 | claude:sonnet | 029170dd → b9a99ecf | `test:logic src/test/purchase/po/form/po-form-wo-cut.test.ts src/test/purchase/po` | 1 (RED, 5 of 6) → 0 | GREEN 362 tests; cut in integer cents, newest WO first |
| task | T4 | claude:sonnet | b9a99ecf → c1045573 | `test:logic src/test/forecast/rm/work-order-po-gap.test.ts`; `test:ui .../recommendation-columns.test.tsx` | 1 (RED) → 0; 1 (RED, cell reverted) → 0 | 3 logic, 19 UI tests; web gate 0 (2187); test:ui forecast/rm 145, purchase/po 365 |
| security | fe | claude:sonnet | c1045573 → 1993d795 | frontend-security-review on `029170dd..c1045573` | 0 | `docs/reviews/2026-11-06-po-wo-qty-gap-fe-security.md`, Status: PASS, no findings |
| merge | main | claude:opus-5.5 | 73c20c5c → 98e286a0 | `git merge --no-ff origin/main` (prodev PR #216); migrate deploy on worktree dev and test DBs | 0 | One conflict in `rm-forecast.read.shared.test.ts`: raw query count 7 + 7 → 8 (Prodev supply + WO gap) |
| merge | fe | claude:opus-5.5 | 98e286a0 → 886c39e9 | `git merge --no-ff feature/po-wo-qty-gap-fe` | 0 | No conflict |
| verify | merged | claude:opus-5.5 | 886c39e9 | `bun run --cwd apps/api test src/test/forecast/rm/`; api build; web gate; `test:ui src/test/forecast/rm src/test/purchase/po`; `bun run check:security` | 0; 0; 0; 0; 0 | 537 pass; 2326 tests; 538 tests; security-quality PASS (21 files, 2 scopes) |
| task | T2 fix | claude:sonnet | 83eff149 → 72014dd1 | read test; api gate; `bun run --cwd apps/api test src/test/forecast/rm/`; check:parity | 1 (RED) → 0; 0; 0; 0 | User decision: only General WOs (`prodev_projection_id IS NULL`); 538 pass; be security Re-review appended, PASS. First launch stopped on an API rate limit with no change; resumed |
| visual | T3, T4 | claude:opus-5.5 | 72014dd1 | Playwright on worktree dev servers (:3000, :3001), dev DB `flamboyan_po_wo_gap` cloned from `flamboyan` + WO Oct 25000 / Nov 20000 and one allocation | 0 | Open PO Oct marker + tooltip "PO 10.000 · WO 25.000 · selisih -15.000" at 1440 and 390 (`/tmp/po-wo-qty-gap/visual/hover-1440.png`, `hover-390.png`); draft edit at 5000: hint shown, old error gone (`form-hint-1440.png`), payload ordered 5000 / manual 0 / allocation 5000; PUT 400 `destination_warehouse_slug` → N4, T6; with a warehouse: 200, DB allocation 5000, WO 20000 unchanged. Hint shows `5000` unformatted → T7 |
| task | T6 | claude:sonnet | c8d8cfb4 → 796e6ae0 | `bun run --cwd apps/api test src/test/purchase/po/`; api gate; check:parity | RED 1 (2 fail, 400) → 0; 0; 0 | 711 pass. Root cause `po.route.ts:60`/`:76` `.required(...)` (N4). Removed the old route test that asserted the 400 (it encoded the bug); be security T6 section PASS. no lesson (one-off miss of hotfix 9cec12c0) |
| task | T7 | claude:sonnet | c8d8cfb4 → 1b9c7b86 | web gate; `test:ui src/test/purchase/po` | 0; 0 | 387 tests; hint uses `formatQuantity` |
| merge | fe | claude:opus-5.5 | 796e6ae0 → 45be7a16 | `git merge --no-ff feature/po-wo-qty-gap-fe` | 0 | No conflict |
| visual | T3, T6, T7 | claude:opus-5.5 | 45be7a16 | Playwright, restarted worktree API; draft without a warehouse, Qty Pesan 4000 | 0 | Hint "dipotong menjadi 4.000"; PUT 200; DB: no warehouse, ordered 4000, manual 0, allocation 4000, WO 20000 APPROVED unchanged |
| task | T5 | claude:opus-5.5 | 45be7a16 → T5 commit | `git diff --check`; links checked by path | 0 | wo-single-approval Decisions 2026-11-06, forecast README row + Decision, PRD row `implemented` |
| review | CODE r1 | codex:gpt-6-luna | a1fe0a7a | `codex exec -s read-only` on `4ff6cbce..a1fe0a7a` | 0 | APPROVED, no finding: `docs/reviews/2026-11-06-po-wo-qty-gap-code-branch-r1.md` |
| verify | finish | claude:opus-5.5 | 7af8290a | check:bun; prisma validate + migrate status (dev, test); api gate; shared gate; `bun run --cwd apps/api test`; api build; web gate; `test:ui`; verify-greps; postman:validate; lessons check | 0 each | API 4802 pass / 0 fail (361 files); shared 1123 pass; web gate 2326; web UI 1520 (194 files); verify-greps no hit; lessons ok (Fold due: 22 active) |
| docs | UIT | claude:opus-5.5 | 7af8290a → finish commit | `docs/testing/po-wo-qty-gap-fe-uit.md` | 0 | U-01..U-05 Pass (system account), U-06..U-08 Not run |
| review | CODE r2 | codex:gpt-6-luna | a256c6e1 | `codex exec -s read-only` on `a1fe0a7a..a256c6e1` (docs only) | 0 | APPROVED, no finding: `docs/reviews/2026-11-06-po-wo-qty-gap-code-branch-r2.md` |

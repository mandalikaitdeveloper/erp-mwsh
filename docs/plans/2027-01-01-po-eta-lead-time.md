# Plan: PO arrival estimate by lead time segments

Date: 2027-01-01 · Branch: `feature/po-eta-lead-time` (flow §2.0) · Tier: Standard
Modules: [purchase/po-eta-lead-time](../modules/purchase/po-eta-lead-time/README.md)

## Change brief

- Each item line of the PO detail keeps `Estimasi Tiba` = PO date + master lead time and shows `LT <n> hari`
  ([README BR1](../modules/purchase/po-eta-lead-time/README.md#business-rules)).
- A full-width strip under each item row shows four segments in days with their source: Approval, Menunggu Pembayaran,
  Produksi, Pengiriman, then the total and `Estimasi Tiba Rinci` (BR2–BR8, [ui.md](../modules/purchase/po-eta-lead-time/ui.md)).
- Sources in order: actual dates, Purchase entries on PO Tracking, supplier history, else empty with a note (BR5, BR6, BR7).
- The PO print adds `LT <n> hari` and `Rinci <date>` to the item detail text; no segment (BR9).
- The API adds two optional fields to the item line of `GET /api/app/purchase/po/:slug` only
  ([api.md](../modules/purchase/po-eta-lead-time/api.md)); the chain is a pure function over four batched reads
  ([flow.md](../modules/purchase/po-eta-lead-time/flow.md)).
- Inspected models: `PurchaseOrder` (`created_at`, `ordered_at`), `PurchaseOrderPaymentTerm` (`due_date`, `sort_order`),
  `PurchaseTrackingProduction`, `PurchaseTrackingShipment`, `PurchaseTrackingShipmentItem`, `ItemSupplier.lead_time`
  (`apps/api/prisma/schema.prisma`). They hold every needed value: no schema change and no migration (flow §6.2 step 1).
- Non-goals: the master lead time value, the RM forecast safety stock, the PO ETA of PO Tracking, the PO list
  `Estimasi Selesai`, the PO date (po-date-lock, branch `feature/po-date-created-day`).

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA. One holder holds every position (team mode).

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | mikaeladityan.99 | T1–T3 | Ready stop passed; SA hand-off note in the README `## Ready` | ARC (mikaeladityan.99) |
| ARC | mikaeladityan.99 | T4–T6, T15–T16 | Start bundle approved, `self-review ARC` row, contract SHA (T4). Records: module docs `implemented`, PRD row `qa` (T15) | BE, FE (mikaeladityan.99); after T16: QA |
| BE | mikaeladityan.99 | T7–T10 | `be` tasks in the ledger, affected tests and API type check green, security evidence, track merged into the branch | ARC (records) |
| FE | mikaeladityan.99 | T11–T14 | `fe` tasks in the ledger, affected tests and web type check green, security evidence, track merged into the branch | ARC (records) |
| QA | mikaeladityan.99 | T17–T20 | CODE branch review `APPROVED`, QA report PASS, live QA on the branch, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in `branch-finish` §2. It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/purchase/po-eta-lead-time/README.md`, `docs/modules/purchase/po-eta-lead-time/ui.md` | `feature-discovery`, `module-documentation` | – | Ready stop recorded (`3e6b12d28`); design commit `84fa79e15` | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`, copied from the SA hand-off note: every BR has an AC, every AC has a negative or boundary case, every `Elements` row names its source | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off note in README `## Ready`; next ARC. SA stops | T2 |
| T4 | contract | ARC | shared contract | `packages/shared/src/purchase/po/po.schema.ts`, `packages/shared/src/purchase/po/po.arrival-segments.schema.test.ts` | `backend-endpoint`, `backend-testing` | H01, H06 | See N1. Additive only (L212). New cases fail first: the item line parses without both fields; parses with `lead_time_days` 45 and a full `arrival_segments`; refuses a negative `days` and an unknown source. `cd packages/shared && bun test src/purchase/po/po.arrival-segments.schema.test.ts`; `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` (L247) | T5 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist, every field in `api.md` has a consumer in `ui.md`, `references/plan-checks.md` greps | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Contract SHA in `Execution Context`; next BE and FE. ARC stops until T10 and T14 | T4, T5 |
| T7 | be | BE | service | `apps/api/src/modules/application/purchase/internal/po-arrival-segments.shared.ts`, `apps/api/src/test/purchase/po/po.arrival-segments.chain.test.ts` | `backend-endpoint`, `backend-testing` | T11, D09 | See N2. Pure unit tests fail first, one case per AC2–AC7, AC10, AC11, AC13, AC14, AC15, AC17 and BR7 exception (ATA without production finish) and BR10 (negative span shows 0). `bun run --cwd apps/api test src/test/purchase/po/po.arrival-segments.chain.test.ts`; `bun run --cwd apps/api typecheck` | T6 |
| T8 | be | BE | service | `apps/api/src/modules/application/purchase/internal/tracking-history.shared.ts`, `apps/api/src/modules/application/purchase/internal/tracking-auto-start.shared.ts`, `apps/api/src/modules/application/purchase/internal/purchase-order.mapper.shared.ts`, `apps/api/src/modules/application/purchase/po/po.service.ts`, `apps/api/src/test/purchase/po/po.arrival-segments.detail.test.ts` | `backend-endpoint`, `backend-database`, `backend-testing` | D09, S05, T11 | See N3. New cases fail first against the test database: AC8 (production history 20 and 25 days gives 23 `HISTORY`), AC9 (no history gives `null` production and `null` total), AC12 (shipping history 14 and 17 gives 16 `HISTORY`), AC16 (no shipping history gives `null` shipping, `estimated_arrival_date` kept), AB2 (history of another supplier is not read), AB3 (a PO with 5 items runs the same number of queries as a PO with 1 item), AC1 (`lead_time_days` 45 and `estimated_arrival_date` 2027-02-19), a list row has no `arrival_segments`. The auto-start cases of termin-tracking BR15 and BR16 stay green. `bun run --cwd apps/api test src/test/purchase/po/ src/test/purchase/tracking/`; `bun run --cwd apps/api typecheck` | T7 |
| T9 | be | BE | self-review | – | `backend-security-review` | S05, D09 | Affected tests and `bun run --cwd apps/api typecheck` green; security evidence file `docs/reviews/2027-01-01-po-eta-lead-time-be-security.md`; AB1–AB3 named with their tests; ledger row `self-review BE` | T8 |
| T10 | be | BE | hand-off | – | none (hand-off) | – | Track branch `feature/po-eta-lead-time-be` merged into the branch with `git merge --no-ff` (O7); next ARC for records. BE stops | T9 |
| T11 | fe | FE | ui | `apps/web/src/features/purchase/po/po-arrival-segment-text.ts`, `apps/web/src/features/purchase/po/components/po-arrival-segments.tsx`, `apps/web/src/features/purchase/po/components/po-detail-items.tsx`, `apps/web/src/features/purchase/po/components/po-lines-table.tsx`, `apps/web/src/test/purchase/po/po-arrival-segment-text.test.ts`, `apps/web/src/test/purchase/po/components/po-arrival-segments.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-testing` | DS-F, FT02, F001 | See N4. New cases fail first: logic, each source maps to its label (`Aktual`, `Batas Ordered`, `Jatuh Tempo`, `Tanpa termin`, `Input Purchase`, `Histori`) and `null` to the note; UI, AC1 (`19 Feb 2027` and `LT 45 hari` in the `Estimasi Tiba` cell), AC15 (strip reads 7, 3, 23, 16 hari, `Total 49 hari`, `23 Feb 2027`), AC9 and AC16 (`—`, the note, "Belum lengkap"), the strip renders in the summary and in `Lihat Rincian` of the detail, and not in the list items dialog. `bun run --cwd apps/web test:logic src/test/purchase/po`; `bun run --cwd apps/web test:ui src/test/purchase/po`; `bun run --cwd apps/web typecheck`; visual: `/purchase/po/$slug` at 1440 px and 368 px (L331) | T6 |
| T12 | fe | FE | ui | `apps/web/src/features/purchase/po/components/po-print.ts`, `apps/web/src/test/purchase/po/po-print-preview.test.ts` | `print-report`, `frontend-testing` | DS-P01 | See N5. New cases fail first: AC18 (detail text `19 Feb 2027 · LT 45 hari · Rinci 23 Feb 2027`, no segment name), AC19 (global date and `LT <n> hari` only), the header `Estimated Arrival Date` keeps the global date. `bun run --cwd apps/web test:logic src/test/purchase/po`; `bun run --cwd apps/web typecheck` | T11 |
| T13 | fe | FE | self-review | – | `frontend-security-review` | – | Affected tests and web typecheck green; security evidence file `docs/reviews/2027-01-01-po-eta-lead-time-fe-security.md`; each `ui.md` `Elements` row and permission matrix line checked against the component (L230); ledger row `self-review FE` | T12 |
| T14 | fe | FE | hand-off | – | none (hand-off) | – | Track branch `feature/po-eta-lead-time-fe` merged into the branch with `git merge --no-ff` (O7); next ARC. FE stops | T13 |
| T15 | docs | ARC | docs | `docs/modules/purchase/po-eta-lead-time/`, `docs/modules/purchase/termin-tracking/README.md` (BR16 reader note), `docs/modules/README.md`, `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | – | Status `implemented` in the module docs; PRD row `qa` with `Next: QA`; the Postman detail example shows both new fields; `bun run --cwd apps/api postman:validate`; committed before the CODE branch review | T10, T14 |
| T16 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; next QA. ARC stops | T15 |
| T17 | qa | QA | black box | `docs/qa/2027-01-01-po-eta-lead-time.md` → Black box | `frontend-testing`, `backend-testing` | – | One BB case per AC1–AC19 with negative and boundary cases; live QA in the Orca browser by a Haiku subagent at 1440 px and 368 px on a PO with tracking data seeded in the QA database; every row PASS | T16 |
| T18 | qa | QA | white box | `docs/qa/2027-01-01-po-eta-lead-time.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR1–BR10 with `path:line` and its test; both security evidence files PASS; CODE branch review `APPROVED` | T16 |
| T19 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`: every AC has a BB case, every BR has a WB row, every finding has a status; QA final review round `APPROVED` | T17, T18 |
| T20 | qa | QA | hand-off | `docs/qa/2027-01-01-po-eta-lead-time.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish` (push + draft PR + CI), end stop to the user | T19 |

Notes:
- N1 (T4): the item line schema has `estimated_arrival_date: zDate.nullable()` at `po.schema.ts:535`. T4 adds, right after it,
  `lead_time_days: z.number().int().nonnegative().nullable().optional()` and `arrival_segments: PurchaseOrderArrivalSegmentsSchema.nullable().optional()`.
  It also exports `PurchaseOrderArrivalSegmentSourceSchema` (`z.enum`) and the DTO types. Both fields are optional, so every
  reader that builds an item line (list, lines feed, replay snapshots) still compiles without a change (L212). The lines feed
  `line` shape (`po.schema.ts:1000-1015`, `.strict()`) stays unchanged: the fields go only into the detail item line.
- N2 (T7): a pure function `arrivalSegmentsOf(input)` with no database access. Input: `created_at`, `ordered_at`, the first term
  `due_date` (lowest `sort_order`) or `null`, the production row (actual start, actual finish, `production_days`) or `null`,
  the shipments of the item (`shipped_on`, `eta_date`, `arrived_on`), the production history days or `null`, the shipping
  history days or `null`. Output: the `arrival_segments` DTO. Day arithmetic on Asia/Jakarta days: reuse `businessToday`-style
  day conversion from `@erp/shared` (`packages/shared/src/purchase/po/po-date-rule.ts:60-64`) or the existing
  `poCreatedDayInJakarta` logic; no second local time zone helper (DRY). The chain follows flow.md → Chain.
- N3 (T8): `historicalDaysByItem` (`tracking-auto-start.shared.ts:46-59`) moves to `tracking-history.shared.ts` as
  `productionHistoryDaysByItem(db, supplierId, itemIds)`, with the same SQL and bounds (`MIN_DAYS` 1, `MAX_DAYS` 999,
  `:10-11`). Its one caller, `startProductionOnFirstPayment` (`:69`), imports it (run `codegraph callers` first, L229). The new
  `shippingHistoryDaysBySupplier(db, supplierId)` returns `ROUND(AVG(arrived_on − shipped_on))::int` over shipments of POs of the
  supplier with both dates, spans 0..365 (termin-tracking BR26). The detail read (`po.service.ts:365-413`) adds two batched
  reads by `po_id` (production rows, shipment items with shipments) and the two history reads, then calls
  `arrivalSegmentsOf` per item. `PurchaseOrderItemPayload` (`purchase-order.mapper.shared.ts:30`) gets two optional fields; the
  mapper (`:305-308`) copies them and maps `lead_time` to `lead_time_days`. Raw SQL uses tagged templates only.
- N4 (T11): `po-detail-items.tsx:88` renders the `Estimasi Tiba` cell of the summary; `po-lines-table.tsx:139` renders the
  cell of `Lihat Rincian`. T11 adds `LT <n> hari` to both cells and one `PurchaseOrderArrivalSegments` row under each item row
  (a row with one cell spanning every column on `md` and up; a 2 × 2 grid below `md`). The list items dialog
  (`po-items-dialog.tsx:47`, `:78`) reads the same detail response, so the strip is opt-in: `PoDetailItems` passes it to both
  tables, the dialog passes nothing. Colors from `src/styles.css` tokens only (`text-muted-foreground`, `text-warning`). Keep
  each component at 400 lines or less.
- N5 (T12): the print line holds `arrival: formatPrintDate(item.estimated_arrival_date)` (`po-print.ts:61`) and renders it in the
  detail text (`:180`). T12 builds the detail text from the three parts of BR9. The revision print (`:441`) and the
  `Estimated Arrival Date` header (`:268-275`) keep the global date. Every value goes through `escapeHtml`.
- N6 (merge order with po-date-lock): `feature/po-date-created-day` also changes `po-print.ts` (the PO date, near `:55`),
  `po.service.ts` (draft create, near `:2409`), and `po.schema.ts` (a comment near `:250`). The branch that merges into
  `staging` second merges `staging` first and resolves the adjacent lines (`branch-finish` §2, L151).

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | ARC holder (orchestrator session) | `feature/po-eta-lead-time` | `packages/shared/src/purchase/po/` (T4) | `apps/web/`, `apps/api/src/` |
| be | BE holder (Sonnet executor) | `feature/po-eta-lead-time-be` | `apps/api/src/modules/application/purchase/`, `apps/api/src/test/purchase/` | `apps/web/`, `packages/` |
| fe | FE holder (Sonnet executor) | `feature/po-eta-lead-time-fe` | `apps/web/src/features/purchase/po/`, `apps/web/src/test/purchase/po/` | `apps/api/`, `packages/` |
| docs | ARC holder (orchestrator session) | `feature/po-eta-lead-time`, after the tracks merge | `docs/modules/`, `docs/prd/README.md`, Postman collection, the plan ledger | `apps/*/src/`, `packages/` |
| qa | QA holder (orchestrator session, Haiku for live QA) | `feature/po-eta-lead-time`, after the records commit | `docs/qa/2027-01-01-po-eta-lead-time.md`, its review records in `docs/reviews/`, the plan ledger | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Execution mode: `1` (Full execution; user 2027-01-01, start bundle)
- Transport: `orca` (this session has an Orca terminal; same as po-date-lock)
- Orchestrator: this session (claude:opus)
- Doc author: this session (claude:opus)
- Doc reviewer: codex:gpt-6-luna, effort high (`CODEX_HOME=~/.codex`, read-only)
- Main executor (contract): this session (claude:opus)
- Parallel executors: `be = claude:sonnet; fe = claude:sonnet` (user 2027-01-01: roster "Sama")
- Per-position fields: `SA executor = claude:opus (this session); Contract executor = claude:opus (this session); be run shape = one Sonnet worker, worktree; fe run shape = one Sonnet worker, worktree; Code reviewer (branch) = codex:gpt-6-luna high; QA final reviewer = codex:gpt-6-luna high`
- Code reviewer: codex:gpt-6-luna, effort high
- Review cap: 5
- Finish: push + draft PR + CI check
- GitHub tracking: no
- Team mode: team
- Positions: `SA=mikaeladityan.99; ARC=mikaeladityan.99; BE=mikaeladityan.99; FE=mikaeladityan.99; QA=mikaeladityan.99`
- QA report: `docs/qa/2027-01-01-po-eta-lead-time.md` (black box AC1–AC19, white box BR1–BR10)
- Contract SHA: `7c5b75070`
- Fork SHA (track worktrees start here): the contract-lock ledger commit after `7c5b75070`
- Base commit: `d284b821c` (origin/staging)
- Environment per track: be = worktree `../ERP-FLAMBOYAN-po-eta-lead-time-be`, dev DB `flamboyan_pel_be` (REDIS_DB 12), test DB `flamboyan_pel_be_test` (REDIS_DB 10), scoped serial test runs, no server; fe = worktree `../ERP-FLAMBOYAN-po-eta-lead-time-fe`, Vitest only, no database. Indexes 6 to 9 are used by other worktrees (checked 2027-01-02)

## Discovery

The module README holds the discovery: [README](../modules/purchase/po-eta-lead-time/README.md).

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:opus | 3e6b12d28 → 84fa79e15 | SA part A checklist (`feature-design` step 6) | 0 | README `## Ready` hand-off note: every answer in the docs, A1 and A3 as ASSUMPTION rows, A2 void, AC1–AC19 testable, `ui.md` has the Screen design decisions table |
| self-review ARC | – | claude:opus | 84fa79e15 | plan checklist; task table 20 rows × 9 columns; `path:line` of N1–N5 read in the code (`po.schema.ts:535`, `:1000-1015`, `tracking-auto-start.shared.ts:10-11`, `:46-59`, `po-detail-items.tsx:88`, `po-lines-table.tsx:139`, `po-print.ts:61`, `:180`, `:268-275`); test globs of `test:logic` and `test:ui` checked (L120) | 0 | every field in `api.md` has a consumer in `ui.md`; BR1–BR10 and AC1–AC19 map to T4, T7, T8, T11, T12 Verifications; no path in two tracks |
| review DESIGN+PLAN r1 | – | codex:gpt-6-luna high | f3e5e7f94 | two parallel read-only slices (design, plan) | 0 | A: REVISE, F1 medium (module status differs between README and ui/api/flow) accepted, fixed in the next commit (no lesson: wording drift); B: APPROVED, 0 findings. Records `/tmp/po-eta-lead-time/review/dp-r1-{A,B}.last` |
| review DESIGN+PLAN r2 | – | codex:gpt-6-luna high | 71da8a0a0 | delta slice (f3e5e7f94..71da8a0a0) | 0 | APPROVED, 0 findings; F1 fixed. Record `/tmp/po-eta-lead-time/review/dp-r2-A.last` |
| start bundle | – | user | 0899fb977 → 97e67c4cc | design + plan approved, mode 1 | – | user 2027-01-01 "Setuju, mode 1 Full"; base unchanged (`d284b821c`) |
| build T4 | T4 | claude:opus | 97e67c4cc → 7c5b75070 | `bun test src/purchase/po/po.arrival-segments.schema.test.ts` RED (export missing) then GREEN 7 pass; `bun run --cwd packages/shared gate`; `bun run check:parity`; `NODE_OPTIONS=--max-old-space-size=8192 bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` | 0 | shared gate 3650 pass after R005 fix (type renamed to `PurchaseOrderArrivalSegmentSourceDTO`); parity 0 error; first typecheck exit 137 without the 8 GB heap (L067, no new lesson), rerun 3/3 green |
| hand-off ARC → BE, FE | T6 | claude:opus | 7c5b75070 | contract SHA recorded | 0 | fork = this commit; track worktrees `-be`, `-fe` |
| build T7 | T7 | claude:sonnet-5-6 | b360c0392 → a8a67864e | `test src/test/purchase/po/po.arrival-segments.chain.test.ts`; api typecheck | 0 | RED module missing, GREEN 20 pass |
| build T8 | T8 | claude:sonnet-5-6 | a8a67864e → 60c467a61 | `test src/test/purchase/po/ src/test/purchase/tracking/`; api typecheck; api gate; `check:parity` | 1 / 0 | RED 12 fail, GREEN 12 pass; AB2, AB3 proved by mutation (3 fail, restored); folder run 3025 pass, 2 fail: `tracking.shipment-packing-list` AC14/AB5 (fails without the change too; checked again in the O7 baseline) and `draft-action.history` LQ1 (order by `created_at` only, passed 5/5 alone); gate fix R013, R011 in 60c467a61; `tracking.routes` M6 now skips only the `arrival_segments` subtree of the detail |
| self-review BE | T9 | claude:sonnet-5-6 | 60c467a61 → 23d5633f2 | `backend-security-review`; `check:security --base d284b821c` | 0 | [be security](../reviews/2027-01-01-po-eta-lead-time-be-security.md) PASS, 0 findings |
| build T11 | T11 | claude:sonnet-5-6 | b360c0392 → 8ece12b42 | `test:logic` and `test:ui src/test/purchase/po`; web typecheck | 0 | RED module missing and 5 UI fails, then GREEN; break check of 3 negative cases; visual pending T17 |
| build T12 | T12 | claude:sonnet-5-6 | 8ece12b42 → f8f39dda1 | `test:logic src/test/purchase/po`; web typecheck | 0 | RED 3 print cases, then GREEN; one old item-detail date expectation now uses the short month (AC18); the print header keeps the long month |
| self-review FE | T13 | claude:sonnet-5-6 | f8f39dda1 → 99252b1c6 | web gate; `test:ui src/test/purchase/po`; `verify-greps --include-ui`; `check:security` | 0 | [fe security](../reviews/2027-01-01-po-eta-lead-time-fe-security.md) PASS, 0 findings |
| accept be, fe | T7–T13 | claude:opus | 23d5633f2, 99252b1c6 | commits exist; rerun chain test (20 pass) and `po-arrival-segments.test.tsx` (8 pass); test names read against AC2–AC17, AB2, AB3 | 0 | worker notes accepted: `Lihat Rincian` keeps its numeric date; phone strip is a second DOM copy hidden by CSS; an action response without the new fields drops the strip until the detail refetch (low, CODE review checks it); ATA and ETA on one day → `PURCHASE_INPUT` |
| merge be, fe | T10, T14 | claude:opus | b360c0392 → d5d3dab0d | `git merge --no-ff` of `-be` and `-fe` | 0 | no conflict |
| build T15 | T15 | claude:opus | d5d3dab0d → this commit | status edits; termin-tracking BR16 reader note; Postman `Detail PO` note (text edit); `bun run --cwd apps/api postman:validate` | 0 | JSON valid |
| baseline fix | O7 | claude:opus | 244c8e8c3 → e30de62cf | cherry-pick of po-date-lock `a6e687b6b`: the AC14/AB5 ship date of `tracking.shipment-packing-list` from `jakartaDate()` | 0 | it failed on `staging` d284b821c too (the fixed date 2026-12-01 falls before the seed PO date, BR39); identical change on both branches, so the merge into `staging` is clean |
| baseline backend | O7 | claude:opus | e30de62cf (in `-be`) | `bun run check:bun`; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`; `bun run --cwd packages/shared gate`; `bun run --cwd apps/api test` | 0 | gate 0; shared 3650 pass; API 15557 pass, 0 fail. The build flakes (`po.routes`, `draft-action.history` LQ1) did not recur. Log `/tmp/po-eta-lead-time/o7/backend.log` |
| baseline frontend | O7 | claude:opus | e30de62cf (in `-fe`) | `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`; `bun run --cwd apps/web test:ui`; `verify-greps.ts --include-ui` | 0 | logic 8316 pass, 6 skipped; UI 8128 pass; greps 0. Log `/tmp/po-eta-lead-time/o7/frontend.log` |
| parity, security | O7 | claude:opus | e30de62cf | `bun scripts/check-parity.ts --strict`; `bun run check:security -- --base d284b821c --head HEAD` | 0 | parity 0 error 0 warn; security-quality PASS (32 changed files, 2 scopes) |
| review CODE r1 | O7 | codex:gpt-6-luna high | 860d1f05d | two parallel read-only slices (A: backend + contract, B: frontend + docs) on `d284b821c..860d1f05d` | 0 | A: REVISE, F1 medium accepted in part: the code is right (the contract and `api.md` make `total_days` an int ≥ 0; the test "an arrival before the PO day gives total 0" proves the intent), but BR10 read as a raw D4 − D0. Fixed: BR10, ASSUMPTION A3, and the `api.md` total row now say "at least 0" (no lesson: wording gap). B: REVISE, F1 medium rejected with evidence: team mode, `feature-plan` rule 5 and `branch-finish` §3 set the module docs to `implemented` and the PRD row to `qa` in the records task before the CODE review; the PRD row is `qa`, `Next: QA` (no lesson). Records `/tmp/po-eta-lead-time/review/code-r1-{A,B}.last` |
| review CODE r2 | O7 | codex:gpt-6-luna high | 052168789 | delta slice (860d1f05d..052168789) | 0 | APPROVED, 0 findings: A F1 closed (BR10, A3, `api.md` say at least 0), B F1 rejection upheld. The CODE loop closes. Record `/tmp/po-eta-lead-time/review/code-r2-A.last` |
| live QA | T19 | claude:haiku + claude:opus | e30de62cf | Orca browser on the clone `flamboyan_pel_qa` (API :3291, web :3292); Draft PO `po-62d40cfd-54f`; the orchestrator read the print HTML through a `BroadcastChannel` stand-in for the print host | 0 | PASS: `Estimasi Tiba` + `LT 110 hari`, strip with Batas Ordered, Tanpa termin, and the empty notes, print short form, 368 px 2 × 2 grid with no sideways scroll, 0 console error. Evidence `.design-board/qa/po-eta-lead-time/`. The first print case was blocked: the host tab's system print dialog stops automation (no lesson: the stand-in is the recorded method) |
| launch be-q | T7 | claude:sonnet (orca) | e30de62cf | spec `/tmp/po-eta-lead-time/specs/be-q.md`, dispatch ctx_eb3dac6120d8 | 0 | QA Q1: the AC17 test lists the later date first |
| fix Q1 | T7 | claude:sonnet | e30de62cf → beda01ac7 | two BR8 tests; chain test; api typecheck; two mutations | 0 | 22 pass; a "take the first arrival" mutation fails both new tests; a mutation without the tie branch fails the tie test. Lesson: a "latest of N" test must put the latest item last or in the middle, not first (no new id: same class as L009 mutation proof) |
| accept be-q, merge | T7 | claude:opus | beda01ac7 → 9ebdad316 | rerun the chain test; `git merge --no-ff --no-edit feature/po-eta-lead-time-be` | 0 | 22 pass; worker released; no conflict |
| review CODE r3 | O7 | codex:gpt-6-luna high | 9ebdad316 | delta slice (4a2213230..9ebdad316, code paths) | 0 | APPROVED, 0 findings: both BR8 tests fail on a first-shipment pick or without the tie branch. Record `docs/reviews/2027-01-01-po-eta-lead-time-code-r3-A.md` |
| final backend | branch-finish §2 | claude:opus | beda01ac7 (in `-be`) | `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`; `bun run --cwd apps/api test` | 1 | gate 0; API 15558 pass, 1 fail: `forecast/recommendation/recommendation-cross-track.approve-races.test.ts` M74-3 (a held-lock timing test outside this branch) under load average 14; two isolated reruns 8 pass, 0 fail each (`o7/rerun-m74-{1,2}.log`). The same test failed under load on the po-date-lock run. Lesson: M74-3 times out when the machine load is above 10 (candidate for the close-out) |
| QA report | T17, T18 | claude:opus (QA) | f28d4dadc → this commit | `docs/qa/2027-01-01-po-eta-lead-time.md`; CODE records r1 A, r1 B, r2 A, r3 A copied to `docs/reviews/` | 0 | Result PASS; Q1 low fixed in beda01ac7; live limit: Draft state only (the clone has no shipment rows) |
| review QA final r1 | T19 | codex:gpt-6-luna high | 1e5eafaab | QA final review (`.agents/prompt-review.md` → Team mode) | 0 | BLOCKED: no finding; `git cat-file` could not write its cache in the read-only sandbox. Record `docs/reviews/2027-01-01-po-eta-lead-time-qa-final-r1.md`. No lesson: one sandbox cache failure; r2 and r3 in the same sandbox read the commit list file `/tmp/po-eta-lead-time/review/commits.txt` |
| review QA final r2 | T19 | codex:gpt-6-luna high | 1e5eafaab | same, with `/tmp/po-eta-lead-time/review/commits.txt` | 0 | REVISE, F1 medium: N1 cited a `/tmp` log. Accepted: log copied to `.design-board/qa/po-eta-lead-time/q-tests.log`, N1 updated (this commit). No lesson: L208 already covers it. Record `docs/reviews/2027-01-01-po-eta-lead-time-qa-final-r2.md` |
| review QA final r3 | T19 | codex:gpt-6-luna high | aebf872a5 | delta 1e5eafaab..aebf872a5 | 0 | APPROVED, 0 findings: F1 fixed, the log exists in the QA folder. Record `docs/reviews/2027-01-01-po-eta-lead-time-qa-final-r3.md` |
| self-review QA | T19 | claude:opus (QA) | aebf872a5 | QA checklist (`docs/qa/README.md`) | 0 | AC1–AC19 each have a BB case; BR1–BR10 each have a WB row; Q1 fixed in beda01ac7; evidence under `.design-board/qa/po-eta-lead-time/`; codes only, no password; QA final review APPROVED r3. Result PASS, sign-off in the report |
| merge PR base | branch-finish §1 | claude:opus | e8ecfa9a0 → f1c2f933b | `git merge --no-ff --no-edit origin/staging` (b2dd99a6a, #1254: web and docs only; both branches change `po-detail-items.tsx` and the PRD) | 0 | auto-merged, no conflict; no new migration on staging. L151: `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` 0 (8316 pass, 6 skipped); `test:ui src/test/purchase/po` 0 (1633 pass). The API side is unchanged by the merge, so the final backend row stands |
| branch-finish checks | branch-finish §1–§3 | claude:opus | e8ecfa9a0, then this commit | check-protected-branch, `check:positions`, `check-commit-msg`, `check:plan-gate`, `check:golden`, `check-parity --strict`, `check:bun`, `check:security`, `lessons.ts check`, `postman:validate` | 0 | all exit 0 (`/tmp/po-eta-lead-time/o7/finish.log`); security and parity run again on this commit before the push. Lessons: none new; M74-3 is a load flake outside this branch (open item for the user) |
| merge PR base (2) | branch-finish §1 | claude:opus | 98b8702b2 → 693ed88cb | `git merge origin/staging` (de2e516d9, #1256 PO date lock) | 1 → 0 | conflicts in `docs/modules/README.md` (purchase row) and `docs/prd/README.md` (two new rows); both sides kept, each entry once. Auto-merged: `po.service.ts`, `po.schema.ts`, `po-print.ts`, print and packing-list tests, Postman. No lesson (expected docs index conflict of parallel branches) |
| review merge r1 | branch-finish §3 | codex:gpt-6-luna high | 693ed88cb | merge delta 98b8702b2..693ed88cb | 0 | APPROVED, 0 findings. Record `docs/reviews/2027-01-01-po-eta-lead-time-merge-r1.md` |
| affected checks (L151) | branch-finish §2 | claude:opus | 693ed88cb | api typecheck; shared gate; web gate; `test:ui src/test/purchase/po`; `bun test src/test/purchase/po/ src/test/purchase/tracking/`; `postman:validate` | 0 | all exit 0: shared 3644 pass; web gate 8317 pass, 6 skipped; test:ui 1639 pass; API 3040 pass, 0 fail (`/tmp/po-eta-lead-time/o7/post-merge2.log`) |
| finding from #1257 merge review | T5 | codex:gpt-6-luna high | 659d4d4a3 | the merge review of PR #1257 read this branch's `resolveDetail` | 0 | F1 medium G09 accepted: the boolean 5th parameter `withArrivalSegments` is a behavior switch (`po.service.ts:341`, caller `:724`). The superseded CI run on 659d4d4a3 was cancelled. No lesson: the rule exists (G09) and the reviewer caught it; earlier rounds missed it |
| launch be-g09 | T5 | claude:sonnet-5-6 (Orca ctx_2a9b9f51314d) | 659d4d4a3 → 99f1e9d89 | fix dispatch: `ArrivalSegmentsMode = "include" \| "omit"`, `detail` passes `"include"` | 0 | worker: api typecheck 0; arrival chain + detail tests 34 pass, 0 fail; conventions 0 error. Orchestrator rerun: typecheck 0, same tests 34/0 |
| review CODE r5 | T5 | codex:gpt-6-luna high | 99f1e9d89 | fix delta 659d4d4a3..99f1e9d89 | 0 | APPROVED, 0 findings. Record `docs/reviews/2027-01-01-po-eta-lead-time-code-r5.md` |

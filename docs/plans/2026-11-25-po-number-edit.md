# Plan: po-number-edit

Date: 2026-11-25 · Branch: `feature/po-number-edit` (flow §2.0) · Tier: Full
Modules: [purchase/po-number-edit](../modules/purchase/po-number-edit/README.md)

## Change brief

A PO number takes its month from `po_date` at `ORDERED` (BR1, already true). The gaps are three.
Add To PO dates a draft "today", not in the WO month. No rule ties the PO date to the WO month.
A numbered PO cannot get a new date or number. This change adds the month rule at every draft
save, submit, and publish (BR2, BR3). Add To PO takes its date and merge month from the WO
(BR4, BR5). The "Ubah PO" sheet gets a "Tanggal & Nomor PO" section on the amend request
(BR6–BR14). A registry table with a trigger keeps every PO number unique for all time, and the
integration v1 lookup finds a PO by a retired number with its response shape unchanged (BR11).
Docs: [README](../modules/purchase/po-number-edit/README.md) (BR, AC, abuse cases),
[ui.md](../modules/purchase/po-number-edit/ui.md), [api.md](../modules/purchase/po-number-edit/api.md),
[data.md](../modules/purchase/po-number-edit/data.md), [flow.md](../modules/purchase/po-number-edit/flow.md).
Non-goals: a separate number prefix for WO and manual POs, receipt numbers, a period close, edits
after a receipt.

Plan finding (changed `data.md` after DESIGN r3): 19 test files create numbered POs directly
(`apps/api/src/test/forecast/**`, `integration/purchase-order.*`, `migration/purchase-index-plans.test.ts`,
`purchase/po/**`, `purchase/receipt/receipt.fixtures.ts`, `purchase/tracking/tracking.read.test.ts`).
The DESIGN r3 composite FK would force a registry insert in each of them and a strict write order
in approve. The trigger `purchase_orders_number_registry` replaces that FK. The registry primary
key stays the D13 constraint, and the 19 fixtures need no change. The PLAN review checks this delta.

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA. Solo: one holder in every position.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael Aditya N | T1–T3 | Ready stop passed (2026-11-25, `ab83bc81d`) | ARC (Mikael Aditya N) |
| ARC | Mikael Aditya N | T4–T6, T19–T20 | Start bundle approved, `self-review ARC` row, contract SHA with the shared gate green; records: module docs `implemented`, PRD row, Postman | BE, FE; after T19: QA |
| BE | Mikael Aditya N | T7–T13 | `be` tasks in the ledger, affected tests and API type check green, security evidence file, track merged into `feature/po-number-edit` | ARC for records |
| FE | Mikael Aditya N | T14–T18 | `fe` tasks in the ledger, affected tests and web type check green, security evidence file, track merged | ARC for records |
| QA | Mikael Aditya N | T21–T24 | CODE branch review `APPROVED`, QA report PASS (solo: user black box sign-off at the end stop) | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit (`orchestrator`
O7 baseline, reused by `branch-finish` §2 when only metadata commits follow). It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/purchase/po-number-edit/README.md`, `ui.md` | `feature-discovery`, `module-documentation` | – | Ready stop recorded (`ab83bc81d`, done before this plan) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`: every BR has an AC, every rejecting BR has a negative AC, every screen element names its source | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Solo: SA continues as ARC (same holder); design commits `b96671efd` … `0d829a9b2` | T2 |
| T4 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<ts>_purchase_order_numbers/migration.sql`, `apps/api/src/test/migration/purchase-order-numbers.migration.test.ts`, `apps/api/src/test/setup.ts` (N3), `packages/shared/src/purchase/po/po-date-rule.ts`, `po-date-rule.test.ts`, `packages/shared/src/purchase/po/po.schema.ts`, `po.schema.test.ts`, `packages/shared/src/purchase/po/amend/amend.schema.ts`, `amend.schema.test.ts` | `backend-database`, `backend-endpoint`, `backend-testing` | D01, D11, D13, H01, H06, H07, L212 | One contract-lock commit (L111), two phases (`orchestrator` O4, see N1): schema edit → main session `migrate diff` SQL → worker adds backfill and trigger SQL, reviews it (no unintended `DROP`). From `apps/api`: `env DATABASE_URL=<contract dev db> bunx prisma migrate deploy`; `env DATABASE_URL=<contract dev db> bunx prisma migrate status`; `bunx prisma generate`; `env DATABASE_URL=<contract test db> bunx prisma migrate deploy`; `bun run test:migration` (new test fails first: backfill row per numbered PO, trigger retires and inserts, a retired number back on the same PO is refused, a used number on another PO is refused). Then `cd packages/shared && bun test src/purchase/po` (fails first: date rule AC2–AC11 and AC31 boundaries, number format AC21, amend touched-check with only `po_date`); `bun run --cwd packages/shared gate`; `bun run check:parity`; `NODE_OPTIONS=--max-old-space-size=8192 bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` | T5 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist; every endpoint in `api.md` has a consumer (web sheet, wizard, Kandidat, QC app) | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Contract SHA recorded in Execution Context; fork SHA = contract SHA; next BE and FE (same holder) | T4, T5 |
| T7 | be | BE | service | `apps/api/src/modules/application/purchase/po/po.service.ts`, `apps/api/src/modules/application/purchase/po/approval/approval.service.ts`, `apps/api/src/modules/application/purchase/internal/purchase-order.shared.ts`, `apps/api/src/test/purchase/po/po.date-rule.test.ts` | `backend-endpoint`, `backend-testing` | A04, D12, H07, BR2, BR3 | `bun run --cwd apps/api test src/test/purchase/po/po.date-rule.test.ts` fails first (AC2, AC4–AC7, AC29, AC31 with a fixed clock; AC1 approve of an October-dated draft gives `PO-202610-…` and its registry row), then green; `bun run --cwd apps/api test src/test/purchase/po` green | T6 |
| T8 | be | BE | service | `apps/api/src/modules/application/purchase/po/candidates/candidates.service.ts`, `apps/api/src/modules/application/purchase/po/suppliers/suppliers.service.ts`, `apps/api/src/test/purchase/po/candidates/candidates.po-date.test.ts` | `backend-endpoint`, `backend-testing` | D09, D14, BR4, BR5 | `bun run --cwd apps/api test src/test/purchase/po/candidates/candidates.po-date.test.ts` fails first (AC8–AC13, fixed clock), then green; `bun run --cwd apps/api test src/test/purchase/po/candidates` green (merge lock order test included) | T7 |
| T9 | be | BE | service | `apps/api/src/modules/application/purchase/po/amend/amend.service.ts`, `amend.utils.ts`, `apps/api/src/modules/application/purchase/internal/purchase-order.shared.ts`, `apps/api/src/test/purchase/po/amend/amend.number.test.ts` | `backend-database`, `backend-testing` | D12, D13, D14, S02, S11, BR6–BR14 | `bun run --cwd apps/api test src/test/purchase/po/amend/amend.number.test.ts` fails first: AC3, AC14–AC16, AC18–AC22, AC24, AC26, AC28; AB1, AB3 (two POs move to October in parallel, distinct numbers), AB5, AB6; the `AMENDED` row holds old and new date and number (AC25 data); then green; `bun run --cwd apps/api test src/test/purchase/po/amend` and `src/test/setup.reset.test.ts` green (N2, N3) | T8 |
| T10 | be | BE | endpoint | `apps/api/src/modules/application/purchase/po/amend/amend.route.ts`, `amend.controller.ts`, `apps/api/src/test/purchase/po/amend/amend.number.routes.test.ts` | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, S01, S02, S05, H03, BR7, BR12, BR14 | `bun run --cwd apps/api test src/test/purchase/po/amend/amend.number.routes.test.ts` fails first: 401, AC17 403 (other category key), AC22 409 field `po_number`, AC25 empty reason 400 on field `reason` (CODE be r1 F1) and activity log row, AC27 parallel stale 409 (AB2); then green | T9 |
| T11 | be | BE | endpoint | `apps/api/src/modules/application/purchase/po/po.service.ts`, `apps/api/src/modules/application/purchase/internal/purchase-order.mapper.shared.ts`, `apps/api/src/test/purchase/po/po.detail-number.test.ts` | `backend-endpoint`, `backend-testing` | D09, H06, BR2, BR3, BR6, BR11 | `bun run --cwd apps/api test src/test/purchase/po/po.detail-number.test.ts` fails first: `number_change_block` per state (STATUS, HAS_RECEIPT, HAS_QC_INCOMING, null), `po_date_rule` WO_MONTH and UP_TO_MONTH, `retired_po_numbers` oldest first, timeline `AMENDED` with date and number; no per-row query (one batched read, D09); then green | T10 |
| T12 | be | BE | endpoint | `apps/api/src/modules/integration/purchase-order/purchase-order.service.ts`, `apps/api/src/test/integration/purchase-order.routes.test.ts` | `backend-endpoint`, `backend-testing` | H06, S05, BR11 | `bun run --cwd apps/api test src/test/integration/purchase-order.routes.test.ts` fails first: AC23 (retired number → 200 with the current `po_number`), a retired number of another category → 404, the v1 response parses with `ResponseIntegrationPurchaseOrderSchema` (strict) unchanged; then green | T11 |
| T13 | be | BE | self-review | – | `backend-security-review` | – | `bun run --cwd apps/api test src/test/purchase src/test/integration src/test/forecast src/test/qc` green; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` green; `docs/reviews/2026-11-25-po-number-edit-backend-security.md`; ledger row `self-review BE`. Then track merge (orchestrator O6/O7), next ARC | T12 |
| T14 | fe | FE | api-client | `apps/web/src/features/purchase/po/po-amend-payload.ts`, `apps/web/src/features/purchase/po/components/actions/amend-form.ts`, `apps/web/src/test/purchase/po/po-amend-payload.test.ts`, `apps/web/src/test/purchase/po/amend-form.test.ts` | `frontend-api-client`, `frontend-forms`, `frontend-testing` | FA02, FF03, FT02, BR8–BR10 | `bun run --cwd apps/web test:logic src/test/purchase/po/po-amend-payload.test.ts src/test/purchase/po/amend-form.test.ts` fails first: `po_date` sent only when changed, `po_number` only with the manual toggle (prefix from the picked month + 4 digits), neither when unchanged; then green | T6 |
| T15 | fe | FE | form | `apps/web/src/features/purchase/po/components/form/po-editor.tsx`, `apps/web/src/features/purchase/po/po-date-rule-hint.ts`, `apps/web/src/test/purchase/po/po-date-rule-hint.test.ts`, `apps/web/src/test/purchase/po/form/po-editor-date.test.tsx` | `frontend-forms`, `frontend-design`, `frontend-ui`, `frontend-testing` | FF03, FU01, DS-N01, BR2, BR3 | `bun run --cwd apps/web test:logic src/test/purchase/po/po-date-rule-hint.test.ts` fails first (WO months of the form → rule from `@erp/shared` → min, max, helper text "Mengikuti bulan WO: Oktober 2026" or "Boleh bulan lalu s.d. November 2026"); `bun run --cwd apps/web test:ui src/test/purchase/po/form/po-editor-date.test.tsx` (days outside the range disabled, server 422 on `po_date` shown on the field, AC2, AC6) | T14 |
| T16 | fe | FE | ui | `apps/web/src/features/purchase/po/components/actions/amend-po-number.tsx` (new), `amend-drawer.tsx`, `use-amend-drawer-state.ts`, `amend-summary.tsx`, `apps/web/src/test/purchase/po/components/amend-po-number.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-forms`, `frontend-testing` | FU01, FF04, FS10, DS-N01–N04, BR6–BR14 | `bun run --cwd apps/web test:ui src/test/purchase/po/components/amend-po-number.test.tsx` fails first: the section is first in the sheet; blocked note per `number_change_block` with the other sections active (AC15, AC16); automatic preview "PO-202610-…" when the month changes (AC14) and the current number when not (AC19); manual toggle with the fixed prefix (AC20); 409 shows "Nomor PO sudah dipakai" on the field (AC22); the summary shows date and number rows; then green | T15 |
| T17 | fe | FE | ui | `apps/web/src/features/purchase/po/components/po-detail-header.tsx`, `po-timeline.tsx`, `apps/web/src/test/purchase/po/components/po-number-history.test.tsx` | `frontend-ui`, `frontend-testing` | FU01, DS-N02, BR11, BR12 | `bun run --cwd apps/web test:ui src/test/purchase/po/components/po-number-history.test.tsx` fails first: header line "Nomor lama: …" from `retired_po_numbers`; timeline "PO Diubah" shows "Tanggal PO" and "Nomor PO" old → new with the reason (AC25); then green; `bun run check:parity` | T16 |
| T18 | fe | FE | self-review | – | `frontend-security-review` | – | `bun run --cwd apps/web test:logic src/test/purchase` and `bun run --cwd apps/web test:ui src/test/purchase` green; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web typecheck` green; `docs/reviews/2026-11-25-po-number-edit-frontend-security.md`; ledger row `self-review FE`. Then track merge, next ARC | T17 |
| T19 | docs | ARC | docs | `docs/modules/purchase/po-number-edit/`, `docs/modules/purchase/README.md` (link row), `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json`, `docs/lessons/` (N4) | `module-documentation`, `lessons-learned` | – | Links resolve; items `implemented`; PRD row `qa`, `Next: QA`; Postman amend request with `po_date` and `po_number`; `bun run --cwd apps/api postman:validate`; committed before the CODE branch review | T13, T18 |
| T20 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit SHA; next QA (same holder) | T19 |
| T21 | qa | QA | black box | `docs/qa/2026-11-25-po-number-edit.md` → Black box | `frontend-testing`, `backend-testing` | – | One BB case per AC1–AC31 with negative, boundary, and permission cases (`docs/qa/README.md`); solo: rows `PENDING (user black box sign-off)` allowed until the end stop | T20 |
| T22 | qa | QA | white box | `docs/qa/2026-11-25-po-number-edit.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR1–BR14 with `path:line` and its test; both security evidence files PASS; CODE branch review `APPROVED` | T20 |
| T23 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`; QA final review round by the code reviewer `APPROVED` | T21, T22 |
| T24 | qa | QA | hand-off | `docs/qa/2026-11-25-po-number-edit.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish`; end stop to the user | T23 |

Notes:
- N1 (T4 migration). The worker edits `schema.prisma` (model `PurchaseOrderNumber`, relation to
  `PurchaseOrder`) and stops with `Outcome: checkpoint`. A Claude Code session is
  non-interactive, so the main session writes the folder with
  `cd apps/api && env DATABASE_URL=<contract dev db> bunx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script > prisma/migrations/<ts>_purchase_order_numbers/migration.sql`
  (L085). The worker appends, in this order: the two named CHECKs, the backfill `INSERT … SELECT`
  of every numbered PO, the trigger function and the trigger (`data.md` → Trigger). It checks that
  Prisma did not add a `DROP`, and that a later `migrate diff` shows no drift for the CHECKs
  (Prisma ignores CHECKs and triggers; L072).
- N2 (T9 lock order). Lock the PO, then the sequence rows of the old and the new month in
  ascending `period_key`, then write (`flow.md` → Main flow). A manual number raises the sequence
  with `GREATEST(next_value, NNNN + 1)` (upsert when the month has no row). Map SQLSTATE `23505`
  from the trigger to 409 `po_number` "Nomor PO sudah dipakai"; T9 proves how Prisma surfaces it
  (P2002 or P2010) with a test.
- N3 (T4 reset). `resetDatabase()` in `apps/api/src/test/setup.ts` deletes
  `purchaseOrderNumber` rows before `purchaseOrder` rows (design r2 F5). It moved from T9 to T4
  during O4: once the trigger exists, every test that orders a PO writes a registry row, so the old
  reset fails on the `Restrict` FK before T9. It is a §6.3 file: `contract` writes it in T4, `be`
  owns it after the contract SHA.
- N4 (T19 lessons). The plan gate blocked `docs/lessons/` before the approval. T19 writes the
  lessons of this branch's incidents: the Orca `new-child` review worktree started at `main`
  (design r1 record); the "repo has no trigger" claim (design r2 record); the D13 constraint for a
  cross-table invariant (design r1 F1, r2 F1).
- N6 (T15 picker, O6 decision). `DatePickerForm` has no day matcher (`date-picker.tsx:23`, 17 callers).
  The fe worker asked; the orchestrator chose one optional prop passed to the Calendar `disabled`
  matcher, unchanged behavior without it, tested in the existing `date-picker.test.tsx`. Rejected: helper
  text only (drops AC2 and AC6 picker checks) and a feature-local picker copy (duplicates a primitive).
- N7 (O6 contract change, user decision). The registry FK becomes `ON DELETE CASCADE` (`data.md` →
  Delete strategy). The be track owns the contract paths after the lock (solo): it adds a second
  migration `<ts>_purchase_order_numbers_cascade` (two phases, O4) and updates the T4 migration test
  case that expected `23001`. New contract SHA recorded below; `fe` does not depend on the FK.
- N5 (T7 clock). The date rule reads the business month through `currentPeriodMonth(now)` with an
  injected `now`; tests fix the clock, never the wall time (`po.service.test.ts:194` comment).

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | `claude:sonnet` | `feature/po-number-edit` (this worktree) | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `apps/api/src/test/migration/purchase-order-numbers.migration.test.ts`, `apps/api/src/test/setup.ts` (N3, until the contract SHA), `packages/shared/src/purchase/po/` | `apps/web/`, `apps/api/src/modules/`, other `apps/api/src/test/` |
| be | `opencode:9inf/deepseek-v4.1-flash-1017` | `feature/po-number-edit-be` | `apps/api/src/modules/application/purchase/`, `apps/api/src/modules/integration/purchase-order/`, `apps/api/src/test/purchase/`, `apps/api/src/test/integration/purchase-order.routes.test.ts`; after the lock: `apps/api/src/test/setup.ts` and the contract paths (a change pauses `fe`) | `apps/web/`, `docs/` |
| fe | `claude:haiku` | `feature/po-number-edit-fe` | `apps/web/src/features/purchase/po/`, `apps/web/src/test/purchase/po/`; §6.3 frontend wiring added in O6 (N6): `apps/web/src/components/ui/form/date-picker.tsx`, `apps/web/src/test/components/ui/form/date-picker.test.tsx` | `apps/api/`, `packages/`, `docs/` |
| docs | orchestrator `claude:claude-opus-5-5` | `feature/po-number-edit`, after the tracks merge | `docs/modules/purchase/`, `docs/prd/README.md`, Postman collection, `docs/lessons/`, the plan's ledger | `apps/*/src/`, `packages/` |
| qa | orchestrator session as QA (solo) | `feature/po-number-edit`, after the records commit | `docs/qa/2026-11-25-po-number-edit.md`, its review records in `docs/reviews/`, the plan's ledger | `apps/`, `packages/`, `docs/modules/` |

No route file and no permission key change, so `apps/api/src/modules/application/app.routes.ts`,
`apps/web/src/routeTree.gen.ts`, and `permission-scopes.ts` stay untouched. The web feature folder
exists already, so `check:parity` sees no new folder.

## Execution Context

- Execution mode: `1` (Full execution; start bundle approved by the user 2026-11-25)
- Transport: `orca`
- Orchestrator: `claude:claude-opus-5-5` (this Orca chat)
- Doc author: `claude:claude-opus-5-5`
- Doc reviewer: `codex:gpt-6-luna`, effort `high`
- Main executor (contract): `claude:sonnet`
- Parallel executors: `be = opencode:9inf/deepseek-v4.1-flash-1017; fe = claude:haiku`
- Code reviewer: `codex:gpt-6-luna`, effort `high`
- Review cap: `5` per stage (Full)
- Finish: `push + draft PR + CI check`
- GitHub tracking: `yes`
- Team mode: `solo`
- Positions: `SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=Mikael Aditya N; QA=Mikael Aditya N`
- QA report: `docs/qa/2026-11-25-po-number-edit.md`
- Contract SHA: `03b49dc85`; after N7: `123f5790d` (be track)
- Fork SHA (track worktrees start here): `0c05c6ed4`
- Base commit: `160670705`
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port):

  | Owner | Worktree | Dev database | Test database | `REDIS_DB` dev / test | Command scope |
  |---|---|---|---|---|---|
  | contract (`claude:sonnet`) | `Fix-Edit-PO-Number` (`feature/po-number-edit`) | `flamboyan_pne_contract` | `flamboyan_pne_contract_test` | 12 / 8 | migrate deploy, `test:migration`, shared gate, typechecks |
  | be (`opencode:9inf/deepseek-v4.1-flash-1017`) | `ERP-FLAMBOYAN-pne-be` (`feature/po-number-edit-be`) | `flamboyan_pne_be` | `flamboyan_pne_be_test` | 10 / 8 (after the contract settles) | `bun run --cwd apps/api test <paths>`; `test:serial` when the shared 6380 test Redis is held |
  | fe (`claude:haiku`) | `ERP-FLAMBOYAN-pne-fe` (`feature/po-number-edit-fe`) | none | none | none | Vitest only |
  | orchestrator O7 | `Fix-Edit-PO-Number` | reuses the be slot after be settles | | | baseline verify |

  `REDIS_DB` indexes checked with `redis-cli -n <n> dbsize` on 2026-11-25: 8, 10, 12 were 0. Ports: no API or Vite server runs in the unattended phase.
- Roster risks recorded at O0: `fe = claude:haiku` kept after the warning (2026-10-19 Haiku FE failure: placeholder tests, TS errors); the orchestrator reads every test file it writes. `be = opencode` DeepSeek has no passing smoke test; O3 probes it before launch.

## GitHub

- Milestone: #33
- Issues: contract #451, be #452, fe #453, docs #454, qa #455
- Branch cleanup: `PENDING`

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:claude-opus-5-5 | `ab83bc81d` | Definition of Ready (`feature-discovery/references/coverage.md` §4) | pass | 14 BR, 28 AC (31 after design r1), 6 AB, 0 ASSUMPTION; Q-where confirmed at Ready |
| launch | DESIGN | codex:gpt-6-luna (high), orca | `b96671efd` | Orca worker `ctx_5d58d6662a56`, CLI codex 0.172.0, Orca 1.4.271 | 0 | review worktree `po-number-edit-review` |
| review-DESIGN | r1 | codex:gpt-6-luna (high) | `b96671efd` | `.agents/prompt-review.md` DESIGN | REVISE, 0H/3M open | `docs/reviews/2026-11-25-po-number-edit-design-r1.md` |
| review-DESIGN | r2 | codex:gpt-6-luna (high) | `bfe2a443c` | delta `b96671efd..5ccbf4f49` | REVISE, 0H/2M open | `docs/reviews/2026-11-25-po-number-edit-design-r2.md` |
| review-DESIGN | r3 | codex:gpt-6-luna (high) | `cc099682b` | delta `5ccbf4f49..6d2fbe3a4` | APPROVED, 0H/0M | `docs/reviews/2026-11-25-po-number-edit-design-r3.md` |
| self-review ARC | – | claude:claude-opus-5-5 | plan commit | `feature-plan` checklist | pass | every task has Owner, skill, rules, Verification; AC1–AC31 and BR1–BR14 mapped (AC30 QA black box); §6.3 `setup.ts` owned by `be`; no shared path between tracks; every `api.md` endpoint has a consumer |
| review-PLAN | r1 | codex:gpt-6-luna (high) | `198aaf0a8` | `.agents/prompt-review.md` PLAN + docs delta `cc099682b..198aaf0a8` | REVISE, 0H/1M open | `docs/reviews/2026-11-25-po-number-edit-plan-r1.md` |
| review-PLAN | r2 | codex:gpt-6-luna (high) | `559966efa` | delta `198aaf0a8..d11e28432` | APPROVED, 0H/0M | `docs/reviews/2026-11-25-po-number-edit-plan-r2.md` |
| launch | smoke | claude:sonnet, orca (Claude 2.1.325, Orca 1.4.271) | probe branch `b931ed008` → `706ddff9c` | probe spec (`transports.md` §4) | pass | bun 1.4.5, `pg_isready`, `redis-cli ping`, two commits, `worker_done` |
| launch | smoke | claude:haiku, orca | `159fb497a` → `1e58c637a` | probe spec | pass | same checks; `worker_done` received (the 2026-10-19 failure did not repeat) |
| launch | smoke | opencode:9inf/deepseek-v4.1-flash-1017, orca (OpenCode 2.4.1) | `f71e89aa9` → `aea1dedf3` | probe spec; `--worktree path:` (Orca refuses a model with `new-child`) | pass | same checks; first passing OpenCode DeepSeek row in this repo |
| task | T4 | claude:sonnet, orca (ctx_847674d26468 phase A, ctx_ef380da80079 phase B) | `1e9021fe3` → `03b49dc85` | migrate deploy dev+test, `test:migration`, `bun test src/purchase/po`, shared gate, `check:parity`, turbo typecheck api+web | 0 | worker: migration test 15 and po-date-rule 25 red → green; test:migration 410 pass; shared gate 1954 pass; orchestrator rerun `bun test src/purchase/po` 269 pass; SQL reviewed (3 unintended `DROP INDEX` removed, CHECKs, backfill, trigger match `data.md`); `prisma format` revert by `git checkout` on the worker-owned file (user allowed) |
| launch | T7–T13 | opencode:9inf/deepseek-v4.1-flash-1017, orca | `0c05c6ed4` | worker `ctx_2daed3e629f5` in `ERP-FLAMBOYAN-pne-be` | – | spec `/tmp/po-number-edit/be-spec.md` |
| launch | T14–T18 | claude:haiku, orca | `0c05c6ed4` | worker `ctx_6b3772f0fb0f` in `ERP-FLAMBOYAN-pne-fe` | – | spec `/tmp/po-number-edit/fe-spec.md` |
| task | T14 | claude:haiku, orca | `0c05c6ed4` → `448034861` | `bun run --cwd apps/web test:logic src/test/purchase/po/po-amend-payload.test.ts src/test/purchase/po/amend-form.test.ts`; web typecheck | 0 | worker: 36 pass, red first; orchestrator read the tests (payload values asserted) |
| task | T15 | claude:haiku, orca | `448034861` → `cdbe0cad6` (+ `1baa918c1` picker prop, N6) | `test:logic po-date-rule-hint.test.ts`; `test:ui po-editor-date.test.tsx`, `date-picker.test.tsx` | 0 | disabled days and 422 on field asserted; orchestrator rerun 10 UI tests pass |
| task | T16 | claude:haiku, orca | `cdbe0cad6` → `9bc0f3547` | `test:ui amend-po-number.test.tsx` | 0 | AC14, AC15/16, AC19, AC20 payload, AC22 field error, summary rows asserted |
| task | T17 | claude:haiku, orca | `9bc0f3547` → `0b0b160a9` | `test:ui po-number-history.test.tsx`; `check:parity` | 0 | header retired line, timeline date and number rows (AC25) |
| security | T18 | claude:haiku, orca | `0b0b160a9` → `355bcc4eb` | `frontend-security-review`; test:logic purchase 943 pass; test:ui purchase 892 pass; web typecheck; verify-greps | 0 | `docs/reviews/2026-11-25-po-number-edit-frontend-security.md` PASS, 0 findings; track fe settled |
| review-CODE-fe | r1 | codex:gpt-6-luna (high), orca | `355bcc4eb` | `.agents/prompt-review.md` CODE, diff `0c05c6ed4..355bcc4eb` | REVISE, 0H/1M open | `docs/reviews/2026-11-25-po-number-edit-code-fe-r1.md` |
| task | fix fe r1 | claude:haiku, orca | `355bcc4eb` → `df3ecc519` | web gate; `test:ui src/test/purchase` 897 pass; verify-greps | 0 | F1 red 3/3 → green; orchestrator rerun 16 pass; trailer Claude Haiku 5.5 |
| review-CODE-fe | r2 | codex:gpt-6-luna (high), orca | `df3ecc519` | delta `355bcc4eb..df3ecc519` | APPROVED, 0H/0M | `docs/reviews/2026-11-25-po-number-edit-code-fe-r2.md`; track fe code review gate closed |
| task | N7 | opencode:9inf/deepseek-v4.1-flash-1017, orca | `0c05c6ed4` → `123f5790d` | migrate deploy be dev+test; `test:migration` | 0 | cascade migration (3 unintended `DROP INDEX` removed); migration test proves the cascade; 410 pass. New contract SHA `123f5790d` (fe does not depend on the FK) |
| task | T7 | opencode:9inf/deepseek-v4.1-flash-1017 | `123f5790d` → `22561661f` | `test po.date-rule.test.ts`; `test src/test/purchase/po` | 0 | RED 4 fail → GREEN 8/0; AC2, AC4–AC7, AC29, AC31 fixed clock |
| task | T8 | opencode:9inf/deepseek-v4.1-flash-1017 | `22561661f` → `397d2ccfd` | `test candidates.po-date.test.ts`; candidates dir | 0 | RED 6 → GREEN 6/0; candidates 181/0 |
| task | T9 | opencode:9inf/deepseek-v4.1-flash-1017 | `397d2ccfd` → `2e55a9a6d` | `test src/test/purchase/po/amend` | 0 | RED 2/14 → GREEN 17/0; purchase 1227/0 |
| task | T10 | opencode:9inf/deepseek-v4.1-flash-1017 | `2e55a9a6d` → `da1755198` | `test amend.number.routes.test.ts`; po dir | 0 | RED 4/3 → GREEN 7/0; po 971/0; orchestrator rerun amend number tests 24 pass |
| task | T11 | opencode:9inf/deepseek-v4.1-flash-1017 | `da1755198` → `df29b892e` | `test po.detail-number.test.ts`; po dir | 0 | RED 0/11 → GREEN 11/0; po 982/0 |
| task | T12 | opencode:9inf/deepseek-v4.1-flash-1017 | `df29b892e` → `02080b1ce` | `test integration/purchase-order.routes.test.ts`; integration dir | 0 | RED 11/1 (AC23) → GREEN 12/0; v1 schema unchanged |
| security | T13 | opencode:9inf/deepseek-v4.1-flash-1017 | `02080b1ce` → `607b18a9c` | `test src/test/purchase src/test/integration src/test/forecast src/test/qc`; api typecheck | 0 | 3661 pass 0 fail; evidence PASS, 0 high; medium F1 (manual 9999 exhausts the month) accepted = README AB1 by design |
| launch | CODE be r1 | codex:gpt-6-luna (high), orca | `607b18a9c` | worker `ctx_06bd8a65c796` | – | orchestrator pre-check flagged for review: BE `RequestPurchaseOrderAmendBodySchema` relaxes the shared reason (wire schema rule; AC25 said 422 while amend already answers 400), fixtures on the wall clock (N5) |
| lessons | – | claude:claude-opus-5-5 | `1c98e5b7e` → lesson commit | `lessons.ts check` | 0 | New: L289 (Orca `new-child` starts at `main`), L290 (Restrict FK broke 50 test cleanups), L291 (reviewer sent a summary only). Repeat noted in L223 (design r1 F1, D13). No new lesson: "repo has no trigger" (author slip, caught before review, no time lost); `prisma format` in the phase A spec (L182 exists, folded in `backend-database`; the spec author missed it); unintended `DROP INDEX` in `migrate diff` (L072, handled as planned). Pending: AC25 422 vs the existing 400 (wait for CODE be r1) |
| review | CODE be r1 | codex:gpt-6-luna (high), orca | `607b18a9c` | `docs/reviews/2026-11-25-po-number-edit-code-be-r1.md` | – | REVISE 0 high / 3 medium / 1 low; all accepted. F1 BE-local amend body schema (AC25 → 400, design fix in README); F2 supplied current number on a month move; F3 date rule on a number-only change; F4 fixtures on the UTC wall clock (N5) |
| lessons | – | claude:claude-opus-5-5 | review record commit | `lessons.ts check` | 0 | AC25 422 vs existing 400 confirmed by CODE be r1 F1 → lesson written |
| launch | CODE be r1 fix | opencode:9inf/deepseek-v4.1-flash-1017, orca | `607b18a9c` | dispatch `ctx_3f71fb2c2922` (spec /tmp/po-number-edit/be-fix-r1.md) | – | F1–F4 |
| fix | CODE be r1 F1–F4 | opencode:9inf/deepseek-v4.1-flash-1017, orca | `607b18a9c` → `9a586963b` | amend number tests + 10 fixtures; api gate; `test src/test/purchase src/test/integration`; `check:security` | 0 | RED→GREEN per finding; 288/0 targeted, 1663/0 purchase+integration, gate exit 0, security PASS |
| launch | CODE be r2 | codex:gpt-6-luna (high), orca | `9a586963b` | dispatch `ctx_41d33398f5ed`, delta `/tmp/po-number-edit/review-code-be-r2.diff` | – | delta round |
| review | CODE be r2 | codex:gpt-6-luna (high), orca | `9a586963b` | `docs/reviews/2026-11-25-po-number-edit-code-be-r2.md` | – | REVISE: F1–F3 fixed; F4 open (fixed clock, N5) and F5 low (legacy WO-locked number-only test); both accepted |
| launch | CODE be r2 fix | opencode:9inf/deepseek-v4.1-flash-1017, orca | `9a586963b` | dispatch `ctx_299b91274e28` (spec /tmp/po-number-edit/be-fix-r2.md) | – | F4–F5, tests only |
| fix | CODE be r2 F4–F5 | opencode:9inf/deepseek-v4.1-flash-1017, orca | `9a586963b` → `34d75ecbc` | api gate; `test src/test/purchase src/test/integration` | 0 | tests only; F5 RED 18/2 → GREEN; 1665/0; ETA snapshot test orders by version under the frozen clock (same rows) |
| launch | CODE be r3 | codex:gpt-6-luna (high), orca | `34d75ecbc` | dispatch `ctx_40ff3a27e97a` | – | delta round |
| review | CODE be r3 | codex:gpt-6-luna (high), orca | `34d75ecbc` | `docs/reviews/2026-11-25-po-number-edit-code-be-r3.md` | – | REVISE: F4, F5 fixed; F6 rejected (raw SQL `NOW()` at `po.service.ts:1436`, not Prisma `@updatedAt`; orchestrator run 2/0) |
| launch | CODE be r4 | codex:gpt-6-luna (high), orca | `34d75ecbc` | dispatch `ctx_1153c7696b66` | – | F6 disposition check, no code change |
| review | CODE be r4 | codex:gpt-6-luna (high), orca | `34d75ecbc` | `docs/reviews/2026-11-25-po-number-edit-code-be-r4.md` | – | APPROVED; F6 withdrawn; be CODE gate closed |
| merge | O7 | claude:claude-opus-5-5 | `6e69ac41b` → `5c0fae571` (be) → `142959854` (fe) | `git merge --no-ff` | 0 | no conflict; #452 T13 and G2 ticked |
| verify | O7 baseline | claude:claude-opus-5-5 | `142959854` | api/shared/web gate; web test:ui; parity --strict; api test; test:migration; web build; check:security | 1 | gates 0; test:ui 2847/0; parity 0; api 7958/1 (po.flag-off-publish.test.ts:241 tied `created_at` under the frozen clock of 34d75ecbc); migration 0; build 0; security PASS (82 files). First run cut by SIGTERM (project removed from Orca), rerun from test:ui |
| launch | O7 fix | opencode:9inf/deepseek-v4.1-flash-1017, orca | `34d75ecbc` | new worker `ctx_f18c8638d014` (old workspace removed) | – | deterministic change-row order in the 11 frozen files |
| fix | O7 flake | opencode:9inf/deepseek-v4.1-flash-1017, orca | `34d75ecbc` → `e2999f2b3` | changed files 5x; `test src/test/purchase src/test/integration`; api gate | 0 | `changeTypes()` orders by `after.version`; `id` tie-breaks in po.service.test.ts; 1665/0; gate 0 |
| merge | O7 be again | claude:claude-opus-5-5 | `5c443ad6f` → `7543d48d3` | `bun run --cwd apps/api test` | 0 | 7959 pass, 0 fail; other O7 checks unchanged (tests-only delta) |
| lessons | – | claude:claude-opus-5-5 | `7543d48d3` → lesson commit | `lessons.ts check` | 0 | New: L293 (frozen clock ties JS-filled `created_at`) |
| launch | CODE whole r1 | codex:gpt-6-luna (high), orca | `89cf9a1c8` | worker `ctx_e856bd078ae5`, diff `/tmp/po-number-edit/review-code-whole-r1.diff` (56 files) | – | whole-branch seam, rules, integrity |
| review | CODE whole r1 | codex:gpt-6-luna (high), orca | `89cf9a1c8` | `docs/reviews/2026-11-25-po-number-edit-code-whole-r1.md` | – | REVISE: F1 high D14, RM rows locked in item order (helper from `3819387ef0`, new amend caller); accepted |
| launch | CODE whole r1 fix | opencode:9inf/deepseek-v4.1-flash-1017, orca | `e2999f2b3` | dispatch `ctx_6b50b1ac6f97` (spec /tmp/po-number-edit/be-fix-whole-r1.md) | – | sort ids + ORDER BY id; held-lock race test |
| fix | CODE whole r1 F1 | opencode:9inf/deepseek-v4.1-flash-1017, orca | `e2999f2b3` → `5430dcf74` (merge) → `ea1d178db` | new test 5x; `test src/test/purchase src/test/integration`; api gate; `check:security` | 0 | RED deadlock 40P01 → GREEN; 1666/0; gate 0; security PASS (83 files); merged into feature at `3561118c0` |
| launch | CODE whole r2 | codex:gpt-6-luna (high), orca | `3561118c0` | dispatch `ctx_0b3972ac940b`, delta `/tmp/po-number-edit/review-code-whole-r2.diff` | – | F1 delta |
| review | CODE whole r2 | codex:gpt-6-luna (high), orca | `3561118c0` | `docs/reviews/2026-11-25-po-number-edit-code-whole-r2.md` | – | REVISE: F1 fixed; F2 medium T07 (lock waiter not tied to the holder pid); accepted |
| launch | CODE whole r2 fix | opencode:9inf/deepseek-v4.1-flash-1017, orca | `ea1d178db` | dispatch `ctx_b3b9fbebd3b6` | – | tests only |
| fix | CODE whole r2 F2 | opencode:9inf/deepseek-v4.1-flash-1017, orca | `ea1d178db` → `5f9d51fc6` | file 5x; `test src/test/purchase/po`; api gate | 0 | tests only; RED 40P01 on the old helper; 987/0; merged at `caecfbc03` |
| launch | CODE whole r3 | codex:gpt-6-luna (high), orca | `caecfbc03` | dispatch `ctx_296a301a4b0e` | – | F2 delta |
| review | CODE whole r3 | codex:gpt-6-luna (high), orca | `caecfbc03` | `docs/reviews/2026-11-25-po-number-edit-code-whole-r3.md` | – | APPROVED; whole-branch CODE gate closed |
| task | T19 | claude:claude-opus-5-5 | `caecfbc03` → T19 commit | `postman:validate`; links | 0 | module docs implemented; PRD `qa`/`QA`; purchase README link; Postman "Amend PO (PO date and number)"; JSON valid. Note: global bun was 1.3.14 (changed outside this run); checks used the cached 1.4.5 binary through PATH |
| task | T21, T22 | claude:claude-opus-5-5 (QA) | `2cc0f951c` → QA commit | WB per BR1–BR14 + data + web; BB per AC1–AC31 | 0 | WB 16/16 PASS; BB rows PENDING (user black box sign-off, solo); 9 findings, all fixed |
| launch | QA final r1 | codex:gpt-6-luna (high), orca | `df46a0a89` | dispatch `ctx_66fa06e436c0` | – | T23 |
| review | QA final r1 | codex:gpt-6-luna (high), orca | `df46a0a89` | reply in Orca `ctx_66fa06e436c0` | – | REVISE: F1 low BB11/BB31 "n/a" → PENDING; F2 medium WB rows without exact path:line and test titles; F3 low Postman blocked-PO field path; all accepted and fixed |
| review | QA final r2 | codex:gpt-6-luna (high), orca | `c8de7b81f` | reply in Orca `ctx_764bc7a1e857` | – | REVISE: F1, F3 fixed; F2 open only on WB15 (unique `current_po_id` line); fixed |
| review | QA final r3 | codex:gpt-6-luna (high), orca | `d0bb86c2d` | reply in Orca `ctx_b3b579302414` | – | APPROVED; QA final review closed (T23) |
| self-review BE | T13 | opencode:9inf/deepseek-v4.1-flash-1017 | `607b18a9c` | `backend-security-review` evidence `docs/reviews/2026-11-25-po-number-edit-backend-security.md` (Status: PASS) | pass | ledger row `security T13`; later fixes `9a586963b`, `34d75ecbc`, `e2999f2b3`, `ea1d178db`, `5f9d51fc6` each with its checks |
| self-review FE | T18 | claude:haiku | `355bcc4eb` | `frontend-security-review` evidence `docs/reviews/2026-11-25-po-number-edit-frontend-security.md` (Status: PASS) | pass | ledger row `security T18`; fix `df3ecc519` |
| self-review QA | T23 | claude:claude-opus-5-5 (QA) | `d0bb86c2d` | `docs/qa/README.md` checklist | pass | WB 16/16 PASS; BB PENDING (user black box sign-off, solo); QA final r3 APPROVED |
| merge | main | claude:claude-opus-5-5 | `d0bb86c2d` → `494e8b91c` | `git merge --no-ff origin/main` (`fe483b6b0`) | 0 | main took L284–L288: branch lessons renumbered to L289–L293 (L280); only conflict `docs/lessons/README.md` (both sets kept); `po.schema.ts` auto-merged; no migration order change |
| verify | final | claude:claude-opus-5-5 | `494e8b91c` | check:bun; prisma validate/generate/migrate status; api, shared, web gate; web test:ui; parity --strict; api test; test:migration; web build; check:security; postman:validate | 0 | all exit 0; api 8003/0; web ui 2849/0; migration 410/0; security PASS (89 files, 2 scopes); logs /tmp/po-number-edit/final/ |
| launch | head check | codex:gpt-6-luna (high), orca | `ff597239b` | dispatch `ctx_e11691bb39e6` | – | merge main + lesson renumber since approval `d0bb86c2d`; code delta identical (`/tmp/po-number-edit/head-vs-approved.diff`) |
| review | head check | codex:gpt-6-luna (high), orca | `ff597239b` | reply in Orca `ctx_e11691bb39e6` | – | APPROVED; branch code unchanged against `d0bb86c2d`; po.schema.ts merge correct; renumber complete |
| finish | push + draft PR | claude:claude-opus-5-5 | `1d9a13d9c` | `git push -u origin feature/po-number-edit`; `gh.ts pr create --draft` | 0 | PR #459 draft; `pr checks`: no check runs (draft runs no CI); waiting for user black box sign-off |
| qa | live QA | claude:claude-opus-5-5 (QA), Orca browser | `1d9a13d9c` | BB14, BB18–BB22, BB24, BB25 in the browser on the dev slot | 1 | 8 cases PASS; BB22 FAIL first (Q10: taken-number 409 reset the form); currency IDR → USD with manual rate checked (existing feature); evidence `.design-board/qa/po-number-edit/`. Lesson L294. The orchestrator skipped live QA before the draft PR; the user asked for it |
| fix | Q10 | claude:haiku, orca | `ffbd7eea0` → `c66f18277` | new hook test; web gate; `test:ui src/test/purchase`; verify-greps | 0 | RED (detail refetch on the taken-number 409) → GREEN 2/2; gate 442 files 3898 tests; test:ui purchase 897; merged at `99a3d73e2`; BB22 and BB24 PASS live after the fix |
| review | CODE delta Q10 r1–r2 | codex:gpt-6-luna (high), orca | `e38b05c49`, `10b4f1dd3` | replies `ctx_97128718507e`, `ctx_c263d559a20c` | – | code fix correct (stale 409 still refreshes; helper outside components; test runs the real hook); r1 F1 low evidence path (gitignored `.design-board/`, absolute path added); r2 F1 low BB14 screenshot lacked the timeline (added `bb14-timeline.png`). Q10 checks on `99a3d73e2`: web gate 0, test:ui 2849/0, security PASS (92 files) |
| review | CODE delta Q10 r3 | codex:gpt-6-luna (high), orca | `2e1c2f4e7` | reply `ctx_4570e074805d` | – | APPROVED; BB14 timeline evidence matches |
| qa | sign-off | the user (black box), claude:claude-opus-5-5 (QA) | `df581ced2` | end stop answer "OK" | 0 | QA report Result PASS; T24 done |
| finish | PR ready | claude:claude-opus-5-5 | `8d8143b6f` | markPullRequestReadyForReview; `pr checks` once | 1 | PR #459 ready for review; `ci-ok` failure: billing annotation "recent account payments have failed or your spending limit needs to be increased" (job not started); every other job skipped. Local full verify is the evidence (rows `verify final`, Q10) |

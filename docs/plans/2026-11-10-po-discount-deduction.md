# Plan: PO discount as a deduction

Date: 2026-11-11 · Branch: `bugfix/po-discount-deduction` (flow §2.0, escalated) · Tier: Full
Modules: [purchase/po-discount](../modules/purchase/po-discount/README.md)

## Change brief

A PO charge of the category "Diskon" adds to the PO total, and a negative amount is refused.
The cause is the design: every charge treatment adds
(`apps/api/src/modules/application/purchase/internal/purchase-order.shared.ts:217`). This plan
adds the charge treatment `DISCOUNT`. The amount stays positive; the server subtracts it. The
rules are README [BR1–BR12](../modules/purchase/po-discount/README.md#business-rules); the data
change is in [data.md](../modules/purchase/po-discount/data.md); the contract change is in
[api.md](../modules/purchase/po-discount/api.md); the screens are in
[ui.md](../modules/purchase/po-discount/ui.md).

Non-goals: automatic repair of a stored PO, a discount per item line, a third-party discount,
stock valuation, a data migration that matches a category name. No new endpoint, no new
permission key, no new queue.

The design was approved by the user on 2026-11-11, after DESIGN review r5 `APPROVED`
(`docs/reviews/2026-11-10-po-discount-design-r5.md`, reviewed commit `bfc30664`). The user approved
this plan on 2026-11-11, after PLAN review r5 `APPROVED`
(`docs/reviews/2026-11-10-po-discount-plan-r5.md`), with the exact BR2 of PLAN review r4.

## Tasks

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | contract | migration, shared contract | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<ts>_po_discount_treatment/migration.sql`, `apps/api/prisma/migrations/<later ts>_po_discount_constraints/migration.sql` (hand-made folder, N1), `apps/api/src/test/migration/po-discount.migration.test.ts`, `packages/shared/src/enums.ts`, `packages/shared/src/master/charge-category/charge-category.schema.ts`, `packages/shared/src/master/charge-category/charge-category.schema.test.ts`, `packages/shared/src/purchase/po/po.schema.ts`, `packages/shared/src/purchase/po/po.schema.test.ts`, `packages/shared/src/purchase/po/compat-pre-discount/` (frozen copy, N2), `packages/shared/src/purchase/po/po.discount.schema.test.ts` | `backend-database`, `backend-endpoint`, `backend-testing` | D01, D06, D13, G12, S12, H01, H06, H07 | One contract-lock commit (N8). Two phases (`orchestrator` O4): schema edit → `migrate dev --create-only` by the main session → SQL reviewed (migration 1 holds only `ALTER TYPE … ADD VALUE 'DISCOUNT'`, no `DROP`). Then from `apps/api`: `env DATABASE_URL=<track dev db> bunx prisma migrate deploy`; `migrate status`; `bunx prisma generate`; `env DATABASE_URL=<track test db> bunx prisma migrate deploy`; `bun run --cwd apps/api test:migration` (the new test fails first): AC18 (BR1 on both tables; a discount row with `amount` or `amount_idr` below 0 is refused, and 0 is accepted), AC26, a stored `LANDED_COST` "Diskon" row passes; the checksum check of N1. Then `cd packages/shared && bun test src/purchase/po src/master/charge-category` (fails first): AB1, AC9 (schema part), AC25 and AC31 (compat), `charge_discount` optional, error code `PO_DISCOUNT_EXCEEDS_SUBTOTAL`; `bun run --cwd packages/shared gate`; `bun run check:parity` | – |
| T4 | be | endpoint | `apps/api/src/modules/application/purchase/internal/purchase-order.shared.ts`, `apps/api/src/test/purchase/po/po.charges.test.ts`, `apps/api/src/test/purchase/po/po.discount.calc.test.ts` | `backend-database`, `backend-testing` | S10, S12, D07, G11, E01 | `bun run --cwd apps/api test src/test/purchase/po/po.discount.calc.test.ts src/test/purchase/po/po.charges.test.ts` (fails first): AC1–AC4, AC6, AC7, AC22, BR7 breakdown, BR3 error; AC14 (the existing cases stay green) | T1 |
| T5 | be | endpoint | `apps/api/src/modules/application/purchase/internal/purchase-order.shared.ts` (`resolveChargeCategories`), `apps/api/src/modules/application/purchase/internal/purchase-order.mapper.shared.ts`, `apps/api/src/modules/application/purchase/po/po.service.ts` (draft create, replace, financials), `apps/api/src/test/purchase/po/po.discount.writers.test.ts`, `apps/api/src/test/purchase/po/po.discount.routes.test.ts` | `backend-endpoint`, `backend-database`, `backend-testing` | S10, D03, D14, H04, E01, E03 | `bun run --cwd apps/api test src/test/purchase/po/po.discount.writers.test.ts src/test/purchase/po/po.discount.routes.test.ts` (fails first): AC5 (create, replace, financials), AC8, AC10, AC13, AC23, AC24, AC25 (route), AB2 per writer, AB3, AB4 (an actor without the PO category key sends a discount charge to draft replace and to financials: 403 `FORBIDDEN`, and the stored charges and totals are unchanged), BR10 (a discount row with `no_additional_charges = true` → 422 `PO_CHARGE_CHOICE_CONFLICT` at draft save and financials edit); response parsed with `ResponsePurchaseOrderSchema` | T4 |
| T6 | be | endpoint | `apps/api/src/modules/application/purchase/po/approval/approval.service.ts`, `apps/api/src/modules/application/purchase/po/po.service.ts` (remainder cancel), `apps/api/src/test/purchase/po/po.discount.lifecycle.test.ts` | `backend-endpoint`, `backend-database`, `backend-testing` | D03, D12, D14, S12, E01 | `bun run --cwd apps/api test src/test/purchase/po/po.discount.lifecycle.test.ts` (fails first): AC20, AC21, AC27, AC28, AB6 (held-lock race, see N3), and BR9 on remainder cancel (an ordered PO whose "Diskon" row has a `LANDED_COST` snapshot while the master is `DISCOUNT`: the cancel keeps the snapshot and the row still adds); `src/test/purchase/po/po.approval.test.ts` and `po.cancel-incoming.test.ts` stay green | T5 |
| T7 | be | endpoint | `apps/api/src/modules/application/purchase/po/amend/amend.service.ts`, `apps/api/src/modules/application/purchase/po/amend/amend.utils.ts`, `apps/api/src/test/purchase/po/amend/amend.discount.test.ts` | `backend-endpoint`, `backend-database`, `backend-testing` | D03, S13, S14, S02, E01 | `bun run --cwd apps/api test src/test/purchase/po/amend` (the new test fails first): AC5 (amend), AC11, AC12, AC29, AC30, AB5 | T5 |
| T8 | be | endpoint | `apps/api/src/modules/application/master/charge-category/charge-category.service.ts`, `apps/api/prisma/seed-data/purchase-charge-categories.ts`, `apps/api/src/test/master/charge-category/charge-category.service.test.ts`, `apps/api/src/test/master/charge-category/charge-category.routes.test.ts`, `apps/api/src/test/master/charge-category/charge-category.seed.test.ts` | `backend-endpoint`, `backend-testing` | E03, D13, S02, H02 | `bun run --cwd apps/api test src/test/master/charge-category` (new cases fail first): AC9 (merged row on a partial update, 422), AC19 (seed skips an existing name or slug); 401 and 403 cases stay green | T1 |
| T9 | fe | api-client | `apps/web/src/features/purchase/po/po-charge-scope.ts`, `apps/web/src/features/purchase/po/po-amend-calc.ts`, `apps/web/src/features/purchase/po/po-charge-defaults.ts`, `apps/web/src/test/purchase/po/po-charge-scope.test.ts`, `apps/web/src/test/purchase/po/po-amend-calc.test.ts`, `apps/web/src/test/purchase/po/fixtures.ts` | `frontend-api-client`, `frontend-testing` | FD09, FT02, FQ01, FT01 | `bun run --cwd apps/web test:logic src/test/purchase/po/po-charge-scope.test.ts src/test/purchase/po/po-amend-calc.test.ts` (fails first): AC15 with the numbers of AC1–AC4 and AC22 | T1 |
| T10 | fe | form | `apps/web/src/features/master/charge-category/charge-category.labels.ts`, `apps/web/src/features/master/charge-category/charge-category-form.schema.ts`, `apps/web/src/features/master/charge-category/components/charge-category-form-dialog.tsx`, `apps/web/src/features/master/charge-category/use.charge-category-picker.ts`, `apps/web/src/test/master/charge-category/` | `frontend-forms`, `frontend-ui`, `frontend-testing` | FU07, FF02, FF06, FU01, FU08 | `bun run --cwd apps/web test:logic src/test/master/charge-category` (fails first): AC16 (the converter forces `SUPPLIER`), the label of `DISCOUNT`; `bun run --cwd apps/web typecheck`; visual: master form dialog with "Diskon" | T1 |
| T11 | fe | form | `apps/web/src/features/purchase/po/components/form/po-charges-editor.tsx`, `apps/web/src/features/purchase/po/components/actions/amend-charges.tsx`, `apps/web/src/features/purchase/po/components/actions/amend-summary.tsx`, `apps/web/src/features/purchase/po/components/actions/amend-form.ts`, `apps/web/src/features/purchase/po/components/actions/use-amend-drawer-state.ts`, `apps/web/src/features/purchase/po/components/po-charge-scope-summary.tsx`, `apps/web/src/test/purchase/po/components/po-charges-editor.test.tsx`, `apps/web/src/test/purchase/po/components/amend-summary.test.tsx` | `frontend-forms`, `frontend-ui`, `frontend-testing` | FD08, FF06, FU01, FU02, FU08, FA08 | `bun run --cwd apps/web test:ui src/test/purchase/po/components/po-charges-editor.test.tsx src/test/purchase/po/components/amend-summary.test.tsx` (new cases fail first): minus sign on the row and the summary, the `PO_DISCOUNT_EXCEEDS_SUBTOTAL` message on the charge section; visual: editor and amend drawer | T9, T10 |
| T12 | fe | ui | `apps/web/src/features/purchase/po/components/po-charge-breakdown-card.tsx`, `apps/web/src/features/purchase/po/components/po-lines-table.tsx`, `apps/web/src/features/purchase/po/components/po-print.ts`, `apps/web/src/test/purchase/po/components/po-charge-breakdown-card.test.tsx`, `apps/web/src/test/purchase/po/components/po-print.test.ts`, `apps/web/src/test/purchase/po/components/po-detail.test.tsx` | `frontend-ui`, `print-report`, `frontend-testing` | FD08, FS03, FU08, FT02 | `bun run --cwd apps/web test:ui src/test/purchase/po/components/po-charge-breakdown-card.test.tsx src/test/purchase/po/components/po-print.test.ts` (new cases fail first): AC17, the "Diskon" line from `charge_discount`; visual: PO detail | T9 |
| T13 | docs | docs | `docs/modules/purchase/po-discount/`, `docs/modules/README.md`, `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json`, `docs/testing/purchase-po-discount-fe-uit.md` | `module-documentation` | – | Links resolve; status `implemented`; `bun run --cwd apps/api postman:validate` (JSON only); then one example request whose name ends with `(discount)` exists for each changed PO writer of `api.md` (draft create, replace, financials, amend): `grep -c '(discount)' apps/api/docs/postman/erp-flamboyan.postman_collection.json` prints 4 or more, and the orchestrator reads the four items; the UIT document lists the screens of `ui.md`; runs before the last CODE review | T6, T7, T8, T11, T12 |

Notes:

- N1: migration 1 only adds the enum value. PostgreSQL refuses a new enum value in the
  transaction that adds it, so the constraints and the trigger go in migration 2. Migration 2 is
  a hand-made folder with a later timestamp (`orchestrator` O4, L072): three `CHECK` constraints (BR1 on both tables, the BR2 amount rule on discount rows),
  `CREATE OR REPLACE FUNCTION purchase_order_charge_choice_check` with the discount rule in the
  PO currency and in IDR, and a drop and create of the trigger on `purchase_orders` with
  `subtotal_amount` and `subtotal_amount_idr` in its `UPDATE OF` list. After phase B, compare
  each `_prisma_migrations.checksum` with `shasum -a 256` of its file. No statement updates or
  deletes a row.
- N2: `compat-pre-discount/` is a frozen copy of `po.schema.ts` at the fork SHA, as
  `compat-main/` is for an earlier change. AC25 parses a response without a discount with it.
  AC31 parses a response with a discount with a second copy that differs only by the enum value.
- N3: every writer already takes the PO row lock first (`lockPurchaseOrder`). The discount rule
  adds no lock. The service check of BR3 runs inside the transaction, after the lock, on the
  recomputed subtotal. The AB6 test holds the PO row lock in one transaction and starts the
  second writer (`backend-testing`, held-lock race).
- N4: BR8 lives in `resolveChargeCategories` (`purchase-order.shared.ts:296-328`): take the
  master pair when the master treatment or the snapshot treatment is `DISCOUNT`; else keep the
  snapshot. BR6 lives in `calculatePurchaseOrderCharges`: cap each discount IDR amount to the
  subtotal IDR that is left, in `sort_order`. T4 and T5 both edit this file; they are in one
  track and in order.
- N5: after the contract SHA, `apps/web` does not typecheck until T10 adds the label of
  `DISCOUNT` to `CHARGE_TREATMENT_LABELS` (`Record<PurchaseChargeTreatmentDTO, …>`). T10 has no
  dependency inside the `fe` track, so the `fe` worker runs it first.
- N6: the web formula mirrors of T9 are preview only (FD09). The sign in the UI comes from the
  `treatment` of the charge row or of the picked category, never from the label.
- N8: the contract lock is one commit (`backend-dev-flow` → Contract lock, H07): both
  migrations, the migration test, the enum, and the shared schemas. The worker commits only
  after phase B and the shared tests pass. Task ids T2 and T3 are not used: they were merged
  into T1 after PLAN review r2.
- N7: the plan branch is behind `main` (PR #243 merged after the branch point). The
  orchestrator merges `main` into the branch before the contract lock and records the commit as
  `Base commit`. The merge changes no file of this plan.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | claude:opus | `bugfix/po-discount-deduction` (feature worktree `../ERP-FLAMBOYAN-po-discount`) | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `apps/api/src/test/migration/po-discount.migration.test.ts`, `packages/shared/src/enums.ts`, `packages/shared/src/master/charge-category/`, `packages/shared/src/purchase/po/` (no route, flow §6.2) | `apps/web/`, `apps/api/src/` except the one migration test |
| be | claude:opus | `bugfix/po-discount-deduction-be` | `apps/api/src/modules/application/purchase/`, `apps/api/src/modules/application/master/charge-category/`, `apps/api/src/test/purchase/`, `apps/api/src/test/master/charge-category/`, `apps/api/prisma/seed-data/purchase-charge-categories.ts` | `apps/web/`, `packages/`, `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/` |
| fe | claude:sonnet | `bugfix/po-discount-deduction-fe` | `apps/web/src/features/purchase/po/`, `apps/web/src/features/master/charge-category/`, `apps/web/src/test/purchase/po/`, `apps/web/src/test/master/charge-category/` | `apps/api/`, `packages/` |
| docs | orchestrator | `bugfix/po-discount-deduction`, after the tracks merge | `docs/modules/purchase/po-discount/`, `docs/modules/README.md`, `docs/prd/README.md`, Postman collection, `docs/testing/purchase-po-discount-fe-uit.md`, the plan's ledger | `apps/*/src/`, `packages/` |

No renamed label and no removed symbol: the L055 grep found no test or screen outside these
folders that reads the changed functions (`calculatePurchaseOrderCharges`,
`calculatePurchaseOrderTotals`, `chargeBreakdownFromRows`, `summarizeChargeScopes`,
`calculateAmendTotals`, `CHARGE_TREATMENT_LABELS`).

## Execution Context

- Execution mode: `1` (Full execution; user, 2026-11-11)
- Transport: `cli`
- Orchestrator: `claude:claude-fable-5-2` (this session)
- Doc author: `claude:claude-fable-5-2` (the orchestrator)
- Doc reviewer: `codex:gpt-6-luna`, effort `high`
- Main executor (contract + be): `claude:opus`, cost cap USD 15 per launch (`--max-budget-usd`)
- Parallel executors (fe, be-<module>, or `none`): fe = `claude:sonnet`, cost cap USD 15 per launch
- Code reviewer: `codex:gpt-6-luna`, effort `medium`
- Review cap: 5 per stage
- Finish: push + draft PR + CI check
- GitHub tracking: `yes`
- Team mode: `solo`
- Contract SHA: `5e6b5b6c`
- Fork SHA (track worktrees start here): `5e6b5b6c`
- Base commit: `b0b042c1` (merge of `origin/main` at `94d93237` into the branch, N7)
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port):

  | Owner | Development database | Test database | `REDIS_DB` (dev / test) | Command scope |
  |---|---|---|---|---|
  | contract (feature worktree `../ERP-FLAMBOYAN-po-discount`) | `flamboyan_podiscount` | `flamboyan_podiscount_test` | 4 / 6 | Prisma commands, `test:migration`, shared tests |
  | be (`../ERP-FLAMBOYAN-po-discount-be`) | `flamboyan_podiscount` | `flamboyan_podiscount_test` | 4 / 6 | `apps/api` tests; takes the slot after the contract SHA |
  | fe (`../ERP-FLAMBOYAN-po-discount-fe`) | none | none | none | Vitest only; no dev server |
  | orchestrator (O7) | `flamboyan_podiscount` | `flamboyan_podiscount_test` | 4 / 6 | full verify; takes the slot after the `be` track settles |

  One slot, three owners in turn: never two runners at the same time. Redis index 5 was not
  used: it held keys of another session.

## GitHub

- Milestone: #12
- Issues: contract #244, be #245, fe #246, docs #247
- Branch cleanup: `PENDING` (repo setting not verified; `github-tracking` → Branch cleanup). A `keep` choice is a ledger `cleanup` row, never an edit here

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| review-DESIGN-r1 | – | codex:gpt-6-luna (high), Codex CLI 0.167.0, transport cli | `27c31c04` | `codex exec -s read-only` | REVISE, 5 medium | `docs/reviews/2026-11-10-po-discount-design-r1.md` |
| review-DESIGN-r2 | – | codex:gpt-6-luna (high) | `c872cca1` | `codex exec -s read-only` | REVISE, 3 medium | `docs/reviews/2026-11-10-po-discount-design-r2.md` |
| review-DESIGN-r3 | – | codex:gpt-6-luna (high) | `2d564794` | `codex exec -s read-only` | REVISE, 2 medium | `docs/reviews/2026-11-10-po-discount-design-r3.md` |
| review-DESIGN-r4 | – | codex:gpt-6-luna (high) | `499c129c` | `codex exec -s read-only` | REVISE, 2 medium | `docs/reviews/2026-11-10-po-discount-design-r4.md` |
| review-DESIGN-r5 | – | codex:gpt-6-luna (high) | `bfc30664` | `codex exec -s read-only` | APPROVED, 0 open | `docs/reviews/2026-11-10-po-discount-design-r5.md` |
| review-PLAN-r1 | – | codex:gpt-6-luna (high) | `966b0385` | `codex exec -s read-only` | REVISE, 3 medium | `docs/reviews/2026-11-10-po-discount-plan-r1.md` |
| review-PLAN-r2 | – | codex:gpt-6-luna (high) | `eeb340b6` | `codex exec -s read-only` | REVISE, 1 medium | `docs/reviews/2026-11-10-po-discount-plan-r2.md` |
| review-PLAN-r3 | – | codex:gpt-6-luna (high) | `8f2f9900` | `codex exec -s read-only` | REVISE, 1 medium | `docs/reviews/2026-11-10-po-discount-plan-r3.md` |
| review-PLAN-r4 | – | codex:gpt-6-luna (high) | `c4079dd5` | `codex exec -s read-only` | REVISE, 1 medium | `docs/reviews/2026-11-10-po-discount-plan-r4.md` |
| review-PLAN-r5 | – | codex:gpt-6-luna (high) | `ff817a32` | `codex exec -s read-only` | APPROVED, 0 open high/medium, 1 low accepted | `docs/reviews/2026-11-10-po-discount-plan-r5.md` |
| readiness | – | claude:opus, Claude Code 2.1.311, transport cli | `b0b042c1` | worker probe (`transports.md` §4) in a scratch worktree, throwaway branch, `--max-budget-usd 3` | pass | both commits, `bun --version` 1.3.14, Postgres and Redis reachable, no file left, no prompt; worktree and branch removed |
| readiness | – | claude:sonnet, Claude Code 2.1.311, transport cli | – | – | pass (existing row) | `transports.md` §4, 2026-11-06, same CLI version |
| readiness | – | codex:gpt-6-luna, Codex CLI 0.167.0, reviewer | – | – | pass (existing row) | `transports.md` §4, 2026-11-06; ten review rounds in this plan returned a verdict |
| contract-lock phase A | T1 | claude:opus, transport cli, cap USD 15 | `81c2a80a` → working tree | schema edit only; `bunx prisma validate` | 0, checkpoint | `/tmp/po-discount/t1-phaseA.out`; one line added to `schema.prisma` |
| contract-lock migration SQL | T1 | orchestrator | working tree | `env DATABASE_URL=<track dev db> bunx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script` (`migrate dev` refuses a non-interactive session, L085) | 0 | `20261111040118_po_discount_treatment/migration.sql`: one `ALTER TYPE … ADD VALUE`, no `DROP` |
| contract-lock | T1 | claude:opus, transport cli, cap USD 15 | `81c2a80a` → `5e6b5b6c` | migrate deploy dev+test; migrate status; prisma generate; `bun run test:migration`; shared test `src/purchase/po src/master/charge-category`; shared gate; API gate; `check:parity` | 0 (each final run), succeeded | test:migration 210 pass / 0 fail (RED 11 fail first); shared 197 pass (RED 7 fail first); shared gate 1168 pass; API gate green (1 R007 warning, existing); parity 0 error; web typecheck not run (N5). Orchestrator check: commit exists, shared tests rerun 197 pass, migration 2 read (no row write), both checksums match on the dev database |
| fan-out | T4–T8 | claude:opus, transport cli, cap USD 15, shell `bbnj0jxwi` | `5e6b5b6c` → – | launch in `../ERP-FLAMBOYAN-po-discount-be`, spec `/tmp/po-discount/be.spec` | running | `/tmp/po-discount/be.out` |
| fan-out | T9–T12 | claude:sonnet, transport cli, cap USD 15, shell `b3dbwd7g1` | `5e6b5b6c` → – | launch in `../ERP-FLAMBOYAN-po-discount-fe`, spec `/tmp/po-discount/fe.spec` | running | `/tmp/po-discount/fe.out` |
| execute | T4 | claude:opus | `5e6b5b6c` → `1f5559fd` | `bun run --cwd apps/api test src/test/purchase/po/po.discount.calc.test.ts src/test/purchase/po/po.charges.test.ts` | 1 → 0 | 20 pass; orchestrator rerun of the calc test: 13 pass |
| execute | T5 | claude:opus | `1f5559fd` → `a531e607` | `… test src/test/purchase/po/po.discount.writers.test.ts src/test/purchase/po/po.discount.routes.test.ts` | 1 → 0 | 22 pass (RED 6 fail) |
| execute | T6 | claude:opus | `a531e607` → `298e876e` | `… test src/test/purchase/po/po.discount.lifecycle.test.ts` (+ approval, cancel-incoming) | 1 → 0 | 23 pass (RED 5 fail) |
| execute | T7 | claude:opus | `298e876e` → `4c8201fe` | `… test src/test/purchase/po/amend` | 1 → 0 | 65 pass (RED 5 fail) |
| execute | T8 | claude:opus | `4c8201fe` → `7749efad` | `… test src/test/master/charge-category` | 1 → 0 | 29 pass (RED 6 fail) |
| track-check be | – | claude:opus | `7749efad` | API gate; `test src/test/purchase/`; `test src/test/master/charge-category`; `check:parity` | 0 | 790 + 29 pass; gate green (1 R007 warning, existing) |
| security-be | – | claude:opus | `7749efad` → `a82993e9` | `backend-security-review`; `check:security` | 0, checkpoint | `docs/reviews/2026-11-11-po-discount-be-security.md`: 2 low. Dispositions (orchestrator): F1 accepted → fix dispatch; F2 accepted → README AB2 in T13 (400, not 422) |
| continuation be | F1 | claude:opus, cap USD 15 | `a82993e9` → `56a09f4a`, `b193f182` | calc test (1 → 0); API gate; `test src/test/purchase/`; `test src/test/master/charge-category`; `check:parity` | 0, succeeded | RED `landed_cost` 0.01 against 0.02 at 8 × 10^13, GREEN 14 pass; 791 + 29 pass; evidence file: F1 fixed, F2 → T13, Status PASS. Track be settled at `b193f182`; security gate closed by the dispositions |
| execute | T10 | claude:sonnet | `5e6b5b6c` → `e33449e3`, `8ef1bd0c`, `bab9bd5f` | `test:logic` / `test:ui src/test/master/charge-category`; `typecheck:heap` | 1 → 0 | three commits for one task (picker and dialog test followed the first commit); 19 logic, 2 UI |
| execute | T9 | claude:sonnet | `e33449e3` → `b3ef847e` | `test:logic po-charge-scope.test.ts po-amend-calc.test.ts` | 1 → 0 | RED 17 fail, GREEN 33 |
| execute | T11 | claude:sonnet | `8ef1bd0c` → `ecafd09c` | `test:ui po-charges-editor.test.tsx amend-summary.test.tsx` (+ amend-charges, editor integration) | 1 → 0 | RED 10 fail, GREEN 30; three helper tests written after their code (no RED recorded) |
| execute | T12 | claude:sonnet | `ecafd09c` → `0e570c4c` | `test:ui po-charge-breakdown-card.test.tsx`; `test:logic po-print.test.ts` (the plan named `test:ui`; the file is a logic test) | 1 → 0 | GREEN 41 + 13; print HTML `/tmp/po-discount/po-print-discount.html` shows `DISKON − Rp100` (PLAN r5 low finding closed) |
| track-check fe | – | claude:sonnet; orchestrator rerun | `bab9bd5f`; `a41a7be5` | web gate; `test:ui src/test/purchase/po`; `verify-greps --include-ui` | 0 | 2425 logic, 411 UI, no grep hit; orchestrator rerun of the web gate at `a41a7be5`: 0, 2425 pass |
| security-fe | – | claude:sonnet | `bab9bd5f` → `a41a7be5` | `frontend-security-review`; `check:security` | 0, checkpoint | `docs/reviews/2026-11-11-po-discount-fe-security.md`: 2 low, no fix needed. Dispositions (orchestrator): 1 rejected for this change (legacy print popup, L057, unchanged code); 2 accepted as "verify after merge" in O7. No continuation launch: no accepted fix. Track fe settled at `a41a7be5`; security gate closed |
| review-CODE-be-r1 (try 1) | – | codex:gpt-6-luna (medium) | `b193f182` | `codex exec -s read-only`, diff `/tmp/po-discount/review-be-b193f182.diff` | BLOCKED: partial read, no code finding; not an approval | `/tmp/po-discount/code-be-r1.blocked.out`; retried once with full-read rules (`review-loop.md` step 3) |
| review-CODE-fe-r1 | – | codex:gpt-6-luna (medium) | `a41a7be5` | `codex exec -s read-only`, diff `/tmp/po-discount/review-fe-a41a7be5.diff` | APPROVED, 0 open | `docs/reviews/2026-11-10-po-discount-code-fe-r1.md` |

| review-CODE-be-r1 (retry) | – | codex:gpt-6-luna (medium) | `b193f182` | `codex exec -s read-only`, diff `/tmp/po-discount/review-be-b193f182.diff`, full-read rules | APPROVED, 0 open | `docs/reviews/2026-11-10-po-discount-code-be-r1.md` |
| integration | – | orchestrator | `0442bdc3` → `2b62c56b`, `405dffc9` | `git merge --no-ff bugfix/po-discount-deduction-be`; `git merge --no-ff bugfix/po-discount-deduction-fe` | 0, no conflict | default merge subjects |
| execute | T13 | orchestrator | `405dffc9` → this commit | `bun run --cwd apps/api postman:validate`; `grep -c "(discount)"` on the collection; `git diff --check` | 0 | 4 example requests read (create, replace, financials, amend), add-only diff of 154 lines; module docs, index, and PRD row `implemented`; README AB2 corrected to 400 (be security F2); UIT document `docs/testing/purchase-po-discount-fe-uit.md`, status not run |
| baseline verify | – | orchestrator | `6c686f11` | `check:bun`; `prisma generate`; API build; API gate; shared gate; `test:migration`; `bun run --cwd apps/api test`; `check:parity`; `check-parity.ts --strict`; web gate; `test:ui`; web build; `verify-greps --include-ui`; `check:security` | 0 for each of the 14 steps | `/tmp/po-discount/verify.log`: API 4992 pass / 0 fail; web logic 2425 pass; web UI 1587 pass; strict parity 0 error; security-quality PASS (87 changed files, 2 scopes). fe security item "verify after merge": the route tests of the be track pass on the merged branch |
| review-CODE-branch-r1 | – | codex:gpt-6-luna (medium), 4 slices | `3bc4488a` | `codex exec -s read-only` per slice | REVISE: 3 medium, 1 low (A REVISE, B REVISE, C REVISE, D APPROVED) | `docs/reviews/2026-11-10-po-discount-code-branch-r1.md`: A-F1 rejected with evidence (older than this change), B-F1, B-F2, C-F1 accepted |
| fix-CODE-branch-r1 | B-F1, B-F2 | claude:opus, transport cli, cap USD 15 | `09281c71` → `3adcbdfa` | `bun run --cwd apps/api test src/test/purchase/`; API gate | 0 | 793 pass / 0 fail; tests only, no production change |
| fix-CODE-branch-r1 | C-F1 | claude:sonnet, transport cli, cap USD 15 | `09281c71` → `45f4f375` | web gate; `test:ui src/test/purchase/po`; `verify-greps --include-ui` | 0 | RED 950.000 → GREEN 900.000 on the term preview; "Total PO" keeps 950.000; prop `grandTotal` → `payableTotal`; the amend drawer already used the supplier payable |
| integration | – | orchestrator | `09281c71` → `101ef85f`, `d6e28a38` | two `git merge --no-ff`; `test src/test/purchase/po/po.discount.routes.test.ts`; `test:ui` of the two changed web test files; `bun run --cwd apps/web typecheck:heap` | 0 | 11 pass; 9 pass; tsc clean (L033: affected tests and tsc only) |
| review-CODE-branch-r2 | – | codex:gpt-6-luna (medium), 4 slices | `7d95852e` | `codex exec -s read-only` per slice | not approved: A BLOCKED (partial read), B APPROVED (1 low), C REVISE (1 low), D APPROVED; 0 high or medium finding named | `docs/reviews/2026-11-10-po-discount-code-branch-r2.md`: B-F1 and C-F1 accepted; slice A reviewed again in r3 |
| fix-CODE-branch-r2 | B-F1 | claude:opus, cap USD 15 | `5dd0da93` → `ed6f0d50` | `test src/test/purchase/po/po.discount.routes.test.ts`; `typecheck:heap` | 0 | 11 pass; amend refuses a top-level `total_amount` with 400 (`amend.schema.ts:60`, `amend.route.ts:15`); test only |
| fix-CODE-branch-r2 | C-F1 | claude:sonnet, cap USD 15 | `5dd0da93` → `46e7bdf7` | web gate; `test:ui src/test/purchase/po`; `verify-greps --include-ui` | 0 | RED 4 fail → GREEN 9; logic 2429, UI 413; helper line in the amend drawer for an inactive category |
| review-CODE-branch-r3 | – | codex:gpt-6-luna (medium), 4 slices | `746aeef6` | `codex exec -s read-only` per slice; slice B retried once | not approved: A APPROVED, B APPROVED (1 low, accepted risk), C REVISE (FQ01: missing RED runs), D APPROVED | `docs/reviews/2026-11-10-po-discount-code-branch-r3.md` |
| evidence-CODE-branch-r3 | C-F1 | claude:sonnet, cap USD 15 | `746aeef6`, no commit | temporary break, `test:logic` of three test files, restore | RED then 0 | 1 of 9, 2 of 11, 2 of 11 tests fail when the behavior is broken; all pass after the restore; `git status` empty |
| review-CODE-branch-r4 | – | codex:gpt-6-luna (medium), slice C | `63918069` (code = `746aeef6`) | `codex exec -s read-only` | APPROVED, 0 open high/medium; branch verdict APPROVED (A, B, D in r3; C in r4) | `docs/reviews/2026-11-10-po-discount-code-branch-r4.md`; 2 low accepted risks |
| lessons | – | orchestrator | `08dd11ff` → this commit | `lessons.ts new` × 11; `lessons.ts check` | 0 (1 warning: fold due, 21 active) | L101 reviewer BLOCKED after a partial read and on a `.js` import path (be r1, branch r2 A, branch r3 B); L102 plan T12 named the wrong test suite; L103 plan T11 listed a component without a caller (branch r4 F1); L104 discovery missed callers of the totals formula (DESIGN r1 F2, r2 F1); L105 Redis index 5 was in use; L106 README AB2 status code wrong twice (be security F2, fix `ed6f0d50`); L107 tests written after their code (branch r3 C-F1); L108 float risk judged by 2^53 (be security F1); L109 the user asked for a live view of the workers; L110 blocked worker commands; L111 contract lock planned as three tasks (PLAN r2 F1). No lesson: the tier was first named Standard (one-step slip, corrected before any file); PLAN r1, r3, r4 findings and DESIGN r3 to r4 findings (plan and design gaps fixed in the documents; rules exist); branch r1 A-F1 (rejected with evidence); the session restart that lost DESIGN r2 (L094 covers `/tmp`). The lessons were written at branch finish, not at each incident (L032): the user chose this branch for them on 2026-11-11, so this head needs a review of the delta |
| review-CODE-branch-r5 | – | codex:gpt-6-luna (medium), delta | `3585fc38` | `codex exec -s read-only`, diff `08dd11ff..3585fc38` | REVISE at the cap: 2 low (evidence paths of L109 and L110), 0 high or medium; the delta holds only lessons and one ledger row | `docs/reviews/2026-11-10-po-discount-code-branch-r5.md`; both accepted and fixed; fix-only round r6 |
| review-CODE-branch-r6 | – | codex:gpt-6-luna (medium), fix-only | `8e0c2e1c` | `codex exec -s read-only`, diff `3585fc38..8e0c2e1c -- docs/lessons` | APPROVED; the CODE loop is closed | `docs/reviews/2026-11-10-po-discount-code-branch-r6.md` |
| final verify | – | orchestrator | `08dd11ff` (code of the final head) | `branch-finish` §1 and §2: protected-branch, commit-msg, `check:bun`, prisma validate, generate, migrate status (dev, test), API build, API gate, shared gate, `test:migration`, full API test, parity, strict parity, web gate, `test:ui`, web build, verify-greps, `check:security`, `postman:validate`, `lessons check` | 0 for each of the 21 steps | `/tmp/po-discount/verify-final.log`: API 4994 pass / 0 fail; shared 1168; migration 210; web logic 2429; web UI 1589; security-quality PASS. Not run: browser or UIT cases (`docs/testing/purchase-po-discount-fe-uit.md` is `not run`) |

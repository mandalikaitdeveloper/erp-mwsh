# Plan: One approval at the Work Order, PO completeness gate

Date: 2026-10-28 · Branch: `feature/wo-single-approval` (flow §2.0) · Tier: Full
Modules: [purchase / wo-single-approval](../modules/purchase/wo-single-approval/README.md) (design approved by the user 2026-10-28 at `1b5187c3`; DESIGN review r32 APPROVED)

## Change brief

- The WO approval becomes the one quantity decision; a planner approves many WOs at once
  ([README](../modules/purchase/wo-single-approval/README.md) BR1–BR2, [flow](../modules/purchase/wo-single-approval/flow.md#bulk-wo-approval)).
- `PURCHASE_PO_APPROVAL_ENABLED=false` makes submit publish the PO with the `publish` key (BR3, BR4, BR16).
- A completeness gate guards submit and approve, with one 422 `PO_INCOMPLETE` (BR5, BR6, BR10, [flow](../modules/purchase/wo-single-approval/flow.md#completeness-gate)).
- Explicit "Tanpa biaya tambahan" and "Non-PPN" choices, with a DB trigger (BR11, BR14, BR17).
- Amend moves to the `amend` key; submit and approve get idempotency (BR7, BR8, BR13).
- Integrity fixes the design found: WO locks in every allocation writer (BR12), the
  `SUPPLIER_CATEGORY` advisory lock (BR18), the lost `manual_reason` read path (README Codebase findings).
- Non-goals: removing the PO approval code, a UI setting for the flag, editing quantity after publish
  (README → Scope).

## Tasks

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | contract | migration | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<ts>_wo_single_approval/migration.sql`, `apps/api/src/test/setup.ts`, `apps/api/src/test/migration/` | `backend-database` | D01, D02, D07, D13, D14 | Two phases (`orchestrator` O4): schema edit → `migrate dev --create-only` by the main session → SQL reviewed, then hand-added: trigger `purchase_order_charge_choice_check` (N1) and the Role grant (N2). From `apps/api`: `migrate deploy`, `migrate status`, `bunx prisma generate`, test DB `migrate deploy`, `bun run test:migration` (trigger refuses a direct conflicting insert at commit, AC14 DB part; grant is idempotent) | – |
| T2 | contract | shared contract | `packages/shared/src/purchase/` (approval, po, amend, candidates, new `po/settings.schema.ts`, their `.schema.test.ts`), `packages/shared/src/rbac/permissions.ts`, `apps/api/prisma/seed-data/rbac.ts` | `backend-module`, `backend-auth` | H01, H06, S01, S11 | Additive lock (N7): `idempotency_key` is optional in the submit and approve schemas here; new response fields are optional. `cd packages/shared && bun test src/purchase src/rbac` (fails first): new fields and codes (N3), omitted flags have no default, financials and amend accept a flag-only change (AC33 schema part), bulk 1–100 rows and no duplicate id (AB2), AC32 compat test parses new sample responses with a frozen copy of the `main` schemas; `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` (flow §6.2 step 4) | T1 |
| T3 | be | config + endpoint | `apps/api/src/config/env.ts`, `apps/api/.env.example`, `apps/api/src/lib/locks.ts` (new, `SUPPLIER_CATEGORY` beside the RBAC keys pattern), `apps/api/src/modules/application/purchase/po/settings/`, `po.route.ts`, `apps/api/src/test/purchase/po/settings/` | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, S01, H01 | `bun run --cwd apps/api test src/test/purchase/po/settings` (fails first): `GET /po/settings` 401, 403 without any `read` key, 200 with `po_approval_enabled` (AC20 settings row) | T2 |
| T4 | be | service | `apps/api/src/modules/application/suppliers/` (`supplier.service.ts`, `fragrance/fragrance.service.ts`, `import/bulk/bulk.upsert.ts`, `fragrance/import/bulk/bulk.upsert.ts`), `apps/api/src/modules/application/inventory/rm/rm.service.ts`, `apps/api/src/modules/application/inventory/fg/builder/builder.service.ts`, `apps/api/src/modules/application/inventory/rm/import/bulk/bulk.upsert.ts`, `apps/api/src/test/suppliers/`, `apps/api/src/test/inventory/` | `backend-database`, `backend-testing` | D14, T07 | BR18: the transaction owner takes `SUPPLIER_CATEGORY` exclusive as its first statement, never a helper. Owners: supplier and fragrance services, both supplier import upserts, `rm.service.ts` (lock before the RM `FOR UPDATE` at `:197`, then `syncSuppliers` at `:224`), the FG builder (`:49-118`), the RM import upsert. The helpers `inventory/shared/{rm-write,supplier-resolve}.shared.ts` do not change. `bun run --cwd apps/api test src/test/suppliers src/test/inventory`: existing suites green; through each real caller, a test asserts the advisory lock is held before the first row lock (fail first) | T3 |
| T5 | be | service | `apps/api/src/modules/application/purchase/internal/purchase-order.mapper.shared.ts`, `po/po.service.ts` (detail and list mapping, replace, cancel), `po/deleted-draft/deleted-draft.service.ts`, `apps/api/src/test/purchase/po/` | `backend-endpoint`, `backend-database`, `backend-testing` | H01, H06, D12, D14, T07 | Two parts in one commit. (a) Mapper and detail, list, approvals mapping write the new PO-level fields with their simple values (`no_additional_charges`, `vat_exempt`, `published_without_approval`, `amend_choice_changes: []`, `completeness_missing: null`, `item_extras` with `manual_reason` and `wo_open_qty: null`), so every later suite parses responses; T9 fills the computed values. (b) BR12: replace, delete, remainder cancel lock the affected WO rows after the PO row. `bun run --cwd apps/api test src/test/purchase/po` with held-lock race tests for replace, delete, cancel, and draft create against a submit (AC15 writer rows, fail first) | T2 |
| T6 | be | service + endpoint | `apps/api/src/modules/application/purchase/po/approval/` (incl. new `completeness.utils.ts`), `po/po.service.ts` (lock step / commitment check split, `assertFgDestinationItems` on locked rows, `resolveDetail` and its queries take a transaction client), `internal/purchase-order.shared.ts`, `apps/api/src/test/purchase/po/` | `backend-endpoint`, `backend-database`, `backend-testing` | H01, E01, D12, D14, T02, T07 | Gate, error order, flag-on path (N4): `bun run --cwd apps/api test src/test/purchase/po` (fail first) — AC6, AC7, AC12, AC19, AC27, AC35 (service), AC38, AC39, AC40, AC42, AC44, AC15 (submit, approve rows), AB3, AB4, 409 `PURCHASE_ORDER_INVALID_STATUS` (AC20 rows); BR1 regressions on submit, approve, and flag-off publish: an unapproved WO allocation stays 422 and an allocation over the WO quantity stays 409 `WORK_ORDER_ALLOCATION_OVERFLOW` after the lock-step split (existing `po.service.test.ts:2392`, `:2484` keep passing); updated existing 422-status assertions; `resolveDetail(tx)` returns the uncommitted state inside a transaction (service test) | T5 |
| T7 | be | service + endpoint | `po/approval/`, new `po/approval/decision-request.shared.ts`, `apps/api/src/test/purchase/po/` | `backend-endpoint`, `backend-auth`, `backend-testing` | S11, T08, S14, A01 | Flag-off publish and idempotency (N5): tests (fail first) for AC4, AC5, AC16, AC22, AC23, AC29 (service), AC31, AB7, BR4, replay `replayed: true` and no activity log, scope per actor, 400 without key, 409 `IDEMPOTENCY_CONFLICT`; AC20 rows for submit and approve (401, 403, success, each planned error row) | T6 |
| T8 | be | service + endpoint | `po/po.service.ts` (create, replace, financials), `po/po.route.ts` (shared financials schema), `po/amend/` (route key, service, audit), `apps/api/src/test/purchase/po/`, `apps/api/src/test/purchase/po/amend/` | `backend-endpoint`, `backend-auth`, `backend-testing` | H01, H06, D13, S14, S02 | Flags and amend key: tests (fail first) for AC8, AC11, AC14 (service, race), AC17, AC26, AC33, AC34, AB5, `PO_CHARGE_CHOICE_CONFLICT` rows; AC20 rows for amend, draft create, replace, financials (401, 403, success, each planned error row) | T6 |
| T9 | be | service | `po/po.service.ts` (detail, list, approvals mapping), `internal/purchase-order.mapper.shared.ts`, `po/candidates/candidates.service.ts` (rebuild keeps `manual_reason`), `apps/api/src/test/purchase/po/` | `backend-endpoint`, `backend-database`, `backend-testing` | H01, H04, H06, D09 | Response fields (N3): tests (fail first) for AC28 (service, one batched reserved query), AC29 (field), AC30, AC34 (`amend_choice_changes`), AC20 rows for `GET /po`, `GET /po/:slug`, `GET /po/approvals` (parse with `ResponsePurchaseOrderSchema`); AC36 route part (replace with only notes changed keeps the stored `manual_reason`) | T7, T8 |
| T10 | be | endpoint | `po/candidates/` (bulk route ×3, controller, service), `apps/api/src/modules/application/forecast/rm/internal/rm-work-order.shared.ts` (shared period predicate and snapshot query), `apps/api/src/test/purchase/po/candidates/` | `backend-endpoint`, `backend-database`, `backend-auth`, `backend-testing` | D09, D12, D14, S05, A01, T07 | Bulk set-based (flow → Bulk WO approval): tests (fail first) for AC1, AC2, AC3, AC13, AC37, AC41, AC43, AB1, AB2, AC20 bulk rows (401, 403, 200 per path); one activity log entry per call | T4, T9 |
| T11 | fe | api-client | `apps/web/src/features/purchase/po/{po.service,po.queries,use.po}.ts`, `apps/web/src/features/purchase/po/candidates/`, `apps/web/src/features/forecast/rm/` (bulk hook), `apps/web/src/features/purchase/po/components/actions/{submit-dialog,approve-dialog}.tsx` (send `idempotency_key`), `apps/web/src/test/purchase/po/`, `apps/web/src/test/purchase/po/candidates/`, `apps/web/src/test/forecast/rm/` | `frontend-api-client`, `frontend-testing` | FA02, FA06, FD05, FS10, FQ01, FQ03, FT02 | `bun run --cwd apps/web test:logic src/test/purchase src/test/forecast/rm` (fail first): bulk and settings services with exact `apiFetch` calls; submit and approve key lifecycle (AC18), both dialogs send the key; shared bulk hook (AC25 logic): partial result, failed-row messages, invalidation of both screens' queries; flag payload converter sends a changed flag only | T2 |
| T12 | fe | ui | `apps/web/src/features/forecast/rm/components/` (Recommendation selection), `apps/web/src/features/purchase/po/candidates/components/candidate-work-order-panel.tsx`, `apps/web/src/test/forecast/rm/components/`, `apps/web/src/test/purchase/po/candidates/` | `frontend-ui`, `frontend-auth`, `frontend-testing` | FU01, FU04, FU05, FU08, FS01, DS-N01 | `bun run --cwd apps/web test:ui src/test/forecast/rm/components src/test/purchase/po/candidates` (fail first): AC24, AC25 in both screens; `visual: /forecast/rm Rekomendasi`, `visual: Purchase Draft kandidat` | T11 |
| T13 | fe | form | `apps/web/src/features/purchase/po/components/form/` (editor switches, `po-editor-defaults.ts` and `po-form-payload.ts` read and send the reason from `item_extras`, slug error mapping), `apps/web/src/features/purchase/po/components/actions/submit-dialog.tsx` (checklist), `apps/web/src/test/purchase/po/components/`, `apps/web/src/test/purchase/po/form/` | `frontend-forms`, `frontend-auth`, `frontend-testing` | FF01, FF02, FF05, FF06, FA03, FS01, FS10, FQ01 | `bun run --cwd apps/web test:logic src/test/purchase/po/form` (fail first): reason default from `item_extras`, notes-only payload keeps the reason (AC36 logic); `bun run --cwd apps/web test:ui src/test/purchase/po/components` (fail first): AC10, AC28 (UI), AC35 (UI), AC36, AC22 (button gating), editor switch turns off on a conflicting charge | T11 |
| T14 | fe | form | `apps/web/src/features/purchase/po/components/actions/` (amend drawer, `amend-form.ts`), `apps/web/src/features/purchase/po/po-amend-payload.ts`, `apps/web/src/test/purchase/po/components/`, `apps/web/src/test/purchase/po/po-amend-payload.test.ts` | `frontend-forms`, `frontend-testing` | FF01, FF05, FF07, FQ01, FQ02 | `bun run --cwd apps/web test:logic src/test/purchase/po/po-amend-payload.test.ts` and `test:ui src/test/purchase/po/components` (fail first): AC45, "Ubah PO" only with `amend` | T13 |
| T15 | fe | ui + route | `apps/web/src/features/purchase/po/components/` (detail, timeline, `po-print.ts`), `apps/web/src/components/layout/sidebar.config.ts`, `apps/web/src/components/layout/sidebar-nav.tsx` (inbox visibility from `GET /po/settings` and the approvals count query), `apps/web/src/features/rbac/permission/permission-scopes.ts`, `apps/web/src/test/purchase/po/components/`, `apps/web/src/test/layout/`, `apps/web/src/test/rbac/` | `frontend-ui`, `frontend-auth`, `print-report`, `frontend-testing` | FU01, FU04, FU08, FS01, FS03, FA06, FD05, DS-P01 | `bun run --cwd apps/web test:logic src/test/purchase/po/components/po-print.test.ts` (fail first): print shows `manual_reason` matched by item slug and escapes HTML in it (AC30 print); `test:logic src/test/rbac/permission-scopes.test.ts`; `test:ui src/test/purchase/po/components src/test/layout` (fail first): AC9, AC21 (inbox shows and hides as the settings and pending count change), AC29 (UI); `visual: PO detail + print` | T14 |
| T18 | be | shared contract | `packages/shared/src/purchase/approval/approval.schema.ts`, `packages/shared/src/purchase/po/po.schema.ts`, their `.schema.test.ts`, `apps/api/src/test/purchase/po/` | `backend-endpoint`, `backend-testing` | H01, H06, S11, FS10 | After the `fe` merge (N7): `idempotency_key` becomes required on submit and approve; the new `ResponsePurchaseOrderSchema` fields become required (present, nullable where api.md says null). `cd packages/shared && bun test src/purchase` (fail first): a request without the key fails; a response that omits a new field fails, and one with `null` for a nullable field passes; route test 400 without the key; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` | T10, T15 |
| T16 | docs | docs | `docs/modules/purchase/wo-single-approval/` (status `implemented`), `docs/modules/README.md`, `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json`, `docs/testing/purchase-wo-single-approval-fe-uit.md` (new) | `module-documentation` | – | links resolve; Postman scope of api.md; `bun run --cwd apps/api postman:validate`; UIT covers AC9, AC10, AC21, AC24, AC25, AC28, AC36, AC45; runs before the last CODE review | T18 |
| T17 | docs | release | `docs/modules/purchase/wo-single-approval/data.md` (runbook), PR body checklist | `module-documentation`, `branch-finish` | – | BR15 runbook: deploy 1 stop-start of API and worker with the flag `true`; deploy 2 flag `false`. The deployer confirms the stop-start and the release check before merge (asked in O9) | T16 |

Notes (decisions a skill template cannot show):
- N1: Trigger `purchase_order_charge_choice_check` is `DEFERRABLE INITIALLY DEFERRED` on
  `purchase_orders` and `purchase_order_charges`; it locks the PO row before its check ([data.md](../modules/purchase/wo-single-approval/data.md)).
- N2: Role grant SQL appends `purchase:po:<category>:amend` and `:publish` where `:order` is held,
  only when absent, for `fragrance`, `import`, `local` (BR8, BR16).
- N3: New response fields sit on the non-strict PO level only: `no_additional_charges`,
  `vat_exempt`, `published_without_approval`, `completeness_missing`, `item_extras`,
  `amend_choice_changes`. Item, approval, and amend-audit schemas stay unchanged ([api.md](../modules/purchase/wo-single-approval/api.md)).
- N4: Error order and lock step are in [flow.md → Completeness gate](../modules/purchase/wo-single-approval/flow.md#completeness-gate);
  the global lock order is README SOP D14. T6 keeps the flag-on path behavior except the gate and
  the 409 status code.
- N5: Flag-off submit and approve call one shared publish function, so their steps cannot drift
  ([flow.md → Submit with the flag off](../modules/purchase/wo-single-approval/flow.md#submit-with-the-flag-off)).
- N7: Two-step contract (flow §6.2 step 4 needs both typechecks green at the contract SHA). T2
  adds `idempotency_key` and the new response fields as optional, so the existing web build still
  compiles. T11 makes the web send the key. After the `fe` merge, T18 makes them required. The
  orchestrator runs T18 in the integration step (O7) with the `be` owner.
- N6: The `be` track runs T3–T10 in one worktree, in order, and T18 after the merge; the `fe` track starts at the contract
  SHA (after T2) and runs T11–T15. The `fe` track uses `bun run check:parity` without `--strict`
  until the merge.

## Rule and acceptance map (L007)

Every BR, AC, and AB of the README maps to one task Verification.

| Task | Business rules | Acceptance / abuse |
|---|---|---|
| T1 | BR8, BR11 (DB), BR16 (grant) | AC14 (DB), AC23 (column size) |
| T2 | BR13 (contract), BR14 (contract) | AC32, AC33 (schema), AB2 |
| T3 | BR9 (flag read) | AC20 (settings) |
| T4 | BR18 | AC41 (writer side) |
| T5 | BR12, N3 (initial fields) | AC15 (replace, delete, cancel, create) |
| T6 | BR1 (allocation guard), BR5, BR6, BR10, BR12 (submit, approve) | AC6, AC7, AC12, AC15, AC19, AC27, AC35, AC38, AC39, AC40, AC42, AC44, AB3, AB4 |
| T7 | BR3, BR4, BR13, BR16 | AC4, AC5, AC16, AC20 (submit, approve), AC22, AC23, AC29, AC31, AB6 (accepted risk recorded), AB7 |
| T8 | BR7, BR11, BR14, BR17 | AC8, AC11, AC14, AC17, AC20 (amend, create, replace, financials), AC26, AC33, AC34, AB5 |
| T9 | BR6 (read path) | AC28, AC29, AC30 (detail, rebuild), AC34, AC36 (route), AC20 (GET rows) |
| T10 | BR1 (WO approval), BR2 | AC1, AC2, AC3, AC13, AC37, AC41, AC43, AB1, AB2, AC20 (bulk rows) |
| T11 | BR13 (client) | AC18, AC25 (hook logic) |
| T12 | BR2 (UI) | AC24, AC25 |
| T13 | BR5, BR6, BR16 (UI) | AC10, AC22 (UI), AC28, AC35, AC36 (logic, UI) |
| T14 | BR7, BR14 (UI) | AC45 |
| T15 | BR9 | AC9, AC21, AC29 (UI), AC30 (print) |
| T18 | BR13 (required key), H06 | AC20 (400 without key) |
| T17 | BR15 | release check |

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | `claude:claude-opus-5-5` | `feature/wo-single-approval` | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `apps/api/prisma/seed-data/rbac.ts`, `apps/api/src/test/setup.ts`, `apps/api/src/test/migration/`, `packages/shared/src/purchase/`, `packages/shared/src/rbac/permissions.ts` (no route, flow §6.2) | `apps/web/`, `apps/api/src/modules/` |
| be | `claude:claude-opus-5-5` | `feature/wo-single-approval-be` | `apps/api/src/modules/application/purchase/`, `apps/api/src/modules/application/suppliers/`, `apps/api/src/modules/application/inventory/rm/rm.service.ts`, `apps/api/src/modules/application/inventory/fg/builder/builder.service.ts`, `apps/api/src/modules/application/inventory/rm/import/bulk/`, `apps/api/src/modules/application/forecast/rm/internal/rm-work-order.shared.ts`, `apps/api/src/config/env.ts`, `apps/api/src/lib/locks.ts`, `apps/api/.env.example`, `apps/api/src/test/purchase/`, `apps/api/src/test/suppliers/`, `apps/api/src/test/inventory/`; after the `fe` merge, for T18 only: `packages/shared/src/purchase/approval/approval.schema.ts`, `packages/shared/src/purchase/po/po.schema.ts` and their tests (ownership moves from `contract` to `be` at the contract SHA, feature-plan ownership rule) | `apps/web/`, other `packages/` paths, `apps/api/prisma/` |
| fe | `claude:claude-sonnet-5-5` | `feature/wo-single-approval-fe` | `apps/web/src/features/purchase/`, `apps/web/src/features/forecast/rm/`, `apps/web/src/app/(application)/purchase/`, `apps/web/src/components/layout/sidebar.config.ts`, `apps/web/src/components/layout/sidebar-nav.tsx`, `apps/web/src/features/rbac/permission/permission-scopes.ts`, `apps/web/src/test/purchase/`, `apps/web/src/test/forecast/rm/`, `apps/web/src/test/layout/`, `apps/web/src/test/rbac/`, `apps/web/src/routeTree.gen.ts` | `apps/api/`, `packages/` |
| docs | orchestrator (this session) | `feature/wo-single-approval`, after the tracks merge | `docs/modules/purchase/wo-single-approval/`, `docs/modules/README.md`, `docs/prd/README.md`, Postman collection, `docs/testing/purchase-wo-single-approval-fe-uit.md`, this plan's ledger | `apps/*/src/`, `packages/` |

L055 check: the design changes no UI label outside the purchase and forecast RM features; the
sidebar inbox entry is the only shared screen, owned by `fe` above.

## Execution Context

- Execution mode: `1` (Full execution; user 2026-10-28)
- Transport: `cli` (Orca not installed)
- Orchestrator: `claude:claude-opus-5-5` (this session)
- Doc author: `claude:claude-opus-5-5` (this session)
- Doc reviewer: `codex:gpt-6.1-sol`, effort `high`, exhaustive prompt (user switched from `gpt-6-luna` at design r24)
- Main executor (contract + be): `claude:opus` (CLI alias; the CLI 2.1.311 rejects `claude-opus-5-5`), `--max-budget-usd 25` per launch
- Parallel executors: `fe = claude:sonnet` (CLI alias), `--max-budget-usd 25` per launch
- Code reviewer: `codex:gpt-6.1-sol`, effort `high`
- Review cap: unlimited until `APPROVED` (user override of flow §7 cap 5)
- Finish: push + draft PR + CI check (CI is billing-blocked; local verify is the evidence)
- GitHub tracking: `yes`
- Team mode: `solo` (`docs/team.md`)
- Contract SHA: `cbf03c09`
- Fork SHA (track worktrees start here): `cbf03c09`
- Base commit: `24fbd597`
- Environment per track (orchestrator O3, 2026-10-28):

  | Owner | Worktree | Dev database | Test database | `REDIS_DB` | Scope |
  |---|---|---|---|---|---|
  | contract | `../ERP-FLAMBOYAN-wosa-contract` (`feature/wo-single-approval-contract`) | `flamboyan_wosa_contract` | `flamboyan_wosa_contract_test` | 3 | migration, `packages/shared`, typechecks |
  | be | `../ERP-FLAMBOYAN-wosa-be` (`feature/wo-single-approval-be`, created at the contract SHA) | `flamboyan_wosa_be` | `flamboyan_wosa_be_test` | 4 | API tests |
  | fe | `../ERP-FLAMBOYAN-wosa-fe` (`feature/wo-single-approval-fe`) | none | none | none | Vitest only |
  | orchestrator (O7) | the feature checkout | local, not `apps/api/.env` (it points at a remote `db.prisma.io` database) | the `be` slot after `be` settles | 4 | baseline verify |

  The contract track runs in its own worktree, not the feature checkout, so no Prisma command uses
  the remote database of the feature checkout `.env` (user decision 2026-10-28).
- Permission prompts: the user answers each prompt (`git worktree`, `git merge`, `prisma migrate dev --create-only`, `git push`, `pr create`) when it appears.

## GitHub

- Milestone: #6
- Issues: contract #186, be #187, fe #188, docs #189
- Branch cleanup: ask after merge (repo setting not recorded in `POLICY.md`)

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| DESIGN r1–r23 | – | `codex:gpt-6-luna` high | `b29a0122` → `46a7a2d0` | `codex exec -s read-only` | 0 | `docs/reviews/2026-10-28-wo-single-approval-design-r1.md` … `-r23.md` (REVISE each) |
| DESIGN r24–r31 | – | `codex:gpt-6.1-sol` high | `46a7a2d0` → `1b5187c3` | `codex exec -s read-only` | 0 | `-r24.md` … `-r31.md` (REVISE each; r31 first run stalled, retried) |
| DESIGN r32 | – | `codex:gpt-6.1-sol` high | `1b5187c3` | `codex exec -s read-only` | 0 | `-r32.md` APPROVED; user approved the docs 2026-10-28 |
| PLAN r1 | – | `codex:gpt-6.1-sol` high | `c3cc8517` | `codex exec -s read-only` | 0 | `docs/reviews/2026-10-28-wo-single-approval-plan-r1.md` REVISE (2 high, 9 medium, 2 low) |
| PLAN r2 | – | `codex:gpt-6.1-sol` high | `e4510e0c` | `codex exec -s read-only` | 0 | `-plan-r2.md` REVISE (2 medium, 1 low) |
| PLAN r3 | – | `codex:gpt-6.1-sol` high | `2c47d20c` | `codex exec -s read-only` | 0 | `-plan-r3.md` APPROVED |
| O3 smoke | – | `claude:opus` 2.1.311, `claude:sonnet` 2.1.311 | `24fbd597` | `claude -p --permission-mode acceptEdits --allowedTools … --max-budget-usd 2` in a throwaway worktree | 0, 0 | both: probe file committed and removed, `pg_isready` and `redis-cli ping` ok; `--model claude-opus-5-5` was rejected ("may not exist"), the aliases pass |
| BUILD | T1 | `claude:opus` | `eb695f1a` → `b9f058f9` | phase A schema; orchestrator `migrate dev --create-only` (contract DB); phase B `migrate deploy` (dev, test), `migrate status`, `prisma generate`, migration test | 0 | RED 8 fail → GREEN 8 pass (`wo-single-approval.migration.test.ts`); `test:migration` 2 fail in `purchase-index-plans.test.ts`, also failing on the base branch (orchestrator rerun: 12 pass, 2 fail), not caused by this track |
| BUILD | T2 | `claude:opus` | `b9f058f9` → `cbf03c09` | `bun test src/purchase src/rbac`, shared `gate`, `check:parity`, `turbo typecheck api+web` | 0 | RED 9 fail + 3 errors → GREEN 238/238; orchestrator rerun 238/238. Also wrote `packages/shared/src/rbac/{permission-levels,permission-dependencies}.ts` (registry tests need an entry per new key); accepted, same registry area |
| CONTRACT LOCK | – | orchestrator | `cbf03c09` | `git merge --ff-only` into `feature/wo-single-approval` | 0 | contract SHA `cbf03c09` |
| BUILD | T3–T6 | `claude:opus` | `cbf03c09` → `cb1d87a8` | `claude -p … --max-budget-usd 25` (spec T3–T10) | 1 (budget) | **failed**: budget exhausted after T6. Done: T3 `8e9a3d19`, T4 `ed7a987a`, T5 `ec17cf22`, T6 `4dd6f961` + tests `cb1d87a8` (gate test 13/13). Open: T6 tests AC15 (submit/approve), AC38, AC42, AC44; `tsc` on `cb1d87a8`; T7–T10; security. Worker set be dev `.env` `REDIS_DB=14` (test guard refuses equal dev and test index; O3 slot error) |
| BUILD | T11–T14 | `claude:sonnet` | `cbf03c09` → `925fc6ba` | `claude -p … --max-budget-usd 25` (spec T11–T15) | 1 (budget) | **failed**: budget exhausted. Done: T11 `48a5766c`, T12 `e2e71d46` (web gate green). `925fc6ba` = T13+T14 `wip`, not verified after T14; T15, parity, security open. Full `test:ui` folder runs hit the 10-minute tool limit |
| RELAUNCH | – | orchestrator | – | user approved 2026-10-29: be split in two launches ($40 each), fe one launch ($30); tests per file, not per folder | – | – |
| BUILD | T6 rest, T14 test | `claude:opus`, `claude:sonnet` | `cb1d87a8` → `fcbd6ea4`; `925fc6ba` → `f59c81bb` | relaunch 2 (be $40, fe $30) | killed | session ended while both ran; no worker report. be: T6 rest committed (`fcbd6ea4`), T7 not started. fe: T13/T14 verified per its log, drawer test `f59c81bb`; T15 in progress, 11 files uncommitted. `/tmp/wo-single-approval/` scratch was lost |
| BUILD | T15 | `claude:sonnet` | `f59c81bb` → `dbd0cc35` | relaunch 3 ($30); test files one per command, `typecheck:heap`, `check:parity`, `check:security` | 0 | T15 test files pass (po-detail 34, po-timeline 13, po-print 7, permission-scopes 9, sidebar-nav 18); orchestrator rerun `po-print.test.ts` 7/7, escape case asserts `&lt;b&gt;` and no raw `<b>`. AC21 tests written after the code (no RED); AC9 no recorded RED. Full web gate, full `test:ui`, and build not run (O7 baseline runs them) |
| SECURITY fe | – | `claude:sonnet` | `dbd0cc35` → `901e89ff` | `frontend-security-review` | 0 | `docs/reviews/2026-10-28-wo-single-approval-fe-security.md` PASS; F1 (settings fallback = approval on) accepted, safe direction; F2 (pending count via list `take: 1`, 60 s stale) accepted low risk; no continuation needed. fe track settled at `901e89ff` |
| CODE fe r1 | – | `codex:gpt-6.1-sol` high | `901e89ff` | 3 parallel read-only slices (PO components 19, services/bulk/layout 18, tests 27 files) | 0 | REVISE: s1 3 medium 2 low; s2 1 high 5 medium 4 low; s3 3 medium 3 low. All accepted; records `docs/reviews/2026-10-29-wo-single-approval-code-fe-*-r1.md` |
| BUILD | T7 | `claude:opus` | `fcbd6ea4` → `4f84cc9f` | relaunch 3 (be) | – | flag-off publish, publish key, decision idempotency; `po.flag-off-publish.test.ts` RED 0/18 → GREEN 18; `po.decision.routes.test.ts` RED 8/32 → GREEN; worker stopped by user 2026-10-29 14:10 during T8 |
| BUILD | T8 | orchestrator (inline, `claude:opus`) | `4f84cc9f` → `29975df2` | finished the worker's uncommitted T8 in `-wosa-be`; added the seed BR16 keys (review finding, `apps/api/prisma/seed.ts` outside the be ownership list) | 0 | `typecheck:heap` clean; `check:conventions` 0/0; `check:arch` 23/23; `po.charge-choices` + `po.routes` + `amend/` + `po.charges` + `po.charge-categories` + `po.payment-terms` + `po.service` + `po.flag-off-publish`: 353/353. RED for T8 seen by the worker only (log 11:36). Lefthook has no config in the worktree, so no commit hook ran |
| BUILD | T9 | orchestrator (inline, `claude:opus`) | `29975df2` → `fa416235` | new `po.detail-extras.test.ts` (AC28, AC30, AC34, AC36 route, AC20 GET rows, completeness_missing) | 0 | RED 6 fail / 5 pass (route 401/403/404 and the query-count test passed before the change) → GREEN 11/11; `typecheck:heap` clean; `check:conventions` 0/0; `check:arch` 23/23; `src/test/purchase` 669/669. Detail now runs the gate read-only, so it reads more rows per request (still constant per line count) |
| BUILD | T10 | orchestrator (inline, `claude:opus`) | `fa416235` → `15c09909` | new `candidates.bulk-approve.test.ts` (22 tests); `rm-work-order.shared.ts` batch period check and snapshot query | 0 | RED: export missing → GREEN 22/22 (AC43 race 3 of 3 runs). AC43 found a create–replace deadlock (`40P01`) on `main` since `b5e3f7b2`; user chose to fix it in this branch: `d76404e3` (`lockDraftResources` locks only the draft's own supplier, create and replace take `SUPPLIER_CATEGORY` shared first; lock-first test RED without the fix). Full API suite: 4343/4345, the 2 fails fixed (own test fixture; RM import race now waits on `SUPPLIER_CATEGORY`); then `src/test/{purchase,suppliers,inventory,forecast}` 3215/3215; `typecheck:heap` clean; `check:conventions` 0/0; `check:arch` 23/23. Docs: README D14, BR18; L061 updated. Full suite not rerun after the 2 fixes |
| SECURITY be | – | orchestrator (inline, `claude:opus`) | `15c09909` → `c2ededc3` | `backend-security-review`, 12 routes, abuse-case walk, owasp coverage | 0 | `docs/reviews/2026-10-29-wo-single-approval-be-security.md` PASS (be worktree); F1 low accepted (bulk activity log truncated at 255; per-WO change rows are the audit). `check:security` PASS after the evidence commit. Binds to `15c09909`; code changed after it (lock fixes, tests): re-check before branch finish |
| CODE be r1 | – | codex attempt: `codex:gpt-6.1-sol` medium ×4 parallel | `c2ededc3` | `codex exec -s read-only`, 4 slices in parallel | 1 | **failed**: ChatGPT usage limit on all four, no reply. Retry with `agy:gpt-oss-120b-medium` (user choice): s2 REVISE 4 findings, all rejected (wrong line numbers, rules already met; record `-code-be-s2-r1-gptoss.md`); s1/s3/fe r2 got AGY 503. User switched the codex account |
| CODE be r1 | – | `codex:gpt-6.1-sol` medium, serial | `c2ededc3` | 3 slices (s1 28, s2 20, s3 24 files) | 0 | s1 APPROVED; s2 REVISE (F1 medium: candidate hook WO lock before replace's ordered lock, reproduced `40P01` 2/2; F2 low docs); s3 REVISE (3 medium, 2 low: race-test proof, real BR18 writers, scoped cleanup, env default). All accepted; fixes `c02baef1`, `a5a545c1` |
| CODE fe r2 | – | `codex:gpt-6.1-sol` medium | `eedb0c39` | fix-only, 36 files | 0 | REVISE: 17/21 r1 fixed, 4 partly; F1 medium (bulk selection kept a new WO version), F2 medium (settings error locked the detail CTA), F3/F4 low. All accepted; fix `bca68b17` |
| CODE be r2 | – | `codex:gpt-6.1-sol` medium | `a5a545c1` | fix-only | 0 | REVISE: F1 medium (`createDraft` WO before warehouse, a regression of `c02baef1`; RED `40P01`), F2/F3 medium (proof), F4 low. All accepted; fix `c7174f80` |
| CODE fe r3 | – | `codex:gpt-6.1-sol` medium | `bca68b17` | fix-only | 0 | REVISE: F5 medium (view change and reconcile in one commit rebuilt the old selection). Accepted; fix `5ca3a750` |
| CODE be r3 | – | `codex:gpt-6.1-sol` medium | `c7174f80` | fix-only | 0 | REVISE: no production regression; F1/F2 medium and F3/F4 low on test proof. All accepted; fix `1918c203` (ordered barriers RED `40P01` ×3 per old order; ExclusiveLock waiter; `--no-env-file`) |
| CODE fe r4 | – | `codex:gpt-6.1-sol` medium | `5ca3a750` | fix-only | 0 | **APPROVED**, 0 findings. fe CODE gate closed (`54e1e83c`) |
| CODE be r4 | – | `codex:gpt-6.1-sol` medium | `1918c203` | fix-only, 3 test files | 0 | **APPROVED**, 0 findings. be CODE gate closed (`11f0324c`). Last verification: `typecheck:heap` clean, conventions 0/0, arch 23/23, `src/test/{purchase,suppliers,inventory}` 2112/2112; web gate 0 error, logic 2075, UI 1295/1296 (QC handover timeout under full load, passes alone) |
| INTEGRATION | – | orchestrator | `21332f83` + `54e1e83c` → `b2b586bc` | `git merge --no-ff` be then fe (O7), no conflict (`flow.md` identical on both sides); migration applied to `flamboyan_test` | 0 | baseline: API 4361/4361; shared 981; parity 0; web gate 0 error, logic 2075; test:ui 1265/1266 (QC handover dialog timeout under full load, passes alone) |
| BUILD | T18 | orchestrator (inline) | `b2b586bc` → `2b5da2cb` | shared contract required (`idempotency_key`, six response fields); fixtures via `WO_SINGLE_APPROVAL_FIELDS` and `withDecisionKey` | 0 | shared RED 8 fail → GREEN 987; API typecheck 0; web typecheck 0; API purchase 707/707; web logic 2075; test:ui 1294/1296 (QC handover, request-correction 100-suggestion test slow under load, both pass alone) |
| CODE branch r1 | – | `codex:gpt-6.1-sol` medium, serial, 9 slices of ≤30 files | `2b5da2cb` | read-only; spec rules A–E (read slice files first, list each with its line count, only repo files plus the slice manifest and diff) | 0 | w1, w2, w3, w5, w6, w6b, w7, w8 APPROVED (7 low in w1, w5, w6b, w8); w4 REVISE (1 medium: the VAT race of AC14 was missing; 2 low). Failed attempts not counted: `gpt-6-luna` medium BLOCKED 3 times (partial reads); sol BLOCKED once when rule C forbade the /tmp manifest (author error); w6 run stopped by a real usage limit; w7 hit `model at capacity` once |
| FIX | branch r1 | orchestrator (inline) | `2b5da2cb` → `36cecd26` → `ba1eb8fc` | be fixes in worktree `-wosa-be` (ff-merged); fe and shared fixes in the main checkout | 0 | every fix with a RED proof (trigger disabled, gate loosened, hierarchy check removed, payload drops the reason, each schema rule loosened); w8 F1 split into hook-mocked component tests and service-mocked integration tests (user option 1); purchase/suppliers/inventory 2113/2113; web gate 2075; test:ui 1298/1298 |
| CODE branch r2 | – | `codex:gpt-6.1-sol` medium | `ba1eb8fc` | fix-only, 15 files | 0 | **APPROVED**: 8 of 9 round-1 findings fixed; w6b F1 partly → F1 low (a switch did not clear its own message); disposition of w6b corrected |
| FIX | branch r2 F1 | orchestrator (inline) | `ba1eb8fc` → `8ff8f716` | messages derived at render (`answeredByChoice`) | 0 | editor tests RED 2 fail → GREEN 10/10; `answeredByChoice` unit tests 3; web gate 0 error, logic 2078; test:ui 1300/1300 (175 files) |
| DOCS | T16 | orchestrator (inline) | `8ff8f716` → next | module docs `planned` → `implemented` after each artifact was checked; index rows; Postman: submit, financials, settings, bulk ×3, approve key, amend key; UIT doc 12 cases (Not run, browser run needs approval); new `completeness.utils.test.ts` for the `exchange_rate` gate key (the DB CHECK blocks it through a stored PO) | 0 | `postman:validate` ✓; links resolve; new unit test 5/5 |
| DOCS | T17 | orchestrator (inline) | – | BR15 runbook already in `data.md` → Rollout; matches `env.ts:90` default `true` and `.env.example`; release checklist goes in the PR body | 0 | no lesson |
| VERIFY | finish | orchestrator (inline) | `8ff8f716` + docs | first full API run stopped: a single-file `bun test` reset the shared test DB (L063) | 1 | API 4364/4367: 3 fail in `forecast/rm/anchor-group/anchor-group.qc.test.ts` AC7, not touched by this branch; date-dependent (PERIOD 2026-10 hard-coded, fixture stock in the current month), 6/6 pass with the clock at 2026-10-20 → separate bugfix; API gate ✓; shared 990/990; parity 0; web gate 0 error, logic 2078; test:ui 1300/1300; web build ✓ |

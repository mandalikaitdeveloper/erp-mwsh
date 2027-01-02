# Plan: PO date lock

Date: 2027-01-01 · Branch: `feature/po-date-created-day` (flow §2.0) · Tier: Standard
Modules: [purchase/po-date-lock](../modules/purchase/po-date-lock/README.md)

## Change brief

- A new Draft PO gets `po_date` = the Asia/Jakarta day of its insert time, from the manual form and from the Recommendation
  approval ([README BR1](../modules/purchase/po-date-lock/README.md#business-rules)).
- A draft write never changes `po_date` (BR2). `Ubah PO` on an `ORDERED` PO stays the only change path (BR3).
- No WO month rule refuses an action (BR4). `Ubah PO` keeps the "not after the current business month" rule (BR5).
- The PO detail shows `Tanggal Dibuat` (`created_at`) next to `Tanggal PO` (BR6).
  The form shows `Tanggal PO` as read-only text ([ui.md](../modules/purchase/po-date-lock/ui.md)).
- Delta docs: [README](../modules/purchase/po-date-lock/README.md), [ui.md](../modules/purchase/po-date-lock/ui.md),
  [api.md](../modules/purchase/po-date-lock/api.md), [flow.md](../modules/purchase/po-date-lock/flow.md).
  The README `## Codebase findings` list every call site.
- Inspected model: `PurchaseOrder.po_date` (`DATE`) and `PurchaseOrder.created_at` exist (`apps/api/prisma/schema.prisma`).
  No schema change and no migration (flow §6.2 step 1).
- Non-goals: the `Estimasi Tiba` formula, the PO number format, stored PO dates (BR7), the one-active-PO rule.

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA. One holder holds every position (team mode).

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | mikaeladityan.99 | T1–T3 | Ready stop passed; SA hand-off note in the README `## Ready` | ARC (mikaeladityan.99) |
| ARC | mikaeladityan.99 | T4–T6, T15–T17 | Start bundle approved, `self-review ARC` row, contract SHA (T4). Records: shared removal (T15), module docs `implemented`, PRD row `qa` (T16) | BE, FE (mikaeladityan.99); after T17: QA |
| BE | mikaeladityan.99 | T7–T10 | `be` tasks in the ledger, affected tests and API type check green, security evidence, track merged into the branch | ARC (records) |
| FE | mikaeladityan.99 | T11–T14 | `fe` tasks in the ledger, affected tests and web type check green, security evidence, track merged into the branch | ARC (records) |
| QA | mikaeladityan.99 | T18–T21 | CODE branch review `APPROVED`, QA report PASS, live QA on the branch, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in `branch-finish` §2. It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/purchase/po-date-lock/README.md`, `docs/modules/purchase/po-date-lock/ui.md` | `feature-discovery`, `module-documentation` | – | Ready stop recorded (`b8c502c3b`); design commit `338f05395` | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`, copied from the SA hand-off note: every BR has an AC, every AC has a negative or boundary case, every `Elements` row names its source | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off note in README `## Ready`: commit `338f05395`, next ARC. SA stops | T2 |
| T4 | contract | ARC | shared contract | `packages/shared/src/purchase/po/po-date-rule.ts`, `packages/shared/src/purchase/po/po-date-rule.test.ts`, `packages/shared/src/purchase/po/po-draft.schema.ts` (comment on `draftFields.po_date` only), `packages/shared/src/purchase/po/po.schema.ts` (comment on `po_date` only) | `backend-endpoint`, `backend-testing` | H01, H06 | Additive only (L212), see N1. `cd packages/shared && bun test src/purchase/po/po-date-rule.test.ts` (the new cases fail first); `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` (L247) | T5 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist, every endpoint in `api.md` has a consumer, `references/plan-checks.md` greps | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Contract SHA in `Execution Context`; next BE and FE. ARC stops until T10 and T14 | T4, T5 |
| T7 | be | BE | service | `apps/api/src/modules/application/purchase/po/po.controller.ts`, `apps/api/src/modules/application/purchase/po/po.service.ts`, `apps/api/src/modules/application/purchase/po/recommendation-approval/recommendation-approval.write.shared.ts`, `apps/api/src/test/purchase/po/po.routes.test.ts`, `apps/api/src/test/purchase/po/po.service.test.ts`, `apps/api/src/test/purchase/po/po.date-rule.test.ts`, `apps/api/src/test/purchase/po/recommendation-approval/recommendation-approval.approve.test.ts`; callers through HTTP that send `po_date` (L568): `apps/api/src/test/purchase/po/` route and cross-track tests, `apps/api/src/test/forecast/recommendation/recommendation-cross-track.flows.test.ts`, `apps/api/src/test/forecast/recommendation/recommendation-cross-track.revise-races.test.ts` | `backend-endpoint`, `backend-testing` | S10, D12, T11 | See N2. New cases fail first: AC1, AC2 (Recommendation approve at 2027-01-05 10:00 WIB gives 2027-01-05), AC3 (02:30 WIB gives the WIB day), AC4 (create with `po_date` 2026-12-20 stores the creation day), AC5 (PUT with `po_date` keeps the stored date), AC13 (an old draft keeps 2026-12-31). `bun run --cwd apps/api test src/test/purchase/po/ src/test/forecast/recommendation/`; `bun run --cwd apps/api typecheck` | T6 |
| T8 | be | BE | service | `apps/api/src/modules/application/purchase/internal/purchase-order.shared.ts`, `apps/api/src/modules/application/purchase/po/approval/approval.service.ts`, `apps/api/src/modules/application/purchase/po/amend/amend.service.ts`, `apps/api/src/modules/application/purchase/po/split/split.service.ts`, `apps/api/src/modules/application/purchase/po/merge/merge.service.ts`, `apps/api/src/modules/application/purchase/po/supplier-change/supplier-change.service.ts`, `apps/api/src/test/purchase/po/approval/`, `apps/api/src/test/purchase/po/amend/amend.number.test.ts`, `apps/api/src/test/purchase/po/split/`, `apps/api/src/test/purchase/po/merge/merge.service.test.ts`, `apps/api/src/test/purchase/po/supplier-change/supplier-change.move.test.ts`, `apps/api/src/test/purchase/po/po.detail-number.test.ts`, `apps/api/src/test/purchase/po/po.cancel-dialog.fixture.json` | `backend-endpoint`, `backend-testing` | S10, D12, T11 | See N3. New cases fail first: AC7 (submit and approve of a December-WO draft dated 2027-01-05 succeed, number `POL20270105…`), AC8 (`Ubah PO` to 2026-12-20 with a reason succeeds, history row), AC9 (`Ubah PO` to 2027-02-03 gives 422 on `po_date` with the BR5 text), AC10 (split, move, supplier change, merge accept a WO month mismatch), AC14 (a split draft copies the origin `po_date`), detail `po_date_rule.kind` is `UP_TO_MONTH` for a WO draft. `bun run --cwd apps/api test src/test/purchase/po/ src/test/forecast/`; `bun run --cwd apps/api typecheck` | T7 |
| T9 | be | BE | self-review | – | `backend-security-review` | S10, S02 | Affected tests and `bun run --cwd apps/api typecheck` green; security evidence file `docs/reviews/2027-01-01-po-date-lock-be-security.md`; AB1 and AB2 named with their tests; ledger row `self-review BE` | T8 |
| T10 | be | BE | hand-off | – | none (hand-off) | – | Track branch `feature/po-date-created-day-be` merged into the branch with `git merge --no-ff` (O7); next ARC for records. BE stops | T9 |
| T11 | fe | FE | form | `apps/web/src/features/purchase/po/components/form/po-editor-sections.tsx`, `apps/web/src/features/purchase/po/components/form/po-editor-defaults.ts`, `apps/web/src/features/purchase/po/components/form/po.form.schema.ts`, `apps/web/src/features/purchase/po/components/form/po-form-payload.ts`, `apps/web/src/features/purchase/po/components/form/po-form-path.ts`, `apps/web/src/features/purchase/po/components/form/po-wizard-steps.ts`, `apps/web/src/features/purchase/po/components/form/po-draft-diff.ts`, `apps/web/src/test/purchase/po/form/` | `frontend-forms`, `frontend-testing` | FF02, F001 | See N4. New cases fail first: AC6 (the edit form shows `Tanggal PO` as text and has no date picker for it; a new draft shows "Hari ini, otomatis" and the helper text), the create and replace payloads carry no `po_date`. `bun run --cwd apps/web test:ui src/test/purchase/po/form`; `bun run --cwd apps/web test:logic src/test/purchase/po`; `bun run --cwd apps/web typecheck` | T6 |
| T12 | fe | FE | ui | `apps/web/src/features/purchase/po/components/po-detail-summary.tsx`, `apps/web/src/features/purchase/po/po-date-rule-hint.ts`, `apps/web/src/features/purchase/po/components/actions/amend-drawer.tsx`, `apps/web/src/features/purchase/po/components/actions/amend-po-number.tsx`, `apps/web/src/test/purchase/po/components/po-detail-page.test.tsx`, `apps/web/src/test/purchase/po/po-date-rule-hint.test.ts`, `apps/web/src/test/purchase/po/components/` | `frontend-ui`, `frontend-testing` | DS-F, FT02 | New cases fail first: AC11 (`Tanggal Dibuat` 5 Jan 2027, 10.15 for `created_at` 2027-01-05T03:15:00Z, header order `Supplier`, `Tanggal PO`, `Tanggal Dibuat`), AC12 (an `ORDERED` PO shows both dates apart), the `Ubah PO` helper reads "Boleh bulan lalu s.d. <bulan berjalan>" for a WO PO. `bun run --cwd apps/web test:ui src/test/purchase/po`; `bun run --cwd apps/web test:logic src/test/purchase/po`; `bun run --cwd apps/web typecheck`; visual: `/purchase/po/$slug` at 1440 px and 368 px (L331) | T11 |
| T13 | fe | FE | self-review | – | `frontend-security-review` | – | Affected tests and web typecheck green; security evidence file `docs/reviews/2027-01-01-po-date-lock-fe-security.md`; each `ui.md` `Elements` row and permission matrix line checked against the component (L230); ledger row `self-review FE` | T12 |
| T14 | fe | FE | hand-off | – | none (hand-off) | – | Track branch `feature/po-date-created-day-fe` merged into the branch with `git merge --no-ff` (O7); next ARC. FE stops | T13 |
| T15 | contract | ARC | shared contract | `packages/shared/src/purchase/po/po-date-rule.ts`, `packages/shared/src/purchase/po/po-date-rule.test.ts`, `packages/shared/src/purchase/po/po.schema.test.ts` | `backend-endpoint`, `backend-testing` | H06 | See N5. Removal after the tracks merge: `rg -n -e addToPoDefaultDate -e resolvePurchaseOrderDateRule apps packages` prints no hit; positive control `rg -n -e purchaseOrderDateRuleOf packages` prints the new helper. `bun run --cwd packages/shared gate`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` | T10, T14 |
| T16 | docs | ARC | docs | `docs/modules/purchase/po-date-lock/`, `docs/modules/purchase/po-number-edit/README.md`, `docs/modules/forecast/recommendation-approval/flow.md`, `docs/modules/README.md`, `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | – | Status `implemented` in the module docs; PRD row `qa` with `Next: QA`; the Postman create and replace bodies note `po_date` as ignored; `bun run --cwd apps/api postman:validate`; committed before the CODE branch review | T15 |
| T17 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; next QA. ARC stops | T16 |
| T18 | qa | QA | black box | `docs/qa/2027-01-01-po-date-lock.md` → Black box | `frontend-testing`, `backend-testing` | – | One BB case per AC1–AC14 with negative and boundary cases; live QA in the Orca browser by a Haiku subagent at 1440 px and 368 px; every row PASS | T17 |
| T19 | qa | QA | white box | `docs/qa/2027-01-01-po-date-lock.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR1–BR8 with `path:line` and its test; both security evidence files PASS; CODE branch review `APPROVED` | T17 |
| T20 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`: every AC has a BB case, every BR has a WB row, every finding has a status; QA final review round `APPROVED` | T18, T19 |
| T21 | qa | QA | hand-off | `docs/qa/2027-01-01-po-date-lock.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish` (push + draft PR + CI), end stop to the user | T20 |

Notes:
- N1 (T4): `po-date-rule.ts:29-37` resolves a `WO_MONTH` rule from the WO months, and `po-date-rule.ts:70-76` gives the Add To PO
  date. T4 adds two exports and keeps both old functions, so `apps/api` and `apps/web` still compile (L212, rule 12):
  `businessDayOf(now)` returns the Asia/Jakarta calendar day as a `Date` at UTC midnight (the existing `businessToday`,
  `po-date-rule.ts:60-64`, exported under this name). `purchaseOrderDateRuleOf(currentPeriod)` returns
  `{ kind: "UP_TO_MONTH" }` of that month. `po-draft.schema.ts:71` (`draftFields.po_date`, the create and replace
  request) and `po.schema.ts:250` get the comment "Deprecated (po-date-lock BR1, BR2): accepted and ignored by the draft create
  and replace", as `po.schema.ts:248` has. The field stays: removing it breaks the web payload type before T11 merges (L212),
  and the default non-strict object would drop it anyway. `PurchaseOrderDateRuleSchema` keeps both kinds (api.md).
- N2 (T7): the HTTP boundary enforces BR1 and BR2. `createDraftHandler` (`po.controller.ts:38-41`) and `replaceDraftHandler`
  (`po.controller.ts:47-51`) pass the body with `po_date: undefined`. The service keeps `po_date` as an internal test seam:
  41 API test files pass `po_date` to `createDraft` 332 times to set up month cases, and a service-level drop would rewrite
  them all. `po.service.ts:2409` falls back to `todayUtc()` (`po.service.ts:2329`, the UTC day); T7 reads one `now` per write,
  sets `created_at: now`, and falls back to `businessDayOf(now)`. `po.service.ts:3034` keeps `body.po_date ?? po.po_date`,
  which keeps the stored date when the controller sends none. AC4 and AC5 are route tests in `po.routes.test.ts`. `recommendation-approval.write.shared.ts:187-214` computes
  `draftPoDateOf(slot.lines, now)`; T7 uses `businessDayOf(now)` and removes `draftPoDateOf` and its `addToPoDefaultDate` import.
  T7 removes the calls at `po.service.ts:2423` and `:3047`: a creation-day date is always in the current month, and a replace
  does not change the date. Rewrite the old AC2, AC4, AC29 cases of `po.date-rule.test.ts`, which proved po-number-edit BR2;
  their new cases prove BR1, BR2, BR4 (L234).
- N3 (T8): `purchase-order.shared.ts:1119-1137` resolves the rule from the WO months. T8 changes `purchaseOrderDateRule` and
  `assertPurchaseOrderDateAllowed` to use `purchaseOrderDateRuleOf(currentPeriodMonth(now))` and drops the `woMonths` argument.
  Callers: `approval.service.ts:84`, `:269`; `amend.service.ts:337`; `split.service.ts:218`; `merge.service.ts:361`;
  `supplier-change.service.ts:493`; the detail `po.service.ts:567`. Correction (2027-01-02, BE report): the "not after the current month" check is not harmless there: an old open draft of a
  later-month WO holds day 1 of that month (BR7) and could not be submitted. T8 removes `assertPurchaseOrderDateAllowed` from
  approval (`:84`, `:269`), split, merge, and supplier change, and keeps it only in `Ubah PO` (BR4, BR5, A4, api.md). Tests that expected the 422 "Tanggal PO harus di
  bulan WO" become success cases (AC7, AC10).
- N4 (T11): `po-editor-sections.tsx:98` renders a `DatePickerForm` for `po_date` with the WO month hint (`:50-53`). T11 replaces it
  with read-only text, removes `po_date` from the form schema (`po.form.schema.ts:76`), the defaults (`po-editor-defaults.ts:74`,
  `:121`), the payload (`po-form-payload.ts:88`), the wizard step fields (`po-wizard-steps.ts:28`), the path set
  (`po-form-path.ts:5`), and the draft diff (`po-draft-diff.ts:20`). The draft preview date (`po-editor-sections.tsx:69-74`)
  reads the saved `po_date`, or the WIB today for a new draft.
- N5 (T15): After T7, T8, and T12, no caller of `addToPoDefaultDate` or `resolvePurchaseOrderDateRule` is left. T15 removes both
  and their cases in `po-date-rule.test.ts`, which proved po-number-edit BR2 and BR4; the BR1 and BR4 cases of T7 and T8 replace
  them (L234). `po-date-rule-hint.ts` moves to `purchaseOrderDateRuleOf` in T12.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | ARC holder (orchestrator session) | `feature/po-date-created-day` | `packages/shared/src/purchase/po/` (T4, T15) | `apps/web/`, `apps/api/src/` |
| be | BE holder (Sonnet executor) | `feature/po-date-created-day-be` | `apps/api/src/modules/application/purchase/`, `apps/api/src/test/purchase/po/` | `apps/web/`, `packages/` |
| fe | FE holder (Sonnet executor) | `feature/po-date-created-day-fe` | `apps/web/src/features/purchase/po/`, `apps/web/src/test/purchase/po/` | `apps/api/`, `packages/` |
| docs | ARC holder (orchestrator session) | `feature/po-date-created-day`, after the tracks merge | `docs/modules/`, `docs/prd/README.md`, Postman collection, the plan ledger | `apps/*/src/`, `packages/` |
| qa | QA holder (orchestrator session, Haiku for live QA) | `feature/po-date-created-day`, after the records commit | `docs/qa/2027-01-01-po-date-lock.md`, its review records in `docs/reviews/`, the plan ledger | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Execution mode: `1` (Full execution; user 2027-01-01, start bundle)
- Transport: `orca` when the session has an Orca terminal, else `cli` (checked in O3)
- Orchestrator: this session (claude:opus)
- Doc author: this session (claude:opus)
- Doc reviewer: codex:gpt-6-luna, effort high (`CODEX_HOME=~/.codex`, read-only)
- Main executor (contract): this session (claude:opus)
- Parallel executors: `be = claude:sonnet; fe = claude:sonnet`
- Per-position fields: `SA executor = claude:opus (this session); Contract executor = claude:opus (this session); be run shape = one Sonnet worker, worktree; fe run shape = one Sonnet worker, worktree; Code reviewer (branch) = codex:gpt-6-luna high; QA final reviewer = codex:gpt-6-luna high`
- Code reviewer: codex:gpt-6-luna, effort high
- Review cap: 5
- Finish: push + draft PR + CI check
- GitHub tracking: no
- Team mode: team
- Positions: `SA=mikaeladityan.99; ARC=mikaeladityan.99; BE=mikaeladityan.99; FE=mikaeladityan.99; QA=mikaeladityan.99`
- QA report: `docs/qa/2027-01-01-po-date-lock.md` (black box AC1–AC14, white box BR1–BR8)
- Contract SHA: `f0467fb83`
- Fork SHA (track worktrees start here): `f0467fb83`
- Base commit: `d284b821c` (origin/staging)
- Environment per track: be = worktree `../ERP-FLAMBOYAN-po-date-created-day-be`, dev DB `flamboyan_pdl_be` (REDIS_DB 9), test DB `flamboyan_pdl_be_test` (REDIS_DB 8), scoped serial test runs, no server; fe = worktree `../ERP-FLAMBOYAN-po-date-created-day-fe`, Vitest only, no database

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:opus | b8c502c3b → 338f05395 | SA part A checklist (`feature-design` step 6) | 0 | README `## Ready` hand-off note: every answer in the docs, A1–A4 as ASSUMPTION rows, AC1–AC14 testable, `ui.md` has the Screen design decisions table |
| review DESIGN+PLAN r1 | – | codex:gpt-6-luna high | fb64e4345 | two parallel read-only slices (design, plan) | 0 | APPROVED both, 0 findings: [A](../reviews/2027-01-01-po-date-lock-design-plan-r1-A.md), [B](../reviews/2027-01-01-po-date-lock-design-plan-r1-B.md) |
| self-review ARC | – | claude:opus | fb64e4345 | plan checklist, `references/plan-checks.md` greps (L568 HTTP callers, L212 additive lock, L246 removal after merge, L234 replaced tests) | 0 | every endpoint in api.md has a consumer; BR1–BR8 and AC1–AC14 map to T7, T8, T11, T12 Verifications; no path in two tracks |
| build T4 | T4 | claude:opus | d6fa83917 → f0467fb83 | `bun test src/purchase/po/po-date-rule.test.ts` RED (import of `businessDayOf` fails) then GREEN 26 pass; `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web --force` | 0 | shared gate 3648 pass; parity 0 error; first typecheck run exit 2 in the new worktree, forced rerun 3/3 green (cause not confirmed; no lesson) |
| hand-off ARC → BE, FE | T6 | claude:opus | f0467fb83 | contract SHA recorded | 0 | fork SHA f0467fb83; track worktrees `-be`, `-fe` |
| launch fe | T11–T13 | claude:sonnet-5-6 (orca worker-start) | f0467fb83 | dispatch ctx_800872b2924e, spec `/tmp/po-date-created-day/specs/fe-1.md` | 0 | started |
| build T11 | T11 | claude:sonnet-5-6 | f0467fb83 → 2a044317d | `test:ui src/test/purchase/po/form`; `test:logic src/test/purchase/po`; typecheck | 0 | RED 3 UI + 7 logic, then GREEN; full PO `test:ui` 1625 passed; one RangeError fixed in `draftPoDate` |
| build T12 | T12 | claude:sonnet-5-6 | 2a044317d → 3dd0f3140 | `test:ui src/test/purchase/po`; `test:logic`; typecheck | 0 | RED 3 UI + 1 logic, then GREEN 1629 passed; visual evidence moved to T18 (orchestrator answer SKIP: no running server in the worker) |
| self-review FE | T13 | claude:sonnet-5-6 | 3dd0f3140 → 6a4e023aa | `bun run --cwd apps/web gate`; `test:ui po`; `verify-greps.ts --include-ui`; `check:security --base d284b821c` | 0 | [fe security](../reviews/2027-01-01-po-date-lock-fe-security.md) PASS, 0 findings; ui.md rows checked (L230). Worker edited two test files with a heredoc, not Edit/Write (process note, content checked; no lesson) |
| accept fe | T11–T13 | claude:opus | 6a4e023aa | commits exist; rerun `vitest --config vitest.ui.config.ts po-detail-page.test.tsx`; AC11/AC12 assertions read ("5 Jan 2027, 10.15", "28 Des 2026, 09.00") | 0 | 30 passed; 0 findings to disposition; fe track settled |
| launch be | T7–T9 | claude:sonnet-5-6 (orca worker-start) | f0467fb83 | dispatch ctx_210187aebc35, spec `/tmp/po-date-created-day/specs/be-1.md` | 0 | started |
| build T7 | T7 | claude:sonnet-5-6 | f0467fb83 → 83e3d7879 | `test src/test/purchase/po/ src/test/forecast/recommendation/`; api typecheck (8 GB heap) | 1 / 0 | AC1–AC5, AC13 green; 10 WO month refusals left for T8, 1 requestId flake passed on rerun |
| stop be | T8 | claude:sonnet-5-6 | 83e3d7879 → uncommitted | `test src/test/purchase/po/ src/test/forecast/` | 1 | 4695 pass, 25 fail: plan N3 kept the future-month check outside `Ubah PO`, against BR4, BR5, A4. Orchestrator decision: option A (check only in `Ubah PO`), N3 corrected (lesson: check each plan note against the BR rows it cites) |
| build T8 | T8 | claude:sonnet-5-6 | 83e3d7879 → 47d3d6650 | `test src/test/purchase/po/ src/test/forecast/`; api typecheck (8 GB); api gate; `check:parity` | 1 / 0 | option A applied: `assertPurchaseOrderDateAllowed` only in `amend.service.ts:333`; 4719 pass, 1 fail (500 in `po.routes` "combined capability" create), the file passed alone 96/96 on rerun (flake, rechecked in the O7 baseline; no lesson yet) |
| self-review BE | T9 | claude:sonnet-5-6 | 47d3d6650 → 5c28544ff | `backend-security-review`; `check:security` | 0 | [be security](../reviews/2027-01-01-po-date-lock-be-security.md) PASS, 1 low accepted (a retry across the deploy with the same key and a `po_date` answers 409; no second PO) |
| accept be | T7–T9 | claude:opus | 5c28544ff | commits exist; rerun `test po.date-rule.test.ts amend.number.test.ts`; grep `assertPurchaseOrderDateAllowed(` in `apps/api/src` | 0 | 51 pass; one call left, in `Ubah PO` |
| merge be, fe | T10, T14 | claude:opus | 23cdb790e → 42f8997eb | `git merge --no-ff` of `-be` and `-fe` | 0 | no conflict |
| build T15 | T15 | claude:opus | 42f8997eb → e96e04ba1 | `rg -e addToPoDefaultDate -e resolvePurchaseOrderDateRule apps packages` (no hit, exit 1) with the positive control `rg -e purchaseOrderDateRuleOf packages`; `bun run --cwd packages/shared gate`; `NODE_OPTIONS=--max-old-space-size=8192 bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` | 0 | shared 3637 pass; typecheck 3/3; WO_MONTH rule tests rewritten with a literal stored rule (L234: they now prove the response compatibility of api.md) |
| build T16 | T16 | claude:opus | e96e04ba1 → this commit | status edits; Postman notes on 5 create and replace requests; `bun run --cwd apps/api postman:validate` | 0 | first Postman rewrite reformatted the file (+228 lines); reverted and redone as a text edit, 5 lines (lesson: edit the Postman JSON as text, never re-serialize) |
| baseline frontend | O7 | claude:opus | a9ebe8ea4 (in `-fe`) | `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`; `bun run --cwd apps/web test:ui`; `verify-greps.ts --include-ui` | 0 | WEB_GATE_EXIT=0, WEB_UI_EXIT=0, GREPS_EXIT=0. Log `/tmp/po-date-created-day/o7/frontend.log` |
| baseline backend | O7 | claude:opus | a9ebe8ea4 (in `-be`) | `bun run check:bun`; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`; `bun run --cwd packages/shared gate`; `bun run --cwd apps/api test` | 1 | gate 0, shared 0 (3637 pass); API 15533 pass, 1 fail: `tracking.shipment-packing-list` AC14/AB5. It fails the same way on `staging` d284b821c (run in the main checkout): the fixed ship date 2026-12-01 is before the seed PO date (BR39) since 2027-01-01. The `po.routes` flake of the build did not recur |
| baseline fix | O7 | claude:opus | a9ebe8ea4 → a6e687b6b | ship date from `jakartaDate()`; `bun run --cwd apps/api test src/test/purchase/tracking/tracking.shipment-packing-list.test.ts` (in `-be`) | 0 | 17 pass. Only this test file changed after the baseline, so the rest of the baseline stands. Lesson: a test date must follow today when a rule bounds it by today or the PO date (no new lesson id: same class as the forecast year-bomb fix of #1253) |
| parity, security | O7 | claude:opus | a6e687b6b | `bun scripts/check-parity.ts --strict`; `bun run check:security -- --base d284b821c --head HEAD` | 0 | parity 0 error 0 warn; security-quality PASS (61 changed files, 2 scopes) |
| review CODE r1 | – | codex:gpt-6-luna high | 236e2b7be | two parallel read-only slices (api + shared, web + docs) on `d284b821c..HEAD` | 0 | A: REVISE with one low only (F1: a create retry across the deploy with the same key and an old `po_date` answers 409 `IDEMPOTENCY_CONFLICT`; no second PO). Accepted, no change: it is the low already accepted in the be security evidence; the window is one request in flight during the deploy, and the answer is safe. B: APPROVED, 0 findings. No high or medium open: the loop closes. Records `/tmp/po-date-created-day/review/code-r1-{A,B}.last` |
| baseline rerun | O7 | claude:opus | a6e687b6b (in `-be`) | `bun run --cwd apps/api test` | 1 | 15531 pass, 3 fail: `item/issuance/issuance-report.test.ts` S18 (180 s timeout) and S06, and `forecast/recommendation/recommendation-cross-track.approve-races.test.ts` M74-3; the load average was 11.5 with two other branches running. An isolated rerun of both files: 28 pass, 0 fail (`o7/rerun-flakes.log`). No PO file. Lesson: run the full suite when no other branch runs heavy work; a timeout under load is not a regression (no new id: load flake, known class) |
| live QA | T19 | claude:haiku + claude:opus | a6e687b6b | Orca browser on the clone `flamboyan_pdl_qa` (API :3281, web :3282) | 0 | run 1 BLOCKED: the clone account had no `users` row (`/api/app/me` 401; test data, fixed in the clone only). Run 2 PASS, 6 cases; evidence `.design-board/qa/po-date-lock/`. Q4 (cut value at 368 px) measured by the orchestrator: not reproduced (no lesson: QA data setup) |
| launch be-q | T8 | claude:sonnet (orca) | a6e687b6b | spec `/tmp/po-date-created-day/specs/be-q.md`, dispatch ctx_f5e2a726b52d | 0 | QA Q2, Q3 test gaps |
| fix Q2, Q3 | T8 | claude:sonnet | a6e687b6b → 4572f217c | two tests; `bun run --cwd apps/api test` supplier-change/ and revision/; api typecheck; mutation on both | 0 | 296 pass; each new test fails under its mutation |
| accept be-q, merge | T8 | claude:opus | 4572f217c → 7e46a4555 | test bodies read; rerun both files; `git merge --no-ff --no-edit feature/po-date-created-day-be` | 0 | 44 pass; worker released; no conflict |
| review CODE r2 | O7 | codex:gpt-6-luna high | 7e46a4555 | delta slice (e5bd8a401..7e46a4555, code paths) | 0 | APPROVED, 0 findings. Record `docs/reviews/2027-01-01-po-date-lock-code-r2-A.md` |
| QA report | T18, T19 | claude:opus (QA) | 97fa89a40 → this commit | `docs/qa/2027-01-01-po-date-lock.md`; CODE records r1 A, r1 B, r2 A copied to `docs/reviews/` | 0 | Result PASS; Q1 low accepted; Q2 and Q3 fixed in 4572f217c; Q4 closed (not reproduced: value ends at 352 px of 368). Live run 1 BLOCKED: the clone account had no `users` row, so `/me` answered 401; a clone-only row fixed it (no lesson: QA clone setup, not product code); run 2 PASS |
| review QA final r1 | T20 | codex:gpt-6-luna high | bab668bc5 | QA final review (`.agents/prompt-review.md` → Team mode), commit list `/tmp/po-date-created-day/review/commits.txt` | 0 | REVISE, F1 medium: WB19 quoted a test title with fixture item and supplier names. Accepted: the cell now names the test without them (this commit); the test asserts `target.po_date` = `origin.po_date` (`supplier-change.move.test.ts:238`). No lesson: QA report wording. Record `docs/reviews/2027-01-01-po-date-lock-qa-final-r1.md` |
| final backend | branch-finish §2 | claude:opus | 4572f217c (in `-be`; later commits change only docs) | `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`; `bun run --cwd apps/api test` | 1 | gate 0; API 15535 pass, 1 fail: `forecast/recommendation/recommendation-cross-track.approve-races.test.ts` M74-3 (a held-lock timing test outside this branch; the same flake hit the po-eta-lead-time run). Two isolated reruns 8 pass, 0 fail each (`o7/rerun-m74-{1,2}.log`). No lesson: outside this branch, open item for the user |
| review QA final r2 | T20 | codex:gpt-6-luna high | 58379a827 | delta bab668bc5..58379a827 | 0 | APPROVED, 0 findings: F1 fixed. Record `docs/reviews/2027-01-01-po-date-lock-qa-final-r2.md` |
| self-review QA | T20 | claude:opus (QA) | 58379a827 | QA checklist (`docs/qa/README.md`) | 0 | AC1–AC14 each have a BB case; BR1–BR8 each have a WB row; Q1 accepted, Q2 and Q3 fixed in 4572f217c, Q4 closed; evidence under `.design-board/qa/po-date-lock/`; codes only, no password; QA final review APPROVED r2. Result PASS, sign-off in the report |
| merge PR base | branch-finish §1 | claude:opus | fa9e55b30 → a5d2f3431 | `git merge --no-ff --no-edit origin/staging` (b2dd99a6a, #1254: web and docs only) | 0 | auto-merged; only the PRD changed on both sides; no new migration on staging. L151: `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` 0 (8302 pass, 6 skipped); `test:ui src/test/purchase/po` 0 (1631 pass). The API side is unchanged by the merge, so the final backend row stands |
| branch-finish checks | branch-finish §1–§3 | claude:opus | this commit | check-protected-branch, `check:positions`, `check-commit-msg`, `check:plan-gate`, `check:golden`, `check-parity --strict`, `check:bun`, `check:security`, `lessons.ts check`, `postman:validate` | 0 | see `/tmp/po-date-created-day/o7/finish.log`. Merge order: po-eta-lead-time (#1255) and po-payment-term change `docs/modules/README.md` and `docs/prd/README.md` too; the second and third merge resolve those two docs by hand (N7) |


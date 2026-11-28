# Plan: PO and receipt number with six digits

Date: 2026-11-26 · Branch: `feature/po-number-six-digits` (flow §2.0) · Tier: Full
Modules: [purchase/po-number-six-digits](../modules/purchase/po-number-six-digits/README.md)

## Change brief

New PO numbers become `PO-YYYYMM-NNNNNN`. New Purchase receipt numbers become `RCV-YYYYMM-NNNNNN`.
The monthly cap per document type rises from 9999 to 999999 (README BR1–BR4). Old 4-digit
numbers stay as they are (BR5). An old PO number changes to 6 digits only through the existing
amend number change (BR7). The manual amend number takes 6 digits (BR6). Another PO cannot take
the same sequence value in the other width (BR8). A sort by PO number orders by month, then by
sequence value (BR9). Design: [data.md](../modules/purchase/po-number-six-digits/data.md) (migration),
[api.md](../modules/purchase/po-number-six-digits/api.md) (contract),
[flow.md](../modules/purchase/po-number-six-digits/flow.md) (formatter, amend, sort),
[ui.md](../modules/purchase/po-number-six-digits/ui.md) (amend input). Non-goals: backfill of
old numbers, a receipt number change, other document numbers.

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA. Solo mode: one developer holds every
position; the orchestrator session runs the self-review and hand-off rows.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael Aditya N | T1–T3 | Ready stop passed (2026-11-26); SA self-review copied to the ledger | ARC (Mikael Aditya N) |
| ARC | Mikael Aditya N | T4–T6, T14–T15 | Start bundle approved; contract SHA with the `packages/shared` gate and both type checks as N1 says; records: module docs `implemented`, PRD row, Postman (no endpoint change: validate only) | BE, FE; after T14: QA |
| BE | Mikael Aditya N | T7–T11 | `be` tasks in the ledger, affected tests and API type check green, security evidence, merged into `feature/po-number-six-digits` | ARC for records |
| FE | Mikael Aditya N | T12, T13, T20 | `fe` task in the ledger, logic and UI tests and web type check green, security evidence, merged | ARC for records |
| QA | Mikael Aditya N | T16–T19 | CODE branch review `APPROVED`, QA report PASS, no open high or medium finding, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in
`branch-finish` §2 (flow §1 principle 8). It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/purchase/po-number-six-digits/README.md`, `ui.md` | `feature-discovery`, `module-documentation` | – | Ready stop recorded 2026-11-26 (done before this plan) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`: every BR has an AC, every rejecting BR has a negative AC, every `ui.md` element names its source | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off in README `## Ready` (solo: next ARC, same holder) | T2 |
| T4 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma` (`po_number_sort` + index), `apps/api/prisma/migrations/<ts>_po_number_six_digits/migration.sql`, `apps/api/src/test/migration/po-number-six-digits.migration.test.ts`, `packages/shared/src/purchase/po/po-date-rule.ts`, `packages/shared/src/purchase/po/po-date-rule.test.ts`, `packages/shared/src/purchase/po/amend/amend.schema.ts`, `packages/shared/src/purchase/po/amend/amend.schema.test.ts` | `backend-database`, `backend-endpoint`, `backend-testing` | D13, D14, H06, A03, L212, L247 | One contract-lock commit (L111), two phases (`orchestrator` O4, N2). From `apps/api`: `env DATABASE_URL=<contract dev db> bunx prisma migrate deploy`; same with `migrate status`; `bunx prisma generate`; `env DATABASE_URL=<contract test db> bunx prisma migrate deploy`; `bun run test:migration` (the new migration test fails first: CHECK at 10000, no function, no triggers; it covers data.md rows, AB1 parallel SQL inserts, the backfill, and that the registry trigger does not fire on the backfill). Then `bun test packages/shared/src/purchase/po` (AC11, AC12 schema cases fail first); `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` | T5 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist, every BR and AC maps to a Verification, one owner per path | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Contract SHA recorded in `Execution Context`; next BE and FE | T4, T5 |
| T7 | be | BE | service | new `apps/api/src/modules/application/purchase/internal/purchase-document-number.shared.ts`, `apps/api/src/modules/application/purchase/internal/purchase-order.shared.ts`, `apps/api/src/modules/application/purchase/internal/purchase.coverage.shared.ts`, `apps/api/src/modules/application/purchase/po/approval/approval.service.ts`, `apps/api/src/modules/application/purchase/po/amend/amend.service.ts` (import only), tests `apps/api/src/test/purchase/po/po.flag-off-publish.test.ts`, `apps/api/src/test/purchase/po/po.service.test.ts`, `apps/api/src/test/purchase/po/po.date-rule.test.ts`, `apps/api/src/test/purchase/po/po.decision.routes.test.ts`, `apps/api/src/test/qc/incoming/incoming.receive.test.ts`, `apps/api/src/test/purchase/receipt/receipt.service.test.ts` | `backend-database`, `backend-testing` | A03, D13, D14, BR1–BR4 | `bun run --cwd apps/api test src/test/purchase/po/po.flag-off-publish.test.ts src/test/purchase/po/po.service.test.ts src/test/purchase/po/po.date-rule.test.ts src/test/purchase/po/po.decision.routes.test.ts src/test/qc/incoming/incoming.receive.test.ts src/test/purchase/receipt/receipt.service.test.ts` (AC1, AC2, AC4, AC5, AC6, AC7, AC19, AC20 fail first; the 4-digit and 9999 expectations of `po.date-rule.test.ts:147-156` and `po.decision.routes.test.ts:107-113`, `:250-259`, `:419-428` move to 6 digits and 999999; see N3); `bun run --cwd apps/api typecheck` | T6 |
| T8 | be | BE | endpoint | `apps/api/src/modules/application/purchase/po/amend/amend.utils.ts`, `apps/api/src/modules/application/purchase/po/amend/amend.service.ts`, tests `apps/api/src/test/purchase/po/amend/amend.number.test.ts`, `apps/api/src/test/purchase/po/amend/amend.number.routes.test.ts`, `apps/api/src/test/purchase/po/po.detail-number.test.ts`, `apps/api/src/test/integration/purchase-order.routes.test.ts` | `backend-endpoint`, `backend-database`, `backend-testing` | D13, D14, S10, H06, BR6–BR8 | `bun run --cwd apps/api test src/test/purchase/po/amend/ src/test/purchase/po/po.detail-number.test.ts src/test/integration/purchase-order.routes.test.ts` (AC3, AC10, AC11, AC14–AC17, AB1 parallel amends, AB2, AB3 fail first; existing 4-digit manual cases and the automatic numbers of `po.detail-number.test.ts:195-224` move to 6 digits; see N4); `bun run --cwd apps/api typecheck` | T7 |
| T9 | be | BE | service | `apps/api/src/modules/application/purchase/po/po.service.ts` (list, search, and line list sort), `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts` (open PO lines order), tests `apps/api/src/test/purchase/po/po.service.test.ts`, `apps/api/src/test/purchase/po/po.lines.service.test.ts`, `apps/api/src/test/forecast/rm/rm-forecast.read.shared.test.ts`, `apps/api/src/test/purchase/po/po.routes.test.ts` | `backend-database`, `backend-testing` | D10, BR5, BR9 | `bun run --cwd apps/api test src/test/purchase/po/po.service.test.ts src/test/purchase/po/po.lines.service.test.ts src/test/forecast/rm/rm-forecast.read.shared.test.ts src/test/purchase/po/po.routes.test.ts` (AC18 in the Prisma path and the search path, the line list, the RM open PO order, AC8 detail of an old number, AC9 audit response with both widths fail first; see N5); `bun run --cwd apps/api typecheck` | T8 |
| T10 | be | BE | self-review | – | `backend-security-review` | – | Affected tests of T7–T9 and `bun run --cwd apps/api typecheck` green; security evidence file `docs/reviews/2026-11-26-po-number-six-digits-be-security.md`; ledger row `self-review BE` | T9 |
| T11 | be | BE | hand-off | – | none (hand-off) | – | Track branch `feature/po-number-six-digits-be` settled; CODE track review loop `APPROVED`; merged into the plan branch | T10 |
| T12 | fe | FE | form | `apps/web/src/features/purchase/po/components/actions/amend-po-number.tsx`, `apps/web/src/features/purchase/po/components/actions/amend-drawer.tsx`, `apps/web/src/features/purchase/po/components/actions/amend-form.ts` (only when a 4-digit assumption is there), tests `apps/web/src/test/purchase/po/components/amend-po-number.test.tsx`, `apps/web/src/test/purchase/po/amend-form.test.ts`, `apps/web/src/test/purchase/po/po-amend-payload.test.ts` (added at the fe baseline, see N1) | `frontend-forms`, `frontend-ui`, `frontend-testing` | FF, FU, DS-N02, AC13 | `bun run --cwd apps/web test:ui src/test/purchase/po/components/amend-po-number.test.tsx` (6-digit input, `maxLength` 6, label "Enam digit nomor PO" fail first); `bun run --cwd apps/web test:logic src/test/purchase/po/amend-form.test.ts src/test/purchase/po/po-amend-payload.test.ts` (a 6-digit manual number builds `PO-YYYYMM-NNNNNN`; fewer digits give "Isi 6 digit nomor PO" and no request, AC13); `bun run --cwd apps/web typecheck`; `bun run check:parity`; each `ui.md` Elements row and permission matrix line checked against the component (L230) | T6 |
| T13 | fe | FE | self-review | – | `frontend-security-review` | – | Affected tests and `bun run --cwd apps/web typecheck` green; security evidence file `docs/reviews/2026-11-26-po-number-six-digits-fe-security.md`; ledger row `self-review FE` | T12 |
| T20 | fe | FE | hand-off | – | none (hand-off) | – | Track branch `feature/po-number-six-digits-fe` settled; CODE track review loop `APPROVED`; merged into the plan branch | T13 |
| T14 | docs | ARC | docs | `docs/modules/purchase/po-number-six-digits/`, `docs/modules/purchase/po-number-edit/README.md` (BR10 row), `docs/prd/README.md`, `docs/modules/README.md` | `module-documentation` | – | Links resolve; items `implemented`; PRD row `qa` with `Next: QA`; `bun run --cwd apps/api postman:validate` (no endpoint added); committed before the CODE branch review | T11, T20 |
| T15 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; next QA | T14 |
| T16 | qa | QA | black box | `docs/qa/2026-11-26-po-number-six-digits.md` → Black box | `frontend-testing`, `backend-testing` | – | One BB case per AC1–AC20 with negative and boundary cases; every row PASS | T15 |
| T17 | qa | QA | white box | `docs/qa/2026-11-26-po-number-six-digits.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR1–BR9 with `path:line` and its test; security evidence files PASS; CODE branch review `APPROVED` | T15 |
| T18 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`; QA final review round `APPROVED` | T16, T17 |
| T19 | qa | QA | hand-off | `docs/qa/2026-11-26-po-number-six-digits.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish`, end stop | T18 |

Notes:
- N0: `apps/api/src/test/purchase/receipt/receipt.fixtures.test.ts:45-52` stays as it is. The fixture builds its own number (`receipt.fixtures.ts:173`), not through the formatter (PLAN r1 F1, rejected part).
- N1 (contract lock): the amend request schema narrows to 6 digits in T4. Existing API tests that
  send a 4-digit manual number (`amend.number.test.ts`, `amend.number.routes.test.ts`) fail
  after T4 until T8 moves them. T4's type checks stay green; the red tests are listed for T8. The fe baseline at 960340209 also showed red web tests from the same narrowing: `apps/web/src/test/purchase/po/components/amend-po-number.test.tsx` (AC20, AC22 cases) and `apps/web/src/test/purchase/po/po-amend-payload.test.ts`; T12 moves them to 6 digits.
  The response number schema widens (4 or 6 digits), so the lock stays additive for responses (L212).
- N2 (migration, `orchestrator` O4): phase A, the contract worker edits `schema.prisma` only
  (`po_number_sort String? @db.VarChar(20)` and `@@index([po_number_sort])` on `PurchaseOrder`) and
  stops with `Outcome: checkpoint`. The orchestrator writes the migration file with
  `bunx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script`
  against the contract dev database (L085). Phase B, the worker appends the hand-written SQL in
  this order: the CHECK swap as one statement (`ALTER TABLE "purchase_document_sequences" DROP CONSTRAINT "purchase_document_sequences_next_value_check", ADD CONSTRAINT "purchase_document_sequences_next_value_check" CHECK ("next_value" BETWEEN 1 AND 1000000)`; one statement takes one lock, so no write runs without the CHECK; the migration test asserts the new bound),
  the `IMMUTABLE` function `purchase_po_number_sort_key(text)`, the two triggers, the expression
  index on `purchase_order_numbers`, then the backfill `UPDATE`. The advisory lock namespace is a
  new constant that `grep -rn "NAMESPACE" apps/api/src/lib` does not show. No `DROP` of any other object.
- N3 (T7): the formatter and the cap constant 999999 live in the new pure file (flow.md, A03).
  `purchase-order.shared.ts:787-794` `formatPurchaseDocumentNumber` and `:724-727` cap move there;
  `purchase.coverage.shared.ts:290` `<= 9999` and `:294` `padStart(4, "0")` use them. Present callers:
  `approval.service.ts:71`, `amend.service.ts:104` (through `takePurchaseDocumentNumber`),
  `incoming.service.ts:802`, `:1167`, `receipt.service.ts:447`.
- N4 (T8): `amend.service.ts:88-92` checks the exact string before the lock. Keep it, and add the
  equivalence check after `lockPurchaseDocumentSequences` (`amend.service.ts:96`): the registry
  rows of the 4-digit form (value up to 9999) and the 6-digit form, `po_id` not this PO → 409
  `numberTakenError()`. Map a 23505 from the guard trigger to the same 409.
  `amend.utils.ts:104-107` message becomes "Format nomor PO: PO-YYYYMM-NNNNNN".
- N5 (T9): `po.service.ts:465` (Prisma `orderBy`), `:485-488` (raw search sort column), and
  `:650` (line list) sort by `po_number_sort`; `rm-forecast.read.shared.ts:952` orders by the
  sort key of the PO. Nulls stay last.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | opencode:9inf/deepseek-v4.1-flash-1017 | `feature/po-number-six-digits` (this worktree) | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `apps/api/src/test/migration/po-number-six-digits.migration.test.ts`, `packages/shared/src/purchase/po/` | `apps/web/`, `apps/api/src/modules/`, other tests |
| be | opencode:9inf/deepseek-v4.1-flash-1017 | `feature/po-number-six-digits-be` | `apps/api/src/modules/application/purchase/`, `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts`, `apps/api/src/test/purchase/`, `apps/api/src/test/qc/incoming/incoming.receive.test.ts`, `apps/api/src/test/integration/purchase-order.routes.test.ts`, `apps/api/src/test/forecast/rm/rm-forecast.read.shared.test.ts`, its security evidence file | `apps/web/`, `packages/`, `apps/api/prisma/` |
| fe | claude:haiku | `feature/po-number-six-digits-fe` | `apps/web/src/features/purchase/po/components/actions/`, `apps/web/src/test/purchase/po/`, its security evidence file | `apps/api/`, `packages/` |
| docs | orchestrator (claude:opus) | `feature/po-number-six-digits`, after the tracks merge | `docs/modules/purchase/`, `docs/modules/README.md`, `docs/prd/README.md`, the plan's ledger | `apps/*/src/`, `packages/` |
| qa | orchestrator session for the QA holder | `feature/po-number-six-digits`, after the records commit | `docs/qa/2026-11-26-po-number-six-digits.md`, its review records, the plan's ledger | `apps/`, `packages/`, `docs/modules/` |

No permission key, route, or `routeTree.gen.ts` change. `po.service.test.ts` is written by T7
and T9 in one track (`be`), in order.

## Execution Context

- Execution mode: `1` (Full execution; user, 2026-11-26 start bundle)
- Transport: `orca` (Orca 1.4.277; this session is an Orca terminal)
- Orchestrator: `claude:claude-opus-5-5` (this session)
- Doc author: `claude:claude-opus-5-5`
- Doc reviewer: `codex:gpt-6-luna`, effort `high`
- Main executor (contract; solo: also `be`): `opencode:9inf/deepseek-v4.1-flash-1017` (user, 2026-11-26; smoke test PENDING in O3)
- Parallel executors: `be = opencode:9inf/deepseek-v4.1-flash-1017 (main executor); fe = claude:haiku` (user, 2026-11-26; the orchestrator reads every test file the fe worker writes)
- Code reviewer: `codex:gpt-6-luna`, effort `medium`; fallback reviewer: none (user)
- Review cap: 5 per stage
- Finish: push + draft PR + CI check
- GitHub tracking: `yes`
- Team mode: `solo`
- Positions: `SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=Mikael Aditya N; QA=Mikael Aditya N`
- QA report: `docs/qa/2026-11-26-po-number-six-digits.md`
- Contract SHA: `960340209`
- Fork SHA (track worktrees start here): `960340209`
- Base commit: `c5dad6b2c` (plan approval commit c5dad6b2c; HEAD before the first task)
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): dedicated Redis `127.0.0.1:6391` (no persistence; every index on 6379 is claimed by other apps). contract = `flamboyan_po6_contract` / `flamboyan_po6_contract_test`, `.env` REDIS_DB 3, `.env.test` REDIS_DB 1, worktree `/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/Add-PO-Number-legth`. be = `flamboyan_po6_be` / `flamboyan_po6_be_test`, `.env` REDIS_DB 4, `.env.test` REDIS_DB 2, worktree `/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/po6-be` (created at the contract SHA). fe = Vitest only, worktree `/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/po6-fe`. The orchestrator reuses the be slot in O7 only after the be track settles. No API or Vite server is started

## GitHub

- Milestone: #40
- Issues: contract #481, be #482, fe #483, docs #484, qa #485
- Branch cleanup: `PENDING` (repo setting `delete_branch_on_merge` not recorded in `POLICY.md`; asked at `branch-finish` step 6)

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:claude-opus-5-5 | 2e46df2e1 → 8292c2f5d | discovery checklist (`feature-discovery/references/coverage.md` §4) | pass | Every BR has an AC; rejecting BRs (BR3, BR6, BR7, BR8) have negative ACs; A1 closed by the user |
| review-DESIGN | r1 | codex:gpt-6-luna (high), orca | 0c3a8fc9b | `.agents/prompt-review.md` DESIGN | REVISE, 1 high 2 medium 1 low | `docs/reviews/2026-11-26-po-number-six-digits-design-r1.md`; fixes 873125813, a775d9fe0 |
| review-DESIGN | r2 | codex:gpt-6-luna (high), orca | a775d9fe0 | `.agents/prompt-review.md` DESIGN, delta | APPROVED, 0 open | `docs/reviews/2026-11-26-po-number-six-digits-design-r2.md` |
| self-review ARC | – | claude:claude-opus-5-5 | a775d9fe0 → plan commit | `feature-plan` checklist | pass | Every BR1–BR9 and AC1–AC20 maps to a Verification of T4, T7–T9, T12; one owner per path; contract task first; N1 lists the tests the lock turns red |
| review-PLAN | r1 | codex:gpt-6-luna (high), orca | 348c631a7 | `.agents/prompt-review.md` PLAN | REVISE, 0 high 2 medium 1 low | `docs/reviews/2026-11-26-po-number-six-digits-plan-r1.md` |
| review-PLAN | r2 | codex:gpt-6-luna (high), orca | 558af7e2d | `.agents/prompt-review.md` PLAN, delta | APPROVED, 0 open | `docs/reviews/2026-11-26-po-number-six-digits-plan-r2.md` |
| review-PLAN | r3 | codex:gpt-6-luna (high), orca | 8245c5079 | `.agents/prompt-review.md` PLAN, fix-only delta | APPROVED (1 low, fixed in the approval commit) | `docs/reviews/2026-11-26-po-number-six-digits-plan-r3.md` |
| smoke | O3 | opencode 2.4.2:9inf/deepseek-v4.1-flash-1017, orca 1.4.277 | c5dad6b2c | probe spec (`orchestrator/references/transports.md` §4) | pass | Commits 7380c549a, d5e2a90b8 on a throwaway branch; bun, git, pg_isready, redis-cli exit 0; no file left. Orca did not deliver the spec to the OpenCode TUI: the orchestrator sent the preamble plus spec file with `orca terminal send` (memory recipe 2026-11-24) |
| smoke | O3 | claude 2.1.325:haiku, orca 1.4.277 | c5dad6b2c | probe spec | pass | Commits 3497cede0, d1938fb0e; all exit 0; no file left |
| migration phase A | T4 | opencode:9inf/deepseek-v4.1-flash-1017, orca | 795e34a58 | `bunx prisma validate` | pass | schema.prisma only; dispatch ctx_1afd68deaa76 |
| migration file | T4 | claude:claude-opus-5-5 (orchestrator) | 795e34a58 | `bunx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script` (contract dev db, L085) | 0 | `20261126111219_po_number_six_digits`; diff held 3 unintended `DROP INDEX` (partial indexes), removed by the worker in phase B |
| contract lock | T4 | opencode:9inf/deepseek-v4.1-flash-1017, orca | 795e34a58 → 960340209 | T4 Verification list; turbo typecheck with `NODE_OPTIONS=--max-old-space-size=8192` (L067) | pass | Worker: migrate deploy dev/test 0, status 0, generate 0, test:migration 428 pass 3 skip, shared 278 pass, shared gate 2010 pass, parity 0, typecheck 3/3. Orchestrator check: checksum `879dc675…` equals `_prisma_migrations` on both track DBs; no unintended DROP; migration test 15 pass rerun; shared purchase/po 278 pass rerun; test files read (AB1 uses two real transactions). No lesson: phase B followed the spec |
| hand-off | T6 | claude:claude-opus-5-5 | 960340209 | contract SHA recorded | – | Next: be (T7) and fe (T12) from fork SHA 960340209 |
| baseline | be | claude:claude-opus-5-5 | 960340209 | `apps/api gate`; `bun run --cwd apps/api test src/test/purchase/ src/test/qc/incoming/ src/test/integration/purchase-order.routes.test.ts src/test/forecast/rm/rm-forecast.read.shared.test.ts` | gate 0; tests 1416 pass 1 fail | The one fail is `amend.number.routes.test.ts` AC22 with a 4-digit manual number: expected by N1, T8 moves it |
| baseline | fe | claude:claude-opus-5-5 | 960340209 | `apps/web gate`; `test:ui src/test/purchase/po` | gate 1 (1 logic fail), ui 1 (2 fails) | All three from the contract narrowing (N1 addendum): `po-amend-payload.test.ts`, `amend-po-number.test.tsx` AC20 and AC22. Plan T12 Files gains `po-amend-payload.test.ts` (same track folder; autonomous decision under mode 1, recorded here) |
| task | T7 | opencode:9inf/deepseek-v4.1-flash-1017, orca | 960340209 → 5d8e123f1 (po6-be) | T7 Verification | pass | Worker: 240 pass, typecheck 0, conventions 0; RED per group recorded (AC7 not distinguishing: old cap also refused 1000000, low, for CODE be). The worker printed its report but did not run `worker_done` (Orca escalation "stopped without reporting"); the orchestrator read it with `worker-read`. Orchestrator check: source diff read; rerun 240 pass, 0 fail. No lesson yet: one occurrence |
| task | T12 | claude:haiku, orca | 960340209 → ff9724d28 (po6-fe) | T12 Verification | pass | Worker: UI RED 6/13 → GREEN 13/13; logic RED came from the fe baseline (ZodError at `po-amend-payload.ts:88`, `/tmp/po-number-six-digits/baseline/fe-gate.log`); the worker claimed the logic is string-only, which is wrong but harmless. Orchestrator check: every test file read (rendered values, maxLength, digit filter, no request on AC13); web gate 4010 pass, test:ui purchase/po pass, verify-greps no hit |
| security | T13 | claude:haiku, orca | ff9724d28 → 3da9bbd14 (po6-fe) | frontend-security-review; `check:security` | PASS | `docs/reviews/2026-11-26-po-number-six-digits-fe-security.md`: no findings. Track fe settled (no continuation needed) |
| review-CODE fe | r1 | codex:gpt-6-luna (medium), orca | 3da9bbd14 | `.agents/prompt-review.md` CODE | APPROVED, 0 open | `docs/reviews/2026-11-26-po-number-six-digits-code-fe-r1.md` |
| hand-off | T20 | claude:claude-opus-5-5 | 3da9bbd14 → merge | `git merge --no-ff feature/po-number-six-digits-fe` | 0 | Track fe merged into the plan branch |
| task | T8 | opencode:9inf/deepseek-v4.1-flash-1017, orca | 5d8e123f1 → 9ee414bae (po6-be) | T8 Verification | pass | Worker: RED 120 pass/7 fail → 127 pass; mutation proof (guard off) 3 fail; purchase suite 1266 pass; typecheck 0; conventions 0; `worker_done` sent. Deviation: the amend status gate now reports `NUMBER_CHANGE_BLOCK_MESSAGE.STATUS` on the field for a non-amendable PO with `po_date` or `po_number` (still 422) to meet AC15; accepted by the orchestrator, flagged for CODE be. Orchestrator check: source diff read; tests read (AB1 held sequence lock, AC14 route + integration lookup); rerun 127 pass. Low for CODE be: new test labels AC16/AC17 reuse po-number-edit labels in the same files |
| task | T9 | opencode:9inf/deepseek-v4.1-flash-1017, orca | 9ee414bae → c2a3812fc (po6-be) | T9 Verification | pass | Worker: RED 4 fail (string order) → 274 pass; typecheck 0; conventions 0; AC8/AC9 green at baseline (BR5 already held after T4/T7), kept as guards. Orchestrator check: source diff read (list, search, line list, RM open PO order); `po_number_sort` is not in any response (mapper picks fields, `purchase-order.mapper.shared.ts:201`); rerun 274 pass |
| security | T10 | opencode:9inf/deepseek-v4.1-flash-1017, orca | c2a3812fc → 088c55f79 (po6-be) | backend-security-review; `check:security` | PASS, 4 low | `docs/reviews/2026-11-26-po-number-six-digits-be-security.md`. Orchestrator dispositions: O1 accept (mapping covers P2002 and 23505, fails closed); O2 accept (AB3 by design); O3 accept, fix in continuation; O4 accept (T8 deviation, no security effect). Added for the continuation: AC7 boundary case at 999999, six-digit test label prefixes (L235). One unnamed test failure in 1 of 10 runs (output was piped): watch in O7 |
| continuation | T10 | opencode:9inf/deepseek-v4.1-flash-1017, orca | 088c55f79 → bdb0b6eab (po6-be) | O3 fix test-first; AC7 boundary; label prefixes; final be checks | pass | ed068e112 (O3: RED `Expected 409, Received undefined` → 17 pass; predicate shared by amend and approval), 0d3f978f4 (RCV-YYYYMM-999999 case; `six-digit` label prefix), bdb0b6eab (dispositions, Status PASS). Final: api gate 0 (74 arch), 1441 pass 0 fail, shared 2010 pass, parity 0, check:security PASS (46 files). Orchestrator rerun: approval + incoming.receive 30 pass. Track be settled |
| review-CODE be | r1 | codex:gpt-6-luna (medium), orca | bdb0b6eab | `.agents/prompt-review.md` CODE | APPROVED, 0 open | `docs/reviews/2026-11-26-po-number-six-digits-code-be-r1.md` (T8 status-gate deviation judged acceptable) |
| hand-off | T11 | claude:claude-opus-5-5 | bdb0b6eab → merge | `git merge --no-ff feature/po-number-six-digits-be` | 0 | Track be merged into the plan branch |
| records | T14 | claude:claude-opus-5-5 | 5e02c4fae → this commit | `bun run --cwd apps/api postman:validate`; `git diff --check` | 0 | Module docs items `implemented`; po-number-edit README BR10/AB1 and api.md rows point to the six-digit rules; `docs/modules/README.md` line implemented; PRD row `qa`, Next QA; no endpoint added, Postman unchanged |
| hand-off | T15 | claude:claude-opus-5-5 | records commit | – | – | Next QA (same holder, solo) |
| baseline | O7 | claude:claude-opus-5-5 | 984138014 | check:bun; api gate; shared gate; `bun run --cwd apps/api test` (parallel, full); test:migration; `check-parity --strict`; web gate; web test:ui; check:security | all 0 | API 8264 pass 0 fail; migration 428 pass 3 skip; parity 0 error 0 warn; web logic 4010 pass; web ui 2913 pass; `security-quality: PASS (56 changed files, 2 security scope(s))`. Logs `/tmp/po-number-six-digits/o7/`. The unnamed T10 flake did not return |
| review-CODE branch | r1 | codex:gpt-6-luna (medium), orca | 729a68dfb | `.agents/prompt-review.md` CODE, whole branch | APPROVED, 0 open | `docs/reviews/2026-11-26-po-number-six-digits-code-branch-r1.md` |
| qa | T16 | claude:claude-opus-5-5 (QA holder session) | 729a68dfb → report commit | black box from AC rows | PASS (27 rows) | `docs/qa/2026-11-26-po-number-six-digits.md`; user black box sign-off pending (solo) |
| qa | T17 | claude:claude-opus-5-5 (QA holder session) | 729a68dfb → report commit | white box from BR rows | PASS (9 rows) | Same report; security evidence PASS; CODE branch APPROVED |
| self-review QA | T18 | claude:claude-opus-5-5 + codex:gpt-6-luna (medium) | cc5460524 | QA final review r1 (`.agents/prompt-review.md` → Team mode additions) | APPROVED (2 low, fixed) | `docs/reviews/2026-11-26-po-number-six-digits-qa-final-r1.md`; QA report evidence uses full test titles |
| self-review BE | T10 | opencode:9inf/deepseek-v4.1-flash-1017 | 088c55f79 → bdb0b6eab | backend-security-review checklist (the T10 security row and its continuation) | PASS | `docs/reviews/2026-11-26-po-number-six-digits-be-security.md`; 4 low with dispositions, O3 fixed in ed068e112 |
| self-review FE | T13 | claude:haiku | ff9724d28 → 3da9bbd14 | frontend-security-review checklist (the T13 security row) | PASS | `docs/reviews/2026-11-26-po-number-six-digits-fe-security.md`; no findings |
| merge main | – | claude:claude-opus-5-5 | bbd1176b3 → de029e663 | `git merge origin/main` (lessons fold 2, PR #478) | 0 after one conflict | `docs/lessons/README.md`: main's rows L298–L320 kept, this branch's L321 row added; main changed no file outside `docs/` and `.agents/`, so the O7 verify output stays valid for the code |
| review-CODE branch | r2 | codex:gpt-6-luna (medium), orca | 8e7c6efb4 | fix-only delta (PRD status edit, main merge) | APPROVED, 0 open | `docs/reviews/2026-11-26-po-number-six-digits-code-branch-r2.md` |
| finish checks | – | claude:claude-opus-5-5 | 8e7c6efb4 | check:security; check-parity --strict; check:bun; check-protected-branch; check-commit-msg; check:plan-gate; check:golden; lessons check | all 0 | `security-quality: PASS (59 changed files, 2 security scope(s))`; parity 0 error 0 warn; one commit-msg warning (subject 73 chars, advisory). Full verify reused from O7 (984138014): every later commit is QA, review, ledger, records-status, or a main merge with no code |
| live QA | O7b | claude:claude-opus-5-5 (QA holder session) | 0872805ec | Orca browser on `flamboyan_po6_qa` (dev clone + branch migrations), account `qa.po6@erp.local` | FAIL (Q2 high) | BB28–BB31 PASS; BB32 FAIL: an amend of legacy `POI20261003001` saved, answered 500, and the detail answers 500 afterwards. Lesson L322. Docs: BR5 covers legacy formats, AC21 added. Fix dispatch to be follows |
| fix | Q2 | opencode:9inf/deepseek-v4.1-flash-1017, orca | c1e405356 → b91e5eda4, 1687b6bb7 (po6-be) | stored-number schema `z.string().min(1).max(20)`; AC21 route test | pass | RED: PATCH 500 (AC21), shared 2 fail → GREEN shared 276 pass, routes 14 pass; purchase/po + integration 1022 pass; api and web typecheck 0; parity 0; check:security PASS. Contract changed after the lock (solo be owner): new contract SHA `b91e5eda4`. Orchestrator rerun: amend routes 14 pass |
| fix | Q3 | claude:haiku, orca | c1e405356 → 8699811e7, 85441927a (po6-fe) | summary waits for six digits | pass | RED logic 3 fail, UI 1 fail → GREEN logic 26, UI 674; web typecheck 0; check:security PASS. Orchestrator check: diff and tests read |
| merge | Q2, Q3 | claude:claude-opus-5-5 | 0872805ec → 41ac6f4cc, dcafd113d | `git merge --no-ff` be, fe | 0 | No conflict |
| review-CODE branch | r3 | codex:gpt-6-luna (medium), orca | dcafd113d | delta of the live QA fixes | APPROVED, 0 open | `docs/reviews/2026-11-26-po-number-six-digits-code-branch-r3.md` |
| live QA | O7b | claude:claude-opus-5-5 (QA holder session) | dcafd113d | Orca browser, API restarted on the fix | PASS | BB32 (legacy detail 200), BB33 (legacy amend 200, summary `…`), BB34 (automatic `PO-202611-000016`), BB35 (numeric list sort) |
| verify (final) | – | claude:claude-opus-5-5 | dcafd113d (code) | api gate; shared gate; `bun run --cwd apps/api test` (full parallel); test:migration; `check-parity --strict`; web gate; web test:ui; check:security; check:bun; check:arch without env files (L065) | all 0 | API 8265 pass 0 fail; migration 428 pass 3 skip; parity 0 error 0 warn; web logic 4013 pass; web ui 2914 pass; `security-quality: PASS (62 changed files, 2 security scope(s))`; arch 74 pass. Logs `/tmp/po-number-six-digits/o7b/`. Branch pushed |
| hand-off | T19 | claude:claude-opus-5-5 (QA holder session) | 5f1452a6c → this commit | user end stop: black box sign-off | ya | QA report Result PASS with the user's black box sign-off; draft PR #487 marked ready for review |

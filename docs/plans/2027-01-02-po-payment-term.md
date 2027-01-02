# Plan: Payment per term

Date: 2027-01-02 · Branch: `feature/po-payment-term` (flow §2.0) · Tier: Standard
Modules: [purchase/po-payment-term](../modules/purchase/po-payment-term/README.md)

## Change brief

- `Catat Pembayaran` names its target: the earliest open term (`Untuk: Termin <n> · sisa <money>`). The request sends the
  target; another term answers 422 `Lunasi Termin <n> dulu` ([README BR1, BR2](../modules/purchase/po-payment-term/README.md#business-rules)).
- An amount below the target remainder asks `Tetap di termin ini` (default) or `Pindah ke termin berikutnya` (BR5). `Pindah`
  on the last open term creates a new term with the remainder and a required due date (BR6). The preview shows the result (BR9).
- The payment row stores its choice; a created term links to its payment. A replay after a cancel gives the same terms, and
  the cancel of the creating payment removes the created term (BR7, BR8). Old payments keep their result (BR10).
- Design: [ui.md](../modules/purchase/po-payment-term/ui.md), [api.md](../modules/purchase/po-payment-term/api.md),
  [data.md](../modules/purchase/po-payment-term/data.md), [flow.md](../modules/purchase/po-payment-term/flow.md).
- Schema change: yes. `PurchaseOrderPayment` and `PurchaseOrderPaymentTerm` (`apps/api/prisma/schema.prisma:2558-2630`) get one
  nullable column each, one enum, one FK, one CHECK. Data-preserving; no backfill.
- Non-goals: an edit of a recorded payment, the term plan of the approval and `Ubah PO`, the PO remaining guard (BR3), the
  production start at the first payment (termin-tracking BR15), the payment reminder rules.

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA. One holder holds every position (team mode).

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | mikaeladityan.99 | T1–T3 | Ready stop passed; SA hand-off note in the README `## Ready` | ARC (mikaeladityan.99) |
| ARC | mikaeladityan.99 | T4–T7, T17–T18 | Start bundle approved, `self-review ARC` row, contract SHA (T5). Records: module docs `implemented`, PRD row `qa` (T17) | BE, FE (mikaeladityan.99); after T18: QA |
| BE | mikaeladityan.99 | T8–T11 | `be` tasks in the ledger, affected tests and API type check green, security evidence, track merged into the branch | ARC (records) |
| FE | mikaeladityan.99 | T12–T16 | `fe` tasks in the ledger, affected tests and web type check green, security evidence, track merged into the branch | ARC (records) |
| QA | mikaeladityan.99 | T19–T22 | CODE branch review `APPROVED`, QA report PASS, live QA on the branch, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in `branch-finish` §2. It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/purchase/po-payment-term/README.md`, `docs/modules/purchase/po-payment-term/ui.md` | `feature-discovery`, `module-documentation` | – | Ready stop recorded (`692f47c9b`); design commit `85de4542a` | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`, copied from the SA hand-off note | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off note in README `## Ready`; next ARC. SA stops | T2 |
| T4 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<ts>_po_payment_term_choice/migration.sql`, `packages/shared/src/enums.ts`, `packages/shared/src/purchase/po/po.schema.ts`, `packages/shared/src/purchase/po/po.payment-term-choice.schema.test.ts` | `backend-database`, `backend-endpoint`, `backend-testing` | D11, D13, H01, H06 | See N1. Migration in two phases (`orchestrator` O4; `migrate diff` when `migrate dev` refuses, L085); the CHECK by hand. New schema cases fail first: the request refuses a missing `term_slug` and an unknown `remainder_choice`; parses `MOVE` with `new_term_due_date`; the term and payment response parse with and without the new fields. `env DATABASE_URL=<contract dev db> bunx prisma migrate deploy` and `migrate status`; `bunx prisma generate`; `bun run --cwd apps/api test:migration`; `cd packages/shared && bun test src/purchase/po/po.payment-term-choice.schema.test.ts`; `bun run --cwd packages/shared gate`; `bun run check:parity --strict`; `NODE_OPTIONS=--max-old-space-size=8192 bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` exits non-zero only in the callers that N8 lists; T4 records the real list from this draft-lock typecheck in the hand-off (L566) | T3 |
| T5 | contract | ARC | shared contract | `packages/shared/src/purchase/po/payment/payment-allocation.ts`, `packages/shared/src/purchase/po/payment/payment-allocation.test.ts` | `backend-testing` | R013, T11 | See N2. New cases fail first, one per AC3–AC6, AC8, AC10, AC11, AC14, AC15 on the pure function: KEEP underpay stays open; MOVE to the next open term; MOVE to the created term; MOVE with the pending payment reports `new_term`; MOVE without a created term and not pending keeps the money; spill underpay stays open; `null` keeps the old rule; a created term with no opener reports 0; IDR total kept. Existing cases stay green unchanged. `cd packages/shared && bun test src/purchase/po/payment/`; `bun run --cwd packages/shared gate`; typecheck as T4 | T4 |
| T6 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist, `references/plan-checks.md` greps, every field in `api.md` has a consumer in `ui.md` | T3 |
| T7 | contract | ARC | hand-off | – | none (hand-off) | – | Contract SHA (T5 commit) in `Execution Context`; next BE and FE. ARC stops until T11 and T16 | T5, T6 |
| T8 | be | BE | service | `apps/api/src/modules/application/purchase/internal/purchase-order.shared.ts`, `apps/api/src/modules/application/purchase/internal/purchase-order.mapper.shared.ts`, `apps/api/src/modules/application/purchase/po/po.service.ts`, `apps/api/src/modules/application/purchase/po/amend/amend.service.ts`, `apps/api/src/modules/application/purchase/po/revision/split-ab.apply.shared.ts`, `apps/api/src/test/setup.ts`, `apps/api/src/test/purchase/po/payment/payment.fixture.ts`, `apps/api/src/test/purchase/payment/payment.fixture.ts`, `apps/api/src/test/purchase/po/payment/payment.term-choice.reallocate.test.ts`, the api callers of N8 |  `backend-database`, `backend-endpoint`, `backend-testing` | D09, D11, D13, D14, T11 | See N3. First it adds `term_slug` to every record request body of N8 (typed and plain JSON), so its api typecheck is green. New cases fail first against the test database: AC10 (cancel removes the created term, Termin 2 open at Rp 10.000.000), AC11 (KEEP replay after a cancel), AC15 (a cancel moves a later KEEP payment to Termin 1), AC14 (a PO with `null`-choice payments keeps every term value after a reallocate), a cancel with a document on the created term answers 400 `PAYMENT_TERM_HAS_DOCUMENTS` and stores nothing, `Ubah PO` and split A/B clear `created_by_payment_id`, the detail shows `created_by_payment_slug` and `remainder_choice`. `bun run --cwd apps/api test src/test/purchase/po/payment/ src/test/purchase/payment/ src/test/purchase/po/amend/ src/test/purchase/po/revision/`; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` | T7 |
| T9 | be | BE | endpoint | `apps/api/src/modules/application/purchase/po/payment-term/payment-term.service.ts`, `apps/api/src/test/purchase/po/payment/payment.term-choice.record.test.ts` (only these two; T8 owns every N8 caller file) | `backend-endpoint`, `backend-testing` | D13, D14, S11, T11 | See N4. New cases fail first: AC2 (target Termin 2 while Termin 1 open → 422 `Lunasi Termin 1 dulu`, nothing stored), a closed and an unknown `term_slug` → 422, AC3, AC4, AC5, AC6 (Termin 3 Rp 3.000.000 due 2027-03-01, `created_by_payment_id` set), AC7 (no due date → 422 on `new_term_due_date`), a due date before `paid_on` → 422, AC8, AC9, an exact payment stores `KEEP`, a replay with the same key creates no second term, a different `remainder_choice` under the same key → 409 `IDEMPOTENCY_CONFLICT`, a held PO lock test: a record waits for a cancel and then answers 409 stale (L381). 401 and 403 cases stay. `bun run --cwd apps/api test src/test/purchase/po/payment/ src/test/purchase/po/po.routes.test.ts`; api typecheck as T8; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` | T8 |
| T10 | be | BE | self-review | – | `backend-security-review` | S05, S11, D13, D14 | Affected tests and api typecheck green; security evidence file `docs/reviews/2027-01-02-po-payment-term-be-security.md`; ledger row `self-review BE` | T9 |
| T11 | be | BE | hand-off | – | none (hand-off) | – | Track branch `feature/po-payment-term-be` merged into the branch with `git merge --no-ff` (O7); next ARC for records. BE stops | T10 |
| T12 | fe | FE | form, api-client | `apps/web/src/features/purchase/po/payment-form.schema.ts`, `apps/web/src/features/purchase/po/payment-preview.ts`, `apps/web/src/test/purchase/po/payment-preview.test.ts`, `apps/web/src/test/purchase/po/payment-form.schema.test.ts`, the web callers of N8 | `frontend-forms`, `frontend-api-client`, `frontend-testing` | FF02, FA01 | See N5. New cases fail first: the target helper returns Termin 1 and its remainder (AC1); `needsRemainderChoice` is true only for 0 < amount < remainder; the preview with KEEP reads `Dibayar Sebagian, sisa Rp 6.000.000` (AC12); with MOVE reads `menjadi Rp 16.000.000` (AC13); MOVE on the last term adds `Termin 3 (baru)` with the due date or `jatuh tempo belum diisi` (AC6); `toPaymentRequest` sends `term_slug`, the choice (`KEEP` when not asked), and the due date only when needed. `bun run --cwd apps/web test:logic src/test/purchase/po`; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web typecheck` | T7 |
| T13 | fe | FE | ui | `apps/web/src/features/purchase/po/components/payment/record-payment-dialog.tsx`, `apps/web/src/features/purchase/po/components/payment/payment-remainder-choice.tsx`, `apps/web/src/test/purchase/po/components/record-payment-dialog.test.tsx` | `frontend-design`, `frontend-forms`, `frontend-ui`, `frontend-testing` | DS-N01, DS-M, F001 | See N6. New UI cases fail first: AC1 (the line `Untuk: Termin 1 · sisa Rp 10.000.000`, no term picker), AC12 (radio shows with `Tetap di termin ini` checked at Rp 4.000.000; hidden at Rp 10.000.000 and Rp 12.000.000, AC8), AC13, AC7 (`Pindah` on the last term shows `Jatuh Tempo Termin Baru`; submit without it shows the field error and sends nothing), a 422 `Lunasi Termin 1 dulu` shows in the alert line (AC2). `bun run --cwd apps/web test:ui src/test/purchase/po`; web typecheck as T12 | T12 |
| T14 | fe | FE | ui | `apps/web/src/features/purchase/po/components/term-documents/po-payment-term-row.tsx`, `apps/web/src/features/purchase/po/components/payment/cancel-payment-dialog.tsx`, `apps/web/src/test/purchase/po/components/po-payment-terms-card.test.tsx`, `apps/web/src/test/purchase/po/components/cancel-payment-dialog.test.tsx` | `frontend-ui`, `frontend-testing` | F001 | New UI cases fail first: the caption `Termin tambahan dari sisa pembayaran` shows only with `created_by_payment_slug`; the cancel dialog adds `Termin 3 (tambahan) ikut dihapus.` only for the creating payment (AC10). `bun run --cwd apps/web test:ui src/test/purchase/po`; web typecheck as T12; visual: PO detail terms card and both dialogs (T19) | T13 |
| T15 | fe | FE | self-review | – | `frontend-security-review` | – | Affected tests and web typecheck green; security evidence file `docs/reviews/2027-01-02-po-payment-term-fe-security.md`; each `ui.md` `Elements` row, `States` row, and permission matrix line checked against the component (L230); ledger row `self-review FE` | T14 |
| T16 | fe | FE | hand-off | – | none (hand-off) | – | Track branch `feature/po-payment-term-fe` merged into the branch with `git merge --no-ff` (O7); next ARC. FE stops | T15 |
| T17 | docs | ARC | docs | `docs/modules/purchase/po-payment-term/`, `docs/modules/purchase/termin-tracking/README.md` (BR6 and BR7 note), `docs/modules/README.md`, `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | – | Status `implemented` in the module docs; PRD row `qa` with `Next: QA`; termin-tracking BR6 and BR7 name po-payment-term BR5 and BR6 for new payments; the Postman `Catat Pembayaran` body shows the three new fields (text edit, no re-serialize); `bun run --cwd apps/api postman:validate`; committed before the CODE branch review | T11, T16 |
| T18 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; next QA. ARC stops | T17 |
| T19 | qa | QA | black box | `docs/qa/2027-01-02-po-payment-term.md` → Black box | `frontend-testing`, `backend-testing` | – | One BB case per AC1–AC15 with negative and boundary cases; live QA in the Orca browser by a Haiku subagent at 1440 px and 368 px on a PO with two open terms of Rp 10.000.000 in the QA database; every row PASS | T18 |
| T20 | qa | QA | white box | `docs/qa/2027-01-02-po-payment-term.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR1–BR10 with `path:line` and its test; both security evidence files PASS; CODE branch review `APPROVED` | T18 |
| T21 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`: every AC has a BB case, every BR has a WB row, every finding has a status; QA final review round `APPROVED` | T19, T20 |
| T22 | qa | QA | hand-off | `docs/qa/2027-01-02-po-payment-term.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish` (push + draft PR + CI), end stop to the user | T21 |

Notes:
- N1 (T4): `schema.prisma:2558-2580` (`PurchaseOrderPaymentTerm`) gets `created_by_payment_id String? @unique` and the relation
  to `PurchaseOrderPayment` with `onDelete: Restrict`; `:2600-2630` (`PurchaseOrderPayment`) gets
  `remainder_choice PurchaseOrderPaymentRemainderChoice?` and the back relation. The enum goes near `:180`. The CHECK
  `purchase_order_payments_remainder_choice_check` is added by hand (`data.md` → Changes). `enums.ts:257-258` gets
  `PURCHASE_ORDER_PAYMENT_REMAINDER_CHOICE` and `PurchaseOrderPaymentRemainderChoiceEnumSchema` with its DTO (R005). The request
  (`po.schema.ts:457-463`) adds `term_slug: z.string().trim().min(1).max(255)`, `remainder_choice` optional, and
  `new_term_due_date: zDate.optional()`. The payment response (`:480-495`) adds `remainder_choice` nullable optional; the term
  response (`:571-578`) adds `created_by_payment_slug: z.string().nullable().optional()`. Both response fields are optional
  (L212). No path under `apps/api/src/` (L338).
- N2 (T5): `payment-allocation.ts:96-170` follows `flow.md` → Allocation. `AllocationInput` adds the option
  `pending_payment_key?: string`. The existing step that moves a remainder (`:140-156`) becomes one helper used for the next
  open term and for the created term. Callers today: `purchase-order.shared.ts:72`, `payment-term.service.ts:95-96`,
  `payment-preview.ts:36-37` (and their tests `payment-allocation.test.ts`, `payment.service.test.ts`,
  `split-ab.apply.test.ts`). The new inputs are optional, so each caller compiles unchanged until T8, T9, and T12.
- N3 (T8): `reallocatePurchaseOrderTerms` (`purchase-order.shared.ts:65-102`) passes `created_by_payment_key` and
  `remainder_choice`. Before its single UPDATE (`:90-97`) it collects the created terms with allocated amount 0, refuses
  with 400 `PAYMENT_TERM_HAS_DOCUMENTS` when one has an active document (message of `amend.service.ts:777-789`), and deletes
  them. The re-base statements (`amend.service.ts:801-804`, `split-ab.apply.shared.ts:257-265`) also set
  `created_by_payment_id = NULL`. The detail payload (`purchase-order.mapper.shared.ts:153-160`, `:365-380`) selects the
  creating payment slug and the choice, and maps them. The test cleanups (`setup.ts:94`, `po/payment/payment.fixture.ts:91`,
  `purchase/payment/payment.fixture.ts:165`) clear `created_by_payment_id` before they delete payments (L290). The other
  payment deletes (`po.routes.test.ts`, `po-discount.fixture.ts`, `po.service.test.ts`, `term-document.fixture.ts`,
  `po.supplier-payable.test.ts`, `po-item.fixture.ts`, `revision.read.test.ts`, `amend.service.test.ts`,
  `split-ab.apply.test.ts`) delete only rows of their own suppliers, which never have a created term; T8 reruns them.
  T8 first fixes the api type errors of N8, so its api typecheck is green.
- N4 (T9): `recordPurchaseOrderPayment` (`payment-term.service.ts:105-196`) follows `flow.md` → Record a payment, steps 2–6.
  The request hash (`:122`) adds the three fields after the `KEEP` default. `firstTouchedTermSlug` (`:81-100`) passes the new
  inputs. The target check runs after the amount guard (`:141-145`) and before the insert (`:146`). Every existing test that
  posts a payment adds `term_slug` (the first open term).
- N5 (T12): `createPaymentFormSchema` (`payment-form.schema.ts:33-44`) extends the request with the form values;
  `toPaymentRequest` (`:48-53`) takes the target slug. `runAllocation` (`payment-preview.ts:14-41`) passes
  `created_by_payment_key` (term `created_by_payment_slug`), each payment `remainder_choice`, the new choice, and
  `pending_payment_key: "~new"`. `buildPaymentPreview` (`:52-71`) adds the `new_term` row.
- N6 (T13): `record-payment-dialog.tsx` is 215 lines. The radio group, its helper lines, and the due date field go into a new
  `payment-remainder-choice.tsx` so the dialog stays under 400 lines. The target line goes under the `DialogHeader`
  (`:172-180`). The due date picker disables days before `Tanggal Bayar`. Colors from `src/styles.css` tokens only.
- N8 (lock callers): `term_slug` is required, so the draft-lock typecheck fails where a typed body or a converter builds the
  record request (L121, L568). Grep hits: api `apps/api/src/test/purchase/po/payment/` (service, race, notification, auto-start,
  detail, routes), `apps/api/src/test/purchase/payment/payment.routes.test.ts`, `apps/api/src/test/purchase/po/po.routes.test.ts`,
  `apps/api/src/test/purchase/po/term-document/term-document.service.test.ts`, `apps/api/src/test/purchase/po/amend/amend.service.test.ts`;
  web `payment-form.schema.ts:48-53` (`toPaymentRequest` return type), `apps/web/src/test/purchase/po/payment-form.schema.test.ts`,
  `po.service.test.ts`, `use.po.test.tsx`, `components/po-detail-payment-banner.test.tsx`, `components/record-payment-dialog.test.tsx`.
  T8 owns every api hit: it adds `term_slug` to each body, typed or plain JSON, as its first step. T12 owns every web hit.
  T9 writes only its two files (review dp-r1 B F1). The migration test
  `apps/api/src/test/migration/po-payment-ledger.migration.test.ts` names existing constraints only; T4 reruns it (L148).
- N7 (merge order): `feature/po-date-created-day` and `feature/po-eta-lead-time` also change `po.schema.ts` and `po.service.ts`.
  The branch that merges into `staging` later merges `staging` first and resolves the adjacent lines (`branch-finish` §2, L151).
  The migration timestamp must sort after every migration on `staging` at that time (L138).

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | ARC holder (orchestrator session) | `feature/po-payment-term` | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `packages/shared/src/enums.ts`, `packages/shared/src/purchase/po/` (T4, T5) | `apps/web/`, `apps/api/src/` |
| be | BE holder (Sonnet executor) | `feature/po-payment-term-be` | `apps/api/src/modules/application/purchase/`, `apps/api/src/test/` (the files of T8, T9) | `apps/web/`, `packages/`, `apps/api/prisma/` |
| fe | FE holder (Sonnet executor) | `feature/po-payment-term-fe` | `apps/web/src/features/purchase/po/`, `apps/web/src/test/purchase/po/` | `apps/api/`, `packages/` |
| docs | ARC holder (orchestrator session) | `feature/po-payment-term`, after the tracks merge | `docs/modules/`, `docs/prd/README.md`, Postman collection, the plan ledger | `apps/*/src/`, `packages/` |
| qa | QA holder (orchestrator session, Haiku for live QA) | `feature/po-payment-term`, after the records commit | `docs/qa/2027-01-02-po-payment-term.md`, its review records in `docs/reviews/`, the plan ledger | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Execution mode: `1` (Full execution; user 2027-01-02, start bundle)
- Transport: `orca` (this session has an Orca terminal; same as po-date-lock)
- Orchestrator: this session (claude:opus)
- Doc author: this session (claude:opus)
- Doc reviewer: codex:gpt-6-luna, effort high (`CODEX_HOME=~/.codex`, read-only)
- Main executor (contract): this session (claude:opus)
- Parallel executors: `be = claude:sonnet; fe = claude:sonnet` (user 2027-01-02: roster "Sama")
- Per-position fields: `SA executor = claude:opus (this session); Contract executor = claude:opus (this session); be run shape = one Sonnet worker per large task (T8, then T9), worktree; fe run shape = one Sonnet worker, worktree; Code reviewer (branch) = codex:gpt-6-luna high; QA final reviewer = codex:gpt-6-luna high`
- Code reviewer: codex:gpt-6-luna, effort high
- Review cap: 5
- Finish: push + draft PR + CI check
- GitHub tracking: no
- Team mode: team
- Positions: `SA=mikaeladityan.99; ARC=mikaeladityan.99; BE=mikaeladityan.99; FE=mikaeladityan.99; QA=mikaeladityan.99`
- QA report: `docs/qa/2027-01-02-po-payment-term.md` (black box AC1–AC15, white box BR1–BR10)
- Contract SHA: `4d5859b68` (T4 `6876e6bf7`, T5 `4d5859b68`)
- Fork SHA: the contract-lock ledger commit after `4d5859b68`
- Base commit: `d284b821c` (origin/staging)
- Environment per track: contract = feature worktree, dev DB `flamboyan_ppt` (REDIS_DB 15), test DB `flamboyan_ppt_test` (REDIS_DB 14); be = worktree `../ERP-FLAMBOYAN-po-payment-term-be` with the same two databases after the contract settles (copied `.env` files), scoped serial test runs, no server; fe = worktree `../ERP-FLAMBOYAN-po-payment-term-fe`, Vitest only, no database. Indexes 14 and 15 were empty (`redis-cli dbsize` 0); 0, 1, 4, 8–10, 12 are set in other worktrees

## Discovery

The module README holds the discovery: [README](../modules/purchase/po-payment-term/README.md).

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:opus | 692f47c9b → 85de4542a | SA part A checklist (`feature-design` step 6) | 0 | README `## Ready` hand-off note: every answer in the docs, A1 and A2 as ASSUMPTION rows, AC1–AC14 testable, `ui.md` has the Screen design decisions table |
| self-review ARC | – | claude:opus | 85de4542a → this commit | plan checklist; `references/plan-checks.md` greps (required field callers L121 L568, payment deletes L290, constraint-name lists L148, `_count` L501: none); task table 22 rows × 9 columns; `path:line` of N1–N8 read in the code; test globs of `test:logic` and `test:ui` checked (L120) | 0 | every field in `api.md` has a consumer in `ui.md`; BR1–BR10 and AC1–AC14 map to T4, T5, T8, T9, T12–T14 Verifications; no path in two tracks; split A/B re-base found by caller grep and added to `flow.md` |
| review DESIGN+PLAN r1 | – | codex:gpt-6-luna high | 5c749b6ec | two parallel read-only slices (design, plan) | 0 | A: REVISE, F1 medium (a replay after a cancel does not keep the stored target) accepted: BR7 now says the target is history and BR2 holds in the replay; AC15 added; flow.md note. B: REVISE, F1 medium (T8 and T9 both own the api caller files) accepted: T8 owns every N8 caller, T9 only its two files. No lesson: both are design gaps the review loop exists for. Records `/tmp/po-payment-term/review/dp-r1-{A,B}.last` |
| review DESIGN+PLAN r2 | – | codex:gpt-6-luna high | 9484f8fb6 | delta slice (5c749b6ec..9484f8fb6) | 0 | APPROVED, 0 findings; both r1 findings fixed. Record `/tmp/po-payment-term/review/dp-r2-A.last` |
| start bundle | – | user | d01649590 → this commit | design + plan approved, mode 1 | – | user 2027-01-02 "Setuju, mode 1 Full"; base unchanged (`d284b821c`) |
| build T4 | T4 | claude:opus | 4b031afec → 6876e6bf7 | schema edit; `prisma validate`; `migrate diff --from-config-datasource` (5 unrelated `DROP INDEX` removed, CHECK by hand); `migrate deploy` dev and test; checksum = `shasum -a 256`; `prisma generate`; `test:migration`; schema test RED (import missing) then GREEN 7 pass; `bun run --cwd packages/shared gate`; `check:parity --strict`; api build; `turbo typecheck --continue` | 0 / 2 | migration `20270102120000_po_payment_term_choice`; test:migration 1753 pass; shared gate 3650 pass after `po.schema.test.ts` createBody got `term_slug` (3 fails first, contract-owned); parity 0 error; typecheck fails only in the N8 callers: api `amend.service.test.ts`, `payment.{auto-start,detail,notification,race,service}.test.ts`, `term-document.service.test.ts`; web `payment-form.schema.ts:52`, `payment-form.schema.test.ts`, `po.service.test.ts`, `use.po.test.tsx` (list `/tmp/po-payment-term/t4/lock-callers.txt`) |
| build T5 | T5 | claude:opus | 6876e6bf7 → 4d5859b68 | allocation tests RED 9 fail, GREEN 32 pass (4 test-order mistakes of the new cases fixed first); `bun run --cwd packages/shared gate`; `turbo typecheck --continue` | 0 / 2 | shared gate 3662 pass; typecheck callers identical to T4 (diff empty) |
| launch fe-1 | T12–T15 | claude:sonnet (orca) | 399f8149e | spec `/tmp/po-payment-term/specs/fe-1.md`, dispatch ctx_18804dad8d11, worktree `-fe` | 0 | launched with be-1 |
| build T12 | T12 | claude:sonnet | 399f8149e → b93687c10 | preview + form tests RED 28 fail, GREEN 56 pass; `test:logic` and `test:ui` src/test/purchase/po; web typecheck | 0 | logic 1461 pass; ui 1623 pass; N8 web callers typed with `term_slug` |
| build T13 | T13 | claude:sonnet | b93687c10 → b31c4dcc2 | dialog tests RED 5 fail; AC2, AC8 proved by mutation; `test:ui`, `test:logic`, web typecheck | 0 | ui 1631 pass; dialog 232 lines; visual pending T19 |
| build T14 | T14 | claude:sonnet | b31c4dcc2 → 9a3adc6e4 | card + cancel tests RED 2 fail; `test:ui`, web typecheck | 0 | ui 1634 pass; visual pending T19 |
| self-review FE | T15 | claude:sonnet | 9a3adc6e4 → 51addbe4d | `frontend-security-review`; web gate; verify-greps; `check:parity`; `check:security` | 0 | `docs/reviews/2027-01-02-po-payment-term-fe-security.md` PASS; `Elements`, `States`, permission matrix checked (L230) |
| accept fe-1 checkpoint | T15 | claude:opus | 51addbe4d | commits checked; rerun `test:ui` record-payment-dialog + cancel-payment-dialog | 0 | 55 pass. N1 accepted (SA: no `Disesuaikan` chip on a created term, ui.md 6bd423f14); N2 rejected (same allocation and `expected_version`; a concurrent change answers 409 first; no lesson) |
| launch fe-1 continuation | T14 | claude:sonnet (orca) | 51addbe4d | spec `/tmp/po-payment-term/specs/fe-1-cont.md`, dispatch ctx_979eee31b868 | 0 | N1 fix + evidence update |
| launch be-1 | T8 | claude:sonnet (orca) | 399f8149e | spec `/tmp/po-payment-term/specs/be-1.md`, dispatch ctx_b1ed454fb48a, worktree `-be` | 0 | launched with fe-1 |
| build T8 | T8 | claude:sonnet | 399f8149e → dff30fff3 | typecheck; test file new RED 8 fail → GREEN 9 pass; mutation AC14, Ubah PO, split; affected purchase suite; `bun run --cwd apps/api gate`; `check:parity` | 0 | 763 pass 0 fail; gate 0; parity 0 error; N8 api callers done (typecheck green). The first affected run had 2 fails (fixture helper on a paid PO, a wrong Ubah PO path in a test), fixed before the commit (no lesson: test setup) |
| accept be-1 checkpoint | T8 | claude:opus | dff30fff3 | commit checked; test titles and asserts read (real DB, `spyOn` only on S3); rerun `bun run --cwd apps/api test src/test/purchase/po/payment/payment.term-choice.reallocate.test.ts` | 0 | 9 pass |
| launch be-2 | T9, T10 | claude:sonnet (orca) | dff30fff3 | spec `/tmp/po-payment-term/specs/be-2.md` with the T8 notes, dispatch ctx_72c78e45c155; be-1 terminal released first | 0 | launched |
| build T14 fix | T14 | claude:sonnet | 51addbe4d → eac973bd9 | card test RED then GREEN; `test:ui` src/test/purchase/po; web typecheck; web gate; `check:security` | 0 | ui 1635 pass; gate 8323 pass; N1 fixed (chip hidden on a created term, `Rencana Rp0` kept); also a T14 regression fixed with a failing assert first: the space in "Jatuh tempo <date>" (no lesson: caught by the worker's own test) |
| self-review FE update | T15 | claude:sonnet | eac973bd9 → 4b43d8b75 | evidence file: N1 fixed, N2 rejected; `Re-review:` delta line | 0 | PASS |
| accept fe-1 | T15 | claude:opus | 4b43d8b75 | commits checked; rerun `test:ui` po-payment-terms-card | 0 | 15 pass; fe track settled, worker released |
| merge fe | T16 | claude:opus | 4b43d8b75 → 16ab1bcd3 | `git merge --no-ff --no-edit feature/po-payment-term-fe` | 0 | no conflict |
| build T9 | T9 | claude:sonnet | dff30fff3 → 3ee205b10 | record test RED 16 fail 5 pass, GREEN; `bun run --cwd apps/api test src/test/purchase/po/payment/ src/test/purchase/po/po.routes.test.ts`; api typecheck; api gate; `check:parity` | 0 | 255 pass; caller folders 529 pass; held-lock test proved by a mutation without the version guard. Four older payment tests now send `MOVE` where they test a move, and 3 expectations follow BR4/BR5 and AC8 (checked by the orchestrator: no test weakened). Two failing runs before the commit (a long fixture prefix; the default `KEEP`), fixed (no lesson: test setup) |
| self-review BE | T10 | claude:sonnet | 3ee205b10 → 502826d03 | `backend-security-review` over d284b821c..3ee205b10 | – | Status FAIL: F1 medium (a created term can pass the 20-term limit of `Ubah PO`), F2 low (change rows lack the choice and the created or removed term) |
| accept be-2 checkpoint | T10 | claude:opus | 502826d03 | commits checked; the four changed test files read | 0 | F1 accepted: an existing rule (the 20-term limit) answers it, so no user question (memory rule); F2 accepted (S14) |
| contract F1 | T10 | claude:opus (ARC) | 0e89044ea ← 257509709 | `PURCHASE_ORDER_PAYMENT_TERM_LIMIT` in `@erp/shared`; api.md row 10; README BR6; flow.md audit keys; ui.md limit rows (0e89044ea); `bun run --cwd packages/shared gate`; `bun run --cwd apps/web typecheck`; api typecheck | 0 | shared 3662 pass; web 0; api typecheck on the feature branch shows only the 28 known N8 `term_slug` caller errors that T8 fixes on `-be` (none from the constant). Merged into `-be` (f4c07ccf9) and `-fe` (dd69f7553) |
| launch be-2 continuation | T9, T10 | claude:sonnet (orca) | f4c07ccf9 | spec `/tmp/po-payment-term/specs/be-2-cont.md`, dispatch ctx_14600cb8ad7d | 0 | F1 + F2 fixes |
| launch fe-2 | T13 | claude:sonnet (orca) | dd69f7553 | spec `/tmp/po-payment-term/specs/fe-2.md`, dispatch ctx_5c12623745ec | 0 | the option disabled at 20 terms; the server error under `Sisa termin` (the 422 was invisible) |
| build T13 F1 | T13 | claude:sonnet | dd69f7553 → 2a41056b9 | dialog tests RED 3 fail (the 19-term boundary passed), GREEN; `test:ui` and `test:logic` src/test/purchase/po; web gate; typecheck; verify-greps; `check:security` | 0 | ui 1639; logic 1461; gate 8323; `Pindah` disabled at the limit with the ui.md text; the 422 shows under `Sisa termin`; a chosen `MOVE` resets to `KEEP` when a reloaded PO reaches the limit (beyond the spec, accepted: a disabled option cannot stay selected) |
| self-review FE update | T15 | claude:sonnet | 2a41056b9 → 8b26de211 | evidence `Re-review:` line | 0 | PASS |
| accept fe-2, merge | T16 | claude:opus | 8b26de211 → this merge | test names read; rerun `test:ui` record-payment-dialog; `git merge --no-ff --no-edit feature/po-payment-term-fe` | 0 | 49 pass; worker released; no conflict |
| build T9 F1 | T9 | claude:sonnet | f4c07ccf9 → adc26af2c | record test RED 3 fail; scoped API tests; typecheck; gate; `check:parity` | 0 | api.md row 10 with the shared constant; 260 pass, 529 pass. The F1 commit was staged apart from F2 and not tested alone; Verification ran on the final tree (no lesson: history only) |
| build T9 F2 | T9 | claude:sonnet | adc26af2c → bb8d3af11 | record test RED; scoped API tests; typecheck; gate | 0 | flow.md audit keys; `parseHistoryChanges` returns [] for both payment kinds, so no reader changes |
| self-review BE | T10 | claude:sonnet | bb8d3af11 → 751f4aeb7 | evidence update; `bun run check:security -- --base d284b821c --head HEAD` | 0 | Status PASS (54 files, 2 scopes) |
| accept be-2, merge | T11 | claude:opus | 751f4aeb7 → 5ba779af1 | diff read (constant, `ValidationError` on `remainder_choice`, audit keys); rerun the record test; `git merge --no-ff --no-edit feature/po-payment-term-be` | 0 | 26 pass; worker released; no conflict |
| build T17 | T17 | claude:opus | 5ba779af1 → this commit | status edits (module docs `implemented`, PRD `qa` with `Next: QA`); termin-tracking BR6 and BR7 notes; module index link; Postman `Record PO Payment` body and description (text edit, existing variable `purchase_payment_term_slug`); `bun run --cwd apps/api postman:validate` | 0 | JSON valid |
| frontend baseline | O7 | claude:opus | fb8637d25 | `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`; `bun run --cwd apps/web test:ui`; `verify-greps --include-ui` | 0 | WEB_GATE_EXIT=0 (logic 8323 pass, 6 skipped), WEB_UI_EXIT=0 (8136 pass), GREPS_EXIT=0 (`/tmp/po-payment-term/o7/frontend.log`) |
| review CODE r1 | O7 | codex:gpt-6-luna high, 3 slices | fb8637d25 | whole branch d284b821c..HEAD; A backend code, B backend tests, C web and docs | 0 | A APPROVED. B REVISE F1 medium: AC14 names a migration test, and none exists. Accepted: dispatch be-3 (migration test with stored payments). C REVISE F1 medium: `docs/modules/README.md` lists the module twice (implemented and planned). Accepted: duplicate removed (this commit; no lesson, T17 missed the old link). Records `docs/reviews/2027-01-02-po-payment-term-code-r1-{A,B,C}.md`. The backend baseline waits for be-3, so the full suite runs once |
| fix CODE r1 B F1 | T8 | claude:sonnet | 0e74f56b6 → aec3e864c | new migration test RED on 3 mutated SQL copies, GREEN 5 pass; `test:migration` 1758 pass; payment tests 168 pass; typecheck; gate; `check:security` | 0 | AC14, BR10 proven on the real SQL with old rows (an open partly paid term, closed terms, a cancelled and a legacy payment) and with the service reallocation on the replay database; replay databases dropped |
| accept be-3, merge | T8 | claude:opus | aec3e864c → this merge | test content read (real SQL, `reallocatePurchaseOrderTerms` on the replay database, CHECK refusal); rerun `test:migration src/test/migration/po-payment-term.migration.test.ts` exit 0; `git merge --no-ff --no-edit feature/po-payment-term-be` | 0 | accepted; worker released |
| review CODE r2 | O7 | codex:gpt-6-luna high | 035d9f532 | delta fb8637d25..035d9f532 | 0 | APPROVED, 0 findings: B F1 and C F1 fixed. Record `docs/reviews/2027-01-02-po-payment-term-code-r2-A.md` |
| merge PR base | O7 | claude:opus | 035d9f532 → ca099e63f | `git merge --no-ff --no-edit origin/staging` (b2dd99a6a, #1254: web and docs only) | 0 | auto-merged; only the PRD changed on both sides; no new migration on staging |
| backend baseline | O7 | claude:opus | ca099e63f (in `-be`) | `check:bun`; `prisma migrate status`; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`; `bun run --cwd packages/shared gate`; `bun run --cwd apps/api test`; `test:migration` | 1 | bun 0, migrate status 0, gate 0, shared 3662 pass, `test:migration` 1758 pass. API suite 15559 pass, 1 fail: `tracking.shipment-packing-list.test.ts` AC14/AB5 fails from 2027-01-01 (fixed ship date before the PO date, BR39); not code of this branch. Fixed by the cherry-pick row below (`/tmp/po-payment-term/o7/backend.log`) |
| live QA | T19 | claude:opus + claude:haiku (browser) | a0557a584 servers | clone `flamboyan_ppt_qa`, API :3281, web :3282; PO A and PO B seeded with `seedPaymentPo` (real createDraft, submit, approve path) | 1 | run 1 BLOCKED: the clone holds only legacy ORDERED POs, which the detail hides by design (`ITEM_PO_ONLY_WHERE`). Run 2 C1–C11 PASS. Q1 low: a created term shows `Rencana Rp0`; ui.md:17 extended (a0557a584). No lesson: QA data setup |
| fix QA Q1 | T14 | claude:sonnet | a0557a584 → 8ff92e665, 1ca42ecef | card test RED 1 fail → GREEN; `test:ui src/test/purchase/po` 1641 pass; web gate 0; `check:security` 0; FE security note N1 corrected | 0 | accepted: diff read (the created term is never `adjusted`); rerun `po-payment-terms-card.test.tsx` 15 pass; merged b3b7837bc; workers released |
| frontend baseline | O7 | claude:opus | 8ff92e665 (in `-fe`; the feature tree at b3b7837bc is the same) | `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`; `bun run --cwd apps/web test:ui` | 0 | gate 0 (logic 8323 pass, 6 skipped); UI 8138 pass (`/tmp/po-payment-term/o7/frontend2.log`) |
| cherry-pick test date | O7 | claude:opus | b3b7837bc → 9f50cf8d8 | `git cherry-pick -x a6e687b6b` (reviewed on feature/po-date-created-day; the same patch is e30de62cf on feature/po-eta-lead-time) | 0 | `tracking.shipment-packing-list.test.ts` 17 pass, 0 fail; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` 0. No lesson: a staging date bomb, same fix as the sibling branches |
| review CODE r3 | O7 | codex:gpt-6-luna high | 9f50cf8d8 | delta ca099e63f..9f50cf8d8 | 0 | APPROVED, 0 findings. Record `docs/reviews/2027-01-02-po-payment-term-code-r3-A.md` |
| QA report | T19, T20 | claude:opus (QA) | this commit | `docs/qa/2027-01-02-po-payment-term.md` (25 BB, 14 WB) | 0 | Result PASS; Q1 fixed in 8ff92e665; every quoted test title checked against the test files |
| review QA final r1 | T21 | codex:gpt-6-luna high | 25d9915a8 | QA final review (`.agents/prompt-review.md` → Team mode), commit list `/tmp/po-payment-term/review/commits.txt` | 0 | APPROVED, 0 findings. Record `docs/reviews/2027-01-02-po-payment-term-qa-final-r1.md` |
| self-review QA | T21 | claude:opus (QA) | 25d9915a8 | QA checklist (`docs/qa/README.md`) | 0 | AC1–AC15 each have a BB case; BR1–BR10 each have a WB row; Q1 fixed in 8ff92e665; evidence under `.design-board/qa/po-payment-term/`; codes only, no password or token; QA final review APPROVED r1. Result PASS, sign-off in the report |
| branch-finish checks | branch-finish §1–§3 | claude:opus | 34783befc, then this commit | check-protected-branch, `check:positions`, `check-commit-msg`, `check:plan-gate`, `check:golden`, `check-parity --strict`, `check:bun`, `check:security`, `lessons.ts check`, `postman:validate` | 0 | all exit 0 (`/tmp/po-payment-term/o7/finish.log`); the migration `20270102120000` still sorts after the newest staging migration (L138). QA servers stopped. Merge order: #1255 and #1256 also change `docs/modules/README.md` and `docs/prd/README.md`; the second and third merge resolve those two docs by hand (N7) |
| trial merge PR base | branch-finish §1 | claude:opus | 1464104d6 → 4f24b130d (trial branch, deleted) | `git merge 659d4d4a3` (the #1255 head = staging de2e516d9 with #1256 + #1255) | 1 → 0 | conflicts in `docs/modules/README.md` (purchase row) and `docs/prd/README.md` (new rows); all three features kept once. Auto-merged: Postman, purchase-order mapper and shared, amend.service, po.service, po.routes test, termin-tracking README, po.schema. No lesson (expected docs index conflict of parallel branches) |
| affected checks, trial (L151) | branch-finish §2 | claude:opus | 4f24b130d | api typecheck; shared gate; web gate; `test:ui src/test/purchase/po`; `bun test src/test/purchase/po/ src/test/purchase/tracking/ src/test/purchase/payment/`; `postman:validate` | 0 | all exit 0: shared 3663 pass; web gate 8339 pass, 6 skipped; test:ui 1655 pass; API 3193 pass, 0 fail (`/tmp/po-payment-term/o7/post-merge-trial.log`) |
| review merge r1 | branch-finish §3 | codex:gpt-6-luna high | 4f24b130d | trial merge delta | 0 | REVISE, F1 medium G09: boolean `withArrivalSegments` on `resolveDetail` (code of #1255). Accepted; fixed on #1255 (99f1e9d89, CODE r5 APPROVED there), which merged as 8b90fca9e. No lesson (rule G09 exists; earlier #1255 rounds missed it). Record `docs/reviews/2027-01-02-po-payment-term-merge-r1.md` |
| merge PR base | branch-finish §1 | claude:opus | 1464104d6 → 052c79ba4 | `git merge origin/staging` (8b90fca9e) | 1 → 0 | same two docs conflicts; resolution taken from the trial (staging has the same two files as 659d4d4a3). Tree differs from the trial only by the G09 fix and the #1255 records |
| review merge r2 | branch-finish §3 | codex:gpt-6-luna high | 052c79ba4 | real merge against the trial | 0 | APPROVED, 0 findings: F1 fixed, payment-term callers keep the default `"omit"`. Record `docs/reviews/2027-01-02-po-payment-term-merge-r2.md` |
| affected checks, real (L151) | branch-finish §2 | claude:opus | 052c79ba4 | api typecheck; web typecheck; `bun test src/test/purchase/po/ src/test/purchase/payment/` | 0 | all exit 0; API 2584 pass, 0 fail (`/tmp/po-payment-term/o7/post-merge-real.log`) |

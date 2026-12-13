# Plan: termin-tracking S1 — payment by amount

Date: 2026-12-11 · Branch: `feature/purchase-termin-tracking` (flow §2.0) · Tier: Full
Modules: [purchase/termin-tracking](../modules/purchase/termin-tracking/README.md)

## Change brief

Purchasing records each supplier payment as an amount. ERP allocates it over the payment terms in
order: overpayment pays the next terms, underpayment closes the term and moves the remainder to the
next term, and the last term can stay partly paid (README BR1–BR13). A payment is append-only; a
mistake is cancelled with a note and every term is recomputed. The PO payment status follows amounts.
Old `PAID` terms become pinned `LEGACY` payments; no stored amount or status changes
([data.md → Migration](../modules/purchase/termin-tracking/data.md)). The `pay` and `unpay` routes and
schemas are removed in this slice ([api.md](../modules/purchase/termin-tracking/api.md)). The PO detail
card `Termin Pembayaran` gets one `Catat Pembayaran` action, an allocation preview, and the payment
history ([ui.md](../modules/purchase/termin-tracking/ui.md)).

Non-goals (this slice): S2 production start and open PO estimate, S3 PO Tracking and PO Delivery
split, S4 notification bell. Their requirements are Ready in the README; each gets its own design and
plan.

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA (`docs/team.md` → Hand-offs).

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael | T1–T3 | Ready stop passed (`c8c162df0`); `ui.md` requirements written; SA self-review copied to the ledger | ARC (Mikael) |
| ARC | Mikael | T4–T6, T18–T20 | Start bundle approved, `self-review ARC` row, contract SHA with `packages/shared gate` green. After both tracks: old schemas removed (T18), records (T19) | BE (Mikael), FE (Mikael); after T20: QA (Mikael) |
| BE | Mikael | T7–T12 | `be` tasks in the ledger, affected tests and API type check green, security evidence, CODE track review `APPROVED`, merged into the branch | ARC (Mikael) |
| FE | Mikael | T13–T17 | `fe` tasks in the ledger, affected tests and web type check green, security evidence, CODE track review `APPROVED`, merged into the branch | ARC (Mikael) |
| QA | Mikael | T21–T24 | CODE branch review `APPROVED`, QA report PASS, no open high or medium finding, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in `branch-finish`
§2, in the QA holder's session. It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/purchase/termin-tracking/README.md`, `docs/modules/purchase/termin-tracking/ui.md` | `feature-discovery`, `module-documentation` | – | Ready stop recorded (`c8c162df0`); `ui.md` Screen flow, Elements, Permission matrix (`270e80046`) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`: every BR1–BR13 has an AC, every rejecting rule has a negative AC (AC5, AC6, AC9–AC12, AC15), every `ui.md` element names its source | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off note in README `## Ready`, commit `dcc2a6649`, next ARC (Mikael). SA stops | T2 |
| T4 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<ts>_po_payment_ledger/migration.sql`, `apps/api/src/test/migration/po-payment-ledger.migration.test.ts`, `apps/api/src/test/migration/purchase-database-contract.test.ts`, `apps/api/src/test/migration/purchase-index-plans.test.ts` (only if a term fixture breaks), `packages/shared/src/purchase/po/po.schema.ts`, `packages/shared/src/purchase/po/po.schema.test.ts`, `packages/shared/src/purchase/po/payment/payment-allocation.ts`, `packages/shared/src/purchase/po/payment/payment-allocation.test.ts`, `packages/shared/src/enums.ts` | `backend-database`, `backend-endpoint`, `backend-testing` | D01, D07, D11, D13, H06, H07, S10, S13, R013 | One contract-lock commit (L111). Two phases (`orchestrator` O4): schema edit → `migrate dev --create-only` (or `migrate diff`) by the main session → SQL reviewed (no unintended `DROP`; backfill steps 1–6 of data.md; enum values added). From `apps/api`: `env DATABASE_URL=<contract dev db> bunx prisma migrate deploy`; same with `migrate status`; `bunx prisma generate`; `env DATABASE_URL=<contract test db> bunx prisma migrate deploy`; `bun run test:migration` (AC13 as its own case: a PO with term 1 `PAID` 1.000 and term 2 `UNPAID` 1.000 keeps `PARTIALLY_PAID`, one LEGACY payment of 1.000 pinned to term 1 with the old `paid_at` and `paid_by`; an out-of-order case: term 1 `UNPAID`, term 2 `PAID` keeps term 2 paid and pinned; plus: one LEGACY payment per PAID term, term amounts and `payment_status` unchanged, status recomputed by amount = 0 differences, new CHECK accepts and refuses). Then `cd packages/shared && bun test src/purchase/po` (allocation cases AC1–AC4, AC7, AC8, AC14 fail first); `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` with errors only in the callers of N4 (flow §6.2 step 4, L247) | T5 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist, every endpoint has a consumer, plan checks of `references/plan-checks.md` run | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Hand-off message: contract SHA, the N4 caller list with its type errors, next BE (Mikael) and FE (Mikael). ARC stops until T12 and T17 | T4, T5 |
| T7 | be | BE | service | `apps/api/src/modules/application/purchase/internal/purchase-order.shared.ts`, `apps/api/src/modules/application/purchase/internal/purchase-order.mapper.shared.ts`, `apps/api/src/modules/application/purchase/po/amend/amend.service.ts`, `apps/api/src/test/purchase/po/payment/payment.fixture.ts`, the test files of N5 | `backend-database`, `backend-testing` | D13, A04 | First `be` task (N4): API type check green. Term writers set `planned_amount` (data.md → Other writers). Every N5 fixture passes the new CHECK. `bun run --cwd apps/api test src/test/purchase/po/` green; `bun run --cwd apps/api typecheck` | T6 |
| T8 | be | BE | service | `apps/api/src/modules/application/purchase/po/payment-term/payment-term.service.ts`, `apps/api/src/modules/application/purchase/internal/purchase-order.shared.ts` (status by amount), `apps/api/src/modules/application/purchase/po/amend/amend.service.ts`, `apps/api/src/modules/application/purchase/po/amend/amend.utils.ts`, `apps/api/src/test/purchase/po/payment/payment.service.test.ts`, `apps/api/src/test/purchase/po/payment/payment.race.test.ts`, `apps/api/src/test/purchase/po/amend/amend.terms.test.ts` | `backend-database`, `backend-testing` | D03, D07, D12, D13, D14, S10, S11, S13, S17, T07, T08, R013 | `bun run --cwd apps/api test src/test/purchase/po/payment/ src/test/purchase/po/amend/` (fails first): AC1–AC4, AC7, AC8, AC11, AC14, AC15, AB2 (replay and parallel same key), AB3 (held-lock race, two payments of 2.000 on 3.000), AB5 (cancel against new payment), legacy pin (PAID term after an UNPAID term stays paid after a new payment), amend re-base then cancel. `bun run --cwd apps/api typecheck` | T7 |
| T9 | be | BE | service | `apps/api/src/modules/application/purchase/internal/purchase-order.mapper.shared.ts`, `apps/api/src/modules/application/purchase/po/po.service.ts` (detail read), `apps/api/src/test/purchase/po/payment/payment.detail.test.ts` | `backend-endpoint`, `backend-testing` | H06, D09 | `bun run --cwd apps/api test src/test/purchase/po/payment/payment.detail.test.ts` (fails first): the detail fills `payments` (order N3), `payment_summary`, the four term fields; `term_index` for LEGACY rows only; the list response has none of them; no query per payment (D09); response parses with the `@erp/shared` detail schema. `bun run --cwd apps/api typecheck` | T8 |
| T10 | be | BE | endpoint | `apps/api/src/modules/application/purchase/po/payment-term/payment-term.{route,controller}.ts`, `apps/api/src/modules/application/purchase/po/payment-term/payment-term.service.ts` (remove pay and unpay), `apps/api/src/test/purchase/po/payment/payment.routes.test.ts`, `apps/api/src/test/purchase/po/po.routes.test.ts`, `apps/api/src/test/purchase/po/term-document/term-document.routes.test.ts`, `apps/api/src/test/purchase/po/po.service.test.ts` | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, A04, S01, S02, S05, S10, S11, H06 | `bun run --cwd apps/api test src/test/purchase/po/payment/ src/test/purchase/po/po.routes.test.ts src/test/purchase/po/term-document/` (401, 403 fail first): 401 and 403 per route, AC5, AC6, AC9, AC10 (old paths 404), AC11, AC12, AB1 (strict body: client term amounts refused 422), AB4 (other category 403), 409 stale version, 409 key with another payload, 409 `PAYMENT_ALREADY_CANCELLED`, 404 payment of another PO; activity log row per write. `bun run --cwd apps/api typecheck`; `bun run --cwd apps/web typecheck` | T9 |
| T11 | be | BE | self-review | – | `backend-security-review` | – | Affected tests and `bun run --cwd apps/api typecheck` green; security evidence file `docs/reviews/2026-12-11-termin-tracking-s1-be-security.md`; ledger row `self-review BE` | T10 |
| T12 | be | BE | hand-off | – | none (hand-off) | – | CODE track review `APPROVED`; track branch merged into the branch; next ARC (Mikael). BE stops | T11 |
| T13 | fe | FE | api-client | `apps/web/src/features/purchase/po/po.service.ts`, `apps/web/src/features/purchase/po/use.po.ts`, `apps/web/src/features/purchase/po/components/po-timeline.tsx`, `apps/web/src/test/purchase/po/po.service.test.ts`, `apps/web/src/test/purchase/po/use.po.test.tsx` | `frontend-api-client`, `frontend-testing` | FA02, FQ01, FS10, FT02 | First `fe` task (N4): web type check green with the new change types labelled ("Pembayaran Dicatat", "Pembayaran Dibatalkan"). `bun run --cwd apps/web test:logic src/test/purchase/po` (fails first): exact call list of the two new services; `useFormPurchaseOrderPayment` and `useActionPurchaseOrderPaymentCancel` refresh the detail on success and on 409; pay and unpay hooks and services removed. `bun run --cwd apps/web typecheck` | T6 |
| T14 | fe | FE | form | `apps/web/src/features/purchase/po/components/payment/record-payment-dialog.tsx`, `apps/web/src/features/purchase/po/components/payment/cancel-payment-dialog.tsx`, `apps/web/src/features/purchase/po/payment-form.schema.ts`, `apps/web/src/test/purchase/po/components/record-payment-dialog.test.tsx`, `apps/web/src/test/purchase/po/components/cancel-payment-dialog.test.tsx` | `frontend-forms`, `frontend-design`, `frontend-ui`, `frontend-testing`, `file-upload` | FA01, FS10, DS-F04, DS-B01, DS-M07, DS-O01, DS-W01 | `bun run --cwd apps/web test:ui src/test/purchase/po/components` (fails first): AC5 field error at `Nominal`; AC7 `Bayar Lunas` fills 2.400; `Tanggal Bayar` default today and editable; preview rows of AC1–AC4 from the shared allocation; one key per dialog open, `Kirim Ulang` keeps it (AB2); DS-M07 text and close question; AC9 note required; upload failure after save keeps the saved state; the document section shows only with the category `document` key and is hidden for a payer without it (replaces `pay-term-dialog.test.tsx`, N7). `bun run --cwd apps/web typecheck` | T13 |
| T15 | fe | FE | ui | `apps/web/src/features/purchase/po/components/po-payment-terms-card.tsx`, `apps/web/src/features/purchase/po/components/term-documents/po-payment-term-row.tsx`, `apps/web/src/features/purchase/po/components/payment/payment-history.tsx`, `apps/web/src/features/purchase/po/components/po-detail.tsx`, `apps/web/src/features/purchase/po/components/po-term-dialogs.tsx` (removed), `apps/web/src/features/purchase/po/components/term-documents/pay-term-dialog.tsx` (removed), `apps/web/src/features/purchase/po/components/actions/unpay-term-dialog.tsx` (removed), `apps/web/src/features/purchase/po/components/actions/amend-payment-terms.tsx`, `apps/web/src/test/purchase/po/components/po-payment-terms-card.test.tsx`, `apps/web/src/test/purchase/po/components/po-payment-terms.test.tsx`, `apps/web/src/test/purchase/po/components/pay-term-dialog.test.tsx` (removed), `apps/web/src/test/purchase/po/components/payment-history.test.tsx` | `frontend-ui`, `frontend-design`, `frontend-auth`, `frontend-testing` | FA01, FU04, DS-B01, DS-B02, DS-G06, DS-W01 | `bun run --cwd apps/web test:ui src/test/purchase/po/components` (fails first): term labels `Lunas`, `Dibayar Sebagian`, `Belum Dibayar`, chip `Disesuaikan` and `Rencana` text (AC2, AC3); summary line (AC1, AC7); history rows with `Dibatalkan` and the note (AC8); legacy rows show `Termin n` (AC13); every history field renders: `paid_on`, `amount`, `amount_idr` only on a non-IDR PO (hidden on an IDR PO), `note`, `created_by`, `cancel_note`, `cancelled_by`, `cancelled_at`; the empty history text; `Catat Pembayaran` and `Batalkan Pembayaran` hidden without the category pay key and on a non-payable PO (AC11, AC12); amend locks a term with `paid_amount` > 0 (AC15). Each `ui.md` Elements row and permission matrix line checked against the component (L230). `bun run check:parity` (warnings only in the fe worktree); `bun run --cwd apps/web typecheck` | T14 |
| T16 | fe | FE | self-review | – | `frontend-security-review` | – | Affected tests and `bun run --cwd apps/web typecheck` green; security evidence file `docs/reviews/2026-12-11-termin-tracking-s1-fe-security.md`; ledger row `self-review FE` | T15 |
| T17 | fe | FE | hand-off | – | none (hand-off) | – | CODE track review `APPROVED`; track branch merged into the branch; next ARC (Mikael). FE stops | T16 |
| T18 | contract | ARC | shared contract | `packages/shared/src/purchase/po/po.schema.ts`, `packages/shared/src/purchase/po/po.schema.test.ts` | `backend-endpoint` | H06 | Removes `RequestPurchaseOrderPaymentTermPaySchema`, `RequestPurchaseOrderPaymentTermUnpaySchema`, and their param schema if unused, after T12 and T17 merged (L246). Compat frozen schemas unchanged. `bun run --cwd packages/shared gate`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` green | T12, T17 |
| T19 | docs | ARC | docs | `docs/modules/purchase/termin-tracking/`, `docs/modules/README.md`, `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | – | S1 rows and files `implemented`; PRD row `qa` with `Next: QA`; Postman: two payment items added, pay and unpay removed; `bun run --cwd apps/api postman:validate`; committed before the CODE branch review | T18 |
| T20 | docs | ARC | hand-off | – | none (hand-off) | – | Hand-off message: records commit, next QA (Mikael). ARC stops | T19 |
| T21 | qa | QA | black box | `docs/qa/2026-12-11-termin-tracking-s1.md` → Black box | `frontend-testing`, `backend-testing` | – | One BB case per clause of each AC1–AC15 (L268), for example AC1: allocation result, `PARTIALLY_PAID`, `Tanggal Bayar` default today, edited date saved, future date refused; AC7: `Bayar Lunas` fills 2.400, save closes every term, status `PAID`. Negative, boundary, and permission cases on the live app (browser QA after the user says yes); every row PASS | T20 |
| T22 | qa | QA | white box | `docs/qa/2026-12-11-termin-tracking-s1.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR1–BR13 and AB1–AB3, AB5 with `path:line` and its test; security evidence files PASS; CODE branch review `APPROVED` | T20 |
| T23 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`; QA final review round `APPROVED` (`.agents/prompt-review.md` → Team mode) | T21, T22 |
| T24 | qa | QA | hand-off | `docs/qa/2026-12-11-termin-tracking-s1.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish`, end stop to the user. QA stops | T23 |

Notes (only decisions a skill template cannot show):

- N1 Lock order: payment create and cancel take the PO row lock first (`lockPurchaseOrder`), then
  read payments and terms of that PO. No other lock. The amend keeps its existing order.
- N2 The allocation lives once in `packages/shared/src/purchase/po/payment/payment-allocation.ts`
  (T4), on decimal strings with the shared decimal primitives. The service (T8) writes its result;
  the dialog (T14) shows it as a preview only (FA01).
- N3 `payments` order: `paid_on` DESC, `created_at` DESC. Allocation order: `created_at`, `id` ascending
  (`flow.md#allocation`; changed from `paid_on` first by the user on 2026-12-11, live QA P4).
- N4 Callers that the lock breaks (L115): the new `PurchaseOrderChangeType` values reach the label map
  in `apps/web/src/features/purchase/po/components/po-timeline.tsx:15` (T13) and the change mapping
  in `apps/api/src/modules/application/purchase/internal/purchase-order.mapper.shared.ts` (T7). The
  new response fields are optional in the lock (L212); T9 fills them.
- N5 Fixtures that write term rows with `status: "PAID"` must also set `paid_amount` (new CHECK,
  L137): `apps/api/src/test/purchase/po/po.service.test.ts:2303`, `:2929`,
  `apps/api/src/test/purchase/po/amend/amend.discount.test.ts:75`,
  `apps/api/src/test/purchase/po/candidates/buckets.routes.test.ts:361`, and every other file under
  `apps/api/src/test/purchase/` that `rg -l -e 'status: "PAID"' -e "status: 'PAID'"` lists at T7
  (10 hits under `apps/api/src/test/purchase/` at `dcc2a6649`; some set only the PO `payment_status`
  and need no change). The two hits under `apps/api/src/test/migration/` belong to T4. T7 adds one
  fixture helper that records a payment through the service path.
- N7 Removed tests and their rules (L234): `apps/web/src/test/purchase/po/components/pay-term-dialog.test.tsx` proves
  that the optional document step shows only with the category `document` key (its two cases at
  lines 24 and 33). T14 moves both cases to `record-payment-dialog.test.tsx`. The old API pay and unpay
  route cases in `po.routes.test.ts` prove 401, 403, the payable status, and the stale version; T10
  proves the same on the new routes.
- N6 Old routes: T10 removes the `pay` and `unpay` routes and service functions in the same release
  as the ledger. T18 removes their shared schemas after both tracks merge (L246).

## Amendment 1 (2026-12-11, user: "P1 sekalian fix di branch ini", "fix semua meskipun itu low")

Fixes every open low finding and QA P1 on this branch. Module docs: README A12, A13, AC1b, AC3b, AC8b, AC15b, SOP D13 and S11;
api.md (cancel key, `recorded_payment`); data.md (cancel key columns, payment total guard); ui.md. Same roster and positions.
The CODE review runs on the delta of these tasks; QA reruns the affected cases with the Haiku live runner.

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T25 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<ts>_po_payment_guard/migration.sql`, `apps/api/src/test/migration/po-payment-guard.migration.test.ts`, `packages/shared/src/purchase/po/po.schema.ts`, `po.schema.test.ts`, `packages/shared/src/purchase/po/payment/payment-allocation.ts`, `payment-allocation.test.ts` | `backend-database`, `backend-endpoint`, `backend-testing` | D13, S11, H06, L321, L548 | Two phases (O4). Migration: `cancel_idempotency_key`, `cancel_request_hash` with a pair CHECK (null on old rows); deferred constraint trigger with the PO row lock (AC3b). Shared: cancel body `idempotency_key` (required uuid); optional `recorded_payment` on the detail response; allocation orders a payment without `created_at` after every stored payment of the same `paid_on` (w4 F2). `bun run test:migration`; `cd packages/shared && bun test src/purchase/po`; shared gate; turbo typecheck api+web with errors only in the callers the hand-off lists | T24 |
| T26 | be | BE | service, endpoint | `apps/api/src/modules/application/purchase/po/payment-term/`, `apps/api/src/test/purchase/po/payment/` | `backend-endpoint`, `backend-database`, `backend-testing` | S11, D12, D13, S10 | `bun run --cwd apps/api test src/test/purchase/po/payment/` (fails first): AC1b, AC8b (replay 200, other note 409, parallel same key one cancel), `recorded_payment.first_term_slug` on AC1 and AC3; api typecheck | T25 |
| T27 | fe | FE | form, ui | `apps/web/src/features/purchase/po/`, `apps/web/src/test/purchase/po/` | `frontend-forms`, `frontend-ui`, `frontend-testing`, `file-upload` | FS10, FS12, FA01, DS-M07 | `bun run --cwd apps/web test:logic src/test/purchase/po`; `bun run --cwd apps/web test:ui src/test/purchase/po` (fail first): AC15b (both messages, no request), AC1b (date picker min and the 422 mapping), AC8b (one cancel key per open, `Kirim Ulang` keeps it), F3 (upload to `recorded_payment.first_term_slug`), w4 F2 preview order; web gate; verify-greps | T25 |
| T28 | docs | ARC | docs | `docs/modules/purchase/termin-tracking/`, Postman collection | `module-documentation` | – | api.md and Postman cancel body with `idempotency_key`; `postman:validate` | T26, T27 |
| T29 | qa | QA | black box, white box | `docs/qa/2026-12-11-termin-tracking-s1.md` | `frontend-testing`, `backend-testing` | – | BB rows for AC1b, AC3b, AC8b, AC15b; live Haiku rerun of P1 (amend drawer) and a cancel; QA final review round on the report | T28 |

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | ARC — Mikael (claude:sonnet) | `feature/purchase-termin-tracking` | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `apps/api/src/test/migration/po-payment-ledger.migration.test.ts`, `apps/api/src/test/migration/purchase-database-contract.test.ts`, `apps/api/src/test/migration/purchase-index-plans.test.ts`, `packages/shared/src/purchase/po/`, `packages/shared/src/enums.ts`. Team mode: ARC keeps these after the lock | `apps/web/`, `apps/api/src/modules/`, other `apps/api/src/test/` paths |
| be | BE — Mikael (claude:sonnet) | `feature/purchase-termin-tracking-be` | `apps/api/src/modules/application/purchase/`, `apps/api/src/test/purchase/` | `apps/web/`, `packages/`, `apps/api/prisma/`, `apps/api/src/test/migration/` |
| fe | FE — Mikael (claude:sonnet) | `feature/purchase-termin-tracking-fe` | `apps/web/src/features/purchase/po/`, `apps/web/src/test/purchase/po/` | `apps/api/`, `packages/` |
| docs | ARC — Mikael (orchestrator session) | `feature/purchase-termin-tracking`, after the tracks merge | `docs/modules/purchase/termin-tracking/`, `docs/modules/README.md`, `docs/prd/README.md`, Postman collection, the plan's ledger | `apps/*/src/`, `packages/` |
| qa | QA — Mikael | `feature/purchase-termin-tracking`, after the records commit | `docs/qa/2026-12-11-termin-tracking-s1.md`, its review records in `docs/reviews/`, the plan's ledger | `apps/`, `packages/`, `docs/modules/` |

No permission key is added, so `permission-scopes.ts` stays unchanged. No §6.3 wiring file changes:
the routes mount under the existing `po.route.ts` → `payment-term.route.ts`.

## Execution Context

- Execution mode: `1` (Full execution; user, start bundle 2026-12-11)
- Transport: `orca`
- Orchestrator: this session (claude:opus-5-5)
- Doc author: claude:opus-5-5 (this session; SA and ARC = Mikael)
- Doc reviewer: codex:gpt-6-luna, effort high
- Main executor (contract): ARC = Mikael (claude:sonnet)
- Parallel executors: be = BE Mikael (claude:sonnet); fe = FE Mikael (claude:sonnet)
- Code reviewer: codex:gpt-6-luna, effort medium; parallel slices of at most 5 related files. Fallback: agy:gemini-4-neon-high
- Review cap: 5 per stage
- Finish: push + draft PR + CI check
- GitHub tracking: yes
- Team mode: team (`docs/team.md` at `origin/main`)
- Positions: SA=Mikael; ARC=Mikael; BE=Mikael; FE=Mikael; QA=Mikael
- QA report: `docs/qa/2026-12-11-termin-tracking-s1.md` (black box AC1–AC15, white box BR1–BR13, AB1–AB3, AB5)
- Contract SHA: `250939525`
- Fork SHA (track worktrees start here): `5ea4a77aa`
- Base commit: `bdd3650b8`
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): feature Redis `redis-server --port 6383` (6379 has no free index; other worktrees use 6381, 6382). contract (feature worktree `/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/Purchase-Flow`): dev `flamboyan_ptt_contract` (clone of the dev database, 103 `PAID` terms), test `flamboyan_ptt_contract_test`, Redis 6383 index 0 dev / 1 test, API 3110. be (`/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/Purchase-Flow-be`): dev `flamboyan_ptt_be` (clone), test `flamboyan_ptt_be_test`, Redis 6383 index 2 dev / 3 test, API 3111. fe (`/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/Purchase-Flow-fe`): no database (Vitest only), Vite 3112. Parallel suite (`bun run --cwd apps/api test`): test Redis 6380 with its run lock, one runner at a time; owner order be, then the orchestrator in O7

## GitHub

Filled by `github-tracking` after the approval.

- Milestone: #78
- Issues: contract #900, be #901, fe #902, docs #903, qa #904
- Branch cleanup: ask after merge (repo setting off, `POLICY.md`); a `keep` choice is a ledger `cleanup` row

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:opus-5-5 (SA Mikael) | `c8c162df0` → `270e80046` | `feature-discovery` checklist, `feature-design` step 6 part A | pass | Every BR1–BR13 has an AC; negative ACs AC5, AC6, AC9–AC12, AC15; every `ui.md` element names its source in `api.md` (fixed in DESIGN r1 B-F2) |
| review-DESIGN | r1 A | codex:gpt-6-luna high | `270e80046` | Orca worker, spec `/tmp/purchase-termin-tracking/spec-design-A-r1.txt` | REVISE (1 high, 3 medium) | `docs/reviews/2026-12-11-termin-tracking-design-r1-A.md` |
| review-DESIGN | r1 B | codex:gpt-6-luna high | `270e80046` | Orca worker, spec `/tmp/purchase-termin-tracking/spec-design-B-r1.txt` | REVISE (2 high, 2 medium, 1 low) | `docs/reviews/2026-12-11-termin-tracking-design-r1-B.md` |
| review-DESIGN | r2 A | codex:gpt-6-luna high | `ba4dc8206` | delta `270e80046..ba4dc8206` | APPROVED (0 open) | `docs/reviews/2026-12-11-termin-tracking-design-r2-A.md` |
| review-DESIGN | r2 B | codex:gpt-6-luna high | `ba4dc8206` | delta `270e80046..ba4dc8206` | APPROVED (0 open) | `docs/reviews/2026-12-11-termin-tracking-design-r2-B.md` |
| self-review ARC | – | claude:opus-5-5 (ARC Mikael) | `dcc2a6649` → plan commit | `feature-plan` checklist, `references/plan-checks.md` greps (L115 enum narrowings, L137/L121 fixtures, L246 schema removal task, L228 ownership) | pass | N4, N5, N6; T18 is the removal task; no path in two ownership rows |
| review-PLAN | r1 A | codex:gpt-6-luna high | `62d774e58` | Orca worker, spec `/tmp/purchase-termin-tracking/spec-plan-A-r1.txt` | REVISE (1 medium) | `docs/reviews/2026-12-11-termin-tracking-plan-r1-A.md` |
| review-PLAN | r1 B | codex:gpt-6-luna high | `62d774e58` | Orca worker, spec `/tmp/purchase-termin-tracking/spec-plan-B-r1.txt` | REVISE (3 medium) | `docs/reviews/2026-12-11-termin-tracking-plan-r1-B.md` |
| review-PLAN | r2 A | codex:gpt-6-luna high | `d19cfa922` | delta `62d774e58..d19cfa922` | APPROVED (0 open) | `docs/reviews/2026-12-11-termin-tracking-plan-r2-A.md` |
| review-PLAN | r2 B | codex:gpt-6-luna high | `d19cfa922` | delta `62d774e58..d19cfa922` | APPROVED (0 open) | `docs/reviews/2026-12-11-termin-tracking-plan-r2-B.md` |
| start-bundle | – | user (Mikael) | `6643d0007` | AskUserQuestion | approved, mode 1 | design `docs/modules/purchase/termin-tracking/` + this plan |
| execute | T4 phase A | claude:sonnet (ARC Mikael, Orca ctx_caf62584420a) | `ce908128a` → uncommitted schema | `bunx prisma validate` | checkpoint | `/tmp/purchase-termin-tracking/wait-t4a.json` |
| migrate-create | T4 | claude:opus-5-5 (orchestrator) | schema → `20261211120000_po_payment_ledger` | `prisma migrate diff --from-config-datasource` (non-interactive, L085) | 0 | diff held 4 unintended DROPs; worker removed them in phase B |
| execute | T4 phase B | claude:sonnet (ARC Mikael, Orca ctx_2f686b48fd49) | → `7e1326b65` | migrate deploy dev/test, `test:migration` 558 pass, shared gate 2409 pass, parity 0, tsc api only N4 | succeeded | `/tmp/purchase-termin-tracking/report-T4.txt` |
| fix | T4 fix 1 | claude:sonnet (ARC Mikael, Orca ctx_617bf9068c10) | `7e1326b65` → `250939525` (amend) | zero-amount term CHECK and LEGACY insert; `test:migration` 559 pass, shared gate 2410 pass, parity 0 | succeeded | orchestrator finding; lesson L548 |
| verify | T4 | claude:opus-5-5 (orchestrator) | `250939525` | `bun test src/purchase/po/payment` rerun; SQL read (no DROP) | 0 | 17 pass before the fix; SQL lines 89, 114 checked |
| hand-off | T6 | claude:opus-5-5 (ARC Mikael) | `250939525` | – | done | Contract SHA `250939525`; N4: `purchase-order.mapper.shared.ts:571` TS2322 (BE T7); `po-timeline.tsx:15` labels (FE T13, no type error: map not exhaustive) |
| execute | T13–T16 | claude:sonnet (FE Mikael, Orca ctx_652f7c84df75) | `5ea4a77aa` → `fa95cd6e1` | test:logic PO 760, test:ui PO 811, web check, parity, check:security PASS | checkpoint | `/tmp/purchase-termin-tracking/report-fe-1.txt`; security 3 low |
| continuation | fe security | claude:sonnet (FE Mikael, Orca ctx_452ee769be5b) | `fa95cd6e1` → `e468a8b5a` | F1, F2 fixed; F3 rejected (expected_version guard); web gate 4772, test:ui 813, greps 0, check:security PASS | succeeded | `docs/reviews/2026-12-11-termin-tracking-s1-fe-security.md` |
| review-CODE | fe r1 | codex:gpt-6-luna medium (cli, slices fe1–fe4, fe2 rerun as fe2a/fe2b) | `e468a8b5a` | `codex exec -s read-only` | REVISE (1 high, 5 medium, 1 low) | `docs/reviews/2026-12-11-termin-tracking-code-fe-r1.md` |
| fix | fe r1 | claude:sonnet (FE Mikael, Orca ctx_52e41f2b9ad2) | `e468a8b5a` → `ac07eae01` | web gate 4775, test:ui 821, greps 0, check:security PASS | succeeded | `/tmp/purchase-termin-tracking/report-fefix-3.txt` |
| review-CODE | fe r2 | codex:gpt-6-luna medium (cli, slices fe1, fe2) | `ac07eae01` | delta | REVISE (1 medium) | `docs/reviews/2026-12-11-termin-tracking-code-fe-r2.md` |
| fix | fe r2 | claude:sonnet (FE Mikael, Orca ctx_c2062e6568e0) | `ac07eae01` → `e0fb40797` | test:ui 822, web gate 4775, greps 0 | succeeded | `/tmp/purchase-termin-tracking/report-fefix2-4.txt` |
| review-CODE | fe r3 | codex:gpt-6-luna medium (cli, slice fe1) | `e0fb40797` | delta | APPROVED (0 open) | `docs/reviews/2026-12-11-termin-tracking-code-fe-r3.md` |
| self-review FE | T16 | claude:sonnet (FE Mikael) | `e0fb40797` | frontend-security-review | pass | security evidence Status PASS; CODE fe APPROVED |
| execute | T7–T11 | claude:sonnet (BE Mikael, Orca ctx_b358bbc99d56) | `5ea4a77aa` → `db488692e` | scoped purchase tests, full parallel suite 9968 pass, api gate | checkpoint | `/tmp/purchase-termin-tracking/report-be-5.txt`; security 4 low; `apps/api/src/test/setup.ts` outside ownership accepted (L144) |
| continuation | be security | claude:sonnet (BE Mikael, Orca ctx_76d59f6a08df) | `db488692e` → `851cca998` | BE-SEC-02 fixed; 01, 03, 04 risk accepted; api gate, purchase tests 1449, shared 2410, parity, check:security PASS | succeeded | `docs/reviews/2026-12-11-termin-tracking-s1-be-security.md` |
| verify | be | claude:opus-5-5 (orchestrator) | `851cca998` | `bun run --cwd apps/api test src/test/purchase/po/payment/` | 0 | 75 pass |
| review-CODE | be r1 | codex:gpt-6-luna medium (cli, slices be1–be5; be1 and be5 rerun) | `851cca998` | `codex exec -s read-only` | REVISE (1 medium, 3 low) | `docs/reviews/2026-12-11-termin-tracking-code-be-r1.md` |
| fix | be r1 | claude:sonnet (BE Mikael, Orca ctx_3c8c69f6ae1f) | `851cca998` → `78d5a06a2` | api gate, purchase tests 1455, check:security PASS | succeeded | `/tmp/purchase-termin-tracking/report-befix1.txt` |
| review-CODE | be r2 | codex:gpt-6-luna medium (cli) | `78d5a06a2` | delta | APPROVED (0 open) | `docs/reviews/2026-12-11-termin-tracking-code-be-r2.md` |
| self-review BE | T11 | claude:sonnet (BE Mikael) | `78d5a06a2` | backend-security-review | pass | security evidence Status PASS; CODE be APPROVED |
| execute | T18 | claude:sonnet (ARC Mikael, Orca ctx_6d82f44137b6) | `4b6e4548c` → `5762b5f19` | shared gate 2408, api build, turbo typecheck api+web, parity | succeeded | `/tmp/purchase-termin-tracking/report-t18.txt`; legacy docs under `apps/api/docs/application/purchase/po/` still name Unpay (history, not edited) |
| docs | T19 | claude:opus-5-5 (ARC Mikael, orchestrator) | `5762b5f19` → records commit | module docs S1 `implemented`, data.md zero-amount CHECK, PRD `qa` Next QA, Postman record and cancel items (unpay removed); `bun run --cwd apps/api postman:validate` | 0 | this commit |
| hand-off | T20 | claude:opus-5-5 (ARC Mikael) | records commit | – | done | next QA (Mikael) |
| verify | O7 baseline | claude:opus-5-5 (orchestrator) | `d4fe55b89` | check:bun; api gate; shared gate; api test (parallel); test:migration; check-parity --strict; web gate; web test:ui; web build; verify-greps --include-ui; check:security --base merge-base | all 0 | api 9975 pass; web logic 4775, ui 4013; `security-quality: PASS (91 changed files, 2 security scope(s))`; logs `/tmp/purchase-termin-tracking/baseline/` |
| review-CODE | branch r1 | codex:gpt-6-luna medium (cli, slices w1–w4; w3 rerun) | `d4fe55b89` | `codex exec -s read-only` | REVISE (3 medium open; 1 high and 1 low rejected with evidence) | `docs/reviews/2026-12-11-termin-tracking-code-branch-r1.md` |
| fix | branch r1 | claude:sonnet (ARC + FE Mikael, Orca ctx_134f5cf02874) | `d7b1fbf1a` → `6459d00d6` | shared gate, turbo typecheck, web gate, api payment tests, parity | succeeded | `/tmp/purchase-termin-tracking/report-branchfix1.txt` |
| review-CODE | branch r2 | codex:gpt-6-luna medium (cli) | `6459d00d6` | delta | REVISE (1 medium) | `docs/reviews/2026-12-11-termin-tracking-code-branch-r2.md` |
| fix | branch r2 | claude:sonnet (ARC Mikael, Orca ctx_ee91ca60eb29) | `591070919` → `21ecaee1b` | `bun test src/purchase/po` 345, shared gate 2409, turbo typecheck | succeeded | number path below 1e13 |
| review-CODE | branch r3 | codex:gpt-6-luna medium (cli) | `21ecaee1b` | delta | APPROVED (0 open) | `docs/reviews/2026-12-11-termin-tracking-code-branch-r3.md` |
| qa | T21 | claude:opus-5-5 (QA Mikael) + claude:haiku live runner | `ee8bf0a6c` | BB1–BB28 from the test suites; live L1–L7 on `flamboyan_ptt_qa` (web :3121, API :3120) | PASS | `docs/qa/2026-12-11-termin-tracking-s1.md`; L7 confirmed through the QA API |
| qa | T22 | claude:opus-5-5 (QA Mikael) | `ee8bf0a6c` | WB1–WB13; security evidence be and fe; CODE reviews APPROVED | PASS | `docs/qa/2026-12-11-termin-tracking-s1.md` |
| review-QA | final r1 | codex:gpt-6-luna medium (cli) | `553e93e4e` | QA final review (prompt-review → Team mode) | APPROVED (1 low, fixed) | `docs/reviews/2026-12-11-termin-tracking-qa-final-r1.md` |
| self-review QA | T23 | claude:opus-5-5 (QA Mikael) | QA fix commit | `docs/qa/README.md` checklist: every AC has a BB case per clause, every BR a WB row, every finding a status; QA final review APPROVED | pass | `docs/qa/2026-12-11-termin-tracking-s1.md` |
| gate | branch-finish §1 | claude:opus-5-5 (QA Mikael) | `553e93e4e` | check-protected-branch 0; check:positions 0 errors; check-commit-msg 0 (one subject 81 chars, warning); check:golden 0; lessons check 0 (warnings: fold due 136, L452/L453 index); `check:plan-gate` 1 | FAIL (plan-gate) | `270e800` changed `docs/product-context.md` before the approval; history kept (a rewrite breaks every SHA of the ledger and the reviews); lesson L549; user decision in the end stop |
| verify | final (pre-amendment) | claude:opus-5-5 (QA Mikael) | `f783448ea` | same set as O7 baseline | all 0 | api 9975, web logic 4776, ui 4013, build, parity strict, greps, `security-quality: PASS (97 changed files, 2 security scope(s))`; superseded by Amendment 1 |
| qa | live discount D1–D3 | claude:haiku (live runner) | `f783448ea` | live browser on `flamboyan_ptt_qa` | PASS (6 steps) | `.design-board/qa/termin-tracking-s1/live-qa-discount-report.md`; P1 (negative term in the amend drawer, pre-existing) → Amendment 1 |
| amendment | A1 | user (Mikael) | `812bdcd27` | "P1 sekalian fix di branch ini", "fix semua meskipun itu low" | approved | plan Amendment 1 |
| execute | T25 | claude:sonnet (ARC Mikael, Orca ctx_db32d36a3d7d / ctx_bf3867c8ec76) | `812bdcd27` → `fbfe6a63c` | migration guard + cancel key; shared contract; test:migration 568; shared gate 2411 | succeeded | `/tmp/purchase-termin-tracking/report-t25.txt` |
| execute | T27 | claude:sonnet (FE Mikael, Orca ctx_ad4f528f27ec) | `fbfe6a63c` → `a97cd9b08` | web gate 4778, test:ui 833, greps, parity, check:security | succeeded | worker used python and one `sed -i` on test files (no lesson: tests green, rule L110 family; noted) |
| execute | T26 | claude:sonnet (BE Mikael, Orca ctx_d4504464932d) | `fbfe6a63c` → `0c7f045bf` | purchase tests 1473, api gate | succeeded | `/tmp/purchase-termin-tracking/report-a1-be.txt` |
| review-CODE | A1 fe r1 | codex:gpt-6-luna medium (cli, slices fa, fb, fc parallel) | `a97cd9b08` | delta | REVISE (fc F1 high rejected with evidence; 4 medium accepted) | `docs/reviews/2026-12-11-termin-tracking-code-a1-fe-r1.md`; A12 bound changed to the PO creation day (`1eddfce21`) |
| fix | A1 be bound | claude:sonnet (BE Mikael, Orca ctx_6dd6cb367e98) | `0c7f045bf` → `45c0a0608` | payment tests 99, api gate | succeeded | `/tmp/purchase-termin-tracking/report-a1fix-be.txt` |
| review-CODE | A1 be r1 | codex:gpt-6-luna medium (cli, slices ba, bb parallel) | `45c0a0608` | delta | REVISE (2 medium, 1 low) | `docs/reviews/2026-12-11-termin-tracking-code-a1-be-r1.md` |
| fix | A1 fe | claude:sonnet (FE Mikael, Orca ctx_1ff3acb2c744) | `a97cd9b08` → `46bc8a1ab` | web gate 4786, test:ui 836, greps | succeeded | `/tmp/purchase-termin-tracking/report-a1fix-fe.txt` |
| execute | A1 ARC first_term_slug | claude:sonnet (ARC Mikael, Orca ctx_69a258b81759) | `7d2200596` → `0c32d5f93` | migrate deploy, test:migration 568 | succeeded | migration `20261211180000_po_payment_first_term` |
| review-CODE | A1 fe r2 | codex:gpt-6-luna medium (cli) | `46bc8a1ab` | delta | APPROVED (0 open) | `docs/reviews/2026-12-11-termin-tracking-code-a1-fe-r2.md` |
| docs | T28 | claude:opus-5-5 (ARC Mikael) | feature | api.md cancel key, `PAYMENT_TOTAL_EXCEEDED`, `recorded_payment`; Postman bodies and descriptions; `postman:validate` 0; lesson L550 (wrong kill of an Orca helper) | 0 | this commit |
| fix | A1 be 2, 3 | claude:sonnet (BE Mikael, Orca ctx_555b44aae900, ctx_601ac9480464) | `40fe1e9d8` → `f679f2d51` | first_term_slug stored; guard mapping unit test (DDL probe removed, L214); payment tests 102, purchase 1475, api gate | succeeded | `docs/reviews/2026-12-11-termin-tracking-code-a1-be-r2.md` |
| review-CODE | A1 be r2, r3 | codex:gpt-6-luna medium (cli) | `c4d6bc9e7`, `f679f2d51` | delta | REVISE (1 medium), then APPROVED | `docs/reviews/2026-12-11-termin-tracking-code-a1-be-r2.md`, `-r3.md` |
| review-CODE | branch A1 r1 | codex:gpt-6-luna medium (cli, slices wa, wb parallel) | `2d2f795c8` | delta from `21ecaee1b` | REVISE (wa 1 high; wb APPROVED) | `docs/reviews/2026-12-11-termin-tracking-code-branch-a1-r1.md` |
| execute | A1 guard race test | claude:sonnet (ARC Mikael, Orca ctx_195c7c342fbc) | → `791ae0c0d` | test:migration 569 | succeeded | B waits on A (`pg_blocking_pids`) |
| qa | live rerun 1 | claude:haiku | `2d2f795c8` | R1–R5 | R1, R2 FAIL (Q2, Q3); R3–R5 PASS; P4 → user decision | `.design-board/qa/termin-tracking-s1/live-qa-rerun-report.md` |
| decision | P4 | user (Mikael) | – | AskUserQuestion | record order | docs `61f71f436` |
| fix | A1 fe bug (Q2, Q3) | claude:sonnet (FE Mikael, Orca ctx_36e3adfd440b) | `cde9790c6` → `56d76e9b4` | web gate 4786, test:ui 838, greps | succeeded | root cause: a form error copied at submit and never cleared |
| execute | A1 ARC record order | claude:sonnet (ARC Mikael, Orca ctx_974d3c48f56f) | → `87b57f891` | shared 348, gate 2412, api payment 102, turbo typecheck | succeeded | orchestrator ran payment-preview 10 and record-payment-dialog 29 web tests: pass |
| review-CODE | branch A1 r2 (contract) | codex:gpt-6-luna medium (cli) | `87b57f891` | delta | APPROVED | `docs/reviews/2026-12-11-termin-tracking-code-branch-a1-r2.md` |
| review-CODE | A1 fe r3 | codex:gpt-6-luna medium (cli) | `56d76e9b4` | delta (first run BLOCKED: RED evidence not attached) | APPROVED | `docs/reviews/2026-12-11-termin-tracking-code-a1-fe-r3.md` |
| verify | final 2 | claude:opus-5-5 (QA Mikael) | `a3120fe67` | full set (api gate, shared gate, api test, test:migration 572, parity strict, web gate 4786, test:ui 4029, build, greps, check:security) | all 0 | `security-quality: PASS (113 changed files, 2 security scope(s))`; logs `/tmp/purchase-termin-tracking/final-verify2/`; the backend evidence of this run covers the final head (no apps/api or packages change after it) |
| qa | live rerun 2 | claude:haiku | `a3120fe67` | A0–A2, B1–B3 | PASS (Q4 low found) | `.design-board/qa/termin-tracking-s1/live-qa-rerun2-report.md` |
| fix | A1 fe percent (Q4) | claude:sonnet (FE Mikael, Orca ctx_9fa3a083372f) | `83364d87b` → `307108d3d` | web gate 4786, test:ui 840, greps | succeeded | |
| review-CODE | A1 fe r4 | codex:gpt-6-luna medium (cli) | `307108d3d` | delta | APPROVED | `docs/reviews/2026-12-11-termin-tracking-code-a1-fe-r4.md` |
| qa | T29 | claude:opus-5-5 (QA Mikael) | `ab47b7671` | BB29–BB34, WB14–WB19, live runs | PASS | `docs/qa/2026-12-11-termin-tracking-s1.md` |
| verify | final 3 (web) | claude:opus-5-5 (QA Mikael) | `ab47b7671` | check:bun; check-parity --strict; web gate; web test:ui; web build; verify-greps --include-ui; check:security --base merge-base | all 0 | web logic 4786, ui 4031; parity 0 error 0 warn; `security-quality: PASS (115 changed files, 2 security scope(s))`; logs `/tmp/purchase-termin-tracking/final-verify3/`. Backend evidence: final 2 at `a3120fe67` (no apps/api or packages change after it) |
| review-QA | final r2 | codex:gpt-6-luna medium (cli) | `484ec7c64` | QA final review delta | REVISE (1 medium, 1 low) → fixed `2947b6e4b` | `docs/reviews/2026-12-11-termin-tracking-qa-final-r2.md` |
| review-QA | final r3 | codex:gpt-6-luna medium (cli) | `3c2d7e618` | delta | APPROVED (0 open) | `docs/reviews/2026-12-11-termin-tracking-qa-final-r3.md` |
| gate | branch-finish §1 (final) | claude:opus-5-5 (QA Mikael) | `3c2d7e618` | protected-branch 0; check:positions 88 commits 0 errors; commit-msg 88 ok; golden ok; lessons ok (after an L549 sentence split); postman:validate ok; `check:plan-gate` 1 (`270e800`, L549) | plan-gate FAIL, rest pass | user decision in the end stop |
| hand-off | T24 | claude:opus-5-5 (QA Mikael) | finish commit | QA sign-off (`docs/qa/2026-12-11-termin-tracking-s1.md`), then push + draft PR (roster Finish) | done | readiness: Implementation complete (plan-gate open); every other gate green |
| decision | plan-gate | user (Mikael) | `acf9fa3b8` | end stop (AskUserQuestion) | exception accepted | `270e800` changed `docs/product-context.md` (two vocabulary rows) before the approval; history kept; readiness Ready for PR; PR #905 marked ready for review (L549) |
| ci | PR #905 | GitHub Actions | `6ebe0bdad` | PR marked ready for review; `gh.ts pr checks` | not started | billing annotation on `changes` and `ci-ok`: "The job was not started because recent account payments have failed or your spending limit needs to be increased"; run 48763780121 |


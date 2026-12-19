# Plan: supplier batch before the final decision, and "Ubah Terima Fisik"

Date: 2026-12-19 · Branch: `feature/qc-receiving-final-decision` (flow §2.0) · Tier: Full
Modules: [qc/final-decision](../modules/qc/final-decision/README.md)

## Change brief

- The supplier batch stays optional at `Terima Fisik`. The final decision and "Tolak seluruh lot" need it (README BR42, BR43).
- "Ubah Terima Fisik" shows the receipt as text. Only the batch of an open lot can change, until the decision of the lot
  (BR41, BR44). Each change adds a history row; no reason is asked (BR45). The keys are those of `Terima Fisik` (BR46).
- The batch stays on the lot. Two batches of one item are two lots (BR47).
- Design: [ui.md](../modules/qc/final-decision/ui.md) → "Incoming detail (change 2026-12-19)", "Ubah Terima Fisik dialog",
  "Batch gate", "Permission matrix (change 2026-12-19)", "Known deviations (change 2026-12-19)";
  [api.md](../modules/qc/final-decision/api.md) → "Supplier batch request" and the new error codes;
  [data.md](../modules/qc/final-decision/data.md) → I12–I17, "Normalization (change 2026-12-19)", migration 7;
  [flow.md](../modules/qc/final-decision/flow.md) → "Change the supplier batch". Reviews: `docs/reviews/2026-12-19-qc-supplier-batch-design-r1.md` to `-r5.md`.
- Non-goals: a change of a quantity, box line, item, or Surat Jalan after the receipt; a split of a lot; a choice for goods
  without a batch; a batch flag in the RM master; a batch on a box line.

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA (`docs/team.md` → Hand-offs).

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Kujangga | T1–T3 | Ready stop passed (2026-12-19, twice); SA hand-off note | ARC (Kujangga) |
| ARC | Kujangga | T4–T6, T17–T18 | `self-review ARC` row; contract SHA with the shared gate green. Records: module docs `implemented`, PRD row, Postman | BE, FE (Kujangga); after T18: QA (Kujangga) |
| BE | Kujangga | T7–T11 | `be` tasks in the ledger, affected tests and API type check green, security self-review, track merged | ARC (Kujangga) |
| FE | Kujangga | T12–T16 | `fe` tasks in the ledger, affected tests and web type check green, security self-review, track merged | ARC (Kujangga) |
| QA | Kujangga | T19–T22 | CODE branch review `APPROVED`, QA report PASS, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in `branch-finish` §2. It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/qc/final-decision/README.md` (BR41–BR47, AC51–AC59, AB16–AB22), `docs/modules/qc/final-decision/ui.md` (Screen flow, Elements, Permission matrix) | `feature-discovery`, `module-documentation` | – | Ready stop recorded on 2026-12-19 (done before this plan) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`: every BR has an AC, every AC has a screen or `-`, every Elements row names its data | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off note in README `## Ready`, next ARC (Kujangga). SA stops | T2 |
| T4 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<ts>_qc_lot_batch_changes/migration.sql`, `apps/api/src/test/migration/qc-lot-batch-changes.migration.test.ts`, `packages/shared/src/qc/incoming/incoming.schema.ts`, `packages/shared/src/qc/incoming/incoming.schema.test.ts`, `packages/shared/src/qc/incoming/final-decision-calculation.ts`, `packages/shared/src/qc/incoming/final-decision-calculation.test.ts` | `backend-database`, `backend-endpoint` | D01, D11, D13, H01, H06, H07 | One contract-lock commit (L111), see N1–N4. Two phases (`orchestrator` O4): schema edit → `migrate dev --create-only` by the main session → SQL reviewed (no `DROP`). Then from `apps/api`: `bunx prisma migrate deploy` and `migrate status` on the track dev and test databases; `bunx prisma generate`; `bun run test:migration` (the new test fails first: index, history CHECK, frozen trigger, closed-lot trigger on a closed, a reopened, and an open swap row, the batch CHECK of I17: refused " B", "B ", a tab, a line break, U+00A0 alone or at an edge, and ""; saved NULL, "B 12", and U+00A0 inside; the test leaves no row behind). Then `cd packages/shared && bun test src/qc/incoming` (new cases fail first); `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` (L247) | T5 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC`: plan checklist, every endpoint has a consumer, plan-checks greps (N6) | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Contract SHA to BE and FE (Kujangga). ARC stops until T11 and T16 | T4, T5 |
| T7 | be | BE | service | `apps/api/src/modules/application/qc/incoming/incoming.supplier-batch.service.ts`, `apps/api/src/modules/application/qc/incoming/internal/`, `apps/api/src/lib/prisma-errors.ts`, `apps/api/src/test/lib/prisma-errors.test.ts`, `apps/api/src/test/setup.ts`, `apps/api/src/test/qc/qc.fixture.ts`, `apps/api/src/test/qc/incoming/incoming.supplier-batch.test.ts` | `backend-endpoint`, `backend-database`, `backend-testing` | A04, D09, D12, D13, D14, S10, S11 | `bun run --cwd apps/api test src/test/qc/incoming/incoming.supplier-batch.test.ts` (fails first): AC52, AC55, AC56, AC57 (duplicate and swap), AB16, AB17, AB18 and AB21 (held-lock races with `apps/api/src/test/fixtures/race.ts`; same key on another path and by another account), the no-change 400, a reopened lot after a corrected decision, an edit beside a corrected sibling lot; `bun run --cwd apps/api test src/test/lib/prisma-errors.test.ts` (both unique-violation shapes, fails first); then `bun run --cwd apps/api typecheck` (L319). See N5, N7, N11 | T6 |
| T8 | be | BE | endpoint | `apps/api/src/modules/application/qc/incoming/incoming.route.ts`, `apps/api/src/modules/application/qc/incoming/incoming.controller.ts`, `apps/api/src/test/qc/incoming/incoming.supplier-batch.routes.test.ts` | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, S01, S02, S05, S11, R002 | `bun run --cwd apps/api test src/test/qc/incoming/incoming.supplier-batch.routes.test.ts` (401, 403, AB19, AB22 fail first; AC51 API part; one activity log row on a first save, none on a replay); then `bun run --cwd apps/api typecheck` and `bun run --cwd apps/web typecheck` | T7 |
| T9 | be | BE | read and gate | `apps/api/src/modules/application/qc/incoming/incoming.service.ts`, `apps/api/src/modules/application/qc/incoming/internal/`, `apps/api/src/modules/application/qc/incoming/incoming.final-decision.service.ts`, `apps/api/src/modules/application/qc/incoming/incoming.decision.service.ts`, `apps/api/src/test/qc/incoming/incoming.final-decision.test.ts`, `apps/api/src/test/qc/incoming/incoming.decision-hold.test.ts`, the fixtures of N6 | `backend-endpoint`, `backend-testing` | D09, S10, T09 | `bun run --cwd apps/api test src/test/qc/incoming/incoming.final-decision.test.ts src/test/qc/incoming/incoming.decision-hold.test.ts` (AC53, AC54, AC58, AC59, AB20 fail first; `lots[].batch_changes` in the detail with 21 rows giving 20, one query; the timeline without batch events and with the `source_type` null events kept; see N10); then `bun run --cwd apps/api test src/test/qc src/test/purchase/po src/test/golden`; `bun run --cwd apps/api typecheck`. See N5, N6 | T8 |
| T10 | be | BE | self-review | – | `backend-security-review` | – | Affected tests and `bun run --cwd apps/api typecheck` green; security evidence file `docs/reviews/2026-12-19-qc-supplier-batch-be-security.md`; ledger row `self-review BE`. No full gate here | T9 |
| T11 | be | BE | hand-off | – | none (hand-off) | – | Track `feature/qc-receiving-final-decision-be` merged into the branch after its CODE review loop; next ARC (Kujangga). BE stops | T10 |
| T12 | fe | FE | api-client | `apps/web/src/features/qc/incoming/incoming.service.ts`, `apps/web/src/features/qc/incoming/use.incoming-supplier-batch.ts`, `apps/web/src/features/qc/incoming/use.incoming-decide.ts`, `apps/web/src/test/qc/incoming/incoming.service.test.ts`, `apps/web/src/test/qc/incoming/use.incoming-supplier-batch.test.tsx`, `apps/web/src/test/qc/incoming/use.incoming-decide.test.tsx` | `frontend-api-client`, `frontend-forms`, `frontend-testing` | FA02, FD01, FF01, FS10, FT02 | `bun run --cwd apps/web test:logic src/test/qc/incoming/incoming.service.test.ts src/test/qc/incoming/use.incoming-supplier-batch.test.tsx` (exact call list, one `idempotency_key` per dialog open, and the four sure-refusal codes of N9 fail first); `bun run --cwd apps/web test:logic src/test/qc/incoming/use.incoming-decide.test.tsx` (422 `QC_SUPPLIER_BATCH_REQUIRED` is a sure refusal, fails first; see N9); then `bun run --cwd apps/web typecheck` | T6 |
| T13 | fe | FE | ui | `apps/web/src/features/qc/incoming/components/incoming-batch-dialog.tsx`, `apps/web/src/features/qc/incoming/components/incoming-detail.tsx`, `apps/web/src/features/qc/incoming/components/incoming-lots.tsx`, `apps/web/src/features/qc/incoming/components/incoming-count-history.tsx`, `apps/web/src/test/qc/incoming/incoming-batch-dialog.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-forms`, `frontend-testing` | DS-B01, DS-M01, DS-M03, DS-O01, DS-O03, FU05 | `bun run --cwd apps/web test:ui src/test/qc/incoming/incoming-batch-dialog.test.tsx src/test/qc/incoming/incoming-detail.test.tsx` (AC51, AC52, AC55, AC56, AC57 field message, the 409 Alert fail first); then `bun run --cwd apps/web typecheck`. See N8 | T12 |
| T14 | fe | FE | ui | `apps/web/src/features/qc/incoming/components/incoming-final-dialog.tsx`, `apps/web/src/features/qc/incoming/components/incoming-lot-work.tsx`, `apps/web/src/features/qc/incoming/components/decision-hold-panel.tsx`, `apps/web/src/test/qc/incoming/incoming-final-dialog.test.tsx`, `apps/web/src/test/qc/incoming/incoming-decision-hold.test.tsx`, `apps/web/src/test/qc/qc.fixtures.ts`, `apps/web/src/test/qc/incoming/decision.fixtures.ts` | `frontend-ui`, `frontend-testing` | DS-M01, DS-O03, FU04 | `bun run --cwd apps/web test:ui src/test/qc/incoming/incoming-final-dialog.test.tsx src/test/qc/incoming/incoming-decision-hold.test.tsx` (AC53, AC59 Alert and off save fail first); then `bun run --cwd apps/web test:ui src/test/qc` and `bun run --cwd apps/web typecheck` | T13 |
| T15 | fe | FE | self-review | – | `frontend-security-review` | – | Affected tests and `bun run --cwd apps/web typecheck` green; every `ui.md` Elements row and permission matrix line of the change checked against the components (L230); `bun run check:parity`; security evidence file `docs/reviews/2026-12-19-qc-supplier-batch-fe-security.md`; ledger row `self-review FE` | T14 |
| T16 | fe | FE | hand-off | – | none (hand-off) | – | Track `feature/qc-receiving-final-decision-fe` merged into the branch after its CODE review loop; next ARC (Kujangga). FE stops | T15 |
| T17 | docs | ARC | docs | `docs/modules/qc/final-decision/`, `docs/prd/README.md`, `docs/DESIGN.md` (Known Deviations row DS-F04), `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | – | Change rows `implemented`; PRD row `qa` with `Next: QA`; Postman request `PATCH /qc/incoming/:slug/supplier-batches`; `bun run --cwd apps/api postman:validate`; committed before the CODE branch review | T11, T16 |
| T18 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit to QA (Kujangga). ARC stops | T17 |
| T19 | qa | QA | black box | `docs/qa/2026-12-19-qc-supplier-batch.md` → Black box | `frontend-testing`, `backend-testing` | – | One BB case per AC51–AC59 and AB16–AB22, with the negative, boundary (100 and 101 characters), and permission cases; every row PASS | T18 |
| T20 | qa | QA | white box | `docs/qa/2026-12-19-qc-supplier-batch.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR41–BR47 with `path:line` and its test; security evidence files PASS; CODE branch review `APPROVED` | T18 |
| T21 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`; QA final review round `APPROVED` | T19, T20 |
| T22 | qa | QA | hand-off | `docs/qa/2026-12-19-qc-supplier-batch.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish`; end stop to the user (finish: stop before push) | T21 |

Notes:

- N1 (T4): one field schema `QCSupplierBatchSchema` in `incoming.schema.ts`: trimmed, 1 to 100 characters, `refuseNulCharacter`
  (`incoming.schema.ts:42`). The receive field (`incoming.schema.ts:226`) uses it, which adds the NUL guard there. New: the strict
  request of `api.md` → "Supplier batch request" (`supplier_batch` never null; `expected_supplier_batch` nullable, at most 100, no
  NUL; 1 to 200 lines; distinct `lot_slug`); the optional response field `lots[].batch_changes[]`; the error code
  `QC_SUPPLIER_BATCH_REQUIRED`.
- N2 (T4): the index of I12 is `@@unique([incoming_item_id, supplier_batch])` in `schema.prisma`. PostgreSQL treats NULL values as
  distinct, so lots without a batch stay valid (`data.md` I12).
- N3 (T4, T7): no new `QCAuditEventType` value. A batch change writes one `INCOMING_UPDATED` event with `source_type`
  `QC_SUPPLIER_BATCH` and the payload `kind: "SUPPLIER_BATCH"` (`data.md` migration 7). The migration is forward-only. The new
  model `QCLotBatchChange` has no `incoming_id` (`data.md` → Normalization).
- N4 (T4): `isLotBatchOpen(lot)` in `final-decision-calculation.ts`, beside `lotSteps` (`:23`): `hold_qty` > 0. The web uses it
  for the button and the field; the service checks the locked row (I15).
- N5 (T7, T9): the steps and lock order of `flow.md` → "Change the supplier batch": scope `QC_INCOMING_SUPPLIER_BATCH` per
  account, hash of the slug and the lines; replay before the lock and again under the Incoming lock; every lot of the items by id
  with `lockLots`; two writes (clear, then set) for a swap; one keyed audit event; no `version` change. The gate of I16
  runs in `incoming.final-decision.service.ts` after `lockDecidableLot` (`:91`) and in `incoming.decision.service.ts` for
  `REJECT_LOT` after `lockDecidableLot` (`:192`), before any posting.
- N6 (T9, T14; plan-checks L167, L174): these fixtures create lots without a batch and then save a final decision or `REJECT_LOT`.
  Give them a default batch: `apps/api/src/test/qc/incoming/incoming.fixture.ts`, `apps/api/src/test/qc/incoming/incoming.decision-lot.fixture.ts`,
  `apps/api/src/test/qc/qc-flow.fixture.ts`, `apps/api/src/test/purchase/po/reject-followup.fixture.ts`,
  `apps/api/src/test/golden/lot-decision.json`; web `apps/web/src/test/qc/qc.fixtures.ts`, `apps/web/src/test/qc/incoming/decision.fixtures.ts`.
  The tests that post these decisions: `incoming.final-decision`, `incoming.decision-hold`, `incoming.decision-defects`,
  `incoming.count-outcome`, `po.reject-followup`, `lot-decision.golden` (API); `incoming-final-dialog`, `incoming-decision-hold`,
  `incoming-detail-decision`, `incoming-count-to-decision`, `incoming-lot-status` (web). The script `release:qc-lots` makes no
  final decision and is not affected (`apps/api/src/modules/application/qc/internal/release-step.shared.ts`).
- N7 (T7): the duplicate check compares the batches after the change of all locked lots of each item, closed lots included; lots
  without a batch do not count (`QC_SUPPLIER_BATCH_DUPLICATE`). A request where no line changes answers
  `QC_SUPPLIER_BATCH_UNCHANGED`; both are 400. Add `isPrismaUniqueViolationOn(err, constraint)` beside `isPrismaCheckViolationOn`
  (`apps/api/src/lib/prisma-errors.ts:83`) for P2002 and P2010/23505; the raw write maps the batch index to the duplicate code.
  `settleMutation` (`internal/incoming-lock.shared.ts:124`) gets an optional replay-race predicate, default
  `isConcurrentUniqueViolation`; this command passes one that accepts only the audit key (`idempotency_scope`, `idempotency_key`).
  Test a history slug conflict (propagates) apart from an audit key race (replays).
- N8 (T13): the dialog reuses the read parts of `receive-item.tsx` and `receive-documents.tsx` where they render text; it does not
  render the receive form in a disabled state (DS-M06). The form holds only the batch fields. The footer is "Simpan" and "Batal".
- N9 (T12): add `QC_SUPPLIER_BATCH_REQUIRED` to `POST_REPLAY_CODES` (`apps/web/src/features/qc/incoming/use.incoming-decide.ts:15`).
  Run `codegraph callers useIncomingDecide` before the edit and list the callers in the ledger (L229). The batch hook treats
  `STALE_VERSION`, `QC_STATE_INVALID`, `QC_SUPPLIER_BATCH_DUPLICATE`, and `QC_SUPPLIER_BATCH_UNCHANGED` as sure refusals.
- N10 (T9): the detail include of `audit_events` (`internal/incoming-read.shared.ts:89`) leaves out `source_type`
  `QC_SUPPLIER_BATCH` with `OR: [{ source_type: null }, { source_type: { not: "QC_SUPPLIER_BATCH" } }]`. A plain `not` also
  drops the rows where `source_type` is NULL. `batch_changes` uses `take: 20` with `orderBy` `changed_at` desc, `id` desc.
- N11 (T7; L290): the test resets delete every lot (`apps/api/src/test/setup.ts:48-59`, `apps/api/src/test/qc/qc.fixture.ts:60-67`).
  A batch change row restricts its lot and its frozen trigger refuses a row delete, so add `"qc_lot_batch_changes"` to the
  `TRUNCATE` of both, before `qCLot.deleteMany`. `apps/api/src/test/purchase/tracking/tracking.fixture.ts:79` deletes lots of
  tracking tests, which make no batch change; it needs no edit.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | claude:opus-5.5 (ARC, Kujangga) | `feature/qc-receiving-final-decision` (this worktree) | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `apps/api/src/test/migration/qc-lot-batch-changes.migration.test.ts`, `packages/shared/src/qc/incoming/` | `apps/web/`, `apps/api/src/modules/` |
| be | claude:opus-5.5 (BE, Kujangga) | `feature/qc-receiving-final-decision-be` | `apps/api/src/modules/application/qc/incoming/`, `apps/api/src/lib/prisma-errors.ts`, `apps/api/src/test/lib/prisma-errors.test.ts`, `apps/api/src/test/setup.ts`, `apps/api/src/test/qc/`, `apps/api/src/test/purchase/po/reject-followup.fixture.ts`, `apps/api/src/test/purchase/po/po.reject-followup.test.ts`, `apps/api/src/test/golden/lot-decision.json`, `apps/api/src/test/golden/lot-decision.golden.test.ts` | `apps/web/`, `packages/`, `apps/api/prisma/` |
| fe | claude:opus-5.5 (FE, Kujangga) | `feature/qc-receiving-final-decision-fe` | `apps/web/src/features/qc/incoming/`, `apps/web/src/test/qc/` | `apps/api/`, `packages/` |
| docs | orchestrator (ARC) | `feature/qc-receiving-final-decision`, after the tracks merge | `docs/modules/qc/final-decision/`, `docs/prd/README.md`, `docs/DESIGN.md`, Postman collection, this plan's ledger | `apps/*/src/`, `packages/` |
| qa | orchestrator (QA) | `feature/qc-receiving-final-decision`, after the records commit | `docs/qa/2026-12-19-qc-supplier-batch.md`, its review records in `docs/reviews/`, this plan's ledger | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Start bundle: waived by the user on 2026-12-19 ("gunakan mode YOLO"). The DESIGN, PLAN, and CODE review loops still run.
- Execution mode: 1 (Full execution; "gunakan mode YOLO", 2026-12-19)
- Transport: orca
- Orchestrator: claude:opus-5.5 (this session)
- Doc author: claude:opus-5.5 (this session)
- Doc reviewer: codex:gpt-6.3-astra effort high
- Main executor (contract): claude:opus-5.5
- Parallel executors: be = claude:opus-5.5; fe = claude:opus-5.5
- Code reviewer: codex:gpt-6.3-astra effort high
- Review cap: 5
- Finish: stop before push
- GitHub tracking: no
- Team mode: team
- Positions: SA=Kujangga; ARC=Kujangga; BE=Kujangga; FE=Kujangga; QA=Kujangga
- QA report: `docs/qa/2026-12-19-qc-supplier-batch.md`
- Contract SHA: `PENDING`
- Fork SHA (track worktrees start here): `PENDING`
- Base commit: `PENDING`
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): `PENDING`

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:opus-5.5 | 7dd5a25a9 → 4cfd3ddbf | discovery Definition of Ready | 0 | BR41–BR47 each have an AC (AC51–AC59); every AC names a screen; C1–C13 Clear or N/A; 0 ASSUMPTION; abuse cases AB16–AB20 |
| design-review r1 | – | codex:gpt-6.3-astra high | c684b9fe9 | Orca worker ctx_de9f4846cbcd, review worktree `tetra-review` | REVISE | `docs/reviews/2026-12-19-qc-supplier-batch-design-r1.md`: 4 high, 8 medium, 4 low; F1–F7, F9–F16 accepted, F8 accepted in part (20 newest rows per lot; no second read path) |
| design-review r2 | – | codex:gpt-6.3-astra high | daca00714 | Orca worker ctx_f6d1b7b0ff03 | REVISE | `docs/reviews/2026-12-19-qc-supplier-batch-design-r2.md`: 6 medium, 6 low; F1–F3, F5–F12 accepted, F4 accepted in part |
| design-review r3 | – | codex:gpt-6.3-astra high | df9146d59 | Orca worker ctx_a3aaafa49c9f | REVISE | `docs/reviews/2026-12-19-qc-supplier-batch-design-r3.md`: 3 medium, 2 low; all accepted |
| design-review r4 | – | codex:gpt-6.3-astra high | 5bb4f75e9 | Orca worker ctx_0297a2233aef | REVISE | `docs/reviews/2026-12-19-qc-supplier-batch-design-r4.md`: 2 medium, 3 low; all accepted |
| design-review r5 | – | codex:gpt-6.3-astra high | 24911261e | Orca worker ctx_bfdbb916f736 | APPROVED | `docs/reviews/2026-12-19-qc-supplier-batch-design-r5.md`: 2 low, both fixed after the verdict (Unicode whitespace set, lot place per lot, AC58 setup) |
| self-review ARC | – | claude:opus-5.5 | 25dcdd833 | plan checklist + `references/plan-checks.md` greps | 0 | Every task has Owner, skill, rules, Verification; groups in hand-off order with self-review and hand-off rows; QA group present. BR41–BR47 and AC51–AC59, AB16–AB22 map to T4, T7–T9, T12–T14, T19–T20. Each endpoint has a consumer (PATCH → T13 dialog; GET `batch_changes` → T13 Riwayat). Greps: callers of the gate (N6, L167/L174); test resets that delete lots (N11, L290); no exact-list test of constraint names for `qc_lots`; no new enum value (L115); no field made required (L121); no shared path in two tracks (L228) |

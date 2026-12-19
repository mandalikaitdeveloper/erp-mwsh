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
| ARC | Kujangga | T4–T7, T20–T23 | `self-review ARC` row; contract SHA with the shared gate green; reset SHA; PRD row `contract-locked`. Records: each track merge with its ledger row and PRD row, `built` after the last; module docs `implemented`, PRD `qa`, Postman | BE, FE (Kujangga); after T23: QA (Kujangga) |
| BE | Kujangga | T8–T13 | `be` tasks in the ledger, affected tests and API type check green, security evidence file, track CODE review `APPROVED` | ARC (Kujangga) |
| FE | Kujangga | T14–T19 | `fe` tasks in the ledger, affected tests and web type check green, security evidence file, track CODE review `APPROVED` | ARC (Kujangga) |
| QA | Kujangga | T24–T27 | Full gate baseline, CODE branch review `APPROVED`, QA report PASS, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit, in the QA session (`docs/team.md` → Hand-offs,
`orchestrator` O7). It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/qc/final-decision/README.md` (BR41–BR47, AC51–AC59, AB16–AB22), `docs/modules/qc/final-decision/ui.md` (Screen flow, Elements, Permission matrix) | `feature-discovery`, `module-documentation` | – | Ready stop recorded on 2026-12-19 (done before this plan) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`: every BR has an AC, every AC has a screen or `-`, every Elements row names its data | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off note in README `## Ready`, next ARC (Kujangga). SA stops | T2 |
| T4 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<ts>_qc_lot_batch_changes/migration.sql`, `packages/shared/src/qc/incoming/incoming.schema.ts`, `packages/shared/src/qc/incoming/incoming.schema.test.ts`, `packages/shared/src/qc/incoming/final-decision-calculation.ts`, `packages/shared/src/qc/incoming/final-decision-calculation.test.ts` | `backend-database`, `backend-endpoint`, `backend-testing` | D01, D11, D13, H01, H02, H06, H07, S06, S17, S22 | One contract-lock commit (L111), see N1–N4. RED first: `cd packages/shared && bun test src/qc/incoming` fails on the cases of N1 and N4. Migration in two phases (`orchestrator` O4): schema edit → `migrate dev --create-only` by the main session → SQL read (no `DROP`, the prechecks of N3). Then from `apps/api`, with the database named inline (flow §6.4): `env DATABASE_URL=<branch dev db> bunx prisma migrate deploy` and `migrate status`; `bunx prisma generate`; the same two commands with `DATABASE_URL=<branch test db>`. Then `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` (L247). The migration tests are BE's (T8) | T5 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC`: plan checklist, every endpoint has a consumer, plan-checks greps | T3 |
| T6 | contract | ARC | test reset | `apps/api/src/test/setup.ts` | `backend-testing`, `backend-database` | T01, L290 | One commit after T4, outside the lock (N9): `bun run --cwd apps/api test src/test/qc/incoming/incoming.receive.test.ts` green on the branch test database; `bun run --cwd apps/api typecheck`. T8 proves that the reset clears history rows | T4 |
| T7 | contract | ARC | hand-off | `docs/prd/README.md`, this plan (Execution Context, ledger) | none (hand-off) | – | Commit: PRD row `contract-locked`, `Next: BE, FE`; Contract SHA, Fork SHA (after T6 and after the commit of the parallel Fast change, see Execution Context), the start-bundle waiver. Message to BE and FE (Kujangga). ARC stops until T13 and T19 | T4, T5, T6 |
| T8 | be | BE | migration tests, test cleanup | `apps/api/src/test/migration/qc-lot-batch-changes.migration.test.ts`, `apps/api/src/test/migration/qc-lot-quality.migration.test.ts`, `apps/api/src/test/qc/qc.fixture.ts`, `apps/api/src/test/qc/reset-database.test.ts` | `backend-database`, `backend-testing` | D01, D13, T01, L148, L290 | RED: run `bun run --cwd apps/api test:migration` on the track test database before `env DATABASE_URL=<track test db> bunx prisma migrate deploy` of the lock migration: the new test and the exact trigger list of `qc-lot-quality.migration.test.ts:349-352` fail. Then deploy and run again: green. Cases of N3 (scratch schema: valid, duplicate, and malformed old rows; I12 same and other item, several NULLs; I13 both columns and equal values; I14 UPDATE and DELETE; I15 closed, reopened, open swap; I17 the whitespace and U+00A0 cases). `bun run --cwd apps/api test src/test/qc/reset-database.test.ts` (new cases fail first): after a batch change row exists, `resetDatabase` and `cleanupQcRows` each leave no lot and no history row (N9). `bun run --cwd apps/api typecheck` | T7 |
| T9 | be | BE | service | `apps/api/src/modules/application/qc/incoming/incoming.supplier-batch.service.ts`, `apps/api/src/modules/application/qc/incoming/incoming.schema.ts`, `apps/api/src/modules/application/qc/incoming/internal/incoming-lock.shared.ts`, `apps/api/src/lib/prisma-errors.ts`, `apps/api/src/test/lib/prisma-errors.test.ts`, `apps/api/src/test/qc/incoming/incoming.supplier-batch.test.ts` | `backend-endpoint`, `backend-database`, `backend-auth`, `backend-testing` | A04, D03, D04, D09, D12, D13, D14, S05, S10, S11, T01, T07, T08 | `bun run --cwd apps/api test src/test/qc/incoming/incoming.supplier-batch.test.ts src/test/lib/prisma-errors.test.ts` (fails first). Cases: the AC map rows of T9 below; AB17; AB18 and AB21 races of N5 (same-lot stale, sibling duplicate, identical concurrent replay, same key with another expected value or batch); a history slug collision propagates and an audit-key race replays, both driver shapes against `qc_lots_item_supplier_batch_key` (N6); a fixed number of statements for 1 and 200 lines (`apps/api/src/test/fixtures/statements.ts:5`). Then `bun run --cwd apps/api typecheck` (L319). See N5, N6 | T8 |
| T10 | be | BE | endpoint | `apps/api/src/modules/application/qc/incoming/incoming.route.ts`, `apps/api/src/modules/application/qc/incoming/incoming.controller.ts`, `apps/api/src/test/qc/incoming/incoming.supplier-batch.routes.test.ts` | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, H02, H03, H05, R002, S01, S02, S05, S06, S11, T02, T11 | `bun run --cwd apps/api test src/test/qc/incoming/incoming.supplier-batch.routes.test.ts` (fails first): 401; 403 without `qc:incoming:receive`, without PO category `read`, without `receive`; replay by an account that lost the key; a non-system account with the keys passes; AB16 per hidden field (quantity, box line, item, Surat Jalan; top level and in a line) gives 422 with field details and no change; 422 field details for 101 characters, NUL, an empty batch; 413 above 2 MiB before the parse; a lot of another Incoming gives 404; one activity log row on a first save, none on a replay. Then `bun run --cwd apps/api typecheck` and `bun run --cwd apps/web typecheck` | T9 |
| T11 | be | BE | read and gate | `apps/api/src/modules/application/qc/incoming/incoming.service.ts`, `apps/api/src/modules/application/qc/incoming/internal/incoming-read.shared.ts`, `apps/api/src/modules/application/qc/incoming/incoming.final-decision.service.ts`, `apps/api/src/modules/application/qc/incoming/incoming.decision.service.ts`, `apps/api/src/test/qc/incoming/incoming.final-decision.test.ts`, `apps/api/src/test/qc/incoming/incoming.decision-hold.test.ts`, `apps/api/src/test/qc/incoming/incoming.supplier-batch-read.test.ts`, `apps/api/src/test/qc/penyerahan/penyerahan.receive.test.ts`, the API fixtures of N8 | `backend-endpoint`, `backend-database`, `backend-testing` | D09, D12, D14, S10, S22, T07, T08, T09 | `bun run --cwd apps/api test src/test/qc/incoming/incoming.final-decision.test.ts src/test/qc/incoming/incoming.decision-hold.test.ts src/test/qc/incoming/incoming.supplier-batch-read.test.ts src/test/qc/penyerahan/penyerahan.receive.test.ts` (fails first): the AC map rows of T11; AB20; races in both orders: a batch change waits behind a final decision and behind a `REJECT_LOT` (it sees the closed lot, adds no history), and each decision waits behind a batch change (it sees the batch), with exact stock, version, history, and audit counts; two lots with more than 20 changes each give the newest 20 of each, shown oldest first, with tied times and opposing id order; the timeline keeps `source_type` NULL events and drops batch events; an answer stored before `batch_changes` still parses; one history read for 1 and 30 lots (`statements.ts`). Then the regression run `bun run --cwd apps/api test src/test/qc src/test/purchase/po src/test/golden src/test/forecast/rm/anchor-group`; `bun run --cwd apps/api typecheck`. See N7, N8, N10 | T10 |
| T12 | be | BE | self-review | `docs/reviews/2026-12-19-qc-supplier-batch-be-security.md` | `backend-security-review` | – | Affected tests and `bun run --cwd apps/api typecheck` green; the security evidence file written by BE; the `self-review BE` row reported in `worker_done`. No full gate here | T11 |
| T13 | be | BE | hand-off | – | none (hand-off) | – | Track `feature/qc-receiving-final-decision-be` with its CODE review loop `APPROVED`; message to ARC (Kujangga). BE stops | T12 |
| T14 | fe | FE | api-client | `apps/web/src/features/qc/incoming/incoming.service.ts`, `apps/web/src/features/qc/incoming/use.incoming-supplier-batch.ts`, `apps/web/src/features/qc/incoming/use.incoming-decide.ts`, `apps/web/src/test/qc/incoming/incoming.service.test.ts`, `apps/web/src/test/qc/incoming/use.incoming-supplier-batch.test.tsx`, `apps/web/src/test/qc/incoming/use.incoming-decide.test.tsx` | `frontend-api-client`, `frontend-forms`, `frontend-testing` | FA02, FD01, FF01, FQ07, FQ08, FS10, FS12, FT02 | `bun run --cwd apps/web test:logic src/test/qc/incoming/incoming.service.test.ts src/test/qc/incoming/use.incoming-supplier-batch.test.tsx src/test/qc/incoming/use.incoming-decide.test.tsx` (fails first): exact call list; the page-owned attempt of N12: a lost answer, close and read-only reopen, same key and same body resend that replays, unresolved 429 and generic 422 stay uncertain, the four codes of N12 are sure refusals, identity change and offline wait, success with a failed refresh, a new key after a confirmed change, reset after success; 422 `QC_SUPPLIER_BATCH_REQUIRED` is a sure refusal of both decision commands (N11). Then `bun run --cwd apps/web typecheck` | T7 |
| T15 | fe | FE | ui | `apps/web/src/features/qc/incoming/components/incoming-batch-dialog.tsx`, `apps/web/src/features/qc/incoming/components/incoming-detail.tsx`, `apps/web/src/features/qc/incoming/components/incoming-lots.tsx`, `apps/web/src/features/qc/incoming/components/incoming-lot-quantities.tsx`, `apps/web/src/features/qc/incoming/components/receive-documents.tsx`, `apps/web/src/features/qc/incoming/components/incoming-count-history.tsx`, `apps/web/src/test/qc/incoming/incoming-batch-dialog.test.tsx`, `apps/web/src/test/qc/incoming/incoming-detail.test.tsx`, `apps/web/src/test/qc/qc.fixtures.ts` | `frontend-design`, `frontend-ui`, `frontend-forms`, `frontend-auth`, `frontend-testing` | DS-B01, DS-M01, DS-M03, DS-O01, DS-O03, DS-W01, FF06, FU05, FU07 | `bun run --cwd apps/web test:ui src/test/qc/incoming/incoming-batch-dialog.test.tsx src/test/qc/incoming/incoming-detail.test.tsx` (fails first): the AC map rows of T15; Simpan off while unchanged; Batal with a changed field asks "Buang perubahan?"; only changed lots and their shown batch are sent; a second-row error lands on its field; the 409 `Alert`. Then `bun run --cwd apps/web typecheck`. See N13 | T14 |
| T16 | fe | FE | ui | `apps/web/src/features/qc/incoming/components/incoming-final-dialog.tsx`, `apps/web/src/features/qc/incoming/components/incoming-lot-work.tsx`, `apps/web/src/test/qc/incoming/incoming-final-dialog.test.tsx`, `apps/web/src/test/qc/incoming/incoming-lot-status.test.tsx`, `apps/web/src/test/qc/penyerahan/penyerahan-receive.test.tsx`, `apps/web/src/test/qc/incoming/decision.fixtures.ts` | `frontend-design`, `frontend-ui`, `frontend-forms`, `frontend-testing` | DS-M01, DS-O03, FF06, FS12, FU04 | `bun run --cwd apps/web test:ui src/test/qc/incoming/incoming-final-dialog.test.tsx src/test/qc/incoming/incoming-lot-status.test.tsx src/test/qc/penyerahan/penyerahan-receive.test.tsx` (fails first): the AC map rows of T16; "Simpan & Transfer", "Simpan & Lanjut", "Simpan", and Enter off for a lot without a batch; the lot select moves to a lot with a batch whose save is on; a server 422 keeps the entries, reloads, names the lot and "Ubah Terima Fisik", and leaves other writes usable; "Tutup" stays. Then `bun run --cwd apps/web typecheck`. See N11 | T15 |
| T17 | fe | FE | form | `apps/web/src/features/qc/incoming/components/incoming-decision-dialog.tsx`, `apps/web/src/features/qc/incoming/components/incoming-decision-lot.tsx`, `apps/web/src/features/qc/incoming/components/decision-hold-panel.tsx`, `apps/web/src/features/qc/incoming/use.incoming-decision-form.ts`, `apps/web/src/test/qc/incoming/incoming-decision-hold.test.tsx`, `apps/web/src/test/qc/incoming/incoming-lot-drafts.test.tsx`, `apps/web/src/test/qc/incoming/use.incoming-decision-form.test.tsx` | `frontend-design`, `frontend-forms`, `frontend-ui`, `frontend-testing` | DS-M01, DS-O03, FF06, FS12, FQ07 | `bun run --cwd apps/web test:logic src/test/qc/incoming/use.incoming-decision-form.test.tsx` and `bun run --cwd apps/web test:ui src/test/qc/incoming/incoming-decision-hold.test.tsx src/test/qc/incoming/incoming-lot-drafts.test.tsx` (fail first): the AC map rows of T17; "Tolak seluruh lot" off with the `Alert` while "Mulai Cek N" and "Release" stay; a restored `REJECT_LOT` draft of a lot without a batch shows the `Alert` and does not submit; a server 422 keeps the entries and reloads. Then `bun run --cwd apps/web test:ui src/test/qc` and `bun run --cwd apps/web typecheck`. See N11 | T16 |
| T18 | fe | FE | self-review | `docs/reviews/2026-12-19-qc-supplier-batch-fe-security.md` | `frontend-security-review` | – | Affected tests and `bun run --cwd apps/web typecheck` green; every `ui.md` Elements row and permission matrix line of the change checked against the components (L230); `bun run check:parity`; the security evidence file written by FE; the `self-review FE` row reported in `worker_done` | T17 |
| T19 | fe | FE | hand-off | – | none (hand-off) | – | Track `feature/qc-receiving-final-decision-fe` with its CODE review loop `APPROVED`; message to ARC (Kujangga). FE stops | T18 |
| T20 | docs | ARC | merge be | `docs/prd/README.md`, this plan (ledger) | none (hand-off) | – | ARC merges the BE track into the branch; ledger row `hand-off be`; PRD `Next` updated in the same commit (`docs/team.md` → Hand-offs). `bun run --cwd apps/api typecheck` on the merge | T13 |
| T21 | docs | ARC | merge fe | `docs/prd/README.md`, this plan (ledger) | none (hand-off) | – | ARC merges the FE track; ledger row `hand-off fe`; after the last track the PRD row is `built` in the same commit. `bun scripts/check-parity.ts --strict`; `bun run --cwd apps/web typecheck` | T14, T19, T20 |
| T22 | docs | ARC | docs | `docs/modules/qc/final-decision/`, `docs/prd/README.md`, `docs/DESIGN.md` (Known Deviations row DS-F04), `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | – | Change rows `implemented`; PRD row `qa`, `Next: QA`; Postman: `PATCH /qc/incoming/:slug/supplier-batches`, `GET /qc/incoming/:slug` with `lots[].batch_changes`, and the 422 `QC_SUPPLIER_BATCH_REQUIRED` examples of both decision endpoints; `bun run --cwd apps/api postman:validate`; committed before the CODE branch review | T21 |
| T23 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit to QA (Kujangga). ARC stops | T22 |
| T24 | qa | QA | black box | `docs/qa/2026-12-19-qc-supplier-batch.md` → Black box | `frontend-testing`, `backend-testing` | – | Runs after the full gate baseline and the CODE branch review `APPROVED` (`docs/team.md` → Hand-offs). Scope of README `## Acceptance criteria`: black box AC1–AC59. AC51–AC59 and AB16–AB22 get new cases with the negative, boundary (100 and 101 characters), and permission cases. AC1–AC50 carry the cases of `docs/qa/2026-12-17-qc-final-decision.md`, each checked again against its test on the final commit. Every row PASS | T23 |
| T25 | qa | QA | white box | `docs/qa/2026-12-19-qc-supplier-batch.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | Same entry condition as T24. White box BR1–BR47: BR41–BR47 get new rows with `path:line` and their tests; BR1–BR40 carry the rows of the 2026-12-17 report, checked again on the final commit. Both security evidence files PASS | T23 |
| T26 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`; QA final review round `APPROVED` | T24, T25 |
| T27 | qa | QA | hand-off | `docs/qa/2026-12-19-qc-supplier-batch.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish`; end stop to the user (finish: stop before push) | T26 |

### AC map (L007, L217, L268)

Each clause has its own named case. "API" is `bun test`, "UI" is a rendered Vitest case, "shared" is `packages/shared`.

| AC | Clause | Task and test |
|---|---|---|
| AC51 | Surat Jalan number and date, the two files with "Lihat", 40 boxes of 25, 1.000 Pcs as text | T15 UI `incoming-batch-dialog.test.tsx` |
| AC51 | Only "Batch supplier" is a field; no upload area, no "Item ini tidak datang" | T15 UI |
| AC51 | Without `qc:incoming:receive`, or without the PO category keys, the page has no "Ubah Terima Fisik" | T15 UI `incoming-detail.test.tsx` |
| AC51 | A direct call without the keys gets 403 | T10 API |
| AC52 | 101 characters: "Batch supplier maksimal 100 karakter" at the field | T4 shared; T10 API (field details); T15 UI |
| AC52 | "B-2412" is saved | T9 API; T15 UI (payload has the shown `expected_supplier_batch`) |
| AC52 | No choice for a lot without a batch; an empty field of a lot without a batch stays untouched and is not sent | T15 UI |
| AC52 | Emptying "B-2412": "Batch supplier wajib diisi" | T4 shared; T10 API; T15 UI |
| AC53 | The `Alert` names the lot and "Ubah Terima Fisik"; "Simpan & Transfer" is off | T16 UI |
| AC53 | A direct request gives 422 `QC_SUPPLIER_BATCH_REQUIRED`, and no stock moves | T11 API |
| AC53 | After "B-2412" the save passes | T11 API; T16 UI |
| AC54 | Of two ready lots, the one with "B-2411" passes and the one without a batch is refused | T11 API |
| AC54 | In the dialog, the lot without a batch has its save off; the lot select moves to the other lot, whose save is on | T16 UI |
| AC55 | No reason is asked | T15 UI |
| AC55 | The detail gives "B-2411 → B-2412" with the account and the time | T11 API |
| AC55 | "Riwayat" shows the row; a first batch shows "- → B-2412" | T15 UI |
| AC56 | The decided lot shows "B-2411" as text beside "RELEASE"; a lot rejected whole beside "ISSUE" | T15 UI |
| AC56 | A direct change of either answers 400 and changes nothing (no history, no audit) | T9 API |
| AC56 | With no open lot the page has no "Ubah Terima Fisik"; an open sibling keeps it | T15 UI |
| AC56 | A lot opens again after a corrected decision; an older lot with a part decision stays open | T9 API |
| AC57 | A duplicate with an open or a closed sibling: 400 `QC_SUPPLIER_BATCH_DUPLICATE` at the line | T9 API; T15 UI (message at its field) |
| AC57 | A swap of "B-2411" and "B-2412" saves both with exactly two history rows; an unchanged line in the same request adds none | T9 API |
| AC58 | After a final decision with a Total Good above 0, the `Penyerahan` detail gives "B-2412" | T11 API `penyerahan.receive.test.ts` |
| AC58 | The `Penyerahan` screen shows "B-2412" | T16 UI `penyerahan-receive.test.tsx` |
| AC59 | "Tolak seluruh lot" off with the `Alert`; "Mulai Cek N" and "Release" stay | T17 UI |
| AC59 | A direct `REJECT_LOT` gives 422, and no stock moves | T11 API |
| AC59 | With "B-2412" the rejection is saved | T11 API; T17 UI |

AB16, AB19, AB22: T10. AB17, AB18, AB21: T9. AB20: T11. BR41–BR47: the white box rows of T25.

Notes (present code first, then the change):

- N1 (T4): `incoming.schema.ts:226` has the receive field `z.string().trim().min(1).max(100).optional()` without the NUL guard of
  `refuseNulCharacter` (`incoming.schema.ts:43`). Change: one `QCSupplierBatchSchema` (trim, 1 to 100, `refuseNulCharacter`); the
  receive field becomes `QCSupplierBatchSchema.optional()`. New: the strict request of `api.md` → "Supplier batch request" and the
  optional response field `lots[].batch_changes[]` (`slug`, `from`, `to`, `changed_by`, `changed_at`). RED cases: receipt without a
  batch, trim, NUL on both requests, `expected_supplier_batch` null and omitted, 100 and 101 characters, an empty batch, duplicate
  `lot_slug`, 0, 1, 200, and 201 lines, extra keys, and an old stored answer without `batch_changes`. The receive consumers keep
  working because the field stays optional: `apps/api/src/modules/application/qc/incoming/internal/incoming-receive.shared.ts:6-19`,
  `apps/web/src/features/qc/incoming/components/incoming-receive-dialog.tsx:32-35`, `apps/web/src/features/qc/incoming/incoming-forms.ts:141`,
  `apps/web/src/features/qc/incoming/incoming.service.ts:55`.
- N2 (T4): model `QCLot` (`apps/api/prisma/schema.prisma:3401`) has no unique key on the item and the batch. Change:
  `@@unique([incoming_item_id, supplier_batch], map: "qc_lots_item_supplier_batch_key")`, so the SQL name matches `data.md` I12.
- N3 (T4, T8): the migration adds model `QCLotBatchChange` (no `incoming_id`, `data.md` → Normalization), the CHECKs of I13 and I17
  with the count prechecks of `data.md` migration 7, the trigger of I15 with its own function, and the trigger of I14 on the present
  function `qc_inspection_lines_frozen_guard` (`apps/api/prisma/migrations/20261217100000_qc_lot_box_lines/migration.sql:24-27`). That
  reuse adds a sixth table to the exact list of `apps/api/src/test/migration/qc-lot-quality.migration.test.ts:349-352`, which T8
  updates. No enum value; the batch audit event is `INCOMING_UPDATED` with `source_type` `QC_SUPPLIER_BATCH`.
- N4 (T4): `lotSteps` (`packages/shared/src/qc/incoming/final-decision-calculation.ts:23`) reads `hold_qty`. Change: `isLotBatchOpen(lot)`
  beside it: `hold_qty` > 0. RED cases: 0, 0.01, and a lot after a receipt correction.
- N5 (T9): `recordFinalDecision` builds its scope and hash at `incoming.final-decision.service.ts:75-79`; `lockDecidableLot` looks up
  the key again at `internal/incoming-lock.shared.ts:77-78`; `lockLots` is at `apps/api/src/modules/application/qc/internal/qc.shared.ts:307`.
  Change: the steps of `flow.md` → "Change the supplier batch" (scope `QC_INCOMING_SUPPLIER_BATCH` per account, hash of the slug and
  the lines; every lot of the items locked with `lockLots`; clear then set; one keyed event; no `version` change).
- N6 (T9): `settleMutation` (`internal/incoming-lock.shared.ts:124-137`) treats every non-application P2002 as a replay race through
  `isConcurrentUniqueViolation` (`apps/api/src/modules/application/qc/internal/qc.shared.ts:55`). Change: an optional replay-race
  predicate, default unchanged; this command passes one for the audit key only. Unchanged callers: `incoming.count.service.ts:69`,
  `incoming.decision.service.ts:172`, `incoming.final-decision.service.ts:84`, `incoming.receive.service.ts:153`,
  `incoming.service.ts:221,293,360,419`, `apps/api/src/test/qc/incoming/incoming.split-decision.fixture.ts:42`. New
  `isPrismaUniqueViolationOn(err, constraint)` beside `isPrismaCheckViolationOn` (`apps/api/src/lib/prisma-errors.ts:83`).
- N7 (T11): the final decision checks the count and the Release after `lockDecidableLot` (`incoming.final-decision.service.ts:91-97`);
  `REJECT_LOT` locks at `incoming.decision.service.ts:192` and posts at `:210-214`. Change: the batch gate after each lock, before any
  posting.
- N8 (T11; L167, L174): `seedPlanIncoming` creates lots without a batch (`apps/api/src/test/qc/incoming/incoming.sampling-plan.fixture.ts:147-169`).
  `seedSampledLot` reaches it (`incoming.decision-lot.fixture.ts:14-16`) for `incoming.final-decision`, `incoming.decision-hold`,
  `incoming.decision-defects`, and `incoming.decision-view` (`finish` at `incoming.decision-view.test.ts:45,57`). `receivePhysical`
  (`incoming.coverage.fixture.ts:92-99`) serves `apps/api/src/test/purchase/po/reject-followup.fixture.ts:53`.
  `incoming.count-outcome.test.ts:35-41` has its own receipt; its expected errors are at `:209-222`. Change: a distinct default batch
  per lot (`B-<position>`) in `seedPlanIncoming` and `receivePhysical`, with an explicit `null` for the missing-batch cases; the
  count-outcome receipt gets a batch, and its tests keep their expected error. `lot-decision.golden.test.ts:19-24` only calls
  `summarizeFinalDecision`: no change, regression run only.
- N9 (T6, T8; L290): the test resets delete every lot: `apps/api/src/test/setup.ts:48-59` (ARC, T6) and
  `apps/api/src/test/qc/qc.fixture.ts:60-67` (BE, T8). A batch change row restricts its lot and its frozen trigger refuses a row
  delete, so both add `"qc_lot_batch_changes"` to their `TRUNCATE` before `qCLot.deleteMany`.
  `apps/api/src/test/purchase/tracking/tracking.fixture.ts:79` deletes lots of tracking tests, which make no batch change: no edit.
- N10 (T11): the detail reads every audit event without a filter (`internal/incoming-read.shared.ts:89-92`) and maps it at `:245-251`.
  Change: `OR: [{ source_type: null }, { source_type: { not: "QC_SUPPLIER_BATCH" } }]` (a plain `not` drops NULL rows);
  `batch_changes` with `take: 20`, `orderBy` `changed_at` desc and `id` desc, reversed in the mapper.
- N11 (T14, T16, T17): `POST_REPLAY_CODES` is at `apps/web/src/features/qc/incoming/use.incoming-decide.ts:15-18`. Callers of
  `useIncomingDecide`: `use.incoming-decision-recovery.ts:51`; tests `decision.render.tsx:26`, `incoming-decision-dialog.test.tsx:61`,
  `incoming-detail-decision.test.tsx:34`, `use.incoming-decide.test.tsx:116,215,233`; none changes. The final dialog reloads on 409 at
  `components/incoming-final-dialog.tsx:114-132`. The hold follow-up renders the lot form in `components/incoming-decision-dialog.tsx:126-135`,
  the rejection option in `components/incoming-decision-lot.tsx:118-131`, and submits a restored `REJECT_LOT` with a reload on 409 in
  `use.incoming-decision-form.ts:242-283`. Change: add `QC_SUPPLIER_BATCH_REQUIRED` to `POST_REPLAY_CODES`; the gate of `ui.md` →
  "Batch gate" in those three places.
- N12 (T14): the page owns its QC commands through `useQCCommand` (`apps/web/src/features/qc/use.qc-command.ts:32`), as the receive
  and count attempts of `components/incoming-detail.tsx:353-363`; the service posts with `post` (`incoming.service.ts:23-24`). Change:
  `updateSupplierBatches` in `incoming.service.ts`; `use.incoming-supplier-batch.ts` wraps `useQCCommand` with `postReplayCodes`
  `STALE_VERSION`, `QC_STATE_INVALID`, `QC_SUPPLIER_BATCH_DUPLICATE`, `QC_SUPPLIER_BATCH_UNCHANGED`; the page calls it, and its
  pending attempt joins the `pending` of `useIncomingDecisionRecovery` (`incoming-detail.tsx:363`).
- N13 (T15): `incoming-lots.tsx:75` hands the cell to `incoming-lot-quantities.tsx`, whose private `LotPlace` (`:17-31`) shows the
  place and whose `:70-71` shows a batch only when present. `receive-item.tsx:92,144` and `ReceiveDocuments` (`receive-documents.tsx:16`)
  are bound to the receive form; `StoredDocuments` (`receive-documents.tsx:68`) is read-only with `onPreview`. Change: export `LotPlace`
  and `StoredDocuments`; the cell shows "Batch belum diisi" for an open lot without a batch; the dialog renders its own read rows
  with those two components and the preview of the page. It never renders the receive form disabled (DS-M06).

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | claude:opus-5.5 (ARC, Kujangga) | `feature/qc-receiving-final-decision` (this worktree) | T4: `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `packages/shared/src/qc/incoming/`. T6: `apps/api/src/test/setup.ts`. T7: `docs/prd/README.md`, this plan | `apps/web/`, `apps/api/src/` except `setup.ts` in T6 |
| be | claude:opus-5.5 (BE, Kujangga) | `feature/qc-receiving-final-decision-be` | `apps/api/src/modules/application/qc/incoming/`, `apps/api/src/lib/prisma-errors.ts`, `apps/api/src/test/lib/prisma-errors.test.ts`, `apps/api/src/test/migration/qc-lot-batch-changes.migration.test.ts`, `apps/api/src/test/migration/qc-lot-quality.migration.test.ts`, `apps/api/src/test/qc/`, `apps/api/src/test/purchase/po/reject-followup.fixture.ts`, `apps/api/src/test/purchase/po/po.reject-followup.test.ts`, `docs/reviews/2026-12-19-qc-supplier-batch-be-security.md` | `apps/web/`, `packages/`, `apps/api/prisma/`, `apps/api/src/test/setup.ts`, `docs/` except its security file |
| fe | claude:opus-5.5 (FE, Kujangga) | `feature/qc-receiving-final-decision-fe` | `apps/web/src/features/qc/incoming/`, `apps/web/src/test/qc/`, `docs/reviews/2026-12-19-qc-supplier-batch-fe-security.md` | `apps/api/`, `packages/`, `docs/` except its security file |
| docs | orchestrator (ARC) | `feature/qc-receiving-final-decision`, the merges and after them | `docs/modules/qc/final-decision/`, `docs/prd/README.md`, `docs/DESIGN.md`, Postman collection | `apps/*/src/`, `packages/` |
| qa | orchestrator (QA) | `feature/qc-receiving-final-decision`, after the records commit | `docs/qa/2026-12-19-qc-supplier-batch.md`, its review records in `docs/reviews/` | `apps/`, `packages/`, `docs/modules/` |

The ledger of this plan has one writer: the orchestrator session on the branch, which holds every position. Track workers report
their ledger rows in `worker_done`; the orchestrator copies them in order, one commit per hand-off.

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
- QA report: `docs/qa/2026-12-19-qc-supplier-batch.md`; scope from README `## Acceptance criteria`: black box AC1–AC59, white box
  BR1–BR47, plus AB16–AB22. AC1–AC50 and BR1–BR40 carry the cases of `docs/qa/2026-12-17-qc-final-decision.md`
- Parallel work on the branch: a separate Fast change ("Tambah Foto" text, `docs/plans/2026-12-19-qc-defect-photo-button-text.md`)
  edits `apps/web/src/features/qc/incoming/components/`. The Fork SHA comes after its commit, so the FE track starts from it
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
| plan-review r1 | – | codex:gpt-6.3-astra high | 53ed05651 | Orca worker ctx_d4be705f4cd3 | REVISE | `docs/reviews/2026-12-19-qc-supplier-batch-plan-r1.md`: 2 high, 13 medium, 2 low; all accepted |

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
| ARC | Kujangga | T4–T7, T20–T23, T28 | `self-review ARC` row; approval record; contract SHA with the shared gate and `test:migration` green and the PRD row `contract-locked`; reset SHA; SHA record. Records: each track merge with its ledger row and PRD row, `built` after the last; module docs `implemented`, PRD `qa`, Postman | BE, FE (Kujangga); after T23: QA (Kujangga) |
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
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` on the final plan commit of the PLAN review loop: plan checklist, every endpoint has a consumer, plan-checks greps | T3 |
| T28 | docs | ARC | docs (approval) | this plan (`Execution Context`: the start-bundle waiver and mode 1), `docs/prd/README.md` (the row: `planned`, the plan link, `Next: ARC`) | `feature-plan` | – | After the PLAN review `APPROVED`. One commit `docs(plan): qc supplier batch approved` by the ARC holder's session, before any contract file changes (`feature-plan` step 9, L477). The module docs already name this plan; no placeholder is left (`rg -n -F "planned (<plan" docs/modules/qc/final-decision` finds nothing) | T5 |
| T4 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<ts>_qc_lot_batch_changes/migration.sql`, `packages/shared/src/qc/incoming/incoming.schema.ts`, `packages/shared/src/qc/incoming/incoming.schema.test.ts`, `packages/shared/src/qc/incoming/final-decision-calculation.ts`, `packages/shared/src/qc/incoming/final-decision-calculation.test.ts`, `docs/prd/README.md` (the row: `contract-locked`, `Next: BE, FE`; N14) | `backend-database`, `backend-endpoint`, `backend-testing` | D01, D02, D11, D13, H01, H02, H06, H07, S06, S17, S22 | One contract-lock commit (L111); it is the Contract SHA and the Fork SHA (`orchestrator` O5, N14). See N1–N4. RED first: `cd packages/shared && bun test src/qc/incoming` fails on the cases of N1 and N4. Migration in two phases (`orchestrator` O4): schema edit, `migrate dev --create-only` by the main session, SQL read (no `DROP`, the prechecks of N3). Then from `apps/api`, one command per call, with the database named inline (flow §6.4): `env DATABASE_URL=<branch dev db> bunx prisma migrate deploy`; the same with `migrate status`; `bunx prisma generate`; `env DATABASE_URL=<branch test db> bunx prisma migrate deploy`; `bun run test:migration` (the present migration tests stay green, because I14 has its own function, N3). Then from the repo root: `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` (L247) | T28 |
| T6 | contract | ARC | backend data (test reset) | `apps/api/src/test/setup.ts` | `backend-testing`, `backend-database` | T01, L290 | Not part of the lock (flow §6.2): one commit after T4, the reset SHA (N9). A probe by the main session in the scratchpad inserts one `qc_lot_batch_changes` row on the branch test database and calls `resetDatabase`: it fails before the edit and passes after it. Then `bun run --cwd apps/api test src/test/qc/incoming/incoming.receive.test.ts src/test/qc/reset-database.test.ts`; `bun run --cwd apps/api typecheck` | T4 |
| T7 | contract | ARC | hand-off | this plan (`Execution Context`: Contract SHA, Fork SHA, reset SHA, environment per track) | none (hand-off) | – | One metadata commit `docs(plan): record contract SHAs` (L477). The session creates each track worktree at the Fork SHA, then runs `git merge --ff-only <this commit>` there before the first launch, so no track test runs on the old reset (N14). Message to BE and FE (Kujangga) with both SHAs. ARC stops until the first track hand-off (T20) | T4, T6 |
| T8 | be | BE | tests (database) | `apps/api/src/test/migration/qc-lot-batch-changes.migration.test.ts`, `apps/api/src/test/qc/qc.fixture.ts`, `apps/api/src/test/qc/reset-database.test.ts` | `backend-database`, `backend-testing` | D01, D13, T01, L148, L290 | `bun run --cwd apps/api test:migration`: the new test runs the real `migration.sql` on a scratch schema, as `apps/api/src/test/migration/qc-lot-quality.migration.test.ts:7,36-37` does. Before the SQL it loads old rows: the prechecks of N3 refuse a duplicate pair and a malformed batch by name. With valid rows, lots with a NULL batch and with a set batch, every old row compared by id is equal before and after the SQL (the pattern of `qc-lot-quality.migration.test.ts:110-117,163-164`). On the migrated scratch schema: I12 refuses the same item and accepts another item and several NULLs; I13 both columns and equal values; I14 UPDATE and DELETE; I15 a closed lot, a reopened lot, an open swap; I17 the whitespace and U+00A0 cases. Each case asserts its constraint or trigger name. A catalog case on the migrated test database finds `qc_lots_item_supplier_batch_key` on (`incoming_item_id`, `supplier_batch`), the history index on (`lot_id`, `changed_at`) in that column order (`data.md` migration 7), and both triggers. Then `bun run --cwd apps/api test src/test/qc/reset-database.test.ts`: after a batch change row exists, `cleanupQcRows` (fails first) and `resetDatabase` (T6) each leave no lot and no history row (N9). `bun run --cwd apps/api typecheck` | T7 |
| T9 | be | BE | service | `apps/api/src/modules/application/qc/incoming/incoming.supplier-batch.service.ts`, `apps/api/src/modules/application/qc/incoming/incoming.schema.ts`, `apps/api/src/modules/application/qc/incoming/internal/incoming-lock.shared.ts`, `apps/api/src/lib/prisma-errors.ts`, `apps/api/src/test/lib/prisma-errors.test.ts`, `apps/api/src/test/qc/incoming/incoming.supplier-batch.test.ts` | `backend-endpoint`, `backend-database`, `backend-auth`, `backend-testing` | A04, A08, D03, D04, D09, D12, D13, D14, E01, E02, E03, S05, S10, S11, T01, T07, T08 | `bun run --cwd apps/api test src/test/qc/incoming/incoming.supplier-batch.test.ts src/test/lib/prisma-errors.test.ts` (fails first). Cases: the AC map rows of T9; AB17; every line unchanged gives 400 `QC_SUPPLIER_BATCH_UNCHANGED` at `lots`, with no history and no audit row. An Incoming in `AWAITING_RECEIPT` and one in `CANCELLED`, each with a permitted account and a new key, give 400 `QC_STATE_INVALID` before the lot lookup (`flow.md` step 2, as `internal/incoming-lock.shared.ts:80`), with no change, no history, and no audit row. Key cases (AB21), each its own case: the same key and body replays the first answer; the same key with another Incoming path, another `lot_slug`, another `expected_supplier_batch`, or another `supplier_batch` gives 409 `IDEMPOTENCY_CONFLICT`; the same key from another account runs as its own command. Races with `holdLock` and `waitForLockWaiters` (`apps/api/src/test/fixtures/race.ts:24-29`), so the second request provably waits on the Incoming lock (AB18): a same-lot stale request gets 409 `STALE_VERSION`; a sibling duplicate gets 400 `QC_SUPPLIER_BATCH_DUPLICATE`; an identical request gets the first answer as a replay. Each race checks the exact history and audit counts. A history slug collision propagates and an audit-key race replays, both driver shapes against `qc_lots_item_supplier_batch_key` (N6). `statementsOf` (`apps/api/src/test/fixtures/statements.ts:5`) is equal for 1 and 200 lines. Then `bun run --cwd apps/api typecheck` (L319). See N5, N6 | T8 |
| T10 | be | BE | endpoint | `apps/api/src/modules/application/qc/incoming/incoming.route.ts`, `apps/api/src/modules/application/qc/incoming/incoming.controller.ts`, `apps/api/src/test/qc/incoming/incoming.supplier-batch.routes.test.ts` | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, H02, H03, H05, R002, S01, S02, S05, S06, S11, T02, T11 | `bun run --cwd apps/api test src/test/qc/incoming/incoming.supplier-batch.routes.test.ts` (fails first): 401; 403 without `qc:incoming:receive`, without PO category `read`, without `receive`; replay by an account that lost the key; a non-system account with the keys passes; AB16 per hidden field (quantity, box line, item, Surat Jalan; top level and in a line) gives 422 with field details and no change; 422 field details for 101 characters, NUL, an empty batch; 413 above 2 MiB before the parse; a lot of another Incoming gives 404; one activity log row on a first save, none on a replay. Then `bun run --cwd apps/api typecheck`; `bun run --cwd apps/api build` (writes `dist/rpc.d.ts`, `orchestrator/references/worktree-env.md:37-42`); `bun run --cwd apps/web typecheck` | T9 |
| T11 | be | BE | read and gate | `apps/api/src/modules/application/qc/incoming/incoming.service.ts`, `apps/api/src/modules/application/qc/incoming/internal/incoming-read.shared.ts`, `apps/api/src/modules/application/qc/incoming/incoming.final-decision.service.ts`, `apps/api/src/modules/application/qc/incoming/incoming.decision.service.ts`, `apps/api/src/test/qc/incoming/incoming.final-decision.test.ts`, `apps/api/src/test/qc/incoming/incoming.decision-hold.test.ts`, `apps/api/src/test/qc/incoming/incoming.supplier-batch-read.test.ts`, `apps/api/src/test/qc/penyerahan/penyerahan.receive.test.ts`, the API fixtures of N8 | `backend-endpoint`, `backend-database`, `backend-testing` | D09, D12, D14, H04, S10, S22, T07, T08, T09 | `bun run --cwd apps/api test src/test/qc/incoming/incoming.final-decision.test.ts src/test/qc/incoming/incoming.decision-hold.test.ts src/test/qc/incoming/incoming.supplier-batch-read.test.ts src/test/qc/penyerahan/penyerahan.receive.test.ts` (fails first): the AC map rows of T11; AB20. Races with `holdLock` in both orders: a batch change waits behind a final decision and behind a `REJECT_LOT` (it sees the closed lot and adds no history), and each decision waits behind a batch change (it sees the batch). Each race checks the exact stock, version, history, and audit counts. History read: two lots with more than 20 changes each give the newest 20 of each, shown oldest first, with tied times and opposing id order; the timeline keeps `source_type` NULL events and drops batch events; an answer stored before `batch_changes` still parses. Query count (N10): identity and order first; then `statementsOf` is equal for 1 and 30 lots, and a local spy on `Client.prototype.query` counts exactly one statement that reads `qc_lot_batch_changes` per detail read. Then the regression run `bun run --cwd apps/api test src/test/qc src/test/purchase/po src/test/golden src/test/forecast/rm/anchor-group`; `bun run --cwd apps/api typecheck`. See N7, N8, N10 | T10 |
| T12 | be | BE | self-review | `docs/reviews/2026-12-19-qc-supplier-batch-be-security.md` | `backend-security-review` | – | The BE worker writes the security evidence file and reports its test and type check output in `worker_done`. The BE holder's session then reads that evidence, runs `bun run --cwd apps/api typecheck` and the affected tests on the track head, and writes the `self-review BE` row itself before T13. No full gate here | T11 |
| T13 | be | BE | hand-off | – | none (hand-off) | – | Track `feature/qc-receiving-final-decision-be` with its CODE review loop `APPROVED`; message to ARC (Kujangga). BE stops | T12 |
| T14 | fe | FE | api-client | `apps/web/src/features/qc/incoming/incoming.service.ts`, `apps/web/src/features/qc/incoming/use.incoming-supplier-batch.ts`, `apps/web/src/features/qc/incoming/use.incoming-decide.ts`, `apps/web/src/test/qc/incoming/incoming.service.test.ts`, `apps/web/src/test/qc/incoming/use.incoming-supplier-batch.test.tsx`, `apps/web/src/test/qc/incoming/use.incoming-decide.test.tsx` | `frontend-api-client`, `frontend-forms`, `frontend-testing` | FA02, FD01, FD05, FF01, FQ07, FQ08, FS10, FS12, FT02 | `bun run --cwd apps/web test:logic src/test/qc/incoming/incoming.service.test.ts src/test/qc/incoming/use.incoming-supplier-batch.test.tsx src/test/qc/incoming/use.incoming-decide.test.tsx` (fails first): the exact call list, with `method` PATCH, `isCurrent`, and `throwOnUnknownOutcome` (N12); the attempt cases of N12: a lost answer keeps the attempt; the same key and body resend replays; unresolved 429 and generic 422 stay uncertain; the four codes of N12 are sure refusals; an identity change and the offline wait; success with a failed refresh; a new key after a confirmed change; reset after success; the scoped detail refresh and the list invalidation. 422 `QC_SUPPLIER_BATCH_REQUIRED` is a sure refusal of both decision commands (N11). Then `bun run --cwd apps/web typecheck` | T7 |
| T15 | fe | FE | ui | `apps/web/src/features/qc/incoming/components/incoming-batch-dialog.tsx`, `apps/web/src/features/qc/incoming/components/incoming-detail.tsx`, `apps/web/src/features/qc/incoming/components/incoming-lots.tsx`, `apps/web/src/features/qc/incoming/components/incoming-lot-quantities.tsx`, `apps/web/src/features/qc/incoming/components/receive-documents.tsx`, `apps/web/src/features/qc/incoming/components/incoming-count-history.tsx`, `apps/web/src/test/qc/incoming/incoming-batch-dialog.test.tsx`, `apps/web/src/test/qc/incoming/incoming-detail.test.tsx`, `apps/web/src/test/qc/qc.fixtures.ts` | `frontend-design`, `frontend-ui`, `frontend-forms`, `frontend-auth`, `frontend-testing` | DS-B01, DS-F03, DS-F04 (approved deviation, `ui.md` Known deviations, recorded by T22), DS-M01, DS-M03, DS-M06, DS-M07, DS-O01, DS-O03, DS-W01, FF01, FF02, FF06, FQ08, FS01, FS12, FU05, FU07 | `bun run --cwd apps/web test:ui src/test/qc/incoming/incoming-batch-dialog.test.tsx src/test/qc/incoming/incoming-detail.test.tsx` (fails first): the AC map rows of T15; Simpan off while unchanged; Batal with a changed field asks "Buang perubahan?"; only changed lots and their shown batch are sent; a second-row error lands on its field; the 409 `Alert`. Page cases with the real dialog in `incoming-detail.test.tsx`: close while the outcome is unknown, reopen read-only, resend with the same key and body, one toast on success, the notice when the refresh fails. Then the case of `docs/modules/qc/lot-inspection/ui.md:344-351` and `final-decision/ui.md:121-122`: the answer is lost, the dialog closes, "Periksa Data" returns a detail without an open lot; "Ubah Terima Fisik" is gone, the `Alert` "Status penyimpanan belum pasti" stays with "Periksa Data" and "Kirim Ulang", the other write actions stay locked, and "Kirim Ulang" sends the first key and body until the result is sure (N12). Then `bun run --cwd apps/web typecheck`. See N13 | T14 |
| T16 | fe | FE | ui | `apps/web/src/features/qc/incoming/components/incoming-final-dialog.tsx`, `apps/web/src/features/qc/incoming/components/incoming-lot-work.tsx`, `apps/web/src/test/qc/incoming/incoming-final-dialog.test.tsx`, `apps/web/src/test/qc/incoming/incoming-lot-status.test.tsx`, `apps/web/src/test/qc/penyerahan/penyerahan-receive.test.tsx`, `apps/web/src/test/qc/incoming/decision.fixtures.ts` | `frontend-design`, `frontend-ui`, `frontend-forms`, `frontend-testing` | DS-M01, DS-O03, FF06, FS12, FU04 | `bun run --cwd apps/web test:ui src/test/qc/incoming/incoming-final-dialog.test.tsx src/test/qc/incoming/incoming-lot-status.test.tsx src/test/qc/penyerahan/penyerahan-receive.test.tsx` (fails first): the AC map rows of T16; the step box "Keputusan Akhir" shows "Batch supplier belum diisi" for a ready lot without a batch; "Simpan & Transfer", "Simpan & Lanjut", "Simpan", and Enter off for that lot; the lot select moves to a lot with a batch whose save is on; a server 422 keeps the entries, reloads, names the lot and "Ubah Terima Fisik", and leaves other writes usable; "Tutup" stays. Then `bun run --cwd apps/web typecheck`. See N11 | T15 |
| T17 | fe | FE | form | `apps/web/src/features/qc/incoming/components/incoming-decision-dialog.tsx`, `apps/web/src/features/qc/incoming/components/incoming-decision-lot.tsx`, `apps/web/src/features/qc/incoming/components/decision-hold-panel.tsx`, `apps/web/src/features/qc/incoming/use.incoming-decision-form.ts`, `apps/web/src/test/qc/incoming/incoming-decision-hold.test.tsx`, `apps/web/src/test/qc/incoming/incoming-lot-drafts.test.tsx`, `apps/web/src/test/qc/incoming/use.incoming-decision-form.test.tsx` | `frontend-design`, `frontend-forms`, `frontend-ui`, `frontend-testing` | DS-M01, DS-O03, FF06, FS12, FQ07 | `bun run --cwd apps/web test:logic src/test/qc/incoming/use.incoming-decision-form.test.tsx` and `bun run --cwd apps/web test:ui src/test/qc/incoming/incoming-decision-hold.test.tsx src/test/qc/incoming/incoming-lot-drafts.test.tsx` (fail first): the AC map rows of T17; "Tolak seluruh lot" off with the `Alert` while "Mulai Cek N" and "Release" stay; a restored `REJECT_LOT` draft of a lot without a batch shows the `Alert` and does not submit; after a server 422 the `Alert` names the lot code and "Ubah Terima Fisik", the entries stay, the detail reloads, and the other actions stay usable. Then `bun run --cwd apps/web test:ui src/test/qc` and `bun run --cwd apps/web typecheck`. See N11 | T16 |
| T18 | fe | FE | self-review | `docs/reviews/2026-12-19-qc-supplier-batch-fe-security.md` | `frontend-security-review` | – | Affected tests and `bun run --cwd apps/web typecheck` green; every `ui.md` Elements row and permission matrix line of the change checked against the components (L230); `bun run check:parity`. The FE worker writes the security evidence file and reports its output in `worker_done`; the FE holder's session reads that evidence, runs the affected tests and `bun run --cwd apps/web typecheck` on the track head, and writes the `self-review FE` row itself before T19 | T17 |
| T19 | fe | FE | hand-off | – | none (hand-off) | – | Track `feature/qc-receiving-final-decision-fe` with its CODE review loop `APPROVED`; message to ARC (Kujangga). FE stops | T18 |
| T20 | docs | ARC | docs (first track merge) | this plan (ledger row `hand-off <track>`), `docs/prd/README.md` (the row: `Next`) | `orchestrator` | – | Runs at the first track hand-off, T13 or T19, whichever comes first; it does not wait for the other track, and it ends the ARC pause of T7. The ARC holder's session merges that track into the branch; one commit with the ledger row and the PRD `Next` (`docs/team.md` → Hand-offs, L477). After a BE merge: `bun run --cwd apps/api typecheck`. After an FE merge: `bun run --cwd apps/web typecheck` | T7 |
| T21 | docs | ARC | docs (last track merge) | this plan (ledger row `hand-off <track>`), `docs/prd/README.md` (the row: `built`, `Next: ARC`) | `orchestrator` | – | The ARC holder's session merges the last track; one commit with the second ledger row and the PRD row `built`. `bun scripts/check-parity.ts --strict`; `bun run --cwd apps/api typecheck`; `bun run --cwd apps/web typecheck` | T13, T19, T20 |
| T22 | docs | ARC | docs | `docs/modules/qc/final-decision/`, `docs/prd/README.md` (the row: `qa`, `Next: QA`), `docs/DESIGN.md` (Known Deviations row DS-F04), `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | – | Change rows `implemented`; PRD row `qa`; Postman: `PATCH /qc/incoming/:slug/supplier-batches`, `GET /qc/incoming/:slug` with `lots[].batch_changes`, and the 422 `QC_SUPPLIER_BATCH_REQUIRED` examples of both decision endpoints; `bun run --cwd apps/api postman:validate`; committed before the CODE branch review | T21 |
| T23 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit to QA (Kujangga). ARC stops | T22 |
| T24 | qa | QA | black box | `docs/qa/2026-12-19-qc-supplier-batch.md` → Black box | `frontend-testing`, `backend-testing` | – | Runs after the full gate baseline and the CODE branch review `APPROVED` (`docs/team.md` → Hand-offs). Every case comes from the present README `## Acceptance criteria`, AC1–AC59, and `## Abuse cases` AB16–AB22, with the negative, boundary (100 and 101 characters), and permission cases. A row of `docs/qa/2026-12-17-qc-final-decision.md` (AC1–AC34) is reused only when its AC text is unchanged; changed scenarios are written again (BB17 against README:250,252; BB37 against README:266), and AC35–AC59 get new rows. Each row records its evidence on the final commit. Every row PASS | T23 |
| T25 | qa | QA | white box | `docs/qa/2026-12-19-qc-supplier-batch.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | Same entry condition as T24. White box BR1–BR47 from the present README: the 2026-12-17 report has BR1–BR24; a row is reused only when its BR text is unchanged, and BR25–BR47 get new rows. Each row names `path:line` and its test name on the final commit. Both security evidence files PASS | T23 |
| T26 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`; QA final review round `APPROVED` | T24, T25 |
| T27 | qa | QA | hand-off | `docs/qa/2026-12-19-qc-supplier-batch.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish`; end stop to the user (finish: stop before push) | T26 |

### AC map (L007, L217, L268)

Each clause has its own named case. "API" is `bun test`, "UI" is a rendered Vitest case, "shared" is `packages/shared`.

| AC | Clause | Task and test |
|---|---|---|
| AC51 | Surat Jalan number and date, the two files with "Lihat", 40 boxes of 25, 1.000 Pcs as text | T15 UI `incoming-batch-dialog.test.tsx` |
| AC51 | The place of each lot: "Stok di" the QC warehouse, "Stok di" the destination, "Tujuan" the destination; an item that did not come shows its name and "Tidak datang", without a warehouse (`ui.md:117-118`) | T15 UI |
| AC51 | The "Lot / Batch" cell shows "Batch belum diisi" for an open lot without a batch (`ui.md:59`) | T15 UI `incoming-detail.test.tsx` |
| AC51 | Only "Batch supplier" is a field; no upload area, no "Item ini tidak datang" | T15 UI |
| AC51 | Without `qc:incoming:receive`, or without the PO category keys, the page has no "Ubah Terima Fisik" | T15 UI `incoming-detail.test.tsx` |
| AC51 | A direct call without the keys gets 403 | T10 API |
| AC52 | 101 characters: "Batch supplier maksimal 100 karakter" at the field | T4 shared; T10 API (field details); T15 UI |
| AC52 | "B-2412" is saved | T9 API; T15 UI (payload has the shown `expected_supplier_batch`) |
| AC52 | No choice for a lot without a batch; an empty field of a lot without a batch stays untouched and is not sent | T15 UI |
| AC52 | Emptying "B-2412": "Batch supplier wajib diisi" | T4 shared; T10 API; T15 UI |
| AC53 | The step box "Keputusan Akhir" shows "Batch supplier belum diisi" (`ui.md:60`) | T16 UI `incoming-lot-status.test.tsx` |
| AC53 | The `Alert` names the lot and "Ubah Terima Fisik"; "Simpan & Transfer" is off | T16 UI |
| AC53 | A direct request gives 422 `QC_SUPPLIER_BATCH_REQUIRED`, and no stock moves | T11 API |
| AC53 | After "B-2412" the save passes | T11 API; T16 UI |
| AC54 | Of two ready lots, the one with "B-2411" passes and the one without a batch is refused | T11 API |
| AC54 | In the dialog, the lot without a batch has its save off; the lot select moves to the other lot, whose save is on | T16 UI |
| AC55 | No reason is asked | T15 UI |
| AC55 | The detail gives "B-2411 → B-2412" with the account and the time | T11 API |
| AC55 | "Riwayat" shows the row with the account and the time; a first batch shows "- → B-2412" | T15 UI |
| AC56 | The decided lot shows "B-2411" as text beside "RELEASE"; a lot rejected whole beside "ISSUE" | T15 UI |
| AC56 | A direct change of either answers 400 and changes nothing (no history, no audit) | T9 API |
| AC56 | With no open lot the page has no "Ubah Terima Fisik"; an open sibling keeps it | T15 UI |
| AC56 | A lot opens again after a corrected decision; an older lot with a part decision stays open | T9 API |
| AC57 | A duplicate with an open or a closed sibling: 400 `QC_SUPPLIER_BATCH_DUPLICATE` at the line | T9 API; T15 UI ("Item PO dan batch supplier tidak boleh duplikat" at its field) |
| AC57 | A swap of "B-2411" and "B-2412" saves both with exactly two history rows; an unchanged line in the same request adds none | T9 API |
| AC58 | A lot in `QC_WAREHOUSE` with a destination starts with "B-2411"; the batch request changes it to "B-2412"; a final decision with a Total Good above 0 follows; the `Penyerahan` document gives "B-2412" | T11 API `penyerahan.receive.test.ts` |
| AC58 | The `Penyerahan` screen shows "B-2412" | T16 UI `penyerahan-receive.test.tsx` |
| AC59 | "Tolak seluruh lot" off with the `Alert`; "Mulai Cek N" and "Release" stay | T17 UI |
| AC59 | A valid multipart `REJECT_LOT` through `sendDecision` (`incoming.decision-body.fixture.ts:47`), without `total_reject_qty` and defect lines, gives 422 `QC_SUPPLIER_BATCH_REQUIRED` whose message names the lot code and "Ubah Terima Fisik"; no stock moves | T11 API `incoming.decision-hold.test.ts` |
| AC59 | With "B-2412" the same body saves the rejection | T11 API; T17 UI |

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
- N3 (T4, T8): the function `qc_inspection_lines_frozen_guard` guards five tables
  (`apps/api/prisma/migrations/20261217100000_qc_lot_box_lines/migration.sql:24-27`), and
  `apps/api/src/test/migration/qc-lot-quality.migration.test.ts:349-352` checks that exact list. Change: I14 gets its own trigger
  and function `qc_lot_batch_changes_frozen_guard` with the behavior of I6 (`data.md` I14), so the exact list and the
  `test:migration` run of T4 stay green. The migration also adds model `QCLotBatchChange` (no `incoming_id`, `data.md` →
  Normalization), the CHECKs of I13 and I17 with the count prechecks of `data.md` migration 7, and the trigger of I15 with its own
  function. No enum value; the batch audit event is `INCOMING_UPDATED` with `source_type` `QC_SUPPLIER_BATCH`.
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
  Direct callers: `incoming.final-decision.test.ts:40-42`. Indirect callers through `seedSampledLot` (`incoming.decision-lot.fixture.ts:14-16`):
  `incoming.decision-hold`, `incoming.decision-defects`, and `incoming.decision-view` (`finish` at `incoming.decision-view.test.ts:45,57`).
  `receivePhysical` (`incoming.coverage.fixture.ts:92-99`) serves `apps/api/src/test/purchase/po/reject-followup.fixture.ts:53`.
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
  `incoming-detail-decision.test.tsx:34`, `use.incoming-decide.test.tsx:116,215,233`. The call signature stays; T14 adds cases to
  `use.incoming-decide.test.tsx`. The final dialog reloads on 409 at
  `components/incoming-final-dialog.tsx:114-132`. The hold follow-up renders the lot form in `components/incoming-decision-dialog.tsx:126-135`,
  the rejection option in `components/incoming-decision-lot.tsx:118-131`, and submits a restored `REJECT_LOT` with a reload on 409 in
  `use.incoming-decision-form.ts:242-283`. Change: add `QC_SUPPLIER_BATCH_REQUIRED` to `POST_REPLAY_CODES`; the gate of `ui.md` →
  "Batch gate" in those three places.
- N12 (T14): `post` (`apps/web/src/features/qc/incoming/incoming.service.ts:23-24`) sends no `isCurrent` and no
  `throwOnUnknownOutcome`; `decideFinal` (`incoming-decision.service.ts:45-46`) sends both. The page owns its lot commands through
  `useLotCommandRecovery` (`use.lot-command-recovery.ts:30-50`): `refreshQueryKeys` is the scoped detail, `onCommit` invalidates the
  lists. The receive and count attempts live in `components/incoming-detail.tsx:353-363`. Change: `updateSupplierBatches(slug, body,
  key, isCurrent)` calls `apiFetch` with PATCH, `isCurrent`, and `throwOnUnknownOutcome: true`. `use.incoming-supplier-batch.ts`
  wraps `useLotCommandRecovery` (`draftOf` gives `null`) with `postReplayCodes` `STALE_VERSION`, `QC_STATE_INVALID`,
  `QC_SUPPLIER_BATCH_DUPLICATE`, `QC_SUPPLIER_BATCH_UNCHANGED`. The page calls it. Its pending attempt joins the `pending` of
  `useIncomingDecisionRecovery` (`incoming-detail.tsx:363`), and its uncertain state joins `locked` (`incoming-detail.tsx:93-94`), so
  the other writes stay closed. The page `Alert` with "Kirim Ulang" carries the attempt when the button is gone (`ui.md` Elements:
  the button needs an open lot).
- N13 (T15): `incoming-lots.tsx:75` hands the cell to `incoming-lot-quantities.tsx`, whose private `LotPlace` (`:17-31`) shows the
  place and whose `:70-71` shows a batch only when present. `receive-item.tsx:92,144` and `ReceiveDocuments` (`receive-documents.tsx:16`)
  are bound to the receive form; `StoredDocuments` (`receive-documents.tsx:68`) is read-only with `onPreview`. Change: export `LotPlace`
  and `StoredDocuments`; the cell shows "Batch belum diisi" for an open lot without a batch; the dialog renders its own read rows
  with those two components and the preview of the page. It never renders the receive form disabled (DS-M06).
- N14 (T4, T7, T20–T22, T28; L477): `docs/prd/README.md:13-17` puts the PRD file outside every track row; only the session that
  talks to the user writes it. The contract executor edits and verifies T4 and stops with its files uncommitted. The ARC holder's
  session checks `git status --short`, sets the PRD row, and makes the one T4 commit. That commit is the Contract SHA and the Fork
  SHA (`orchestrator` O5, `docs/team.md` → Worktrees). T6 and the T7 metadata commit reach the track worktrees by `git merge --ff-only`
  before the first launch. The parallel Fast change (`docs/plans/2026-12-19-qc-defect-photo-button-text.md`) is in `52a2073c0` and
  `0b56506a4`, before this plan, so both tracks inherit it.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | claude:opus-5.5 (ARC, Kujangga) | `feature/qc-receiving-final-decision` (this worktree) | T4: `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `packages/shared/src/qc/incoming/`. T6: `apps/api/src/test/setup.ts` | `apps/web/`, `apps/api/src/` except `setup.ts` in T6 |
| be | claude:opus-5.5 (BE, Kujangga) | `feature/qc-receiving-final-decision-be` | `apps/api/src/modules/application/qc/incoming/`, `apps/api/src/lib/prisma-errors.ts`, `apps/api/src/test/lib/prisma-errors.test.ts`, `apps/api/src/test/migration/qc-lot-batch-changes.migration.test.ts`, `apps/api/src/test/qc/`, `apps/api/src/test/purchase/po/reject-followup.fixture.ts`, `apps/api/src/test/purchase/po/po.reject-followup.test.ts`, `docs/reviews/2026-12-19-qc-supplier-batch-be-security.md` | `apps/web/`, `packages/`, `apps/api/prisma/`, `apps/api/src/test/setup.ts`, `docs/` except its security file |
| fe | claude:opus-5.5 (FE, Kujangga) | `feature/qc-receiving-final-decision-fe` | `apps/web/src/features/qc/incoming/`, `apps/web/src/test/qc/`, `docs/reviews/2026-12-19-qc-supplier-batch-fe-security.md` | `apps/api/`, `packages/`, `docs/` except its security file |
| docs | orchestrator (ARC) | `feature/qc-receiving-final-decision`, the merges and after them | `docs/modules/qc/final-decision/`, `docs/DESIGN.md`, Postman collection | `apps/*/src/`, `packages/` |
| qa | orchestrator (QA) | `feature/qc-receiving-final-decision`, after the records commit | `docs/qa/2026-12-19-qc-supplier-batch.md`, its review records in `docs/reviews/` | `apps/`, `packages/`, `docs/modules/` |

`docs/prd/README.md` and this plan are outside every track row (N14). Their one writer is the orchestrator session on the branch,
which holds every position. Track workers report their task rows and evidence in `worker_done`; the orchestrator copies the task
rows in order. The self-review and hand-off rows are the holder's own checks, never a copy of a worker report (`feature-plan` →
REQUIRED SKILL).

## Execution Context

- Start bundle: waived by the user on 2026-12-19 ("gunakan mode YOLO"). The DESIGN, PLAN, and CODE review loops still run.
- Execution mode: 1 (Full execution; "gunakan mode YOLO", 2026-12-19)
- Transport: orca (the second device has Orca and codex `gpt-6.3-astra`)
- Browser check (FQ06): approved by the user on 2026-12-19 ("jalankan dibrowser local juga"); it runs in QA T24 on the final commit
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
  BR1–BR47, plus AB16–AB22. Every case comes from the present README; a row of `docs/qa/2026-12-17-qc-final-decision.md`
  (AC1–AC34, BR1–BR24) is reused only when its text is unchanged (T24, T25)
- Parallel work on the branch: the Fast change "Tambah Foto" (`docs/plans/2026-12-19-qc-defect-photo-button-text.md`) is committed
  in `52a2073c0` and `0b56506a4`, before this plan (N14)
- Contract SHA: `2650f7811`
- Fork SHA (the Contract SHA; track worktrees start here, then fast-forward to the T7 commit): `2650f7811`
- Reset SHA (T6): `5b7df14eb`
- Base commit: `3a20e5205` (merge base with `origin/main`)
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): second device (2026-12-19).
  contract: `flamboyan_ridgehead` (PG18 container `erp-local-pg18`, 55441), `flamboyan_ridgehead_test` (host PG17, 5432; the
  migration test guard needs port 5432), `REDIS_DB` 7 (dev Redis 56390) and 9 (test Redis 6380), API 3220. be: worktree `ridgehead-be`,
  `flamboyan_ridgehead_be` (PG18), `flamboyan_ridgehead_be_test` (PG17, 5432), `REDIS_DB` 8 and 10, API 3232 (tests). fe: worktree
  `ridgehead-fe`, Vitest only, no database. Browser check: the contract worktree runs API 3220 and Vite 3221
  (`VITE_API_URL=http://localhost:3220`) on `flamboyan_ridgehead` (seeded)

## Handoff (2026-12-19)

The user moved the work to another device. The branch head at the hand-off is `a96cd723f`; the remote is
`https://github.com/mandalikaitdeveloper/erp-mwsh.git` (the repository moved from `erp-flamboyan`).

State:

- Done: Ready stop (twice), DESIGN review r1–r5 (`APPROVED`), PLAN review r1–r4 (`APPROVED`), `self-review ARC`, the approval
  record T28 (PRD row `planned`, `Next: ARC`). The start bundle is waived and the mode is 1 ("gunakan mode YOLO"): no approval
  stop except a flow §5 blocker. The review loops, the security gates, and verify still run. Finish: stop before push.
- T4 phase A is in progress in commit `a96cd723f` (last ledger row). Its files: `apps/api/prisma/schema.prisma` and the four
  files under `packages/shared/src/qc/incoming/`. `cd packages/shared && bun test src/qc/incoming` passed (213 tests). The
  worker stopped before its report, so the RED output of phase A is not recorded.
- Not run: `bun run --cwd packages/shared gate`, the API and web type checks, any migration. No database has the new
  table. Do not run `prisma migrate dev`: the migration follows `orchestrator` O4.

Next steps, in order:

1. Run `bun run team:whoami`. Read `AGENTS.md`, this plan (T4, N1–N4, N14), and `docs/modules/qc/final-decision/data.md` (I12–I17,
   migration 7).
2. Set up the device with `orchestrator/references/worktree-env.md`: `bun install`, `apps/api/.env` and `apps/api/.env.test`
   (gitignored), a development database and a `_test` database of this device. Deploy the present migrations to both first
   (L085). Record the names in `Execution Context` → Environment per track.
3. Finish phase A: read the diff of `a96cd723f` against N1, N2, N4 and the `api.md` request rules. Run `bunx prisma validate`
   and the shared gate.
4. Create the migration (O4): from `apps/api`, `env DATABASE_URL=<dev db> bunx prisma migrate diff --from-config-datasource
   --to-schema prisma/schema.prisma --script > prisma/migrations/<ts>_qc_lot_batch_changes/migration.sql`.
5. Phase B (N3): add the prechecks, the CHECKs of I13 and I17, the trigger of I14 on its own function, and the trigger of I15.
   Then run the T4 Verification commands.
6. Make the T4 commit with the PRD row `contract-locked`, `Next: BE, FE` (N14). It is the Contract SHA and the Fork SHA.
7. Continue with T6, T7, the track worktrees (O5), and the BE and FE workers.

Device-bound items: the Orca run `run_eb8cca34a0fd`, the review worktree `tetra-review`, and the local databases
`flamboyan_qc_lot` and `flamboyan_qc_lot_test` stay on the first device. When the new device has no Orca, ask the user for
the transport (`cli` or inline) and record it in `Execution Context`. The code reviewer stays codex `gpt-6.3-astra`, effort
high, when the new device has it; otherwise ask the user.

Open items outside this plan: the web type check and `frontend-verify` of the text-cleanup commits (`6e8a82722`,
`52a2073c0`); T2 and T3 of `docs/plans/2026-12-18-qc-check-outcome-radio.md` (paused); `release:qc-lots --apply` (waits for
the user's approval).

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
| plan-review r2 | – | codex:gpt-6.3-astra high | 1444db35e | Orca worker ctx_d38816d8fb2f | REVISE | `docs/reviews/2026-12-19-qc-supplier-batch-plan-r2.md`: 1 high, 7 medium, 2 low; all accepted |
| plan-review r3 | – | codex:gpt-6.3-astra high | df0b4fe52 | Orca worker ctx_e090d48d05e0 | REVISE | `docs/reviews/2026-12-19-qc-supplier-batch-plan-r3.md`: 5 medium, 1 low; all accepted |
| plan-review r4 | – | codex:gpt-6.3-astra high | f35be842e | Orca worker ctx_8fc590325c3c | APPROVED | `docs/reviews/2026-12-19-qc-supplier-batch-plan-r4.md`: 1 low (T15 rules), fixed after the verdict |
| self-review ARC | T5 | claude:opus-5.5 | f35be842e → this commit | plan checklist + `references/plan-checks.md` greps | 0 | Every task has Owner, skill, rules, Verification; hand-off order; status commits T28, T4, T20, T21, T22 have rows (L477). L148: the constraint list of `qc-lot-quality.migration.test.ts:342-348` filters by name, and I14 has its own function, so no exact list changes. L228: no path in two track rows. L103: every listed component file exists. L121: no field becomes required. L167: the gate's two write paths and their callers are in N7 and N8 |
| approval record | T28 | claude:opus-5.5 | 5e709b405 → this commit | PRD row and Execution Context | 0 | Start bundle waived ("gunakan mode YOLO"), mode 1; PRD row `planned`, `Next: ARC`; the module docs already name this plan (no placeholder) |
| T4 phase A (interrupted) | T4 | claude:opus-5.5 (Orca worker ctx_2422f399845e) | 3735c9499 → this commit | `cd packages/shared && bun test src/qc/incoming` | 0 | Stopped by the user's push request before the checkpoint. Committed as work in progress: schema (`QCLot` unique key, `QCLotBatchChange`), shared batch schema, PATCH request, optional `batch_changes`, `isLotBatchOpen`, and their tests (213 pass). Not done: the worker's shared gate and API type check results, the RED evidence record, the migration file, phase B. Next session: finish phase A checks, create the migration (O4), run phase B; the T4 commit on top of this one is the Contract SHA |
| T4 | T4 | claude:opus-5.5 (ARC, second device, inline) | a96cd723f → this commit | RED at 3735c9499 source: `cd packages/shared && bun test src/qc/incoming`; GREEN: same; `bunx prisma validate`; `migrate diff` (O4) then phase B by hand; `migrate deploy` and `migrate status` on `flamboyan_ridgehead`; `prisma generate`; `migrate deploy` on `flamboyan_ridgehead_test`; `bun run test:migration`; `bun run --cwd packages/shared gate`; `bun run check:parity`; `bun run --cwd apps/api build`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` | 0 (test:migration 1) | RED: 2 test files fail to load (`isLotBatchOpen`, `QC_SUPPLIER_BATCH_MAX_LOTS` not exported), 123 pass. GREEN: 213 pass. Shared gate 2642 pass. Migration `20261219090000_qc_lot_batch_changes`: the generated SQL minus four `DROP INDEX` lines of SQL-only indexes (drift of the diff, not of this change); prechecks of I12 and I17; CHECKs I13, I17; triggers I14 and I15 on their own functions, error prefix = constraint name for `isPrismaCheckViolationOn`. Regex probe on PG18: 12 values as `data.md` I17 expects. `test:migration` on PG17: 666 pass, 1 fail = BR21 of `shipment-arrival.migration.test.ts` (PostgreSQL 18 error code, known in PR #995, not this change). Parity 0 warn; typecheck 3/3. PRD row `contract-locked`, `Next: BE, FE` |
| T6 | T6 | claude:opus-5.5 (ARC, inline) | 2650f7811 → this commit | probe `/tmp/qc-supplier-batch/reset-probe.test.ts` (one `qc_lot_batch_changes` row, then `resetDatabase`); `bun run --cwd apps/api test src/test/qc/incoming/incoming.receive.test.ts src/test/qc/reset-database.test.ts`; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` | 0 | Probe before the edit: fail (the lot FK restricts the reset); after: 1 pass. Suites: 27 pass, 0 fail. Typecheck exit 0 (the run without `NODE_OPTIONS` aborted, L067). `qc_lot_batch_changes` joins the `TRUNCATE` before `qCLot.deleteMany`. This commit is the Reset SHA |
| T7 | T7 | claude:opus-5.5 (ARC, inline) | 5b7df14eb → this commit | `git worktree add` at `2650f7811` for `-be` and `-fe`; `worktree-env.md` in `ridgehead-be` (`migrate deploy` on both databases, `prisma generate`) | 0 | Contract SHA = Fork SHA `2650f7811`, Reset SHA `5b7df14eb`; both track worktrees fast-forward to this commit before the first launch (N14). Message to BE and FE (Kujangga): both SHAs. ARC pauses until T20 |
| T8 | T8 | claude:opus-5.5 (BE, Kujangga; Orca ctx_77f717c7019b) | d40eb5d7b → 2b080d843 | `bun run --cwd apps/api test:migration`; `bun run --cwd apps/api test src/test/qc/reset-database.test.ts`; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`; `bun run check:parity` | 1 / 0 / 0 / 0 | New migration test 9 pass (prechecks of I12 and I17 by message, old lots equal by id, I12–I17 by constraint or trigger name, catalog of both indexes in column order and both triggers); RED on a broken migration copy: 7 fail. Reset cases RED on `qc_lot_batch_changes_lot_id_fkey`, then 4 pass. test:migration exit 1 only from the known BR21 case of `shipment-arrival.migration.test.ts:264` (23001 vs 23503, L358). Orchestrator read the test file and the reset diff (0 removed lines) |
| T9 | T9 | claude:opus-5.5 (BE, Kujangga; Orca ctx_453203b4e06f) | 2b080d843 → dcaacd620 | `bun run --cwd apps/api test src/test/qc/incoming/incoming.supplier-batch.test.ts src/test/lib/prisma-errors.test.ts`; two break runs; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`; `bun run check:parity`; regression `bun run --cwd apps/api test src/test/qc/incoming` | 0 (RED 1) | RED: 2 files fail to load. GREEN: 43 pass. Breaks: the default predicate fails the slug-collision case; no in-lock replay fails the identical race. Gate 0 error 0 warn, arch 74 pass. Regression 535 pass. Orchestrator read the service: no `await` in a loop, tagged raw SQL with `unnest`, every lot of the items locked with `lockLots`, the settleMutation default unchanged |
| T10 | T10 | claude:opus-5.5 (BE, Kujangga; Orca ctx_4bd64606d9c2) | dcaacd620 → 6f4e892d3 | `bun run --cwd apps/api test src/test/qc/incoming/incoming.supplier-batch.routes.test.ts`; `bun run --cwd apps/api typecheck`; `bun run --cwd apps/api build`; `bun run --cwd apps/web typecheck`; `bun run --cwd apps/api gate`; `bun run check:parity` | 0 (RED 1) | RED: 17 fail, 2 pass (401 before routing; the 404 case then proved by a break run). GREEN: 19 pass. Break of the replay log guard: 2 logs, fail. Gate 0/0, arch 74 pass, parity 0/0, regression 51 pass. Orchestrator read the route (requirePerm → param → body limit → strict json) and the controller (logActivity only when not replayed, sendSuccess 200) |
| T11 | T11 | claude:opus-5.5 (BE, Kujangga; Orca ctx_53e7312364b4) | 6f4e892d3 → 79add1508 | `bun run --cwd apps/api test src/test/qc/incoming/incoming.final-decision.test.ts src/test/qc/incoming/incoming.decision-hold.test.ts src/test/qc/incoming/incoming.supplier-batch-read.test.ts src/test/qc/penyerahan/penyerahan.receive.test.ts`; regression `bun run --cwd apps/api test src/test/qc src/test/purchase/po src/test/golden src/test/forecast/rm/anchor-group`; `bun run --cwd apps/api gate`; `bun run check:parity` | 0 (RED 1; regression 1 then fixed) | RED: 61 pass, 9 fail. GREEN: 70/70. Regression 2762 pass, 19 fail all in `incoming.supplier-batch.routes.test.ts` (the new fixture default batch), fixed with the explicit null of N8: 19/19. Gate 0, parity 0. The four held-lock races pass before and after (regression guards with `waitForLockWaiters(2)`). Orchestrator read the gate placement: after the lock and state checks, before any number or posting; stored photos are discarded on the refusal |
| T12 security | T12 | claude:opus-5.5 (BE; Orca ctx_fdf0f4e24b09) | 79add1508 → 6992ef8bb | backend-security-review over `d40eb5d7b..79add1508` and `2650f7811`; typecheck; T9–T11 files; gate; parity | 0 | `docs/reviews/2026-12-19-qc-supplier-batch-be-security.md`: BE-SEC-01 medium (history take 20 not in SQL), BE-SEC-02 low (replay key check). Both accepted by the orchestrator |
| T12 continuation | T12 | claude:opus-5.5 (BE; Orca ctx_dd5a25e0b8f4) | 6992ef8bb → 290b52900 | `bun run --cwd apps/api test src/test/qc/incoming/incoming.supplier-batch-read.test.ts`; break run of `incoming.supplier-batch.routes.test.ts`; gate; parity; 7 task files; regression `src/test/qc src/test/purchase/po src/test/golden src/test/forecast/rm/anchor-group` | 0 (RED 1) | BE-SEC-01 fixed in 9450a9e4e: one tagged `unnest … CROSS JOIN LATERAL … LIMIT 20`; RED "no LIMIT", GREEN 7 pass. BE-SEC-02 closed as no defect: `assertPurchaseCategory(…, "receive")` checks read and receive (`qc.shared.ts:77`); break run 403 → 200 fails. Regression 2782 pass, 0 fail |
| self-review BE | T12 | claude:opus-5.5 (BE holder session, orchestrator) | 290b52900 | `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck`; `bun run --cwd apps/api test` on the T8–T11 files and `reset-database.test.ts`; `bun run --cwd apps/api test:migration` | 0 / 0 / 1 | Typecheck 0; 137 pass, 0 fail; test:migration 675 pass, 1 fail = known BR21 (L358). Evidence file read: 0 open findings, Status PASS. Holder verified BE-SEC-02 at `qc.shared.ts:75-80` and the LATERAL query at `incoming-read.shared.ts:119-133` |
| review-CODE be | r1 | codex:gpt-6.3-astra high (3 slices) | 290b52900 | Orca ctx_b98b6ebd1a11, ctx_d37fe1f39d4b, ctx_8beb06e2c774 | REVISE (open high 1, medium 5) | `docs/reviews/2026-12-19-qc-supplier-batch-code-be-r1.md`: 15 findings; BE1-04 (high, supplier category lock) rejected for this change with evidence (no QC command takes `SUPPLIER_CATEGORY`) and recorded as a cross-module follow-up; BE1-07 accepted risk; the rest accepted |
| contract fix | BE1-01, BE1-02 | claude:opus-5.5 (ARC, inline) | 5b7df14eb.. → 87b9ad79e | `cd packages/shared && bun test src/qc/incoming` (RED 1 fail, GREEN 214 pass); `bunx prisma validate`; `migrate diff` (no new statement); `bun run --cwd packages/shared gate` (2643 pass); `bun run check:parity` | 0 | `lot_slug: refuseNulCharacter(StockSlugSchema)`; `QCLotBatchChange` key and index `map` names equal to the migration. Merged into the be track (6279f19e3) |
| CODE fix be r1 | BE1-01, 03, 05, 06, 08–15 | claude:opus-5.5 (BE; Orca ctx_68a3474a2ab6) | 6279f19e3 → 2e48bb01f | per finding RED/GREEN or break runs; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`; `bun run --cwd apps/api test src/test/qc src/test/purchase/po src/test/golden src/test/forecast/rm/anchor-group`; `test:migration`; `check:parity` | 0 (test:migration 1 = BR21) | Commits 0332a536e, de48d5891, 7a42bc8f0, 593804260, 7b24400f3, 22bfd473f, 2e48bb01f. Mapper matches the quoted index name in German, French, Indonesian messages; real audit-key race on a second connection; detail in one read-only RepeatableRead snapshot (torn read RED, then GREEN); races assert deltas and RM stock. Regression 2785 pass. Open test gap: the I12 fallback and slug-collision service cases are removed with the Prisma proxy (driver shapes stay in the mapper test) |
| review-CODE be | r2 | codex:gpt-6.3-astra high | 2e48bb01f | Orca ctx_844d5aefe66f (delta, apps/api + packages) | REVISE (open medium 1) | `docs/reviews/2026-12-19-qc-supplier-batch-code-be-r2.md`: r1 fixes confirmed; BE2-01 (lost T9 service checks of the slug P2002 and the I12 mapping) and BE2-02 (non-null assertions) accepted |
| CODE fix r2 | T13 (BE2-01, BE2-02) | claude:opus-5.5 | 2e48bb01f -> 7f713ef4c | gate; test src/test/qc/incoming (574); check:parity; break proofs r2-break1/2 | 0; 0; 0; 1 then 0 | /tmp/qc-supplier-batch/be/r2-*.log |
| review-CODE be r3 | T13 delta 2e48bb01f..7f713ef4c | codex:gpt-6.3-astra high | 7f713ef4c | static review | REVISE: BE3-01 medium, BE3-02 low, both accepted | docs/reviews/2026-12-19-qc-supplier-batch-code-be-r3.md |
| CODE fix r3 | T13 (BE3-01, BE3-02) | orchestrator claude:opus-5.5 | 7f713ef4c -> 2b41269c4 | supplier-batch test; mutation r3-break (old case passes, new fails); api gate; test src/test/qc/incoming | 32 pass; 1 pass / 1 fail; 0; 574 pass | /tmp/qc-supplier-batch/be/r3-*.log |
| review-CODE be | r4 | codex:gpt-6.3-astra high | 2b41269c4 | Orca ctx_95111a835d6a (delta, one test file) | APPROVED | `docs/reviews/2026-12-19-qc-supplier-batch-code-be-r4.md`: no findings; the be loop closes at 2b41269c4 |
| hand-off be | T13, T20 | claude:opus-5.5 (BE then ARC, Kujangga, orchestrator session) | 2b41269c4 → this merge | `git merge --no-ff` of `feature/qc-receiving-final-decision-be` (no conflict); `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` | 0 | BE track APPROVED (r4). First track merge (T20): ends the ARC pause of T7; PRD row `Next: FE`. Records r2–r4 in `docs/reviews/` |

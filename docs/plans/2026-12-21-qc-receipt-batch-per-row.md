# Plan: supplier batch per box line, and an internal batch number for goods without a batch

Date: 2026-12-21 · Branch: `feature/qc-receipt-batch-per-row` (flow §2.0, from `origin/main` `ed062d6ff`) · Tier: Full
Modules: [qc/final-decision](../modules/qc/final-decision/README.md)

## Change brief

- `Terima Fisik` asks the supplier batch on each box line. The lines of one item with one batch form one lot (README BR54); the
  batch stays optional (BR55). "Tambah batch" goes.
- "Tidak ada batch" on a line gives it the internal batch number of the Incoming, `SJ-YYMM-<IMP|LCL>-NNN` (BR56–BR58). One number per
  Incoming, suggested by the server, editable, and unique over all Incomings: a taken number is refused with a new suggestion (BR59).
- A lot with that number has the mark "Tanpa batch supplier" on the screens and prints (BR60). "Ubah Terima Fisik" can give the number to
  an open lot without a batch (BR61) and replace it with a supplier batch later (BR62).
- Design: [ui.md](../modules/qc/final-decision/ui.md) → "Terima Fisik dialog (change 2026-12-21, planned)", "Ubah Terima Fisik dialog
  (change 2026-12-21, planned)", the "Change 2026-12-21" notes, the prints row, the permission rows;
  [api.md](../modules/qc/final-decision/api.md) → "Internal batch number (change 2026-12-21, planned)" and the two error codes;
  [data.md](../modules/qc/final-decision/data.md) → the three new columns, I18–I21, "Normalization (change 2026-12-21)", migration 8;
  [flow.md](../modules/qc/final-decision/flow.md) → "Internal batch number". Reviews: `docs/reviews/2026-12-21-qc-receipt-batch-per-row-design-r*.md`.
- Non-goals: a lot with two batches; a split or merge of a lot after the receipt; a required batch at `Terima Fisik`; batch stock in
  inventory; a change of the BA number or the other QC numbers; a batch on the count lines.

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA (`docs/team.md` → Hand-offs).

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Kujangga | T1–T3 | Ready stop passed (2026-12-21); SA hand-off note in README `## Ready` | ARC (Kujangga) |
| ARC | Kujangga | T4–T7, T21–T24 | `self-review ARC` row; approval record; contract SHA with the shared gate, `test:migration`, and both app type checks green, PRD row `contract-locked`; SHA record. Records: each track merge with its ledger row; module docs `implemented`, PRD `qa`, Postman | BE, FE (Kujangga); after T24: QA (Kujangga) |
| BE | Kujangga | T8–T14 | `be` tasks in the ledger, affected tests and API type check green, security evidence file, track CODE review `APPROVED` | ARC (Kujangga) |
| FE | Kujangga | T15–T20 | `fe` tasks in the ledger, affected tests and web type check green, security evidence file, track CODE review `APPROVED` | ARC (Kujangga) |
| QA | Kujangga | T25–T28 | Full gate baseline, CODE branch review `APPROVED`, QA report PASS, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit, in the QA session (`docs/team.md` → Hand-offs,
`orchestrator` O7). It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/qc/final-decision/README.md` (BR54–BR62, AC75–AC88 (AC88 from the DESIGN review r1), AB27–AB31), `docs/modules/qc/final-decision/ui.md` (change 2026-12-21 parts) | `feature-discovery`, `module-documentation` | – | Ready stop recorded on 2026-12-21 (done before this plan, `6e76f22fc`, `9067473f5`) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`: every BR54–BR62 has an AC, every AC75–AC88 has a screen or `-`, every new Elements row names its data, endpoint, key, and AC | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off note in README `## Ready`, next ARC (Kujangga). SA stops | T2 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` on the final plan commit of the PLAN review loop: plan checklist, every endpoint has a consumer, `references/plan-checks.md` greps | T3 |
| T6 | docs | ARC | docs (approval) | this plan (`Execution Context`: execution mode and the start bundle answer), `docs/prd/README.md` (the row: `planned`, the plan link, `Next: ARC`), `docs/modules/qc/final-decision/` (each `planned` of the change names this plan) | `feature-plan` | – | After the PLAN review `APPROVED` and the start bundle. One commit `docs(plan): qc receipt batch per row approved` before any contract file changes (`feature-plan` step 9). `rg -n -F "2026-12-21 (batch per box line" docs/modules/qc/final-decision` shows the plan path on each status line | T5 |
| T4 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<ts>_qc_internal_batch/migration.sql`, `packages/shared/src/qc/incoming/incoming.schema.ts`, `packages/shared/src/qc/incoming/incoming.schema.test.ts`, `packages/shared/src/qc/penyerahan/penyerahan.schema.ts`, `packages/shared/src/qc/penyerahan/penyerahan.schema.test.ts`, `docs/prd/README.md` (the row: `contract-locked`, `Next: BE, FE`) | `backend-database`, `backend-endpoint`, `backend-testing` | D01, D02, D11, D13, H01, H02, H06, S06, S10, S17 | One contract-lock commit (L111), in the two phases of `orchestrator` O4 (see N1, N2). `bun run --cwd packages/shared gate`; `bun run --cwd packages/shared test src/qc/incoming/incoming.schema.test.ts src/qc/penyerahan/penyerahan.schema.test.ts` (fails first: AC87 forms, the duplicate key with the mark, the line union of the batch request, the suggestion query); `bun run --cwd apps/api test:migration`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` (L247) | T6 |
| T7 | contract | ARC | hand-off | this plan (`Execution Context`: Contract SHA, Fork SHA, environment per track) | none (hand-off) | – | One metadata commit `docs(plan): record contract SHAs`. Message to BE and FE (Kujangga) with the SHA. ARC stops until the first track hand-off (T21) | T4 |
| T8 | be | BE | tests (database) | `apps/api/src/test/migration/qc-internal-batch.migration.test.ts`, `apps/api/src/test/qc/qc.fixture.ts` | `backend-database`, `backend-testing` | D01, D13, T01, L148 | `bun run --cwd apps/api test:migration`: the test runs the real `migration.sql` on a scratch schema, as `apps/api/src/test/migration/qc-lot-batch-changes.migration.test.ts` does. Old rows keep their values and get `false` or NULL. Then I18 (a second Incoming with the same number fails), I19 (an update of a set number fails; NULL to a value passes; NULL to a value equal to an unmarked lot's batch fails), I20 (a marked lot with another text, a marked lot with NULL, an unmarked lot equal to the Incoming number, an update of `incoming_id`: each fails), I21 (both marks; a marked value other than the Incoming number: each fails); `bun run --cwd apps/api typecheck` | T7 |
| T9 | be | BE | service (receive) | `apps/api/src/modules/application/qc/incoming/incoming.receive.service.ts`, `apps/api/src/modules/application/qc/incoming/internal/incoming-receive.shared.ts`, `apps/api/src/modules/application/qc/internal/qc.shared.ts`, `apps/api/src/modules/application/qc/incoming/internal/incoming-internal-batch.shared.ts` (new), `apps/api/src/test/qc/incoming/incoming.receive.test.ts`, `apps/api/src/test/qc/incoming/incoming.internal-batch.test.ts` (new) | `backend-endpoint`, `backend-database`, `backend-testing` | A04, A08, D03, D04, D09, D12, D13, D14, E01, E02, S10, S11, T01, T07, T08 | `bun run --cwd apps/api test src/test/qc/incoming/incoming.receive.test.ts src/test/qc/incoming/incoming.internal-batch.test.ts` (fails first): AC75, AC76 (lots and box lines), AC77, AC78 (two items, one number, the mark), AC80 (taken number: 400 `QC_INTERNAL_BATCH_TAKEN` at `internal_batch_number`, no lot, no stock, no receipt), AC81 and AB28 (two receives of two POs of `IMPORT` suppliers in parallel: one stores, one 400; a receive against an "Ubah Terima Fisik" save of another Incoming), AC82, AB31 (replay after the number is taken; same key with another number or mark: 409; a pre-change request keeps its hash), ASSUMPTION 3 (422 from the shared rule); `bun run --cwd apps/api typecheck`. See N3, N4 | T8 |
| T10 | be | BE | endpoint (suggestion) | `apps/api/src/modules/application/qc/incoming/incoming.route.ts`, `apps/api/src/modules/application/qc/incoming/incoming.controller.ts`, `apps/api/src/modules/application/qc/incoming/incoming.service.ts`, `apps/api/src/test/qc/incoming/incoming.internal-batch-suggestion.routes.test.ts` (new) | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, H02, H03, H05, R002, S01, S05, T02, T11 | `bun run --cwd apps/api test src/test/qc/incoming/incoming.internal-batch-suggestion.routes.test.ts` (fails first): 401; 403 without `qc:incoming:receive`, without PO category `read`, without `receive` (AB30); 404 for an unknown slug; AC78 (`SJ-2612-IMP-001`, `stored: false`); AC79 (`SJ-2612-LCL-005` after `-004`; `SJ-2701-LCL-001` for 02/01/2027); the stored number with `stored: true` after a receive; 422 without `received_on` before the receipt; a typed `SJ-2612-IMP-050` makes `-051`; `SJ-2612-IMP-GDG1` and `0009` (counts 9) beside `009`; two saves across a 16-digit suffix (exact `numeric`); `number: null` when the next value passes 100 characters; `bun run --cwd apps/api typecheck`. See N5 | T9 |
| T11 | be | BE | service (batch change) | `apps/api/src/modules/application/qc/incoming/incoming.supplier-batch.service.ts`, `apps/api/src/modules/application/qc/incoming/internal/incoming-internal-batch.shared.ts`, `apps/api/src/test/qc/incoming/incoming.supplier-batch.test.ts`, `apps/api/src/test/qc/incoming/incoming.supplier-batch.routes.test.ts` | `backend-endpoint`, `backend-database`, `backend-auth`, `backend-testing` | A04, D09, D12, D13, D14, E01, E02, S05, S10, S11, T01, T07, T08 | `bun run --cwd apps/api test src/test/qc/incoming/incoming.supplier-batch.test.ts src/test/qc/incoming/incoming.supplier-batch.routes.test.ts` (fails first): AC84 (new number `SJ-2612-IMP-002`, history `- → …` with `new_internal`), AC85 (stored number reused, no new number), AC86 (supplier batch replaces the number, mark goes, history `old_internal`; after the decision 400 `QC_STATE_INVALID`), `QC_INTERNAL_BATCH_FIXED`, a marked line on a lot with a supplier batch (400 `QC_STATE_INVALID`), ASSUMPTION 4 (`QC_SUPPLIER_BATCH_DUPLICATE` at the line), ASSUMPTION 3 both ways (a first number equal to a closed lot's supplier batch of another item: at `internal_batch_number`; a typed batch equal to the stored or the new number: at the line, also when it equals the stored text of the lot; a marked line on a lot of an item that already has the number: at `lots[i].supplier_batch_absent`), a supplier batch on a marked lot with the swap write (I20 holds), the hash rules, AB27 (taken number), AB29 (both fields: 422), the existing AC51–AC57 cases still green; `bun run --cwd apps/api typecheck`. See N6 | T10 |
| T12 | be | BE | read | `apps/api/src/modules/application/qc/incoming/internal/incoming-read.shared.ts`, `apps/api/src/modules/application/qc/penyerahan/penyerahan.service.ts`, `apps/api/src/test/qc/incoming/incoming.supplier-batch-read.test.ts`, `apps/api/src/test/qc/penyerahan/penyerahan.receive.test.ts` | `backend-endpoint`, `backend-testing` | D09, H06, T01 | `bun run --cwd apps/api test src/test/qc/incoming/incoming.supplier-batch-read.test.ts src/test/qc/penyerahan/penyerahan.receive.test.ts` (fails first): AC83 (`internal_batch_number`, `supplier_batch_internal`, `from_internal` and `to_internal` in the detail; the final decision of the marked lot passes the batch gate); the `Penyerahan` detail and lots give `supplier_batch_internal`; an old lot gives `false`; no extra query per lot (D09: the existing query count assertion stays); `bun run --cwd apps/api typecheck` | T11 |
| T13 | be | BE | self-review | `docs/reviews/2026-12-21-qc-receipt-batch-per-row-be-security.md` | `backend-security-review` | – | The BE worker writes the security evidence file and reports its test and type check output in `worker_done`. The BE holder's session reads it, runs `bun run --cwd apps/api typecheck` and the affected tests on the track head, and writes the `self-review BE` row before T14. No full gate here | T12 |
| T14 | be | BE | hand-off | – | none (hand-off) | – | Track `feature/qc-receipt-batch-per-row-be` with its CODE review loop `APPROVED`; message to ARC (Kujangga). BE stops | T13 |
| T15 | fe | FE | api-client, form logic | `apps/web/src/features/qc/incoming/incoming-forms.ts`, `apps/web/src/features/qc/incoming/incoming.service.ts`, `apps/web/src/features/qc/incoming/incoming.queries.ts`, `apps/web/src/features/qc/incoming/use.incoming.ts`, `apps/web/src/test/qc/incoming/incoming-forms.test.ts`, `apps/web/src/test/qc/incoming/incoming.service.test.ts`, `apps/web/src/test/qc/incoming/use.incoming-internal-batch.test.tsx` (new) | `frontend-api-client`, `frontend-forms`, `frontend-testing` | FA02, FD01, FD05, FF01, FQ01, FQ07, FT02 | `bun run --cwd apps/web test:logic src/test/qc/incoming/incoming-forms.test.ts src/test/qc/incoming/incoming.service.test.ts src/test/qc/incoming/use.incoming-internal-batch.test.tsx` (fails first): the grouping of AC75, AC76, AC77 (rows per item and batch in first-line order, `supplier_batch_absent` rows, `internal_batch_number` only with a marked line); the rest line copies the batch and the mark (BR29, ui.md); the over-receipt reason per item is sent on each row of the item; 20 lines per item; the lot count and the refusal at 101 lots (AC88); the map from (request row, packing index) to the visible line; the suggestion service with the exact call list (one GET with `received_on`); `bun run --cwd apps/web typecheck`. See N7 | T7 |
| T16 | fe | FE | form, ui (Terima Fisik) | `apps/web/src/features/qc/incoming/components/receive-item.tsx`, `apps/web/src/features/qc/incoming/components/incoming-receive-dialog.tsx`, `apps/web/src/features/qc/incoming/components/receive-documents.tsx`, `apps/web/src/features/qc/incoming/components/receive-internal-batch.tsx` (new), `apps/web/src/test/qc/incoming/incoming-receive-dialog.test.tsx`, `apps/web/src/test/qc/incoming/incoming-receive-outcome.test.tsx`, `apps/web/src/test/qc/qc.fixtures.ts` | `frontend-design`, `frontend-ui`, `frontend-forms`, `frontend-testing` | DS-F03, DS-M01, DS-N01, FF02, FF06, FS12, FU04 | `bun run --cwd apps/web test:ui src/test/qc/incoming/incoming-receive-dialog.test.tsx src/test/qc/incoming/incoming-receive-outcome.test.tsx` (fails first): a batch field and "Tidak ada batch" on each line, no "Tambah batch" (AC75); the field "Nomor tanpa batch" shows once with `SJ-2612-IMP-001` and the checked lines show it with "Tanpa batch supplier" (AC78); a changed date reads again unless edited; a read failure shows "Saran nomor gagal dimuat." with "Coba Lagi"; 400 `QC_INTERNAL_BATCH_TAKEN` shows "Nomor SJ-2612-IMP-001 sudah dipakai", fills `-002`, focuses the field (AC80); 101 characters at the field (AC82); "Batch sama dengan nomor tanpa batch"; the lot summary "2 lot"; "Maksimal 100 lot per Terima Fisik" (AC88); a server error on the second packing line of a grouped row shows at the third visible line (AC76 layout); an uncertain save resends the identical grouped body (same key, versions, files) after a detail refresh and reopens with the visible lines; a `null` suggestion leaves the field empty with "Ketik nomor tanpa batch."; after a sure 409 `STALE_VERSION` the dialog waits for the fresh detail and the next send carries its PO version (AB28); AC26 and AC27 still green; `bun run --cwd apps/web typecheck` | T15 |
| T17 | fe | FE | form, ui (Ubah Terima Fisik) | `apps/web/src/features/qc/incoming/components/incoming-batch-dialog.tsx`, `apps/web/src/features/qc/incoming/components/incoming-batch-part.tsx`, `apps/web/src/features/qc/incoming/incoming-supplier-batch-form.schema.ts`, `apps/web/src/features/qc/incoming/use.incoming-supplier-batch.ts`, `apps/web/src/test/qc/incoming/incoming-batch-dialog.test.tsx`, `apps/web/src/test/qc/incoming/incoming-supplier-batch-form.schema.test.ts`, `apps/web/src/test/qc/incoming/use.incoming-supplier-batch.test.tsx` | `frontend-design`, `frontend-forms`, `frontend-ui`, `frontend-testing` | DS-M01, DS-M03, FF02, FF06, FS12, FQ07 | `bun run --cwd apps/web test:logic src/test/qc/incoming/incoming-supplier-batch-form.schema.test.ts src/test/qc/incoming/use.incoming-supplier-batch.test.tsx` and `bun run --cwd apps/web test:ui src/test/qc/incoming/incoming-batch-dialog.test.tsx` (fail first): the checkbox only on an open lot without a batch or with the mark (AC84); the stored number as text with no field (AC85); unchecking a marked lot asks "Batch supplier wajib diisi" and sends the typed batch (AC86); the payload has `supplier_batch_absent` and `internal_batch_number` only when the Incoming has none; `QC_INTERNAL_BATCH_TAKEN` as in T16; `QC_INTERNAL_BATCH_FIXED` and `stored: true` reload the number as text and keep the other entries; `QC_SUPPLIER_BATCH_DUPLICATE` at the field named by lot slug (`supplier_batch` or the `supplier_batch_absent` checkbox); AC51–AC57 with the replaced assertions of README "Rules that this change replaces"; `bun run --cwd apps/web typecheck` | T16 |
| T18 | fe | FE | ui (detail, history, Penyerahan, prints) | `apps/web/src/features/qc/incoming/components/incoming-lot-quantities.tsx`, `apps/web/src/features/qc/incoming/components/incoming-history-row.tsx`, `apps/web/src/features/qc/incoming/components/incoming-lot-work.tsx`, `apps/web/src/features/qc/incoming/prints/arrival-print.ts`, `apps/web/src/features/qc/incoming/prints/lot-document.ts`, `apps/web/src/features/qc/penyerahan/components/penyerahan-detail.tsx`, `apps/web/src/features/qc/penyerahan/penyerahan-print.ts`, `apps/web/src/test/qc/incoming/incoming-detail.test.tsx`, `apps/web/src/test/qc/incoming/arrival-print.test.ts`, `apps/web/src/test/qc/incoming/lot-label-print.test.ts`, `apps/web/src/test/qc/incoming/quality-report-print.test.ts`, `apps/web/src/test/qc/penyerahan/penyerahan-receive.test.tsx`, `apps/web/src/test/qc/penyerahan/penyerahan-print.test.ts` | `frontend-ui`, `print-report`, `frontend-testing` | DS-O03, FU04, FS05 | `bun run --cwd apps/web test:ui src/test/qc/incoming/incoming-detail.test.tsx src/test/qc/penyerahan/penyerahan-receive.test.tsx` and `bun run --cwd apps/web test:logic src/test/qc/incoming/arrival-print.test.ts src/test/qc/incoming/lot-label-print.test.ts src/test/qc/incoming/quality-report-print.test.ts src/test/qc/penyerahan/penyerahan-print.test.ts` (fail first): AC83 (the badge in "Lot / Batch", no "Batch supplier belum diisi" on the step box); the history rows with "(Tanpa batch supplier)"; the `Penyerahan` badge; each print shows "SJ-2612-IMP-001 (Tanpa batch supplier)" and escapes it; a supplier batch prints as before; `bun run --cwd apps/web typecheck` | T17 |
| T19 | fe | FE | self-review | `docs/reviews/2026-12-21-qc-receipt-batch-per-row-fe-security.md` | `frontend-security-review` | – | Affected tests and `bun run --cwd apps/web typecheck` green; every `ui.md` Elements row and permission line of the change checked against the components (L230); `bun run check:parity`. The FE worker writes the evidence file and reports its output in `worker_done`; the FE holder's session reruns the affected tests and the type check on the track head and writes the `self-review FE` row before T20 | T18 |
| T20 | fe | FE | hand-off | – | none (hand-off) | – | Track `feature/qc-receipt-batch-per-row-fe` with its CODE review loop `APPROVED`; message to ARC (Kujangga). FE stops | T19 |
| T21 | docs | ARC | docs (first track merge) | this plan (ledger row `hand-off <track>`), `docs/prd/README.md` (the row: `Next`) | `orchestrator` | – | Runs at the first track hand-off, T14 or T20. The ARC session merges that track into the branch with `git merge --no-ff`; one commit with the ledger row and the PRD `Next`. After a BE merge: `bun run --cwd apps/api typecheck`. After an FE merge: `bun run --cwd apps/web typecheck` | T7 |
| T22 | docs | ARC | docs (last track merge) | this plan (ledger row `hand-off <track>`), `docs/prd/README.md` (the row: `built`, `Next: ARC`) | `orchestrator` | – | Merges the last track; one commit with the ledger row and the PRD row `built`. `bun scripts/check-parity.ts --strict`; `bun run --cwd apps/api typecheck`; `bun run --cwd apps/web typecheck` | T14, T20, T21 |
| T23 | docs | ARC | docs | `docs/modules/qc/final-decision/`, `docs/prd/README.md` (the row: `qa`, `Next: QA`), `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | – | The change rows `implemented`; PRD row `qa`; Postman: `GET /qc/incoming/:slug/internal-batch-suggestion`, the receive body with `internal_batch_number` and `supplier_batch_absent`, the batch change body with a marked line, the 400 `QC_INTERNAL_BATCH_TAKEN` example; `bun run --cwd apps/api postman:validate`; committed before the CODE branch review | T22 |
| T24 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit to QA (Kujangga). ARC stops | T23 |
| T25 | qa | QA | black box | `docs/qa/2026-12-21-qc-receipt-batch-per-row.md` → Black box | `frontend-testing`, `backend-testing` | – | Runs after the full gate baseline and the CODE branch review `APPROVED`. One case per AC75–AC88 clause and AB27–AB31, plus the re-run of AC26, AC27, AC51, AC52, AC57 (README QA scope). Each row records its evidence on the final commit | T24 |
| T26 | qa | QA | white box | `docs/qa/2026-12-21-qc-receipt-batch-per-row.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | Same entry condition as T25. White box BR54–BR62, each row with `path:line` and its test name on the final commit. Both security evidence files PASS | T24 |
| T27 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`; QA final review round `APPROVED` | T25, T26 |
| T28 | qa | QA | hand-off | `docs/qa/2026-12-21-qc-receipt-batch-per-row.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish`; end stop to the user (finish: stop before push) | T27 |

### AC map (L007, L217, L268)

"API" is `bun test`, "UI" is a rendered Vitest case, "logic" is a Vitest logic case, "shared" is `packages/shared`.

| AC | Clause | Task and test |
|---|---|---|
| AC75 | Two batches give two lots of 500 Pcs, each with its box line and batch | T15 logic (rows); T9 API |
| AC75 | The form has no "Tambah batch"; each line has a batch field | T16 UI |
| AC76 | "B-2411" lot of 750 with two box lines (10 and 20), "B-2412" lot of 250; Jumlah diterima 1.000 | T15 logic; T9 API |
| AC77 | Two lines without a batch give one lot of 1.000 without a batch | T15 logic; T9 API |
| AC77 | Its final decision is still refused (BR43) | T12 API |
| AC78 | The suggestion is `SJ-2612-IMP-001` | T10 API |
| AC78 | The field shows once; the checked line shows the number with the badge | T16 UI |
| AC78 | A checked line of a second item gets the same number; both lots have the mark | T9 API; T16 UI |
| AC79 | `SJ-2612-LCL-005` after `-004`; `SJ-2701-LCL-001` for 02/01/2027 | T10 API |
| AC80 | A taken number: 400 `QC_INTERNAL_BATCH_TAKEN` at the field; no lot, no stock | T9 API |
| AC80 | The field shows "Nomor SJ-2612-IMP-001 sudah dipakai", then `SJ-2612-IMP-002` | T16 UI |
| AC81 | Two parallel receives: one stores, the other gets 400 | T9 API |
| AC82 | A changed value `SJ-2612-IMP-GDG1` is stored with the mark | T9 API; T16 UI |
| AC82 | 101 characters: "Batch supplier maksimal 100 karakter" | T4 shared; T16 UI |
| AC83 | The detail gives `internal_batch_number` and `supplier_batch_internal`; the final decision passes the gate | T12 API |
| AC83 | "Lot / Batch" shows the badge | T18 UI |
| AC84 | Ubah Terima Fisik gives `SJ-2612-IMP-002` and the history row `- → SJ-2612-IMP-002` | T11 API; T17 UI |
| AC85 | The stored number is reused; no new number | T11 API; T17 UI (text, no field) |
| AC86 | A supplier batch replaces the number; the mark goes; the history row | T11 API; T17 UI |
| AC86 | After the decision: 400 `QC_STATE_INVALID` | T11 API |
| AC87 | Both fields on one row, or a row-level `internal_batch_number`: 422 at the row | T4 shared; T9 API |
| AC88 | 102 lots refused before the send with "Maksimal 100 lot per Terima Fisik"; 100 lots send | T15 logic; T16 UI |

AB27: T9, T11. AB28: T9. AB29: T4, T11. AB30: T10. AB31: T9. BR54–BR62: the white box rows of T26.

Notes (present code first, then the change):

- N1 (T4): `apps/api/prisma/schema.prisma` → `QCIncoming` has no internal number, `QCLot.supplier_batch` is `String?`, and
  `QCLotBatchChange` has `old_value` and `new_value` only. Change: the three column groups of data.md (2026-12-21). The migration runs in
  the two phases of `orchestrator` O4: the worker edits `schema.prisma` and stops; the orchestrator writes `migration.sql` with `migrate
  diff` (L085); the worker adds the CHECKs and triggers of I18–I21 by hand, in the style of `20261219090000_qc_lot_batch_changes`
  (named functions, `SET search_path`), then runs the phase B commands.
- N2 (T4): `packages/shared/src/qc/incoming/incoming.schema.ts:230` (`QCIncomingItemInputSchema`) and `:286` (the duplicate key
  `po_item_slug + supplier_batch`). Change: `supplier_batch_absent: z.literal(true).optional()` on the item; `internal_batch_number:
  QCSupplierBatchSchema.optional()` on `RequestQCIncomingSchema`; `validateQCIncomingRequest` adds the AC87 and ASSUMPTION 3 issues and
  keys a marked row as `po_item_slug + "\u0000#internal"`. `:304` (`QCSupplierBatchLotInputSchema`): a line has exactly one of
  `supplier_batch` and `supplier_batch_absent`; `:314` adds `internal_batch_number` optional. New `QCInternalBatchSuggestionQuerySchema`
  (`received_on` optional, `StockBusinessDateSchema`) and `ResponseQCInternalBatchSuggestionSchema` (`number`, `stored`). Response
  fields are optional in the lock (L212): `internal_batch_number`, `lots[].supplier_batch_internal`, `batch_changes[].from_internal`,
  `to_internal`; `penyerahan.schema.ts:158` (the detail lot line) adds `supplier_batch_internal` optional. `:125` ("Siap Diserahkan")
  does not change. Max 100 rows stays (`incoming.schema.ts:260`).
- N3 (T9): `incoming.receive.service.ts:158` locks the Incoming and `:159` looks up the replay; `:239` takes the lot codes; `:297`
  writes `supplier_batch`. Change: after the replay look-up and before `nextQcNumbers`, the new shared helper takes the advisory lock
  on the number, reads `qc_incomings` for it, and sets it on the Incoming (flow.md step 2–3); the lot write sets the mark. The PO read at
  `:112` already gives `supplier.source`.
- N4 (T9): the request hash (`incoming.receive.service.ts:89-99`) adds the number and the marks only when present (api.md → Replay). The unique violation of `qc_incomings_internal_batch_number_key` maps to `QC_INTERNAL_BATCH_TAKEN` with both driver shapes
  (`apps/api/src/lib/prisma-errors.ts:51`), as the 2026-12-19 batch change does.
- N5 (T10): `qc.shared.ts:131` (`NUMBER_TARGETS`) and `:168` (`nextInSequence`). Change: a read-only next-number query for the head
  `SJ-<YYMM>-<IMP|LCL>-` on `qc_incomings.internal_batch_number` (suffix `[0-9]+`, PostgreSQL `numeric`, width 3, `null` past 100 characters), without the advisory lock (the suggestion reserves nothing,
  W17). The route is `GET /:slug/internal-batch-suggestion` with `validate("query", …)` and `requirePerm("qc:incoming:receive")`; the
  service checks the PO category `read` and `receive` keys as the receive does.
- N6 (T11): `incoming.supplier-batch.service.ts:74-77` (hash) and `:123-130` (the two writes) of flow.md step 4–6 of flow.md "Change the supplier batch". Change: the hash, the first write that clears the batch and the mark together, the read and lock of all lots of the Incoming, the marked line and the
  Incoming number (flow.md "Internal batch number" → Batch change), the history columns, and the duplicate compare with the number.
- N7 (T15): `incoming-forms.ts:15` (`ReceiveRow`, one row per batch with its boxes) and `:136` (`buildReceiveItems`). Change: the form
  keeps box lines per item, each with `supplier_batch` and `no_batch`; `buildReceiveItems` groups them into request rows. `suggestBoxes`
  keeps its rule over the lines of the item.

## Ownership per track

| Track | Branch / worktree | May write | Must not write |
|---|---|---|---|
| contract (ARC) | `feature/qc-receipt-batch-per-row` (this worktree) | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `packages/shared/src/qc/` | `apps/api/src/`, `apps/web/` |
| be (BE) | `feature/qc-receipt-batch-per-row-be` (worktree `platy-be`) | `apps/api/src/modules/application/qc/`, `apps/api/src/test/qc/`, `apps/api/src/test/migration/qc-internal-batch.migration.test.ts`, `docs/reviews/2026-12-21-qc-receipt-batch-per-row-be-security.md` | `apps/web/`, `packages/shared/`, `apps/api/prisma/` (team mode: a contract change goes through ARC) |
| fe (FE) | `feature/qc-receipt-batch-per-row-fe` (worktree `platy-fe`) | `apps/web/src/features/qc/`, `apps/web/src/test/qc/`, `docs/reviews/2026-12-21-qc-receipt-batch-per-row-fe-security.md` | `apps/api/`, `packages/shared/` |
| docs (ARC records, QA) | `feature/qc-receipt-batch-per-row` | `docs/modules/qc/final-decision/`, `docs/prd/README.md`, this plan, `apps/api/docs/postman/`, `docs/qa/2026-12-21-qc-receipt-batch-per-row.md` (QA only), `docs/reviews/` | code paths |

## Execution Context

- Execution mode: `PENDING`
- Transport: orca (Orca 1.4.314 app running; this session is an Orca terminal)
- Orchestrator: claude:opus-5.5 (this session)
- Doc author: claude:opus-5.5 (this session; SA and ARC = Kujangga)
- Doc reviewer: codex:gpt-6.3-astra effort high
- Main executor (contract): ARC = Kujangga (claude:opus-5.5)
- Parallel executors: be = Kujangga (claude:opus-5.5); fe = Kujangga (claude:opus-5.5)
- Code reviewer: codex:gpt-6.3-astra effort high; fallback agy:gemini-4-neon-high (probe in O3)
- Review cap: 5
- Finish: stop before push
- GitHub tracking: no
- Team mode: team
- Positions: SA=Kujangga; ARC=Kujangga; BE=Kujangga; FE=Kujangga; QA=Kujangga
- QA report: `docs/qa/2026-12-21-qc-receipt-batch-per-row.md`; scope from README `## Acceptance criteria` (change 2026-12-21): black box
  AC75–AC88 and AB27–AB31, white box BR54–BR62, plus the re-run of AC26, AC27, AC51, AC52, AC57
- Contract SHA: `PENDING`
- Fork SHA (track worktrees start here): `PENDING`
- Base commit: `ed062d6ff` (`origin/main`, user 2026-12-21: "semua perubahan ini menggunakan main sebagai basenya")
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): `PENDING` (O3)

## Ledger

| # | Stage | Task | Agent:model | Exit | Evidence |
|---|---|---|---|---|---|
| 1 | roster | – | claude:opus-5.5 | transport orca; CLIs claude 2.1.353, codex 0.179.0, agy 1.6.1, opencode 1.18.31 | session 2026-12-21 |
| 2 | self-review SA | T2 | claude:opus-5.5 | pass at `9067473f5` (SA hand-off note, README `## Ready`) | README `## Ready` |
| 3 | review-DESIGN | r1 | codex:gpt-6.3-astra high (orca) | REVISE at `9067473f5`; 4 high, 8 medium open; all 15 accepted and fixed in `d63e84c90` | `docs/reviews/2026-12-21-qc-receipt-batch-per-row-design-r1.md` |
| 4 | review-DESIGN | r2 | codex:gpt-6.3-astra high (orca) | REVISE at `d63e84c90`; 3 medium, 2 low open; all accepted and fixed in `cb2400900` | `docs/reviews/2026-12-21-qc-receipt-batch-per-row-design-r2.md` |
| 5 | review-DESIGN | r3 | codex:gpt-6.3-astra high (orca) | APPROVED at `cb2400900`; 0 high/medium; 1 low fixed in the plan commit | `docs/reviews/2026-12-21-qc-receipt-batch-per-row-design-r3.md` |
| 6 | self-review ARC | T5 | claude:opus-5.5 | pass on the plan commit: checklist, every endpoint has a consumer (suggestion → both dialogs), plan-checks greps (named-constraint and trigger assertions filter by name, `qc-lot-batch-changes.migration.test.ts:229-245`; no exact index list, `qc.list-indexes.test.ts:12`) | this plan |

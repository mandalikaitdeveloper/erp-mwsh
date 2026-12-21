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
  [flow.md](../modules/qc/final-decision/flow.md) → "Internal batch number". Reviews: `docs/reviews/2026-12-21-qc-receipt-batch-per-row-design-r1.md`
  to `-r3.md` (APPROVED at `cb2400900`) and `-plan-r*.md`.
- Non-goals: a lot with two batches; a split or merge of a lot after the receipt; a required batch at `Terima Fisik`; batch stock in
  inventory; a change of the BA number or the other QC numbers; a batch on the count lines; Label QC (it prints no batch).

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA (`docs/team.md` → Hand-offs).

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Kujangga | T1–T3 | Ready stop passed (2026-12-21); SA hand-off note in README `## Ready` | ARC (Kujangga) |
| ARC | Kujangga | T4–T7, T21–T24 | `self-review ARC` row; approval record; contract SHA with the shared gate, `test:migration`, parity, and the app type checks (errors only in the listed callers) green; SHA record with the caller list. Records: each track merge with its ledger row; module docs `implemented`, PRD `qa`, Postman | BE, FE (Kujangga); after T24: QA (Kujangga) |
| BE | Kujangga | T29, T8–T14 | `be` tasks in the ledger, affected tests and API type check green, security evidence file, track CODE review `APPROVED` | ARC (Kujangga) |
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
| T6 | docs | ARC | docs (approval) | this plan (`Execution Context`: execution mode, the start bundle answer, the track PR exception), `docs/prd/README.md` (the row: `planned`, the plan link, `Next: ARC`), `docs/modules/qc/final-decision/` (each 2026-12-21 status names this plan) | `feature-plan` | – | After the PLAN review `APPROVED` and the start bundle. One commit `docs(plan): qc receipt batch per row approved` by the ARC session, before any contract file changes (`feature-plan` step 9). `rg -n -F "2026-12-21-qc-receipt-batch-per-row" docs/modules/qc/final-decision` lists the 2026-12-21 status line of README.md, ui.md, api.md, data.md, and the flow.md section "Internal batch number" | T5 |
| T4 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<ts>_qc_internal_batch/migration.sql`, `packages/shared/src/qc/incoming/incoming.schema.ts`, `packages/shared/src/qc/incoming/incoming.schema.test.ts`, `packages/shared/src/qc/penyerahan/penyerahan.schema.ts`, `packages/shared/src/qc/penyerahan/penyerahan.schema.test.ts`. The ARC session stages `docs/prd/README.md` (the row: `contract-locked`, `Next: BE, FE`) in the same commit; the worker does not write it | `backend-database`, `backend-endpoint`, `backend-testing` | D01, D02, D11, D13, H01, H02, H06, S06, S10, S17 | One contract-lock commit (L111), in the two phases of `orchestrator` O4 (see N1, N2). `bun run --cwd packages/shared gate`; `bun run --cwd packages/shared test src/qc/incoming/incoming.schema.test.ts src/qc/penyerahan/penyerahan.schema.test.ts` (fails first: both AC87 bodies; the duplicate key by row kind (a real `#internal` batch and a marked row of one item are two rows; two marked rows of one item fail); the line rule of the batch request; the suggestion query and response); `bun run --cwd apps/api test:migration`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web`: green, or errors only in the callers that N2 lists (L115, flow §6.2 step 4) | T6 |
| T7 | contract | ARC | hand-off | this plan (`Execution Context`: Contract SHA, Fork SHA, environment per track; the caller list with each type error) | none (hand-off) | – | One metadata commit `docs(plan): record contract SHAs` by the ARC session. It lists each type error of the T4 type check with its file and the task that fixes it (T29 for `apps/api`, T15 for `apps/web`). Message to BE and FE (Kujangga) with the SHA. ARC stops until T21 | T4 |
| T29 | be | BE | service (caller fix) | `apps/api/src/modules/application/qc/incoming/incoming.supplier-batch.service.ts`, `apps/api/src/test/qc/incoming/incoming.supplier-batch.test.ts` | `backend-endpoint`, `backend-testing` | E01, S10, T01 | First `be` task (L115). The service compiles against the widened line: a line without `supplier_batch` answers 422 at `lots.<i>.supplier_batch_absent` until T12 implements the mark. `bun run --cwd apps/api typecheck` green; `bun run --cwd apps/api test src/test/qc/incoming/incoming.supplier-batch.test.ts` (the AC51–AC57 cases stay green, plus the interim 422 case) | T7 |
| T8 | be | BE | tests (database) | `apps/api/src/test/migration/qc-internal-batch.migration.test.ts` (new), `apps/api/src/test/qc/qc.fixture.ts` | `backend-database`, `backend-testing` | D01, D13, T01, L148 | `bun run --cwd apps/api test:migration`: the test runs the real `migration.sql` on a scratch schema with `search_path` set to that schema, as `apps/api/src/test/migration/qc-lot-batch-changes.migration.test.ts` does, so the triggers read the scratch tables. Old rows keep their values and get `false` or NULL. Then I17 on `internal_batch_number` (a leading or trailing space fails); I18 (a second Incoming with the same number fails); I19 (an update of a set number fails; a set number back to NULL fails; NULL to a value passes; NULL to a value equal to an unmarked lot's batch fails); I20 (a marked lot with another text, a marked lot with NULL, an unmarked lot equal to the Incoming number, an update of `incoming_id`: each fails); I21 (both marks; a marked value other than the Incoming number: each fails); `bun run --cwd apps/api typecheck` | T29 |
| T9 | be | BE | service (receive) | `apps/api/src/modules/application/qc/incoming/incoming.receive.service.ts`, `apps/api/src/modules/application/qc/incoming/internal/incoming-receive.shared.ts`, `apps/api/src/modules/application/qc/incoming/internal/incoming-internal-batch.shared.ts` (new), `apps/api/src/test/qc/incoming/incoming.receive.test.ts`, `apps/api/src/test/qc/incoming/incoming.internal-batch.test.ts` (new) | `backend-endpoint`, `backend-database`, `backend-testing` | A04, A08, D03, D04, D09, D12, D13, D14, E01, E02, S10, S11, T01, T07, T08 | `bun run --cwd apps/api test src/test/qc/incoming/incoming.receive.test.ts src/test/qc/incoming/incoming.internal-batch.test.ts` (fails first), one named case each: AC75 (two lots of 500, each with its box line and batch); AC76 (lot `B-2411` 750 with lines of 10 and 20 boxes, lot `B-2412` 250); AC77 (one lot of 1.000 without a batch); AC78 (two items, one number, both lots marked, the Incoming stores it); AC80 (a taken number: 400 `QC_INTERNAL_BATCH_TAKEN` at `internal_batch_number`; no lot, no receipt, no stock, no shipment arrival); AC81 and AB28 (two POs of `IMPORT` suppliers in parallel with one number: one stores; the loser gets exactly 400 `QC_INTERNAL_BATCH_TAKEN` at `internal_batch_number` and leaves no receipt, lot, stock, or shipment change); AB28 same PO (two Incomings of one PO in parallel with the same `expected_po_version` and the same number: one succeeds, the other 409 `STALE_VERSION`, no second receipt and no stock); AC82 (`SJ-2612-IMP-GDG1` stored with the mark); AC87 both bodies (each 422 at its row, zero rows written); AB31 (replay after the number is taken; same key with another number: 409; same key with another mark: 409; a request body from before the change replays with its stored hash); ASSUMPTION 3 (422 at the row); `bun run --cwd apps/api typecheck`. See N3, N4 | T8 |
| T10 | be | BE | endpoint (suggestion) | `apps/api/src/modules/application/qc/incoming/incoming.route.ts`, `apps/api/src/modules/application/qc/incoming/incoming.controller.ts`, `apps/api/src/modules/application/qc/incoming/incoming.service.ts`, `apps/api/src/modules/application/qc/incoming/internal/incoming-internal-batch.shared.ts`, `apps/api/src/test/qc/incoming/incoming.internal-batch-suggestion.routes.test.ts` (new) | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, H02, H03, H05, R002, S01, S05, T02, T11 | `bun run --cwd apps/api test src/test/qc/incoming/incoming.internal-batch-suggestion.routes.test.ts` (fails first): 401; 403 without `qc:incoming:receive`, without PO category `read`, without `receive` (AB30); 404 for an unknown slug; AC78 (`SJ-2612-IMP-001`, `stored: false`); AC79 (`SJ-2612-LCL-005` after `-004`; `SJ-2701-LCL-001` for 02/01/2027); a received Incoming without a number, called without `received_on`, uses the stored receipt month; the stored number with `stored: true`, `received_on` ignored; 422 without `received_on` before the receipt; a typed `-050` makes `-051`; `GDG1` ignored; `0009` counts as 9 beside `009`; two saves across a 16-digit suffix (exact `numeric`); `number: null` past 100 characters; AC81 (after the two-receive race of T9, the losing Incoming's GET answers `SJ-2612-IMP-002`); `bun run --cwd apps/api typecheck`. See N5 | T9 |
| T11 | be | BE | read | `apps/api/src/modules/application/qc/incoming/internal/incoming-read.shared.ts`, `apps/api/src/modules/application/qc/penyerahan/penyerahan.service.ts`, `apps/api/src/test/qc/incoming/incoming.supplier-batch-read.test.ts`, `apps/api/src/test/qc/penyerahan/penyerahan.receive.test.ts` | `backend-endpoint`, `backend-testing` | D09, H06, T01 | `bun run --cwd apps/api test src/test/qc/incoming/incoming.supplier-batch-read.test.ts src/test/qc/penyerahan/penyerahan.receive.test.ts` (fails first): AC83 (`internal_batch_number`, `items[].lots[].supplier_batch_internal`, `batch_changes[].from_internal` and `to_internal` in `GET /qc/incoming/:slug`; the final decision of the marked lot passes the batch gate); AC77 (the final decision of a lot without a batch is still 422); `GET /qc/penyerahan/:slug` gives `items[].lot.supplier_batch_internal`; `GET /qc/penyerahan/lots` keeps its fields (no new key); an old lot gives `false`; the existing query count assertion stays (D09); `bun run --cwd apps/api typecheck` | T10 |
| T12 | be | BE | service (batch change) | `apps/api/src/modules/application/qc/incoming/incoming.supplier-batch.service.ts`, `apps/api/src/modules/application/qc/incoming/internal/incoming-internal-batch.shared.ts`, `apps/api/src/test/qc/incoming/incoming.supplier-batch.test.ts`, `apps/api/src/test/qc/incoming/incoming.supplier-batch.routes.test.ts`, `apps/api/src/test/qc/incoming/incoming.internal-batch.test.ts` | `backend-endpoint`, `backend-database`, `backend-auth`, `backend-testing` | A04, D09, D12, D13, D14, E01, E02, S05, S10, S11, T01, T07, T08 | `bun run --cwd apps/api test src/test/qc/incoming/incoming.supplier-batch.test.ts src/test/qc/incoming/incoming.supplier-batch.routes.test.ts src/test/qc/incoming/incoming.internal-batch.test.ts` (fails first), one named case each: AC84 (`SJ-2612-IMP-002`, history `- → …` with `new_internal`); AC85 (the stored number reused with `supplier_batch_absent` and no root number; no new number); AC86 (a supplier batch replaces the number, the mark goes, history `old_internal`, I20 holds after both writes; after the decision 400 `QC_STATE_INVALID`); 422 for a marked line without a number when the Incoming has none; 422 for a number without a marked line; `QC_INTERNAL_BATCH_FIXED`; a marked line on a lot with a supplier batch: 400 `QC_STATE_INVALID`; an already marked lot sent marked: `QC_SUPPLIER_BATCH_UNCHANGED`, zero changes; a first number equal to a closed lot's supplier batch of another item: 400 at `internal_batch_number` with the lot code; a typed batch equal to the stored number or to the new number: 400 at `lots.<i>.supplier_batch`; a marked lot unchecked and sent with its own internal number as supplier text: the same 400, not the unchanged shortcut; the existing ordinary unchanged-line cases (`incoming.supplier-batch.test.ts:151-164`, `:172-179`) stay green; a marked line on a lot of an item that already has the number: 400 at `lots.<i>.supplier_batch_absent`; the hash rules (another number or mark: 409; a pre-change body replays); AB27; AB29; AC81 mixed race (a receive and a batch change of two Incomings with one number in parallel: one winner, the loser's exact code and rollback, and a fresh suggestion GET answers `SJ-2612-IMP-002`); `bun run --cwd apps/api typecheck`. See N6 | T11 |
| T13 | be | BE | self-review | `docs/reviews/2026-12-21-qc-receipt-batch-per-row-be-security.md` | `backend-security-review` | – | The BE worker writes the security evidence file and reports its test and type check output in `worker_done`. The BE holder's session reads it, runs `bun run --cwd apps/api typecheck` and the affected tests on the track head, and writes the `self-review BE` row before T14. No full gate here | T12 |
| T14 | be | BE | hand-off | – | none (hand-off) | – | Track branch `feature/qc-receipt-batch-per-row-be` with its CODE review loop `APPROVED`; message to ARC (Kujangga). BE stops | T13 |
| T15 | fe | FE | api-client, form logic | `apps/web/src/features/qc/incoming/incoming-forms.ts`, `apps/web/src/features/qc/incoming/incoming.service.ts`, `apps/web/src/features/qc/incoming/incoming.queries.ts`, `apps/web/src/features/qc/incoming/use.incoming.ts`, `apps/web/src/features/qc/incoming/use.incoming-supplier-batch.ts`, `apps/web/src/features/qc/incoming/incoming-supplier-batch-form.schema.ts`, `apps/web/src/test/qc/incoming/incoming-forms.test.ts`, `apps/web/src/test/qc/incoming/incoming.service.test.ts`, `apps/web/src/test/qc/incoming/incoming-supplier-batch-form.schema.test.ts`, `apps/web/src/test/qc/incoming/use.incoming-internal-batch.test.tsx` (new) | `frontend-api-client`, `frontend-forms`, `frontend-testing` | FA02, FD01, FD05, FF01, FF03, FQ01, FQ07, FS10, FS12, FT02 | First `fe` task (L115): the form schema compiles against the widened batch line, and the new receive helpers are additive (N7). `bun run --cwd apps/web test:logic src/test/qc/incoming/incoming-forms.test.ts src/test/qc/incoming/incoming.service.test.ts src/test/qc/incoming/incoming-supplier-batch-form.schema.test.ts src/test/qc/incoming/use.incoming-internal-batch.test.tsx` (fails first): the grouping of AC75, AC76, AC77 (rows per item and batch in first-line order; marked rows; `internal_batch_number` only with a marked line); the rest line copies the batch and the mark (BR29); the over-receipt reason per item on each row of the item; 20 lines per item; AC88 (102 lots refused, 101 refused, 100 accepted); the map from (request row, packing index) to the visible line, for a nonadjacent batch and a hidden absent item; the exact grouped multipart payload without display-only state; the suggestion: both GET shapes (with `received_on` before the receipt, without after it), query keys scoped by slug, session scope, and date, disabled without a date before the receipt, a late answer for an old date ignored, a manual edit not overwritten, a fresh read forced after `QC_INTERNAL_BATCH_TAKEN`; `QC_INTERNAL_BATCH_TAKEN` in the sure-refusal lists of `use.incoming.ts` and `use.incoming-supplier-batch.ts`, `QC_INTERNAL_BATCH_FIXED` only in the batch change list (api.md defines it only for PATCH): a lost receive followed by FIXED stays uncertain, a lost PATCH followed by FIXED or TAKEN unlocks, a generic 422 resend stays uncertain; the suggestion keys nest under `qcIncomingKeys.scopedDetail(slug, scope)` and the read uses `scopedRead` (`incoming.queries.ts:14-36`), so a scope change with the same slug and date reads again and a late answer of the old scope is dropped (AB30); `bun run --cwd apps/web typecheck` green. See N7 | T7 |
| T16 | fe | FE | form, ui (Terima Fisik) | `apps/web/src/features/qc/incoming/components/receive-item.tsx`, `apps/web/src/features/qc/incoming/components/incoming-receive-dialog.tsx`, `apps/web/src/features/qc/incoming/components/receive-documents.tsx`, `apps/web/src/features/qc/incoming/components/receive-internal-batch.tsx` (new), `apps/web/src/features/qc/incoming/components/incoming-detail.tsx`, `apps/web/src/features/qc/incoming/incoming-forms.ts`, `apps/web/src/test/qc/incoming/incoming-receive-dialog.test.tsx`, `apps/web/src/test/qc/incoming/incoming-receive-outcome.test.tsx`, `apps/web/src/test/qc/qc.fixtures.ts` | `frontend-design`, `frontend-ui`, `frontend-forms`, `frontend-testing` | DS-F03, DS-M01, DS-N01, FF02, FF06, FS10, FS12, FU04 | `bun run --cwd apps/web test:ui src/test/qc/incoming/incoming-receive-dialog.test.tsx src/test/qc/incoming/incoming-receive-outcome.test.tsx` (fails first), one named case each: AC75 (a batch field and "Tidak ada batch" on each line; no "Tambah batch"; two lots render); AC76 (the summary shows 1.000 Pcs and "2 lot"); AC77 (the summary shows "1 lot"); AC78 ("Nomor tanpa batch" once with `SJ-2612-IMP-001`; the checked lines show it with "Tanpa batch supplier"); AC79 (a date change to 02/01/2027 on a `LOCAL` PO reads again and shows `SJ-2701-LCL-001`; an edited value stays); a failed read shows "Saran nomor gagal dimuat." with "Coba Lagi"; a `null` suggestion shows "Ketik nomor tanpa batch."; AC80 and AC81 (400 `QC_INTERNAL_BATCH_TAKEN`: "Nomor SJ-2612-IMP-001 sudah dipakai", the field gets `-002`, focus on it); AC82 (101 characters at the field); "Batch sama dengan nomor tanpa batch"; AC88 (102 lots: the `Alert` "Maksimal 100 lot per Terima Fisik" and zero requests; 100 lots: one request); a server error on the second packing line of a grouped row shows at the third visible line; a lost reply resends the identical grouped body (same key, versions, files) after a detail refresh and reopens with the visible lines; AB28 (after a sure 409 `STALE_VERSION` the dialog stays open; a 503 read shows "Data terbaru gagal dimuat. Coba lagi." with the send off; "Muat Ulang" succeeds; the entries and files stay; the next send carries the fresh PO version; a 403 or 404 read closes it); AC26 and AC27 with the replaced assertions; `bun run --cwd apps/web typecheck`. The old receive helpers of `incoming-forms.ts` go in this task once no caller is left | T15 |
| T17 | fe | FE | form, ui (Ubah Terima Fisik) | `apps/web/src/features/qc/incoming/components/incoming-batch-dialog.tsx`, `apps/web/src/features/qc/incoming/components/incoming-batch-part.tsx`, `apps/web/src/features/qc/incoming/incoming-supplier-batch-form.schema.ts`, `apps/web/src/features/qc/incoming/use.incoming-supplier-batch.ts`, `apps/web/src/test/qc/incoming/incoming-batch-dialog.test.tsx`, `apps/web/src/test/qc/incoming/incoming-supplier-batch-form.schema.test.ts`, `apps/web/src/test/qc/incoming/use.incoming-supplier-batch.test.tsx` | `frontend-design`, `frontend-forms`, `frontend-ui`, `frontend-testing` | DS-M01, DS-M03, FF02, FF06, FS10, FS12, FQ07 | `bun run --cwd apps/web test:logic src/test/qc/incoming/incoming-supplier-batch-form.schema.test.ts src/test/qc/incoming/use.incoming-supplier-batch.test.tsx` and `bun run --cwd apps/web test:ui src/test/qc/incoming/incoming-batch-dialog.test.tsx` (fail first), one named case each: AC84 (the checkbox only on an open lot without a batch or with the mark; the field with the suggestion; the payload with `supplier_batch_absent` and `internal_batch_number`); AC85 (the stored number as text, no field, no root number in the payload); AC86 (unchecking a marked lot asks "Batch supplier wajib diisi" and sends the typed batch); AC81 (400 `QC_INTERNAL_BATCH_TAKEN` as in T16, the next suggestion `-002`); `QC_INTERNAL_BATCH_FIXED` and a `stored: true` read show the number as text, hide the field, and keep the other entries; `QC_SUPPLIER_BATCH_DUPLICATE` at the field named by lot slug: `supplier_batch`, the `supplier_batch_absent` checkbox, and the root field with its lot code ("Nomor sama dengan batch supplier LOT-…"); a lost reply followed by `QC_INTERNAL_BATCH_TAKEN` or `QC_INTERNAL_BATCH_FIXED` unlocks the form; AC51 and AC52 with the replaced assertions; AC53–AC57 still green; `bun run --cwd apps/web typecheck` | T16 |
| T18 | fe | FE | ui (detail, history, Penyerahan, prints) | `apps/web/src/features/qc/incoming/components/incoming-lot-quantities.tsx`, `apps/web/src/features/qc/incoming/components/incoming-count-history.tsx`, `apps/web/src/features/qc/incoming/components/incoming-lot-work.tsx`, `apps/web/src/features/qc/incoming/prints/arrival-print.ts`, `apps/web/src/features/qc/incoming/prints/lot-document.ts`, `apps/web/src/features/qc/penyerahan/components/penyerahan-detail.tsx`, `apps/web/src/features/qc/penyerahan/penyerahan-print.ts`, `apps/web/src/test/qc/incoming/incoming-detail.test.tsx`, `apps/web/src/test/qc/incoming/arrival-print.test.ts`, `apps/web/src/test/qc/incoming/quality-report-print.test.ts`, `apps/web/src/test/qc/incoming/count-report-print.test.ts`, `apps/web/src/test/qc/incoming/ba-hold-print.test.ts`, `apps/web/src/test/qc/penyerahan/penyerahan-receive.test.tsx`, `apps/web/src/test/qc/penyerahan/penyerahan-print.test.ts` | `frontend-design`, `frontend-ui`, `print-report`, `frontend-testing` | DS-O03, FU04, FS03 | `bun run --cwd apps/web test:ui src/test/qc/incoming/incoming-detail.test.tsx src/test/qc/penyerahan/penyerahan-receive.test.tsx` and `bun run --cwd apps/web test:logic src/test/qc/incoming/arrival-print.test.ts src/test/qc/incoming/quality-report-print.test.ts src/test/qc/incoming/count-report-print.test.ts src/test/qc/incoming/ba-hold-print.test.ts src/test/qc/penyerahan/penyerahan-print.test.ts` (fail first): AC83 (the badge in "Lot / Batch"; the step box never says "Batch supplier belum diisi" for a marked lot); AC84 history ("Batch supplier - → SJ-2612-IMP-002 (Tanpa batch supplier)" in `incoming-detail.test.tsx`); AC86 history ("Batch supplier SJ-2612-IMP-001 (Tanpa batch supplier) → B-2413"); the `Penyerahan` detail badge; the arrival print, the Laporan Kualitas, the Laporan Kuantitas, both BA forms, and the `Penyerahan` print show "SJ-2612-IMP-001 (Tanpa batch supplier)", escape a supplier batch of `<b>x</b>` (FS03), and print a supplier batch as before; Label QC unchanged; `bun run --cwd apps/web typecheck` | T17 |
| T19 | fe | FE | self-review | `docs/reviews/2026-12-21-qc-receipt-batch-per-row-fe-security.md` | `frontend-security-review` | – | Affected tests and `bun run --cwd apps/web typecheck` green; every `ui.md` Elements row and permission line of the change checked against the components (L230); `bun run check:parity`. The FE worker writes the evidence file and reports its output in `worker_done`; the FE holder's session reruns the affected tests and the type check on the track head and writes the `self-review FE` row before T20 | T18 |
| T20 | fe | FE | hand-off | – | none (hand-off) | – | Track branch `feature/qc-receipt-batch-per-row-fe` with its CODE review loop `APPROVED`; message to ARC (Kujangga). FE stops | T19 |
| T21 | docs | ARC | docs (BE merge) | this plan (ledger row `hand-off be`, the `self-review BE` row), `docs/prd/README.md` (the row: `Next`) | `orchestrator` | – | After T14. The ARC session merges the BE track into the branch with `git merge --no-ff` (no `-m`); one commit with the ledger rows and the PRD `Next`. `bun run --cwd apps/api typecheck` | T14 |
| T22 | docs | ARC | docs (FE merge) | this plan (ledger row `hand-off fe`, the `self-review FE` row), `docs/prd/README.md` (the row: `built`, `Next: ARC`) | `orchestrator` | – | After T20 and T21. Merges the FE track the same way; one commit with the ledger rows and the PRD row `built`. `bun scripts/check-parity.ts --strict`; `bun run --cwd apps/api typecheck`; `bun run --cwd apps/web typecheck` | T20, T21 |
| T23 | docs | ARC | docs | `docs/modules/qc/final-decision/`, `docs/prd/README.md` (the row: `qa`, `Next: QA`), `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | – | The change rows `implemented`; PRD row `qa`; Postman: `GET /qc/incoming/:slug/internal-batch-suggestion`, the receive body with `internal_batch_number` and `supplier_batch_absent`, the batch change body with a marked line, the 400 `QC_INTERNAL_BATCH_TAKEN` example; `bun run --cwd apps/api postman:validate`; committed before the CODE branch review | T22 |
| T24 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit to QA (Kujangga). ARC stops | T23 |
| T25 | qa | QA | black box | `docs/qa/2026-12-21-qc-receipt-batch-per-row.md` → Black box | `frontend-testing`, `backend-testing` | – | Runs after the full gate baseline and the CODE branch review `APPROVED`. One case per AC75–AC88 clause and AB27–AB31, plus the re-run of AC26, AC27, AC51, AC52, AC57 with the replaced assertions (README QA scope). Each row records its evidence on the final commit | T24 |
| T26 | qa | QA | white box | `docs/qa/2026-12-21-qc-receipt-batch-per-row.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | Same entry condition as T25. White box BR54–BR62, each row with `path:line` and its test name on the final commit. Both security evidence files PASS | T24 |
| T27 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`; QA final review round `APPROVED` | T25, T26 |
| T28 | qa | QA | hand-off | `docs/qa/2026-12-21-qc-receipt-batch-per-row.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish`; end stop to the user (finish: stop before push) | T27 |

### AC map (L007, L217, L268)

"API" is `bun test`, "UI" is a rendered Vitest case, "logic" is a Vitest logic case, "shared" is `packages/shared`.

| AC | Clause | Task and test |
|---|---|---|
| AC75 | Two batches give two lots of 500 Pcs, each with its box line and batch | T15 logic (rows); T9 API |
| AC75 | The form has no "Tambah batch"; each line has a batch field; two lots render | T16 UI |
| AC76 | Lot `B-2411` of 750 with two box lines (10 and 20), lot `B-2412` of 250 | T15 logic; T9 API |
| AC76 | The summary shows Jumlah diterima 1.000 Pcs and "2 lot" | T16 UI |
| AC77 | Two lines without a batch give one lot of 1.000 without a batch | T15 logic; T9 API; T16 UI ("1 lot") |
| AC77 | Its final decision is still refused (BR43) | T11 API |
| AC78 | The suggestion is `SJ-2612-IMP-001` | T10 API |
| AC78 | The field shows once; the checked line shows the number with the badge | T16 UI |
| AC78 | A checked line of a second item gets the same number; both lots have the mark | T9 API; T16 UI |
| AC79 | `SJ-2612-LCL-005` after `-004`; `SJ-2701-LCL-001` for 02/01/2027 | T10 API; T16 UI (the date change on a `LOCAL` PO) |
| AC80 | A taken number: 400 `QC_INTERNAL_BATCH_TAKEN` at the field; no lot, no stock | T9 API |
| AC80 | The field shows "Nomor SJ-2612-IMP-001 sudah dipakai", then `SJ-2612-IMP-002` | T16 UI |
| AC81 | Two receives of two POs in parallel: one stores, the other 400 | T9 API |
| AC81 | A receive and a batch change of two Incomings with one number: one winner, the loser's code and rollback, a fresh GET gives `-002` | T12 API |
| AC81 | The losing dialog shows the next suggestion `-002` | T16 UI (Terima Fisik); T17 UI (Ubah Terima Fisik) |
| AC82 | A changed value `SJ-2612-IMP-GDG1` is stored with the mark | T9 API; T16 UI |
| AC82 | 101 characters: "Batch supplier maksimal 100 karakter" | T4 shared; T16 UI |
| AC83 | The detail gives `internal_batch_number` and `supplier_batch_internal`; the final decision passes the gate | T11 API |
| AC83 | "Lot / Batch" shows the badge; no "Batch supplier belum diisi" | T18 UI |
| AC84 | Ubah Terima Fisik gives `SJ-2612-IMP-002` with the mark | T12 API; T17 UI |
| AC84 | The history shows "- → SJ-2612-IMP-002 (Tanpa batch supplier)" | T12 API (`new_internal`); T18 UI |
| AC85 | The stored number is reused; no new number; text, no field | T12 API; T17 UI |
| AC86 | A supplier batch replaces the number; the mark goes | T12 API; T17 UI |
| AC86 | The history shows "SJ-2612-IMP-001 (Tanpa batch supplier) → B-2413" | T12 API (`old_internal`); T18 UI |
| AC86 | After the decision: 400 `QC_STATE_INVALID` | T12 API |
| AC87 | A row with both `supplier_batch` and `supplier_batch_absent`: 422 at the row; nothing saved | T4 shared; T9 API |
| AC87 | A row-level `internal_batch_number`: 422 at the row; nothing saved | T4 shared; T9 API |
| AC88 | 102 lots: the refusal and zero requests | T15 logic; T16 UI |
| AC88 | 100 lots: one request (101 refused as the extra boundary) | T15 logic; T16 UI |

AB27: T9, T12. AB28: T9 (two POs and one PO), T16 (the dialog). AB29: T4, T9, T12. AB30: T10. AB31: T9, T12. BR54–BR62: the
white box rows of T26.

Notes (present code first, then the change):

- N1 (T4): `apps/api/prisma/schema.prisma:3297` (`QCIncoming`, no internal number), `:3403` (`QCLot.supplier_batch`, `String?`), and
  `:3472-3478` (`QCLotBatchChange`, `old_value` and `new_value` only). Change: the three column groups of data.md (2026-12-21). The
  migration runs in the two phases of `orchestrator` O4: the worker edits `schema.prisma` and stops; the orchestrator writes
  `migration.sql` with `migrate diff` (L085); the worker adds the CHECKs and the triggers of I17–I21 by hand as named functions, in the
  style of `20261219090000_qc_lot_batch_changes/migration.sql:76-96` (no `SET search_path` there; the T8 test sets the scratch schema),
  then runs the phase B commands.
- N2 (T4): `packages/shared/src/qc/incoming/incoming.schema.ts:230` (`QCIncomingItemInputSchema`) and `:286` (the duplicate key
  `po_item_slug + "\u0000" + supplier_batch`). Change: `supplier_batch_absent: z.literal(true).optional()` on the item (additive);
  `internal_batch_number: QCSupplierBatchSchema.optional()` on `RequestQCIncomingSchema`; `validateQCIncomingRequest` adds the AC87 and
  ASSUMPTION 3 issues and builds the key as `JSON.stringify([po_item_slug, kind, text])` with `kind` `BATCH`, `NONE`, or `INTERNAL`, so
  no batch text can collide with a marked row. `:304` (`QCSupplierBatchLotInputSchema`) stays a `z.strictObject`, because the web form
  calls `.extend` on it: `supplier_batch` becomes optional and `supplier_batch_absent: z.literal(true).optional()` is added. The request
  schema at `:314` adds `internal_batch_number` optional and a `superRefine` for "exactly one of the two per line". Type errors this
  makes, fixed by the first task of each track (L115):
  `apps/api/src/modules/application/qc/incoming/incoming.supplier-batch.service.ts:40,137,171,178` (T29) and
  `apps/web/src/features/qc/incoming/incoming-supplier-batch-form.schema.ts:19,27,42` (T15). T7 records the exact list from the T4 type
  check. New `QCInternalBatchSuggestionQuerySchema` (`received_on` optional, `StockBusinessDateSchema`) and
  `ResponseQCInternalBatchSuggestionSchema` (`number` string or null, `stored` boolean). Response fields are optional in the lock
  (L212): `internal_batch_number`, `lots[].supplier_batch_internal`, `batch_changes[].from_internal`, `to_internal`;
  `penyerahan.schema.ts:158` (the detail lot line) adds `supplier_batch_internal` optional. `:125` ("Siap Diserahkan") does not change.
  At most 100 rows stays (`incoming.schema.ts:260`).
- N3 (T9): `incoming.receive.service.ts:154-158` locks the PO, the shipment, and the Incoming; `:159-164` checks the replay, the
  status, both versions, and the PO state; `:166` writes the shipment arrival; `:239` takes the lot codes; `:297` writes
  `supplier_batch`. Change: the number check runs after `:164` and before `:166` (flow.md → Internal batch number), then the Incoming
  stores the number; the lot write sets the mark. The PO read at `:112` already gives `supplier.source`.
- N4 (T9): the root hash (`incoming.receive.service.ts:137-145`) and the item hash (`:89-99`) add the number and the marks only when
  present (api.md → Replay); a marked row sorts apart from an unmarked row without a batch. The unique violation of
  `qc_incomings_internal_batch_number_key` maps to `QC_INTERNAL_BATCH_TAKEN` through `isPrismaUniqueViolationOn`
  (`apps/api/src/lib/prisma-errors.ts:90-98`, both driver shapes).
- N5 (T10): `qc.shared.ts:131` (`NUMBER_TARGETS`) and `:168-178` (`nextInSequence`) are not reused (flow.md). Change: a read-only query
  for the head `SJ-<YYMM>-<IMP|LCL>-` on `qc_incomings.internal_batch_number` (suffix `[0-9]+`, PostgreSQL `numeric`, padded to 3,
  `null` past 100 characters), without a lock (the suggestion reserves nothing, W17). The route is `GET /:slug/internal-batch-suggestion`
  with `validate("query", …)` and `requirePerm("qc:incoming:receive")`; the service checks the PO category `read` and `receive` keys as
  the receive does.
- N6 (T12): `incoming.supplier-batch.service.ts:74-77` (hash) and `:123-130` (the two writes) of flow.md step 4–6. Change: the hash; the
  first write clears the batch and the mark together; the read and lock of all lots of the Incoming; the typed-batch check before the
  stored-value shortcut; the marked line and the Incoming number; the history columns; the duplicate compare with the number.
- N7 (T15, T16): `incoming-forms.ts:14` (`ReceiveRow`, one row per batch with its boxes) and `:139` (`buildReceiveItems`). Change in
  T15, additive: a line type per box line with `supplier_batch` and `supplier_batch_absent` (the request name, FF03), a grouping helper
  that returns the request rows and the (row, packing index) → line map, and the lot count. The old `ReceiveRow` helpers stay until T16
  switches `receive-item.tsx` and `incoming-receive-dialog.tsx` (`:42-62` error mapper, `:82-106` attempt rebuild, `:209-220` outcome)
  and removes them. `suggestBoxes` keeps its rule over the lines of the item.

## Ownership per track

| Track | Branch / worktree | May write | Must not write |
|---|---|---|---|
| contract (ARC worker) | `feature/qc-receipt-batch-per-row` (this worktree) | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `packages/shared/src/qc/` | `apps/api/src/`, `apps/web/`, `docs/` |
| be (BE) | `feature/qc-receipt-batch-per-row-be` (worktree `platy-be`) | `apps/api/src/modules/application/qc/`, `apps/api/src/test/qc/`, `apps/api/src/test/migration/qc-internal-batch.migration.test.ts`, `docs/reviews/2026-12-21-qc-receipt-batch-per-row-be-security.md` | `apps/web/`, `packages/shared/`, `apps/api/prisma/` (team mode: a contract change goes through ARC) |
| fe (FE) | `feature/qc-receipt-batch-per-row-fe` (worktree `platy-fe`) | `apps/web/src/features/qc/`, `apps/web/src/test/qc/`, `docs/reviews/2026-12-21-qc-receipt-batch-per-row-fe-security.md` | `apps/api/`, `packages/shared/` |
| docs (ARC session) | `feature/qc-receipt-batch-per-row` | `docs/modules/qc/final-decision/`, `docs/prd/README.md`, this plan (ledger, `Execution Context`), `apps/api/docs/postman/`, the DESIGN, PLAN, and CODE track review records `docs/reviews/2026-12-21-qc-receipt-batch-per-row-{design,plan}-*.md` and `…-code-{be,fe}-*.md` | code paths, `docs/qa/`, the security, CODE branch, and QA review records |
| qa (QA session) | `feature/qc-receipt-batch-per-row`, after T24 | `docs/qa/2026-12-21-qc-receipt-batch-per-row.md`, `docs/reviews/2026-12-21-qc-receipt-batch-per-row-code-branch-r*.md`, `docs/reviews/2026-12-21-qc-receipt-batch-per-row-qa-*.md`, this plan's ledger | code paths, module docs |

Each holder writes its own `self-review <code>` ledger row (T2, T5, T13, T19, T27). The ARC session commits the rows of the BE and FE
holders with the merges T21 and T22.

Track PRs: `docs/team.md` → Hand-offs asks for a track PR into the branch. The roster chose "stop before push", so the tracks merge
locally into the branch with `git merge --no-ff` after their CODE review loop. The start bundle asks the user to approve this
exception. Without it, the run stops at T14 and T20 for a push.

## Execution Context

- Execution mode: 1 = Full execution (start bundle, user 2026-12-21)
- Transport: orca (Orca 1.4.314 app running; this session is an Orca terminal)
- Orchestrator: claude:opus-5.5 (this session)
- Doc author: claude:opus-5.5 (this session; SA and ARC = Kujangga)
- Doc reviewer: codex:gpt-6.3-astra effort high
- Main executor (contract): ARC = Kujangga (claude:opus-5.5)
- Parallel executors: be = Kujangga (claude:opus-5.5); fe = Kujangga (claude:opus-5.5)
- Code reviewer: codex:gpt-6.3-astra effort high (probe pass in use, O3 2026-12-21); fallback agy:gemini-4-neon-high not usable (O3 probe `agent_unconfigured`): two failed codex rounds stop the run (flow §5)
- Review cap: 5
- Finish: stop before push
- GitHub tracking: no
- Team mode: team
- Positions: SA=Kujangga; ARC=Kujangga; BE=Kujangga; FE=Kujangga; QA=Kujangga
- Track PR exception: approved (start bundle, user 2026-12-21): the BE and FE tracks merge locally with `git merge --no-ff` after their CODE review `APPROVED`; no push, no track PR
- QA report: `docs/qa/2026-12-21-qc-receipt-batch-per-row.md`; scope from README `## Acceptance criteria` (change 2026-12-21): black box
  AC75–AC88 and AB27–AB31, white box BR54–BR62, plus the re-run of AC26, AC27, AC51, AC52, AC57 with the replaced assertions
- Contract SHA: `66ba6706f` (T4, 2026-12-21). Caller type errors of the lock (T7 list; N2 predicted :40,137,171,178 and :19,27,42):
  - `apps/api/src/modules/application/qc/incoming/incoming.supplier-batch.service.ts:136` TS2322 (`new_value: string | undefined` into
    `QCLotBatchChangeCreateManyInput`), `:171` TS2345 (`string | undefined` to `string | null`), `:178` TS2345 (`string | undefined` to
    `string`) → T29
  - `apps/web/src/features/qc/incoming/incoming-supplier-batch-form.schema.ts:40` TS2322 (`supplier_batch: string | undefined` into the
    form row with `supplier_batch: string`) → T15
  - Contract notes for the tracks: the PATCH root rule "a number without a marked line: 422" is the exported
    `validateQCSupplierBatchRequest`, not part of the schema (Zod 4.6 refuses `.omit()` on a refined object, and the web form omits
    `idempotency_key`); T12 applies `RequestQCIncomingSupplierBatchSchema.superRefine(validateQCSupplierBatchRequest)` at
    `incoming.route.ts:105`. The line rule is in the `lots` refine, issue path `lots.<i>`. T9 adds `internal_batch_number` and
    `supplier_batch_absent` to the pick of `incoming-receive.shared.ts`. The message constants are exported (`QC_*_MESSAGE`)
- Fork SHA (track worktrees start here): `66ba6706f`
- Base commit: `ed062d6ff` (`origin/main`, user 2026-12-21: "semua perubahan ini menggunakan main sebagai basenya")
- Environment per track (O3, 2026-12-21; Postgres on host 127.0.0.1:5432; development Redis 127.0.0.1:56390; test Redis 127.0.0.1:6380):

  | Owner | Worktree | Development database | Dev `REDIS_DB` (56390) | Test database (slot) | Test `REDIS_DB` (6380) | API port | Vite port |
  |---|---|---|---|---|---|---|---|
  | contract (ARC) | `platy` | `flamboyan_qcbr_contract` | 8 | `flamboyan_qcbr_contract_test` | 5 | 3130 | 3131 |
  | be (BE) | `platy-be` | `flamboyan_qcbr_be` | 10 | `flamboyan_qcbr_be_test` | 6 | 3132 | 3133 |
  | fe (FE) | `platy-fe` | – | – | – (Vitest only) | – | 3134 | 3135 |

  The parallel API suite (`bun run --cwd apps/api test`) uses indexes 1–4 of 6380: one runner at a time, the QA baseline only.
  Workers run scoped tests on their slot. Each worker spec states its positions and tells it to skip the `AGENTS.md` boot
  sequence: the orchestrator ran `team:whoami` over HTTPS (O3 probe: the SSH fetch prompts and fails in a worker).

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| roster | – | claude:opus-5.5 | ed062d6ff | `start-feature` step 4, `orchestrator` O0 | 0 | transport orca; CLIs claude 2.1.353, codex 0.179.0, agy 1.6.1, opencode 1.18.31 |
| self-review SA | T2 | claude:opus-5.5 | 6e76f22fc → 9067473f5 | discovery Definition of Ready; `feature-design` step 6 part A | 0 | SA hand-off note, README `## Ready` |
| review-DESIGN r1 | – | codex:gpt-6.3-astra high | 9067473f5 | Orca worker, review worktree `platy-review` | REVISE | 4 high, 8 medium, 3 low; all 15 accepted, fixed in `d63e84c90`; `docs/reviews/2026-12-21-qc-receipt-batch-per-row-design-r1.md` |
| review-DESIGN r2 | – | codex:gpt-6.3-astra high | d63e84c90 | Orca worker ctx_cc8aa689c3f4 | REVISE | 3 medium, 2 low; all accepted, fixed in `cb2400900`; `…-design-r2.md` |
| review-DESIGN r3 | – | codex:gpt-6.3-astra high | cb2400900 | Orca worker ctx_a1b5da477e10 | APPROVED | 0 high or medium; 1 low fixed in `914da9e9f`; `…-design-r3.md` |
| review-PLAN r1 | – | codex:gpt-6.3-astra high | 914da9e9f | Orca worker ctx_e0e6bcaeff7e | REVISE | 2 high, 12 medium, 4 low; all 18 accepted, fixed in the next commit; `docs/reviews/2026-12-21-qc-receipt-batch-per-row-plan-r1.md` |
| review-PLAN r2 | – | codex:gpt-6.3-astra high | 451f8cb59 | Orca worker ctx_eb2224fb2fd4 | REVISE | 4 medium, 1 low; all accepted, fixed in the next commit; `docs/reviews/2026-12-21-qc-receipt-batch-per-row-plan-r2.md` |
| review-PLAN r3 | – | codex:gpt-6.3-astra high | e4fccb71a | Orca worker ctx_50f78de356df | APPROVED | 0 high or medium; 1 low (CODE branch record owner) fixed in the next commit; `docs/reviews/2026-12-21-qc-receipt-batch-per-row-plan-r3.md` |
| self-review ARC | T5 | claude:opus-5.5 | 914da9e9f → (this commit) | `feature-plan` Checklist; `references/plan-checks.md` | 0 | every task has Owner, skill, rules, Verification; groups in hand-off order; no `fe` task before T7; one owner per path; every AC75–AC88 clause and BR54–BR62 mapped; the suggestion endpoint has two consumers (T16, T17); greps: named constraints and triggers are asserted by name filter (`qc-lot-batch-changes.migration.test.ts:229-245`), no exact index list (`qc.list-indexes.test.ts:12`), widened-line callers listed in N2 |
| start bundle | T6 | claude:opus-5.5 | 0968f9f48 → (this commit) | AskUserQuestion | 0 | user approved the module docs and the plan; mode 1; track PR exception approved |
| readiness O3 | – | claude:opus-5.5 | 89c04749c → (this commit) | Orca probes; `createdb` ×4; `migrate deploy` (contract dev and test); `prisma generate`; `bun run --cwd apps/api build` | 0 | Docker started (test Redis 6380, dev Redis 56390); claude worker probe pass on the transport (two boot-sequence prompts, see `docs/testing/agent-transport-probes.md`); codex reviewer pass in use; agy fallback `agent_unconfigured`; 56390 index 11 and 13 skipped (not empty) |
| T4 | T4 | claude:opus-5.5 (ARC worker, Orca ctx_2e5e90e78362 phase A, ctx_e8452aa1eb25 phase B) | 1e5be1470 → 66ba6706f | orchestrator: `prisma migrate diff --from-config-datasource --to-schema` into `20261221115719_qc_internal_batch`; worker: `migrate deploy` and `status` (contract dev), `prisma generate`, `migrate deploy` (contract test), `bun run test:migration`, shared RED/GREEN, `bun run --cwd packages/shared gate`, `bun run check:parity`, `NODE_OPTIONS=--max-old-space-size=8192 bunx turbo run typecheck --filter=@erp/api --filter=@erp/web --continue` | 0;0;0;0;1;1→0;0;0;2 | four unintended `DROP INDEX` removed; CHECKs I17, I20, I21 and triggers I19, I20, I21 read by the orchestrator; test:migration 675 pass, 1 fail = BR21 of `shipment-arrival.migration.test.ts:264` (L358, same as the 2026-12-19 rows); shared RED 18 fail, GREEN 109 pass (orchestrator rerun: 109 pass); type errors only in the T7 callers |
| hand-off ARC | T7 | claude:opus-5.5 | 66ba6706f → (this commit) | – | 0 | contract SHA and caller list recorded; BE and FE (Kujangga) start from `66ba6706f` |

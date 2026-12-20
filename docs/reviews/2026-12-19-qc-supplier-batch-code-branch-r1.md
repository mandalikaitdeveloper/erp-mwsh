# CODE branch review r1: QC supplier batch

- Stage: CODE branch review (Full), round 1, the QA entry gate after T22
- Reviewed commit: `966bbac73` (range `3735c9499..966bbac73` on `apps`, `packages`, and `docs/modules/qc/final-decision`; commits of another session from user decisions of 2026-12-19 were out of scope: a105583ec, e7e95acad, ae4733de0, bc5465e6c, e4483a665, ae5c1e508, 1244687b3, dea9b8751, 1cb594640, 3d588ece3)
- Reviewers: codex `gpt-6.3-astra`, effort high, two Orca workers in detached review worktrees (read only): slice 1 be, shared, docs, Postman `ctx_29d2d4cb550e`; slice 2 fe `ctx_4d2474b7ad23`
- Verdict: REVISE (both slices). Both slices confirm that the web code matches the PATCH contract, the history, the error codes of both decisions, and the permission checks. BE1-04, BE1-07, and FE1-14 stay closed. The replies were in Indonesian; the findings below are a faithful English record.

## Slice 1 (be, shared, docs, Postman)

### BR1-S1-01 (medium) A NUL in the path slug reaches PostgreSQL

- Rules: H03, H05, T02. Path: `apps/api/src/modules/application/qc/incoming/incoming.route.ts:103`; `packages/shared/src/qc/incoming/incoming.schema.ts:617-618`.
- Evidence: `ParamQCIncomingSchema` uses `StockSlugSchema`, which only trims and limits the length. Hono decodes path parameters; the sanitizer checks only the query. A slug with an encoded NUL reaches `findIncomingIdentity`; PostgreSQL refuses the text parameter, and the error handler answers 500 (inferred).
- Fix: `refuseNulCharacter(StockSlugSchema)` for the path slug in the shared contract; a schema test and a PATCH route test with an encoded NUL that answers 422 and changes nothing.
- Disposition: **accepted**. The param schema is shared by the Incoming routes, so the fix also closes the gap for the older routes; it is stricter, not breaking.

### BR1-S1-02 (medium) The REJECT_LOT 422 example of Postman sends a RELEASED body

- Path: `apps/api/docs/postman/erp-flamboyan.postman_collection.json` (example of "Record QC decisions").
- Evidence: the example copied the request of the item, which sends `RELEASED` with totals, defects, photos, and `sampling_plan_key`. `incoming.decision.service.ts:201-204` calls `assertLotBatch` only for `REJECT_LOT`.
- Fix: use the AC59 multipart of `incoming.decision-hold.test.ts:363-378`: `expected_version`, `idempotency_key`, one `decision_items` line with `lot_slug`, `expected_lot_version`, `result: REJECT_LOT`, no photo part, on a counted HOLD lot without a batch.
- Disposition: **accepted**.

### BR1-S1-03 (low) "Tolak seluruh lot" has other keys than "Keputusan Akhir"

- Path: `docs/modules/qc/final-decision/ui.md:208,255`; Postman descriptions of the decisions.
- Evidence: `/decisions` needs `qc:incoming:decide`, and `incoming.decision.service.ts:159,206` also needs `qc:incoming:release` for `REJECT_LOT` and for a RELEASED over a HOLD without a new check. The ui.md row says "same" as "Keputusan Akhir"; Postman names only decide and the category read key.
- Fix: split the rows; align ui.md and Postman with `api.md:8-9`; name the 403 when one key is missing.
- Disposition: **accepted**.

### BR1-S1-04 (low) The Postman PATCH expects null after a receive that set BATCH-A

- Evidence: the receive example sends `BATCH-A` and stores the lot slug; the PATCH sends `expected_supplier_batch: null`, so the service answers 409 `STALE_VERSION` and the 200 test fails.
- Fix: take the batch with the slug from the receive or the detail, or send the value that the receive example set.
- Disposition: **accepted**.

### BR1-S1-05 (low) The detail example lacks `batch_changes` and newer required fields

- Evidence: the description names `batch_changes`, but the four lots of the 200 example have none; the example also lacks `quality_status`, `stock_place`, `available_qty`, and `total_box_count`, which `ResponseQCIncomingSchema` requires.
- Fix: update the lots of the example to the schema, with an empty history and a history that ends at the present `supplier_batch`.
- Disposition: **accepted**.

### BR1-S1-06 (low) Module doc status and wording

- Evidence: `README.md:3` still says `ready` for the change and links only the 2026-12-17 plan; `data.md:78` keeps `Planned <ts>`; `README.md:340` and `api.md:19` say "nested read", while `internal/incoming-read.shared.ts:79,119-134` uses one separate history query with `LATERAL` and `LIMIT 20` (BE-SEC-01); `flow.md:94` points to step 7 for a write of step 6.
- Fix: mark implemented, link the 2026-12-19 plan, name the migration `20261219090000_qc_lot_batch_changes`, describe one history query for all lots with 20 rows per lot, correct the step.
- Disposition: **accepted**.

### BR1-S1-07 (low) The AB17 setup sends a REJECT_LOT body that the route refuses

- Path: `apps/api/src/test/qc/incoming/incoming.supplier-batch.test.ts:100`.
- Evidence: `seedRejectedWhole` uses `requestOf`, which adds `total_reject_qty: 0`; `incoming-decision.schema.ts:93-94` refuses any total for `REJECT_LOT`. The service test passes around the route check.
- Fix: the AC59 body builder without totals and defects, as `incoming.decision-hold.test.ts:363-368`.
- Disposition: **accepted**.

### BR1-S1-08 (low) The migration test fixture puts values into SQL text

- Rule: D04 (BSEC003). Path: `apps/api/src/test/migration/qc-lot-batch-changes.migration.test.ts:28-42`.
- Evidence: `literal` puts values between quotes; a valid batch with an apostrophe would break the fixture SQL. The values are constants of the test.
- Fix: bound parameters through the `sql` tag, as BE3-02. Keep `migration.sql` run as one file.
- Disposition: **accepted**.

### BR1-S1-09 (low) Non-null assertion on the locked lot

- Rule: G07. Path: `incoming.supplier-batch.service.ts:111`; tests `incoming.supplier-batch-read.test.ts:26`, `incoming.final-decision.test.ts:298`, `incoming.supplier-batch.test.ts:63,248`.
- Fix: check the lookup, or state the guarantee of `lockItemLots` at the use; give the fixture lookups a message with the lot identity.
- Disposition: **accepted**.

## Slice 2 (fe)

### BR1-S2-01 (medium) A resend refusal can be overtaken by the first request

- Rules: FS10, FS12, DS-M07, S11, T07, T08. Path: `apps/web/src/features/qc/incoming/use.incoming-supplier-batch.ts:14-21`.
- Evidence: request K changes lot A from X to Y while lot B holds Y. K waits before the Incoming lock and the client loses the answer. "Kirim Ulang" overtakes K and gets `QC_SUPPLIER_BATCH_DUPLICATE`, so the client releases the attempt. Another account changes B from Y to Z. K can now save Y after the user accepted the refusal. The service records the key only on success.
- Fix proposed: bind a definite refusal to the key and hash on the server, align N12 and the client classification.
- Disposition: **accepted risk, follow-up**. The window needs the first request to wait before the lock longer than a resend round trip and a write of another account. The late save is the user's own request, checked against its `expected_supplier_batch` under the lock, with its history row and audit event; no invalid state results. The Penyerahan command classifies `STALE_VERSION` and `QC_STATE_INVALID` as sure in the same way (`use.penyerahan.ts:73-76`). A keyed refusal record changes every QC command, so it goes to a cross-module follow-up beside BE1-04.

### BR1-S2-02 (medium) A batch set in another session does not open the decisions

- Rules: BR43, AC53, AC59. Path: `incoming-final-dialog.tsx:85,128,164-168`; `use.incoming-decision-form.ts:99-102`.
- Evidence: Kepala QC reads a null batch. The warehouse saves "B-2412" in another session. "Simpan" and "Tolak seluruh lot" stay off: the Alert offers no read, the detail is fresh for 15 minutes, and focus reads are off (`lib/query.ts:7,15`).
- Fix: a read action on the batch Alert of both dialogs, or a read at the open of a lot that waits for the batch; the entries stay.
- Disposition: **accepted**.

### BR1-S2-03 (medium) A QC_STATE_INVALID refusal keeps the decided lot as a field

- Rules: BR44, AC56, AB17. Path: `incoming-batch-dialog.tsx:119-125,159-168`.
- Evidence: the warehouse edits A and B; QC decides A before "Simpan". The API refuses the PATCH with 400 `QC_STATE_INVALID`. The rematch uses the old detail, which still shows A open, so the next save sends A again.
- Fix: read the detail again after `QC_STATE_INVALID` and match again by slug, keeping the change of B; a failed read offers a retry. Test a first refusal without an earlier "Periksa Data".
- Disposition: **accepted**.

### BR1-S2-04 (medium) Inner spaces of a batch collapse on Penyerahan and in prints

- Rules: BR44, BR47, I12, I17, AC58. Paths: `penyerahan/components/penyerahan-detail.tsx:36`; `penyerahan/penyerahan-print.ts:50`, `incoming/prints/lot-document.ts:18`, `arrival-print.ts:46`, `lib/utils/print-report.ts:398-403,439-442`.
- Evidence: "B  1" and "B 1" are two valid batches of one item; HTML shows both as "B 1".
- Disposition: **accepted for the Penyerahan screen** (AC58 of this change): the batch cell keeps its spaces, as FE1-06 does on the Incoming. **Follow-up for the prints**: the print templates belong to the QC form print work of the other session (bc5465e6c, e4483a665), which is still active; the item goes to that work.

### BR1-S2-05 (medium) A batch with a line break loses it at an edit

- Rules: BR41, I17, L461. Path: `incoming-batch-dialog.tsx:204-206`.
- Evidence: the shared schema and I17 allow an inner LF; a one-line input shows "B12" for "B\n12", and an edit sends the value without the break.
- Disposition: **accepted risk, follow-up**. A line break can enter only through a direct API call: both screens use one-line inputs. The edit sends what the user saw, with the stored value as `expected_supplier_batch`, and the history keeps the old value. Refusing control characters needs a contract change of the batch field for `Terima Fisik` and this request together; it goes to a follow-up contract change.

### BR1-S2-06 (low) A server field error after a resend is not checked again at a correction

- Rules: DS-M06, FU10. Path: `incoming-batch-dialog.tsx:64-66,119-125,135-138`.
- Evidence: after a lost answer, a reopen and "Kirim Ulang" with a duplicate refusal leave the form unsubmitted (the resend does not pass `handleSubmit`), so the message and `aria-invalid` stay after the correction.
- Fix: check a corrected field again after a server error, also after a reopen. Test a 400 at `["lots",0,"supplier_batch"]` and a correction without "Simpan".
- Disposition: **accepted**.

## Next step

Fixes: fe (S2-02, S2-03, S2-04 screen, S2-06) in the fe worktree; be and contract (S1-01, S1-07, S1-08, S1-09) in the be worktree after the gate baseline; docs and Postman (S1-02 to S1-06) by the orchestrator. Then a delta round r2.

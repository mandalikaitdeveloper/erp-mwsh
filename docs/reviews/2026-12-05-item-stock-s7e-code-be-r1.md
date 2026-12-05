# Item stock S7e — CODE review be r1

Reviewed commit: `4233c4a11` (branch `feature/item-stock-reject-return-be`), diff base `84c150235`.
Reviewer: Codex CLI via Orca, model gpt-6-luna, effort high, 9 parallel slices (A, B1, B2, C1, C2, D1, D2, E, F). Builder: claude-haiku-5-5.

```text
Verdict: REVISE
Summary: [Certain] Outlet return route, controller, service, schema, and tests show missing authorization coverage on some routes and duplicated helpers across the three document features. The receipt create and reverse flows use idempotency keys, transactions, ordered locks, and per-line locking; T13 owns cross-feature race evidence.

Findings:
- id: C1-F1
  severity: medium
  rule: T02 / S01
  path: apps/api/src/test/warehouse/item-stock/outlet-return/outlet-return.routes.test.ts:146
  evidence: GET list has 401 and 403 coverage and upload/download have both, but GET outlet-options, POST create, and POST reverse lack unauthenticated 401 assertions; tests assert 403 for reverse but no 401. T9 verification explicitly requires 401 and 403.
  fix: Add endpoint-level unauthenticated requests asserting 401 for outlet-options, create, and reverse.
- id: C1-F2
  severity: low
  rule: AGENTS.md coding guideline 3
  path: apps/api/src/modules/application/warehouse/item-stock/outlet-return/outlet-return.service.ts:73
  evidence: assertDateWindow and jakartaMonthKey duplicate identical helpers in condition.service.ts:72,132 and disposal.service.ts:80,91. Attachment modules also duplicate request-hash/replay helpers and deleteOrphanObject across the three document features.
  fix: Move repeated business-agnostic date/month or attachment cleanup helpers into a shared item-stock location, and reuse them.

Coverage: Reviewed the four assigned outlet-return source files and their route/create/reverse/freeze/options tests; checked T9 requirements AC130–AC133, AC140–AC141, route authorization, S11 replay behavior, documented lock order, per-condition stock operations, and bounded outlet options. No N+1 query found in the assigned paths; create/reverse line loops use locked batched items and bulk ledger writes.
Limitations: Did not run tests as instructed. T13 cross-feature race tests and T14 security evidence were not independently evaluated; other slices remain out of scope.

=====

Verdict: REVISE
Summary: Slice C2 review finds duplicate attachment behavior helpers and missing parallel idempotency coverage for receipt creation, reversal, and upload. Read paths use bounded single-query aggregation and document reads avoid database N+1; documented per-condition reservation semantics are not directly exercised by the slice's tests.

Findings:
- id: C2-F1
  severity: medium
  rule: T08 (S11)
  path: apps/api/src/test/warehouse/item-stock/outlet-return/
  evidence: The suite tests identical replay and payload conflict for create and reverse, and identical upload replay, but contains no concurrent same-key request test or per-actor create idempotency test. A concurrent duplicate can reach the unique constraint path, and actor scope behavior could regress without a test.
  fix: Add database-backed parallel identical-request tests for create, reverse, and attachment upload, plus a create test proving the same key from another actor is a distinct scoped request.
- id: C2-F2
  severity: low
  rule: AGENTS.md coding guideline 3 (DRY)
  path: apps/api/src/modules/application/warehouse/item-stock/outlet-return/outlet-return-attachment.shared.ts:28
  evidence: Request hash, DTO mapping, replay lookup/conflict, and cap check duplicate the equivalent helpers in condition/condition-attachment.shared.ts and disposal/disposal-attachment.shared.ts; only relation field and operation label vary.
  fix: Move the common attachment operations into one item-stock helper with typed relation/DTO adapters, leaving feature-specific constants and relation selection at the callers.

Coverage: Read the three requested shared files and the outlet-return tests; checked S11 replay/conflict, D09 query shape, D12-D14 lock responsibility comments, and available AC132/AC141 coverage against S7e docs and plan T7-T14.
Limitations: Did not run tests as instructed; did not inspect other slices or verify route-level lock implementation beyond references needed to assess these helpers.

=====

Verdict: REVISE
Summary: Review commit 4233c4a11 against the required backend rules and S7e docs. Found a data integrity mismatch in the ledger and a missing outlet-clean test. No files were changed and no tests were run.

Findings:
- id: A-F1
  severity: medium
  rule: D14, T07
  path: apps/api/src/lib/item-stock-ledger.ts:365
  evidence: S7e flow.md requires reservation keys by item, Warehouse, and stock condition; this helper accepts condition in the key, but its comment and the Step of reservation apply the legacy GOOD-only contract in line 268 and the shared key aggregation must be checked: duplicate entries for different conditions can be combined incorrectly if aggregation omits condition. The T7 tests assert single-key REJECT and RETURN but do not cover same item/Warehouse reserved concurrently across different conditions.
  fix: Ensure every grouping/deduplication and resulting balance lock/write key includes stock_condition; add a regression test for two condition keys of the same item and Warehouse.
- id: A-F2
  severity: low
  rule: T12 / D14
  path: apps/api/src/test/outlet/outlet.service.test.ts
  evidence: Plan N4 explicitly requires a test proving a trashed outlet with an outlet-return receipt stays during Clean Trash; this diff adds only the Prisma relation predicate in outlet.service.ts:267-275, with no matching test assertion found in the required test file.
  fix: Add a service test that creates a trashed outlet with a receipt and asserts clean skips it.

Coverage: Reviewed requested five files’ diffs and relevant full-file sections; checked ledger T7 tests, outlet service test inventory, plan T7–T14, S7e flow, and recorded security dispositions. No duplicated helper across requested files found.
Limitations: Did not run tests per instruction; did not inspect other slices except relevant plan/test references. Finding A-F1 needs validation against remaining key aggregation logic and exact implementation detail.

=====

Verdict: REVISE
Summary: [Certain] Disposal create, transitions, locking, and CRUD tests mostly follow the documented lifecycle; no files were changed and no tests were run. [Certain] Create replay and conflict are covered, but parallel identical create replay is not directly tested, and list reads run count plus page with separate queries inside a RepeatableRead transaction.

Findings:
- id: D1-F1
  severity: medium
  rule: D12, D14, T07
  path: apps/api/src/modules/application/warehouse/item-stock/disposal/disposal.service.ts:143
  evidence: update/cancel/approve lock the disposal row, then Warehouse, then item rows; however, concurrent edits to two different disposal documents sharing overlapping item sets lock item IDs using the helper's documented sorted ordering. No edit-vs-edit disposal race test exists; current s7e races cover competing creates and approve/cancel/upload, so regressions in version serialization and per-item reservation diff are not race-tested.
  fix: Add a real-DB race test for concurrent edits of the same document and/or overlapping item reservations, asserting one version winner and reservation totals.
- id: D1-F2
  severity: low
  rule: T08
  path: apps/api/src/test/warehouse/item-stock/disposal/disposal.create.test.ts:107
  evidence: Tests cover sequential identical replay and same-key/different-body conflict, but no parallel identical POST test confirms exactly one disposal and reservation under simultaneous requests. T13's planned race case exercises different-key creates against shared REJECT stock.
  fix: Add a concurrent same-key/same-hash create test and assert one document, one reservation, and one replay result.

Coverage: disposal route, controller, service, and schema diffs and full service/controller files; disposal service and route tests plus s7e races; BR70/72/73, AC134–AC141, plan T10/T13; route authorization, input/body limits, upload checks, idempotency, transition locking/order, and N+1 review. No copied helper requiring extraction found; no await-in-loop or mocking of the unit under test found.
Limitations: Did not run tests or gates. Did not inspect slices outside the assigned four files except the named tests and required flow/plan rules.

=====

Verdict: REVISE
Summary: **[Certain]** Commit cocok dan helper kondisi sesuai sebagian besar kontrak, idempotensi, dan pola lock yang diperiksa. Temuan medium:  mengasumsikan dua movement tersedia lalu memakai non-null assertion, sehingga data movement parsial menghasilkan 500 tanpa error domain yang stabil; helper upload berduplikasi penuh lintas tiga fitur.

Findings:
- id: B2-F1
  severity: medium
  rule: G07, E01
  path: apps/api/src/modules/application/warehouse/item-stock/condition/condition-read.shared.ts:133
  evidence:  untuk kedua movement; bila dokumen tidak memiliki movement untuk kondisi asal/tujuan, dereference  atau  pada baris 141–142 memicu TypeError 500, bukan error domain.
  fix: Periksa kedua hasil dan lempar AppError stabil untuk integritas dokumen yang rusak sebelum memetakan saldo.
- id: B2-F2
  severity: low
  rule: AGENTS.md coding guideline 3
  path: apps/api/src/modules/application/warehouse/item-stock/condition/condition-attachment.shared.ts:28
  evidence: Pola hash, select, mapper upload, replay lookup, dan cap identik di outlet-return/outlet-return-attachment.shared.ts:14–86 dan disposal/disposal-attachment.shared.ts:14–83; tiga salinan memerlukan pembaruan paralel.
  fix: Pindahkan mekanisme generik attachment ke primitive bersama yang sesuai, dengan parameter model/link dan batas maksimum.

Coverage: T7–T8 helper condition attachment/read/write; BR67–BR68, AC124, AC127–AC131, AC140–AC141; S11, D12–D14, D09; replay/race dan read-transaction test files ditinjau; tidak ada loop query per-row pada slice. Tidak menemukan temuan idempotensi atau race lock pada helper ini.
Limitations: Tidak menjalankan tes sesuai instruksi; pemeriksaan route, service orchestration, security evidence, dan requirement lain di luar ketiga file slice tidak dilakukan.

=====

Verdict: REVISE
Summary: Review menemukan satu gap test race dan satu duplikasi helper lintas modul. Lock dokumen, gudang, item, dan saldo tampak menjaga urutan S7e serta reservasi per kondisi; idempotensi create/edit memakai key dan hash di transaksi.

Findings:
- id: F-F1
  severity: medium
  rule: T07 / D14
  path: apps/api/src/test/warehouse/transfer/transfer.item-condition.test.ts
  evidence: Tes di file ini memeriksa create/edit/sendi/receipt dan kondisi, tetapi tidak menjalankan dua draft transfer paralel yang memperebutkan saldo REJECT/RETURN sama; T13 Verification secara spesifik mensyaratkan dua disposal dan transfer draft paralel pada REJECT. Keberhasilan serial tidak akan mendeteksi race di reservasi per kondisi.
  fix: Tambahkan race test paralel transfer draft melawan writer lain untuk kondisi sama, lalu pastikan hanya satu reservasi dapat memakai saldo tersedia.
- id: F-F2
  severity: low
  rule: DRY / AGENTS.md Coding guidelines 3
  path: apps/api/src/modules/application/warehouse/transfer/internal/transfer-item.shared.ts:69
  evidence: lineKeyOf menggabungkan item dan kondisi, sementara helper serupa perlu digunakan untuk condition, outlet-return, dan disposal yang semuanya membentuk lookup/reservasi per kondisi; duplikasi helper ini tercatat bertentangan dengan permintaan DRY lintas tiga fitur.
  fix: Tempatkan helper key kondisi pada shared lib yang sesuai dan gunakan dari ketiga modul.

Coverage: Memeriksa diff dan full file tiga file cakupan, alur S7e, T11 Verification, D12-D14/S11/D09 dan test kondisi serta draft/routes; create/edit idempotensi dan query item picker terikat kondisi terlihat.
Limitations: Tidak menjalankan tes sesuai instruksi; hanya membuka file tes terkait untuk coverage. Tidak menilai file di slice paralel kecuali referensi panggilan atau tipe.

=====

Verdict: REVISE
Summary: [Certain] Reviewed the three requested shared helpers against the disposal behavior, module requirements, tests, and parallel attachment helper. The picker and detail mapping use bounded batched reads, and replay lookup has matching retry behavior; one DRY concern remains.

Findings:
- id: D2-F1
  severity: medium
  rule: A08 (DRY)
  path: apps/api/src/modules/application/warehouse/item-stock/disposal/disposal-attachment.shared.ts:1
  evidence: This 83-line helper is function-for-function duplicated from outlet-return/outlet-return-attachment.shared.ts, with corresponding names/schema/foreign-key substitutions; item-stock condition has the same attachment replay and cap behavior. Only the entity-specific field, DTO, and max count differ.
  fix: Extract the shared select, request-hash construction, upload mapping, replay conflict handling, and cap check into a shared item-stock document-attachment helper; pass scoped foreign key, namespace, DTO mapper, and cap as needed.

Coverage: Reviewed exactly the three requested disposal shared files and their full contents/diff; inspected disposal route and attachment tests for replay, permissions, and picker behavior; checked T10, AC134/135/139/140, API attachment rules, and compared outlet-return attachment helper. D09 is satisfied in the picker/detail balance reads with a single query each; attachment concurrency must be covered by parallel T13, outside this slice's specified tests.
Limitations: Did not run tests per instruction. Did not inspect other slices beyond the attachment helper comparison. Could not establish T07 race coverage from the disposal test directory alone.

=====

Verdict: REVISE
Summary: [Certain] T12 tab rows report total_qty from the full live balance, but the page’s per-condition outputs omit HOLD and total accounting remains consistent. [Certain] Reviewed SQL aggregation and report labels; found no N+1 or race behavior in this read-only slice. Tests cover FG list and CSV/print behavior for AC142; route auth and mutation idempotency are outside this slice.

Findings:
- id: E-F1
  severity: medium
  rule: H06
  path: apps/api/src/modules/application/warehouse/item-stock/stock/stock-report.shared.ts:50
  evidence: Requested column keys are accepted for every ItemType, but FG-only keys reject_reserved_qty, return_qty, and return_reserved_qty are registered globally in DAFTAR_LABELS. An RM caller can request those columns and get synthetic zero values because the shared query emits no RETURN aggregates for RM; the intended contract says these columns are FG-specific (S7e BR75).
  fix: Reject FG-only report columns when itemType is RM, or derive the allowed key set by itemType before mapping requested columns.

Coverage: Reviewed all five assigned source files, T12 verification plan, BR65–BR75 context, and stock list/report/card/tab plus opname tests for relevant behaviors.
Limitations: Did not run tests per instruction; route 401/403, mutation idempotency and locking are outside assigned files; no cross-slice implementation audit.

=====

Verdict: REVISE (slice B1, read from the transcript: the worker ended without worker_done)
Findings:
- id: B1-F1
  severity: medium
  rule: S06, S19, S22
  path: apps/api/src/modules/application/warehouse/item-stock/condition/condition.route.ts:62
  evidence: uploadBodyLimit caps the whole body at DOCUMENT_FILE_MAX_BYTES + 1 MiB; multipart framing could push a file just under 50 MiB over it.
  fix: more overhead room, or a stream limit.
```

## Dispositions (orchestrator, ARC, 2026-12-05)

| ID | Severity | Disposition | Evidence or fix |
|---|---|---|---|
| A-F1 | medium | rejected | Every ledger key includes the condition: `balanceKey` (`item-stock-ledger.ts:165`), `keySql` (`:166`), the balance read `WHERE (item_id, warehouse_id, stock_condition) IN` (`:201`, `:509`). The reviewer marked it "needs validation" |
| A-F2 | low | rejected | The test exists: `apps/api/src/test/outlet/outlet.service.test.ts:286` |
| B1-F1 | medium | rejected | Same limit as the approved S7b reject upload (`reject/reject.route.ts:63` at `84c150235`). The 1 MiB slack is far above multipart framing (a few hundred bytes plus a 120-character title) |
| B2-F1 | medium | accepted | Throw a stable AppError when a condition document lacks the movement of its from or to condition, before the balance mapping |
| B2-F2, C1-F2, C2-F2, D2-F1 | low, low, low, medium | accepted (one fix) | Move the shared attachment helpers (select, request hash, upload mapping, replay conflict, cap) and the date-window and Jakarta-month helpers into one item-stock shared place; the three modules keep only their relation, DTO, and limits |
| C1-F1 | medium | accepted | Add 401 tests for outlet-options, create, and reverse |
| C2-F1, D1-F2 | medium, low | accepted | Add parallel same-key tests: receipt create, receipt reverse, receipt upload, disposal create (one document, one posting or reservation) |
| D1-F1 | medium | accepted | Add an edit-versus-edit race on one disposal (one version winner, reservation total equals the winner's lines) |
| E-F1 | medium | accepted | Refuse the FG-only report keys `reject_reserved_qty`, `return_qty`, `return_reserved_qty` for an RM report (400 validation) |
| F-F1 | medium | rejected | The AB33 race test runs two disposals and a transfer draft on the same REJECT in parallel: `apps/api/src/test/warehouse/item-stock/s7e.races.test.ts:238` |
| F-F2 | low | rejected | The item plus condition key exists only in transfer lines; receipts and disposals key by item (unique item per document, `data.md` → S7e) |

Candidate lessons: an Orca codex reviewer can end its turn without `worker_done` (B1); read its transcript before a retry.

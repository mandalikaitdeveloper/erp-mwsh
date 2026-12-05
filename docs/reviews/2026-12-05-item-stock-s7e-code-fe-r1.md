# Item stock S7e — CODE review fe r1

Reviewed commit: `bfd0a062b` (branch `feature/item-stock-reject-return-fe`), diff base `84c150235`.
Reviewers via Orca: codex gpt-6-luna effort high on 11 slices (API, R1, R2, C1, C2, D1, D2, O1, O2, S1, S2); claude opus on the slice API (terra-written code). Builders: codex gpt-6.1-terra (T16, T22), claude sonnet (T17–T21, T24 fixes).

```text
Verdict: REVISE
Summary: [Certain] Reviewed the requested slice at bfd0a062b against S7e UI, frontend rules, integrity requirements, and available matching tests. Found two medium issues: client quantity fallback computes Sisa from raw balance without reservation when the API omits its authoritative available field, and a shared date/file helper is housed in the condition feature despite reuse by outlet-return and disposal.

Findings:
- id: C2-F1
  severity: medium
  rule: FD09
  path: apps/web/src/features/warehouse/item-stock/condition/condition-moves.ts:49
  evidence: conditionSourceQty falls back to return_qty minus return_reserved_qty when return_available_qty is null. This derives the quantity available to authorize an operation from balance fields in the browser; the fallback can diverge from server authority and is used to display Sisa.
  fix: Use only the API's authoritative return_available_qty for display, or show unavailable when it is absent; keep server validation authoritative.
- id: C2-F2
  severity: medium
  rule: DRY / Coding guidelines 3
  path: apps/web/src/features/warehouse/item-stock/condition/condition-form.schema.ts:45
  evidence: isConditionDateDisabled is imported by outlet-return/components/outlet-return-form.tsx and disposal/components/disposal-form.tsx; condition-files.ts is also reused by disposal/components/disposal-attachment-upload.tsx. These shared item-stock rules live inside condition/.
  fix: Move the business-agnostic date and attachment helpers to item-stock/shared/ and update imports.

Coverage: Reviewed diff and full contents of all requested files, plus condition form/reversal callers, condition outcome hook, matching unit/UI tests, S7e ui.md requirements, and F/DS/security checklist rules. Confirmed condition date/file helper reuse and available tests for command key lifecycle, schema conversion, file validation, reversal messaging, and URL search behavior.
Limitations: No tests were run. The named component file exists and was reviewed despite an initial cat path typo; route/backend permission parity and other slices were outside scope.

=====

Verdict: REVISE
Summary: [Certain] The service and query layers mostly follow the expected patterns, and the command outcome hooks preserve idempotency for create, reverse, and attachment upload. Two medium findings remain in the disposal mutation hook naming and uncoupled idempotency for disposal edits.

Findings:
- id: API-F1
  severity: medium
  rule: FD10
  path: apps/web/src/features/warehouse/item-stock/disposal/use.disposal.ts:120
  evidence: useActionDisposalChanges returns useMutation objects named update, cancel, and approve, but does not return mutation hooks named useForm* or useAction*. This contradicts the required mutation hook naming; consumers can invoke mutations without the designated action wrapper conventions.
  fix: Replace this hook with named useAction* hooks or one explicitly named action hook per operation, preserving typed mutation generics.
- id: API-F2
  severity: medium
  rule: FS10, FS12
  path: apps/web/src/features/warehouse/item-stock/disposal/use.disposal.ts:122-124
  evidence: update, cancel, and approve use ordinary useMutation calls and pass bodies directly to service.update/cancel/approve. These mutation contracts do not wrap an attempt slot, identity binding, idempotency key lifecycle, or uncertain outcome replay. If those operations can commit and lose the response, retrying can submit a new request without the same key.
  fix: Route each write through the shared command outcome and attempt-slot pattern with a stable key per form/page open and replay the same payload while uncertain, or document that these APIs are intentionally outside idempotency scope and enforce that at the contract/backend layer.

Coverage: Reviewed assigned diffs and full current files for the three feature service/query/hook groups and transfer labels; checked F-rules, security checklist, design rules, module API/UI references, security evidence disposition, and matching tests for service exact calls and hook behavior. No client-side stock balance authority or per-row API loop found in these files.
Limitations: Did not run tests as instructed. UI element and rendered AC coverage is limited because this slice contains data-layer files; backend permission parity and full cross-slice screen behavior were not re-reviewed.

=====

Verdict: APPROVED
Summary: [Certain] Reviewed the requested disposal frontend slice against the relevant F/DS/security rules and S7e screen requirements. No high or medium findings remain; component tests assert the key rendered behavior and create request body.

Findings:
- None.

Coverage: All eight requested disposal files; list/new screens, search handling, form conversion, error mapping, labels, status view text; corresponding disposal list/new/schema/search tests; relevant S7e ui.md rows and AC134–AC140.
Limitations: Did not run tests as instructed; reviewed only D2 slice and did not verify backend endpoints or files owned by parallel slices.

=====

Verdict: REVISE
Summary: [Certain] Slice review found a medium design-rule issue: the reverse action is implemented as a destructive operation inside a non-destructive confirmation dialog. Other reviewed requirements are adequately covered by the inspected UI and tests.

Findings:
- id: C1-F1
  severity: medium
  rule: FF08
  path: apps/web/src/features/warehouse/item-stock/condition/components/reverse-condition-dialog.tsx:67
  evidence: The destructive action uses ConfirmDialog, but does not pass its destructive variant; ConfirmDialog defaults to variant=default, while this action reverses posted stock. This differs from outlet-return/components/outlet-return-reverse-dialog.tsx, the corresponding shared-domain flow, which should be compared for consistent destructive treatment.
  fix: Pass variant="destructive" to the confirmation dialog and add an assertion for its destructive affordance if the primitive exposes it.

Coverage: Reviewed all eight assigned component files, their diffs and full contents, relevant condition tests, condition mutation hook key lifecycle, design section S7e, F-rule index, and frontend security checklist. Checked form field order and move permission choices, displayed source quantity, detail balances and attachment behavior, history filtering/states, reversal eligibility, typed action hook use, and absence of per-row API calls.
Limitations: Did not run tests as instructed. Backend route authorization and full permission matrix were outside this slice; no idempotency lifecycle issue was found in the inspected condition hook chain.

=====

Verdict: REVISE
Summary: [Certain] Saya meninjau file slice terhadap aturan frontend, desain S7e, permission, integritas, dan tes terkait. Satu temuan low: tanggal kejadian dirender mentah tanpa format Indonesia.

Findings:
- id: D1-F1
  severity: low
  rule: DS-T03
  path: apps/web/src/features/warehouse/item-stock/disposal/components/disposal-detail-screen.tsx:57
  evidence: document.occurred_on dirender langsung sebagai dd, sementara DS-T03 mensyaratkan tanggal UI diformat dengan locale id.
  fix: Format tanggal kejadian memakai helper tanggal yang sesuai dengan locale Indonesia.

Coverage: Delapan file komponen yang ditugaskan; perbandingan terhadap ui.md S7e (elemen, tindakan, permission, states); uji rendered detail/edit dan panggilan service disposal terkait; hook upload, approve, cancel, update untuk lifecycle outcome/idempotensi; pemeriksaan FD09/FD06/FD10 serta reuse condition file validation.
Limitations: Tidak menjalankan tes sesuai instruksi; tidak meninjau implementasi route/backend atau file di luar slice kecuali referensi langsung untuk hook dan kontrak.

=====

Verdict: REVISE
Summary: [Certain] Layar retur outlet mengikuti field, alur konfirmasi, permission tombol, dan hasil API yang ditetapkan pada S7e. Saya menemukan tindakan Periksa Data pada form hanya membuka list di tab baru, sehingga tidak memastikan hasil mutasi seperti alur O1 yang diuji dan label UI-nya menginstruksikan; tes komponen mem-mock hook outcome, jadi tidak membuktikan request persis pada layer komponen.

Findings:
- id: O1-F1
  severity: medium
  rule: FS12 / DS-M07
  path: apps/web/src/features/warehouse/item-stock/outlet-return/components/outlet-return-new-screen.tsx:114
  evidence: Saat outcome tidak pasti, tombol berlabel Periksa Data menjalankan window.open('/warehouse/item-stock/fg/outlet-return', '_blank', ...). Itu hanya membuka list dan tidak memuat dokumen berdasarkan payload atau membandingkan status/slug; pengguna tetap tidak tahu apakah percobaan tersimpan. Tes outlet-return-new-screen.test.tsx hanya menegaskan notice dan Kirim Ulang; tidak menguji aksi Periksa Data.
  fix: Sediakan alur pemeriksaan yang mengambil data penerimaan berdasarkan identitas percobaan (atau jelaskan bahwa pengguna harus mencari dokumen secara manual dan tetap mempertahankan penguncian sampai hasil dipastikan); tambah tes aksi yang membuktikan status benar-benar diperiksa.

Coverage: Membaca diff dan file penuh delapan komponen yang ditugaskan; mencocokkan layar list/create/detail, states, field, actions, dan permissions dengan ui.md S7e; membaca aturan frontend F/DS serta checklist frontend-code-review dan frontend-security-review; meninjau tes outlet-return list/new/detail serta tes hook dan service untuk idempotensi dan API calls; memeriksa shared item-lines-table untuk kuantitas server. Tidak melihat API call per row; request bisnis ada di hook/service.
Limitations: Tidak menjalankan tes sesuai instruksi. Backend route tidak diverifikasi karena bukan bagian slice; tidak menilai baris lain dari branch. Rincian untuk AC di luar kepemilikan komponen dibatasi oleh scope slice.

=====

Verdict: REVISE
Summary: [Certain] Pemeriksaan pada bfd0a062b menemukan satu temuan medium pada validasi tujuan transfer REVERSE. Baris Reject/Return tidak menerima pesan BR71 yang ditetapkan ui.md ketika rutenya tidak valid.

Findings:
- id: S2-F1
  severity: medium
  rule: FD09 / AC143
  path: apps/web/src/features/warehouse/transfer/transfer-form.schema.ts:13-20
  evidence: Skema REVERSE menolak hanya baris GOOD dan selalu memakai TRANSFER_ROUTE_REVERSE_MESSAGE ("Gudang tujuan tidak dipasok dari gudang asal"). ui.md S7e Messages menetapkan pesan itu hanya saat baris GOOD ada; untuk baris REJECT/RETURN saja, pesan harus "Gudang tujuan tidak memiliki rute pasokan dengan gudang asal". Berkas transfer-form.tsx:232-238 juga membawa error field ke langkah informasi tanpa membedakan kondisi baris.
  fix: Pilih pesan berdasarkan apakah baris GOOD ada, dan terapkan validasi rute sesuai kondisi yang dikirim; tambah tes render untuk pesan khusus baris Reject/Return.

Coverage: Memeriksa delapan file slice yang ditugaskan beserta diff terhadap 84c150235, aturan frontend F/DS dan checklist review, dokumen S7e, serta tes terkait daftar, kolom, dan formulir transfer. Tidak menjalankan tes sesuai instruksi; tidak menilai file milik slice lain.

Limitations: Tidak menjalankan tes atau gate dan tidak menilai implementasi backend maupun route di luar slice.


=====

Verdict: REVISE
Summary: Ada dua temuan medium pada tabel kolom saldo dan tabel baris item: perubahan S7e belum memiliki tes perilaku yang akan gagal jika tampilan pecah. Berkas lain yang diperiksa tidak menunjukkan temuan high atau medium.

Findings:
- id: S1-F1
  severity: medium
  rule: FQ02, FQ07
  path: apps/web/src/features/warehouse/item-stock/stock/components/stock-columns.tsx:79
  evidence: Helper fgConditionColumnGroups baru merender grup Gudang Reject/Return dengan Saldo dan Dipesan, tetapi test stock-columns.test.ts hanya memeriksa kolom SKU; tidak ada tes yang memanggil pembaca cell untuk memverifikasi header, nilai empat sel, atau fallback nilai optional menjadi 0 yang diwajibkan AC124/AC142.
  fix: Tambahkan tes kolom FG yang memeriksa label grup dan nilai Saldo/Dipesan Reject serta Return, termasuk nilai optional yang hilang; pastikan tes gagal jika cell memakai field yang salah.
- id: S1-F2
  severity: medium
  rule: FQ02
  path: apps/web/src/features/warehouse/item-stock/shared/components/item-lines-table.tsx:40
  evidence: Tabel baru menentukan teks kosong, kolom SKU/Nama/Jumlah, helper Sisa, dan aksi hapus; pencarian tes tidak menemukan tes ItemLinesTable, sementara layar retur dan pemusnahan menggunakannya untuk AC132/AC133/AC134/AC139.
  fix: Tambahkan tes komponen untuk keadaan kosong, nilai SKU/Nama/Jumlah/Sisa, dan penghapusan satu baris. Mock batas hooks fitur saja dan render form serta primitive UI sebenarnya.

Coverage: Memeriksa diff dan file penuh pada tujuh file S1; meninjau aturan frontend FD06/FD09/FS03/FS10/FS12/FQ, desain S7e untuk filter kondisi, grup saldo, baris retur/pemusnahan dan izin, serta tes terkait kolom dan URL unduhan. Leave guard dan safe URL digunakan bersama; tidak ada panggilan API per baris atau otoritas saldo/status/rute di file yang diperiksa.
Limitations: Tidak menjalankan tes sesuai instruksi. Tidak meninjau file paralel selain penggunaan bersama yang diperlukan.

=====

Verdict: REVISE
Summary: The three API clients and hooks follow the S7b outcome pattern correctly (key per open, reuse while uncertain, scope-keyed queries, skipToken gating, no client totals, no per-row calls). Two medium gaps remain: the outlet-return and disposal hooks copy the S7b reject hook verbatim, including a post-replay code list that misses the outlet-return codes, and the hook tests lost most of the FQ08 outcome paths that the old use.reject test had.

Findings:
- id: APIopus-F1
  severity: medium
  rule: FS12
  path: apps/web/src/features/warehouse/item-stock/outlet-return/use.outlet-return.ts:17-28
  evidence: REJECT_POST_REPLAY_CODES is the S7b reject list copied verbatim. It does not list STOCK_OUTLET_NOT_SUPPLIED (api.md S7e Error cases, 400) or STOCK_CONDITION_INVALID, although outlet-return-errors.ts:18 maps STOCK_OUTLET_NOT_SUPPLIED. Scenario: the first POST /fg/outlet-return loses its answer; the outlet stops being supplied; "Kirim Ulang" gets 400 STOCK_OUTLET_NOT_SUPPLIED. use-command-outcome.ts:254-255 then keeps the attempt 'uncertain', canResend stays true, and every resend repeats the same rejection until the user discards. The disposal create list (use.disposal.ts:18-28) is the same copy and was not reviewed per command either. [Likely]: the backend is not on this branch, so I could not confirm that the outlet check runs after the replay check.
  fix: Write a per-command list from api.md S7e Error cases: outlet-return create adds STOCK_OUTLET_NOT_SUPPLIED and STOCK_CONDITION_INVALID; the reverse lists use the S7e conflict codes. Add one FQ08 resend test per added code.
- id: APIopus-F2
  severity: medium
  rule: FQ08, FQ07
  path: apps/web/src/test/warehouse/item-stock/condition/use.condition.test.tsx:34-63
  evidence: The old use.reject.test.tsx at 84c150235 had 11 hook tests: post-replay rejection after an uncertain create, the ownsAttempt isolation ("does not show or resend an uncertain reverse for another document"), a new upload key after a file change, key reuse after a confirmed failure, the STOCK_WAREHOUSE_FROZEN first-send failure without resend (BR57), the read gating, and the safe download. use.condition.test.tsx keeps 3 tests: one key-reuse test and two invalidation checks. use.outlet-return.test.tsx:34-63 and use.disposal.test.tsx:34-77 have the same 3-test shape. No hook test covers a rejected resend that keeps the uncertain state, an identity change before a resend, a refresh failure after commit, ownsAttempt per slug, or downloadXAttachment (tab.opener = null, tab.close on failure). The screen tests mock these hooks, so a regression in any of these paths fails no test.
  fix: Port the removed use.reject tests to use.condition, and run the outcome paths (FQ08 list) for the create, reverse, and upload hooks of outlet-return and disposal with it.each.
- id: APIopus-F3
  severity: medium
  rule: Coding guideline 3 (DRY), A08
  path: apps/web/src/features/warehouse/item-stock/{condition/use.condition.ts:16-37,90-123; outlet-return/use.outlet-return.ts:17-38,97-130; disposal/use.disposal.ts:18-37,85-118}
  evidence: useIdentity, REJECT_POST_REPLAY_CODES, REVERSE_POST_REPLAY_CODES, UPLOAD_POST_REPLAY_CODES, the Upload type, the WeakMap fileIdentity submit wrapper, the useCommit body (only the root differs), and download<X>Attachment are character-identical in the three files. The upload service with the 413 rewrap and its message is identical in condition.service.ts:18-31, outlet-return.service.ts:19-32, and disposal.service.ts:16-29. F1 shows the cost: the copied code list is wrong for the new commands. item-stock/shared/ already exists (download-url.ts).
  fix: Move useItemStockIdentity, useItemStockCommit(root, stock), useItemStockAttachmentUpload(slot options), the upload-code list, the shared stock post-replay base list, downloadItemStockAttachment(fetcher, tab), and uploadItemStockAttachment(path, data, isCurrent) into item-stock/shared/. Keep only the per-command code lists in each feature.
- id: APIopus-F4
  severity: low
  rule: FT03 / consistency with sibling services
  path: apps/web/src/features/warehouse/item-stock/disposal/disposal.service.ts:34; outlet-return/outlet-return.service.ts:37
  evidence: itemOptions and outletOptions return apiFetch(...) unparsed, while every other function of these services parses with the shared schema. ResponseItemStockDisposalItemOptionSchema (disposal.schema.ts:86) and ResponseItemStockOutletReturnOutletOptionSchema (outlet-return.schema.ts:55) exist.
  fix: Parse with z.array(<schema>).parse(await apiFetch<unknown>(...)), as list and detail do.
- id: APIopus-F5
  severity: low
  rule: Coding guideline 4 (readable code)
  path: apps/web/src/features/warehouse/item-stock/disposal/use.disposal.ts:122-124; disposal/disposal.service.ts:4,36
  evidence: The three useMutation calls repeat inline import("@erp/shared/warehouse/item-stock/disposal/disposal.schema").RequestItemStockDisposal…DTO twice per line, instead of a top-level type import. disposal.service.ts imports from disposal.schema three times, once in the middle of the file (line 36).
  fix: Merge into one top-level type import per module and use the plain type names.
- id: APIopus-F6
  severity: low
  rule: -
  path: apps/web/src/test/warehouse/item-stock/disposal/disposal.service.test.ts:7-46
  evidence: The three bulk tests assert the same calls as the per-function tests at lines 52-98 (list, itemOptions, detail, create, upload, download, update, cancel, approve). No test covers the 413 rewrap of disposal.service.ts:24-26 or outlet-return.service.ts:27-29 (only condition.service.test.ts has a 413 test).
  fix: Delete one of the two duplicate sets. Add the 413 rewrap test for disposal and outlet-return, or test it once in the shared upload helper of F3.

Coverage: All 10 files of the slice (full file plus diff from 84c150235), with git history of the base reject hook and tests. Checked: endpoint paths, methods, bodies, encodeURIComponent, and permission gates against api.md S7e Endpoints and ui.md S7e Screens and Permission matrix (condition read = read and reject or return; outlet-return = read and outlet-return; disposal read = read and dispose or approve-dispose; item options = dispose); FS10/FS12 key lifecycle (key per open, reuse while uncertain, ownsAttempt per slug, identity check, fileIdentity per File); FT09/FD10 naming and generics (useAction*, useMutation<Response, ApiClientError, Request>); FD06 (no per-row calls); FD09 (no client Sisa, Tersedia, status, or route sent); query keys scoped by user id; invalidation of condition, stock, and tab roots; transfer.labels RETURN "Return" against ui.md line 979. Tests read: use.condition, use.disposal, use.disposal-read, use.outlet-return, use.outlet-return-options, the three service and queries tests, the three route tests.
Limitations: The backend for S7e is not on this branch, so the error-code order of F1 (after or before the replay check) is inferred from api.md. I did not run tests. I opened components and screen tests only to check calls into this slice.

=====

Verdict: BLOCKED
Summary: [Certain] HEAD cocok dengan SHA yang diminta. Saya tidak dapat mengirim `worker_done` lewat perintah Orca karena CLI itu tidak tersedia di lingkungan ini.

Findings:
- id: O2-F1
  severity: medium
  rule: FS12
  path: apps/web/src/features/warehouse/item-stock/outlet-return/components/outlet-return-upload.tsx:29
  evidence: Kegagalan unggah apa pun menampilkan pesan generik dan tetap menjalankan `onDone`, yang mengarahkan pengguna ke dokumen. Alur ini tidak menyediakan aksi untuk mengirim ulang lampiran yang gagal.
  fix: Pertahankan dokumen tetap dapat diakses, tampilkan kegagalan unggah dengan tindakan ulang yang mempertahankan file, lalu arahkan pengguna setelah unggah berhasil atau dilewati secara eksplisit.

Coverage: Ketujuh file yang ditugaskan, tes skema dan tampilan terkait, elemen Retur Outlet pada `ui.md`, aturan F/DS, serta checklist frontend security dan code review.
Limitations: Saya tidak meninjau file di luar slice kecuali rujukan konteks yang diperlukan. Saya tidak menjalankan tes sesuai instruksi.
```

R1 and R2 answered APPROVED by mail (no findings); D2 APPROVED.

## Dispositions (orchestrator, 2026-12-05)

| ID | Severity | Disposition | Evidence or fix |
|---|---|---|---|
| API-F1 | medium | accepted | Split `useActionDisposalChanges` into named `useAction*` hooks with typed generics (FD10) |
| API-F2 | medium | rejected | Disposal edit, cancel, and approve take `expected_version` and no idempotency key by contract (`api.md` → S7e Request rules; README AB32). A lost answer and a retry get 409 and post nothing twice |
| APIopus-F1 | medium | accepted | Per-command post-replay code lists from `api.md` → S7e Error cases (receipt create adds STOCK_OUTLET_NOT_SUPPLIED and STOCK_CONDITION_INVALID) |
| APIopus-F2 | medium | accepted | Port the removed `use.reject` hook tests to `use.condition` and run the same outcome paths for the receipt and disposal hooks |
| APIopus-F3 | medium | accepted | Move the identical identity, commit, upload, and download hook helpers into `item-stock/shared/` |
| APIopus-F4 | low | accepted | Parse item options and outlet options with their shared schemas |
| APIopus-F5 | low | accepted | One top-level type import per module |
| APIopus-F6 | low | accepted | Remove the duplicate bulk service tests; add the 413 rewrap test once in the shared upload helper |
| C1-F1 | medium | rejected | `ui.md` → Screen design decisions, "Confirmation Balik Dokumen (S7b)": the primary button keeps the default emphasis because a reversal deletes nothing. Instead, make the outlet-return reverse dialog use the default variant too |
| C2-F1 | medium | accepted | Show Sisa only from the server field `return_available_qty` / `reject_available_qty`; no browser fallback (FD09) |
| C2-F2 | medium | accepted | Move the date and attachment-file helpers from `condition/` to `item-stock/shared/` |
| D1-F1 | low | accepted | Format `occurred_on` with the Indonesian date helper (DS-T03) |
| O1-F1 | medium | accepted | The uncertain state offers "Kirim Ulang" with the same key (FS12) as the resolving action; "Periksa Data" opens the list filtered by the chosen outlet. Test both |
| O2-F1 | medium | rejected | README → S7b-7 and Clarifications S7b Q2 (user decision): a failed upload after a saved document has no retry button; the same as T24 F2 |
| S1-F1 | medium | accepted | Column test for the FG groups "Gudang Reject" and "Gudang Return" (labels, four values, missing optional value shows 0) |
| S1-F2 | medium | accepted | Component test for `ItemLinesTable` (empty, values, Sisa, remove) |
| S2-F1 | medium | accepted | Pick the route message by the lines: a Good line present → "Gudang tujuan tidak dipasok dari gudang asal"; Reject and Return only → "Gudang tujuan tidak memiliki rute pasokan dengan gudang asal" (ui.md S7e Messages) |

Candidate lessons: an Orca codex reviewer said it had no `orca` CLI and ended without `worker_done` (O2); read its transcript.

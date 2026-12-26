# PLAN review r2 — Recommendation approval

- Reviewed commit: 6fc430c33b (delta 976bc10834..6fc430c33b)
- Reviewer: Codex CLI 0.179.0, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 4 parallel slices
- Codex account: `CODEX_HOME=~/.codex` (the terminal account, promax plan), as the user chose (L658)
- Author: Claude Code (claude-sonnet-5-5), Orca worker ctx_4410ddae9ffa
- Verdict: REVISE (P1, P2, P3, P4)
- Review checkout: detached scratch checkout at 6fc430c33b; `git status --short` empty before and after

## Slice P1

Verdict: REVISE

Summary: **[Certain]** Mayoritas perbaikan putaran pertama sudah tercakup. Namun, urutan perbaikan contract lock masih menghalangi typecheck, dan tahapan integrasi belum mengikuti pembagian tanggung jawab QA.

Round 1 findings of slice P1:
- P1-F1: fixed — T6, T7, dan T10b mengatur penyesuaian assertion CHECK.
- P1-F2: fixed — Schema Prodev dan Discontinue beserta test masuk T6 dan Ownership ARC.
- P1-F3: partly fixed — Caller dan schema test sudah terdaftar, tetapi T8 dan T10 masih berjalan sebelum perbaikan T10b.
- P1-F4: partly fixed — Fixture release tersedia, tetapi penerapan dan dependensi pengujiannya belum lengkap.
- P1-F5: fixed — T28 menguji SQL A–C pada schema sebelum migrasi.
- P1-F6: fixed — Contract SHA dan Fork SHA sama-sama menunjuk T9.
- P1-F7: fixed — T30 dan T43 menghasilkan PR siap merge. ARC melakukan merge.
- P1-F8: partly fixed — Urutan review sudah benar, tetapi baseline tidak lengkap dan owner keliru.
- P1-F9: fixed — Ledger BE dan FE terpisah dengan aturan append-only.
- P1-F10: fixed — Seluruh CODE review menggunakan effort high.
- P1-F11: partly fixed — Endpoint berubah sudah disebut, tetapi verifikasi kontraknya belum lengkap.
- P1-F12: fixed — Provisioning, release check, dan prosedur kegagalan masuk T47.
- P1-F13: fixed — T5 menyebut kedua placeholder aktual.
- P1-F14: partly fixed — T47 menyebut Known Deviations, tetapi instruksinya bertentangan dengan R37.

Findings:
- id: P1-R2-F1
  severity: high
  rule: L115, L566, flow §6.2
  path: docs/plans/2026-12-24-recommendation-approval.md:59–64
  evidence: T6 mengakui type error pada `candidates.service.ts:143–150`. T8 dan T10 tetap membutuhkan typecheck hijau. T10b memperbaiki error tersebut, tetapi bergantung pada T10.
  fix: Izinkan hanya caller error yang tercatat pada T8. Jalankan T10b sebagai task BE pertama setelah T9, sebelum T10.

- id: P1-R2-F2
  severity: medium
  rule: T02, BR20, PD4
  path: docs/plans/2026-12-24-recommendation-approval.md:64,145–148
  evidence: T10b mengatur fixture legacy untuk pengguna `setUnitStage`. Namun `candidates.workflow-gates.test.ts:40–49` membuat WO DRAFT tanpa helper tersebut dan mengharapkan 422. Guard baru dapat menghasilkan 503 atau 409 apabila release setting atau membership belum disiapkan.
  fix: Alokasikan penggunaan fixture release dan membership secara eksplisit pada seluruh test legacy yang terdampak, termasuk kasus DRAFT tanpa sign-off.

- id: P1-R2-F3
  severity: medium
  rule: L268, PD4
  path: docs/plans/2026-12-24-recommendation-approval.md:83
  evidence: T28 menguji 503 sebelum dan sesudah backfill pada setiap endpoint. Dependensinya hanya T7, T10b, dan T14. Endpoint T15–T22 belum dijamin tersedia.
  fix: Tambahkan dependensi seluruh task endpoint yang diuji T28.

- id: P1-R2-F4
  severity: medium
  rule: L037, feature-plan Task rules
  path: docs/plans/2026-12-24-recommendation-approval.md:49
  evidence: ID baru `T10b`, `T13b`, `T33b`, dan `T48b` tidak cocok dengan regex `^T(\d+)$` pada `.agents/skills/design-board/scripts/plan-graph.ts:21,58`. Board melewatkan task tersebut. Script GitHub tracking juga menolak ID tersebut pada `gh.ts:334`.
  fix: Gunakan ID numerik yang unik. Perbarui seluruh dependency, Coverage matrix, dan referensi task.

- id: P1-R2-F5
  severity: medium
  rule: orchestrator O7, docs/team.md → Hand-offs
  path: docs/plans/2026-12-24-recommendation-approval.md:104–105
  evidence: T48b menugaskan baseline dan CODE branch review kepada ARC. `docs/team.md:385` dan `orchestrator/SKILL.md:181–196` menetapkan keduanya sebagai tanggung jawab QA setelah hand-off records. Daftar command T48b juga tidak mencakup full backend gate dan security scan.
  fix: Pindahkan checkpoint integrasi ke fase QA setelah T48. Jalankan kedua verify skill secara lengkap sebelum CODE branch review. Gunakan kembali bukti baseline saat branch-finish sesuai O7.

- id: P1-R2-F6
  severity: medium
  rule: L438, L115, PD3
  path: docs/plans/2026-12-24-recommendation-approval.md:59,64,87
  evidence: T32 menyebut `DISCONTINUE_MATERIAL_REPORT_COLUMN_KEYS`, tetapi konstanta tersebut dimiliki ARC di `packages/shared/src/forecast/discontinue/discontinue.schema.ts:184–196`. Penambahan Priority juga membuat `REPORT_COLUMNS` pada `material.service.ts:339–350` membutuhkan anggota baru.
  fix: Masukkan perubahan konstanta dan schema test ke T6. Alokasikan perbaikan caller backend sebelum typecheck pertama BE, serta verifikasi filter dan kolom laporan.

- id: P1-R2-F7
  severity: medium
  rule: S11, S02, BR12, BR25
  path: docs/plans/2026-12-24-recommendation-approval.md:149–151
  evidence: N10 menetapkan 409 untuk key dari actor lain. `flow.md:96–99,117` menggunakan scope per actor dan mengizinkan hasil 200 `ALREADY_APPROVED`. N10 juga menetapkan satu activity log row per success, sedangkan `flow.md:86–87` menetapkan satu row per unit dalam satu batched call.
  fix: Uji bahwa actor lain tidak menerima stored replay dan memperoleh hasil sesuai stage. Untuk bulk, verifikasi satu activity log row per unit dan tidak ada row tambahan saat replay.

- id: P1-R2-F8
  severity: medium
  rule: module-documentation → ERP records
  path: docs/plans/2026-12-24-recommendation-approval.md:103
  evidence: T47 memeriksa keberadaan endpoint baru dan berubah, tetapi belum menetapkan assertion filter `priority` pada tiga list endpoint dalam `api.md:203`. `apps/api/scripts/sync-postman.ts:21–35` hanya memvalidasi JSON.
  fix: Tambahkan pemeriksaan parameter, permission, request, response, dan contoh error terhadap setiap perubahan di `api.md`.

- id: P1-R2-F9
  severity: low
  rule: R37, docs/DESIGN.md → Change Process
  path: docs/plans/2026-12-24-recommendation-approval.md:103
  evidence: T47 meminta penghapusan dialog dari Known Deviations. `ui.md:369–370` secara eksplisit mempertahankan pengecualian FS12 untuk cancel dialog.
  fix: Catat bahwa cancel dialog memenuhi DS-M07 dan tetap memiliki pengecualian FS12 sesuai R37.

Coverage: Delta putaran kedua, seluruh 14 temuan P1 sebelumnya, disposisi PD1–PD10 yang relevan, T1–T9, T44–T52, task pendukung contract lock, Coverage matrix, Ownership, Execution Context, GitHub, Ledger, dan bagian terkait dari lima module docs. Two-phase migration, L215, security checkpoint, dan rehearsal production dump sudah tercakup.

Limitations: Pemeriksaan statis dan read-only. SHA diterima dari prompt. Git, test, gate, database, dan GitHub tidak dijalankan. Pemeriksaan mendalam track implementasi BE dan FE berada pada slice masing-masing.
## Slice P2

Verdict: REVISE

Summary: **[Certain]** Delta memperbaiki sebagian besar arah implementasi P2, tetapi masih menyisakan konflik dependensi, kesalahan kontrak API, dan celah verifikasi. Dua finding berseverity high menghalangi approval.

Round 1 findings of slice P2:

- P2-F1: partly fixed — Guard supplier dan edge E9 ditambahkan, tetapi cakupan import dan permission Fragrance belum benar.
- P2-F2: fixed — T13 menetapkan urutan domain → unit → supplier → item. T21 menambahkan deterministic race test.
- P2-F3: partly fixed — T19 menambahkan writer audit dan race test, tetapi cakupan tabel, ownership, dan pengujian replace/delete belum lengkap.
- P2-F4: partly fixed — Writer Purchase disebut dalam audit T12, tetapi kolom Files dan Verification belum mencakup seluruh writer.
- P2-F5: partly fixed — Beberapa AC dipindahkan, tetapi AC16k masih salah dipetakan dan beberapa pengujian mendahului implementasi terkait.
- P2-F6: fixed — T11 menambahkan race dengan key sama dan unit berbeda, termasuk P2002 read-back.
- P2-F7: partly fixed — N10 menyediakan matriks idempotency, tetapi ekspektasi untuk actor berbeda bertentangan dengan desain.
- P2-F8: fixed — Recovery `EMPTY_ENDED` berada pada T10–T11 dan AC16l diuji pada T17.
- P2-F9: partly fixed — T15 menambahkan pemeriksaan scope. T16 masih memiliki kesalahan status validasi dan penempatan race test.
- P2-F10: fixed — T14 mencakup cursor pagination, filter sebelum limit, dan counts lintas halaman.
- P2-F11: partly fixed — Set-based unit locking ditambahkan, tetapi pengujian query count belum lengkap.
- P2-F12: partly fixed — T20 menambahkan batas preview, tetapi belum membuktikan batas 2000 WO dan duplicate unit.
- P2-F13: partly fixed — Parent router dan API typecheck disebut dalam Verification, tetapi file router belum masuk kolom Files.
- P2-F14: partly fixed — Fixture legacy dan new-flow tersedia dalam T10b, tetapi urutannya menghalangi Verification T10.

Findings:

- id: P2-R2-F1
  severity: high
  rule: L115, L566, flow §6.2
  path: docs/plans/2026-12-24-recommendation-approval.md:63–64
  evidence: T6 mencatat type error `BULK_APPROVE_MESSAGES`. T10 mewajibkan API typecheck hijau. Namun perbaikan type error baru dilakukan T10b, yang bergantung pada T10. Fixture yang dibutuhkan T10 juga baru tersedia pada T10b.
  fix: Jalankan T10b sebagai task BE pertama setelah T9. Jadikan T10 bergantung pada T10b. Selaraskan Verification T8 dengan expected caller errors.

- id: P2-R2-F2
  severity: high
  rule: design, S01, PD1
  path: docs/modules/forecast/recommendation-approval/api.md:206
  evidence: Kontrak baru mencantumkan `supplier:update`, `supplier:delete`, dan `supplier:restore` untuk kedua jenis supplier. `apps/api/src/modules/application/suppliers/fragrance/fragrance.route.ts:87–104` menggunakan permission `supplier:fragrance:update`, `supplier:fragrance:delete`, dan `supplier:fragrance:restore`. Mengikuti kontrak baru secara literal membuka risiko akses Fragrance tanpa permission terkait.
  fix: Koreksi kontrak berdasarkan permission aktual. Tambahkan test T13b yang membuktikan pemegang permission supplier biasa mendapat 403 pada ketiga route Fragrance.

- id: P2-R2-F3
  severity: medium
  rule: PD1, BR3, D14, L167
  path: docs/plans/2026-12-24-recommendation-approval.md:68
  evidence: T13b menyebut supplier import dalam audit. Namun `suppliers/import/bulk/bulk.upsert.ts:68–77` langsung mengubah `source`, `is_fragrance`, dan `deleted_at`. File tersebut belum tercantum dalam Files. Verification AC40e hanya merinci service dan route update/delete/restore. Item import juga mengambil supplier dan item lock pada `item/import/bulk/bulk.upsert.ts:131–143`.
  fix: Cantumkan kedua bulk writer secara eksplisit. Uji import yang memindahkan WO dari unit terkunci dan pastikan unit locks diambil sebelum supplier dan item locks.

- id: P2-R2-F4
  severity: medium
  rule: BR15, D14, T07
  path: docs/plans/2026-12-24-recommendation-approval.md:74
  evidence: Audit T19 terbatas pada tiga tabel PO. `apps/api/src/lib/purchase-coverage/coverage.ts:27–53` juga membaca `purchase_receipt_items` dan `purchase_receipt_quantity_corrections`. T19 menyebut writer QC, tetapi Ownership BE pada baris 211 tidak mengizinkan perubahan `qc/`. Race test revise terhadap draft replace dan delete juga belum ditugaskan secara eksplisit.
  fix: Audit seluruh tabel yang menentukan `open_qty`. Lengkapi Files dan Ownership untuk writer yang memerlukan perbaikan. Tempatkan race test revise terhadap delete dan replace pada T23 dan T24.

- id: P2-R2-F5
  severity: medium
  rule: BR22, A29, L167
  path: docs/plans/2026-12-24-recommendation-approval.md:66
  evidence: T12 menyebut `approval.service.ts:89` sebagai writer `PRIORITY_UPDATED`, `RESET`, dan batch approval. Writer aktual menyimpan `PO_ALLOCATED` pada baris 98. Kolom Files juga belum mencantumkan kedua writer Purchase, dan Verification hanya menjalankan suite Candidates.
  fix: Cantumkan kedua file Purchase beserta service test terkait. Tambahkan pengujian unit identity pada writer baru dalam T16, T19, dan T21.

- id: P2-R2-F6
  severity: medium
  rule: PD7, BR12, L268
  path: docs/plans/2026-12-24-recommendation-approval.md:179
  evidence: AC16k dipetakan ke perubahan Priority dan fingerprint. `README.md:211` sebenarnya menguji MAKER dan APPROVER dengan `signed_at` identik, lifecycle id, approve replay, dan revise.
  fix: Tambahkan pengujian timestamp identik, lifecycle id yang benar, approve replay, serta revise pada T22.

- id: P2-R2-F7
  severity: medium
  rule: PD7, L268, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:67–76
  evidence: T16 menguji Priority terhadap submit sebelum T17. T17 menguji AC16f yang membutuhkan reject dari T18. T13/T13b menguji AC40c/AC40f yang membutuhkan submit. AC47 masih dialokasikan sebagai pengujian lengkap pada T23, sebelum replace pada T24.
  fix: Pertahankan component tests pada task awal. Pindahkan pembuktian lintas endpoint ke task yang menyediakan perilaku terakhir. Perbarui dependensi dan Coverage matrix.

- id: P2-R2-F8
  severity: medium
  rule: S11, BR12, BR25
  path: docs/plans/2026-12-24-recommendation-approval.md:149–151
  evidence: N10 menetapkan key dari actor berbeda menghasilkan 409. `flow.md:96–99` memasukkan actor id ke scope key. Actor berbeda yang mengirim key sama untuk unit lain dapat berhasil sebagai request independen. N10 juga belum membuktikan seluruh atribut activity log AC32.
  fix: Uji isolasi key antar-actor tanpa replay. Buktikan actor, waktu, perubahan, alasan ketika diperlukan, dan referensi pada activity log.

- id: P2-R2-F9
  severity: medium
  rule: S01, S05, T02, A13
  path: docs/plans/2026-12-24-recommendation-approval.md:71
  evidence: T16 mengharapkan 422 untuk duplicate WO id dan menyebut 403 berdasarkan scope Projection. `api.md:68–69,291` menetapkan validasi 400. `api.md:35–40` memberikan akses Priority seluruh scope melalui `forecast:rm:submit`.
  fix: Gunakan 400 untuk duplicate WO id. Uji 403 untuk token tanpa submit key dan 200 untuk pemegang submit key pada Prodev tanpa `prodev:read`.

- id: P2-R2-F10
  severity: medium
  rule: D09, T09
  path: docs/plans/2026-12-24-recommendation-approval.md:69–75
  evidence: T14 menyebut set-based counts, tetapi Verification T10, T14, T15, dan T20 belum mengukur query count atau batch shape. `docs/conventions/testing-policy.md:15` mewajibkan pembuktian terhadap satu dan banyak baris.
  fix: Tambahkan assertion query count atau batch shape pada stage computation, unit list, detail reads, dan preview.

- id: P2-R2-F11
  severity: medium
  rule: S15, S22, T02
  path: docs/plans/2026-12-24-recommendation-approval.md:75
  evidence: T20 menetapkan 422 untuk body yang gagal schema. `api.md:68,108–120` membedakan 400 untuk schema invalid dan 422 `RECOMMENDATION_BATCH_TOO_LARGE` untuk batas WO. Verification juga belum merinci duplicate unit, batas 2000 WO, atau pengecualian single-unit.
  fix: Tambahkan pengujian 400 untuk schema invalid dan duplicate unit, 422 untuk multi-unit di atas 2000 WO, keberhasilan satu unit 2500 WO, 413, dan 429 setelah sepuluh request per actor. Buktikan preview sukses tidak menulis data.

- id: P2-R2-F12
  severity: medium
  rule: feature-plan → Task rules
  path: docs/plans/2026-12-24-recommendation-approval.md:67–76
  evidence: T13 menugaskan shared helper dalam `forecast/internal/sign-off/` tanpa mencantumkannya dalam Files. T14 menugaskan registrasi pada `forecast.route.ts`, dan T20–T21 pada `po.route.ts`, tetapi file tersebut juga tidak tercantum dalam Files masing-masing.
  fix: Tambahkan seluruh file implementasi dan parent router ke task yang mengubahnya.

- id: P2-R2-F13
  severity: medium
  rule: BR19, T07, T02
  path: docs/plans/2026-12-24-recommendation-approval.md:73–74
  evidence: `api.md:293–294` mewajibkan race reject terhadap approve dan pengujian revise yang diizinkan saat act-as. T18 hanya menyebut held-lock tests secara umum. T21 tidak menugaskan race reject terhadap approve. T19 menjelaskan aturan act-as tanpa Verification kasus suksesnya.
  fix: Tambahkan deterministic race reject terhadap approve pada T21. Tambahkan route test revise sukses saat act-as pada T19 dan duplicate unit 400 pada T18.

- id: P2-R2-F14
  severity: medium
  rule: PD4, L174
  path: docs/plans/2026-12-24-recommendation-approval.md:64
  evidence: T10b menjalankan suite sign-off, Candidates, dan Discontinue. Fixture legacy juga digunakan di luar suite tersebut. Contohnya `apps/api/src/test/purchase/po/po-item.fixture.ts:40` memanggil `releaseUnitsOf`.
  fix: Daftarkan seluruh caller fixture yang terdampak dan jalankan suite terkait sebagai Verification T10b.

Coverage: Seluruh delta, 14 finding P2 round 1, disposisi PD1–PD10 yang terkait P2, T10–T20 beserta T10b dan T13b, dependensi dan Coverage matrix, bagian module docs terkait, source writer, permission supplier, fixture, dan aturan workflow.

Limitations: Review statis dan read-only. SHA mengikuti input review. Tidak ada perintah Git, perubahan file, pengujian, atau gate yang dijalankan. Pemeriksaan tidak mengulang DESIGN review yang telah disetujui.
## Slice P3

Verdict: REVISE
Summary: [Certain] Delta memperbaiki sebagian besar temuan ronde pertama. Masih ada celah pada penguncian transaksi, idempotency, perhitungan Kandidat WO, dependensi task, dan verifikasi.

Round 1 findings of slice P3:

- P3-F1: partly fixed — T24 mencakup pembacaan ulang alokasi, tetapi T23 belum menyebut pemeriksaan tersebut.
- P3-F2: partly fixed — T19 menambahkan audit writer dan race test, tetapi cakupan audit dan ownership QC belum lengkap.
- P3-F3: fixed — T24 menetapkan 409 untuk direct draft create dan replace yang menaikkan alokasi new-flow.
- P3-F4: fixed — T25 mencantumkan `amend.utils.ts`, koreksi satuan, dan regression test.
- P3-F5: fixed — T25 mencakup mixed quantities, batas konversi exact, dan penyimpanan AC23i.
- P3-F6: partly fixed — Pengujian persistensi berpindah ke T21, tetapi dependensinya belum lengkap.
- P3-F7: partly fixed — T20 dan T21 menetapkan registrasi router serta `app.request()`, tetapi kolom Files belum diperbarui.
- P3-F8: fixed — T21 mencakup master price, snapshot APPROVER, rollback batch, dan regresi `createDraft`.
- P3-F9: partly fixed — N10 menambahkan matriks idempotency, tetapi menetapkan hasil cross-actor yang salah.
- P3-F10: partly fixed — Batas preview ditambahkan, tetapi status validasi dan beberapa pengujian approve masih bermasalah.
- P3-F11: fixed — T23 menguji kedua publish path, deduplikasi, dan event per unit.
- P3-F12: partly fixed — T26 menambahkan held-lock test dan batch lookup, tetapi cakupan route test belum lengkap.
- P3-F13: partly fixed — T27 menambahkan fixture campuran, tetapi rumus remaining quantity masih bertentangan dengan A19.
- P3-F14: fixed — T10b, N9, dan T28 menetapkan fixture aktivasi dan pengujian 503.
- P3-F15: partly fixed — T28 menggunakan SQL migrasi aktual, tetapi mutation check hanya mencakup satu CHECK migration B.
- P3-F16: fixed — T47 menetapkan provisioning berdasarkan `api.md:52-60` dan release runbook.
- P3-F17: partly fixed — Hand-off, merge, effort reviewer, dan ledger diperbaiki. Ketentuan independensi reviewer masih belum tepat.

Findings:

- id: P3-R2-F1
  severity: high
  rule: D14, T07, PD2
  path: docs/plans/2026-12-24-recommendation-approval.md:78
  evidence: T23 mengambil unit lock sebelum PO lock, tetapi belum mewajibkan pembacaan ulang alokasi. `flow.md:243-250` mewajibkannya untuk replace dan delete. Held-lock test yang hanya membuktikan urutan lock belum membuktikan kelengkapan lock set.
  fix: Tambahkan pembacaan ulang alokasi pada delete, penolakan 409 `STALE_PURCHASE_ORDER_VERSION` ketika lock set tidak lengkap, dan deterministic race test.

- id: P3-R2-F2
  severity: high
  rule: D12, D14, PD8
  path: docs/plans/2026-12-24-recommendation-approval.md:74
  evidence: Audit T19 hanya menyebut tiga tabel PO. `apps/api/src/lib/purchase-coverage/coverage.ts:26-51` juga membaca receipt items dan receipt quantity corrections. `incoming-count-posting.shared.ts:423` menulis correction tersebut. Ownership BE pada baris 211 masih tidak mencakup folder QC jika audit menemukan kebutuhan perbaikan.
  fix: Audit seluruh tabel yang memengaruhi open quantity. Tambahkan ownership dan task files untuk setiap writer yang memerlukan koreksi lock.

- id: P3-R2-F3
  severity: medium
  rule: L268, L471, PD7
  path: docs/plans/2026-12-24-recommendation-approval.md:76
  evidence: T21 sekarang membuktikan AC23 dan AC23d, tetapi tidak bergantung pada T19 yang mengimplementasikan revise. T23 juga membuktikan AC47 sebelum T24 mengimplementasikan carry-over alokasi pada replace. Pada kode sekarang, `po.service.ts:1928` menghapus alokasi sebelum membuatnya kembali.
  fix: Tambahkan dependensi T19 pada T21. Tempatkan pengujian AC47 lengkap setelah T24, dengan T15 dan T23 sebagai dependensi terkait.

- id: P3-R2-F4
  severity: medium
  rule: H07, PD8
  path: docs/plans/2026-12-24-recommendation-approval.md:75
  evidence: T20 dan T21 sekarang menyebut registrasi `po.route.ts:89-103` pada Verification. File router tersebut masih tidak tercantum pada kolom Files kedua task.
  fix: Masukkan `apps/api/src/modules/application/purchase/po/po.route.ts` pada task registrasi router.

- id: P3-R2-F5
  severity: medium
  rule: S11, T08
  path: docs/plans/2026-12-24-recommendation-approval.md:151
  evidence: N10 menetapkan penggunaan key yang sama oleh actor lain menghasilkan 409. `data.md:84` menetapkan scope per action dan actor. Dua actor yang berwenang menggunakan UUID yang sama untuk unit berbeda dapat menjalankan dua action independen. N10 juga belum menetapkan parallel identical calls untuk setiap signed endpoint.
  fix: Uji bahwa actor lain tidak menerima stored result milik actor pertama. Evaluasi request tersebut sesuai business state dan scope sendiri. Tambahkan parallel identical requests pada setiap signed endpoint.

- id: P3-R2-F6
  severity: medium
  rule: S15, S22, T02
  path: docs/plans/2026-12-24-recommendation-approval.md:75
  evidence: T20 menetapkan 422 untuk body yang gagal schema, sedangkan `api.md:131-134` dan error table menetapkan 400. T22 belum menetapkan assertion eksplisit 429 serta kasus `RATE_MISSING`, `RM_PERIOD_FINALIZED`, dan `RECOMMENDATION_GROUPING_REQUIRED`. Middleware `rate.limit.ts:110-111` melewati limiter dalam test environment.
  fix: Selaraskan status validasi. Gunakan pola pengujian limiter pada `src/test/middleware/rate.limit.test.ts:58-60`. Tambahkan test setiap classification error dan assertion bahwa data tidak berubah.

- id: P3-R2-F7
  severity: medium
  rule: BR12, R15, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:77
  evidence: T22 dan Coverage matrix baris 180 mendefinisikan AC16k sebagai perubahan fingerprint akibat Priority. `README.md:211` menetapkan AC16k sebagai MAKER dan APPROVER dengan `signed_at` identik, lifecycle id berdasarkan urutan monotonic, serta pembacaan yang benar oleh replay dan revise.
  fix: Pertahankan pengujian fingerprint Priority sebagai kasus tersendiri. Tambahkan fixture timestamp identik dan assertion lifecycle id, replay, serta revise sesuai AC16k.

- id: P3-R2-F8
  severity: medium
  rule: BR20, BR27, T02, L568
  path: docs/plans/2026-12-24-recommendation-approval.md:81
  evidence: Verification T26 belum menjalankan `src/test/forecast/rm/rm-forecast.work-order.routes.test.ts`, yang menguji approve pada baris 147 dan correction pada baris 232. AC45 juga mencakup lima endpoint baru, tetapi matrix hanya menunjuk T26.
  fix: Tambahkan suite langsung Forecast RM. Petakan pengujian `RECOMMENDATION_LEGACY_UNIT` pada task masing-masing endpoint baru.

- id: P3-R2-F9
  severity: medium
  rule: BR21, A19
  path: docs/plans/2026-12-24-recommendation-approval.md:82
  evidence: T27 menyatakan remaining quantity dihitung dari WO quantity dikurangi alokasi aktif. `flow.md:459-466` menetapkan bahwa DRAFT WO dalam revisi mempunyai remaining quantity 0. Contoh WO DRAFT 80 kg dengan alokasi aktif 60 kg harus menghasilkan approved 60, allocated 60, remaining 0. Rumus T27 menghasilkan remaining 20 kg.
  fix: Nyatakan formula masing-masing stage dan tambahkan assertion numerik ketiga total dalam fixture campuran.

- id: P3-R2-F10
  severity: medium
  rule: L009, PD4
  path: docs/plans/2026-12-24-recommendation-approval.md:83
  evidence: T28 menulis test setelah migration A–C tersedia. Mutation check hanya menghapus satu CHECK migration B. Kebijakan `docs/conventions/testing-policy.md:24-28` juga berlaku untuk test migration C yang ditulis setelah implementasi.
  fix: Tetapkan mutation check untuk konversi, batas exact, rollback, dan audit migration C. Catat RED dan GREEN setiap mutation.

- id: P3-R2-F11
  severity: medium
  rule: docs/team.md §Review rules, PD5
  path: docs/plans/2026-12-24-recommendation-approval.md:85
  evidence: T30 masih menetapkan peer review oleh FE, sementara plan menetapkan holder BE dan FE yang sama. `docs/team.md:109-110` menetapkan agent reviewer sebagai reviewer tunggal ketika peer holder turut membangun track.
  fix: Tetapkan Codex sebagai reviewer independen tunggal untuk track terkait. Pertahankan effort high dan pencatatan review pada ledger BE.

Coverage: Seluruh 17 temuan P3 ronde pertama, perubahan T21–T30, Coverage matrix terkait, PD1–PD10 yang relevan, konteks module docs, source file terdampak, feature-plan beserta referensinya, dan flow §5–§7. Two-phase migration, L215, security checkpoint, CODE gate, QA final review, dan rehearsal tetap tercantum.

Limitations: Review statis dan terbatas pada delta serta konteks perbaikannya. SHA diterima dari prompt. Pemeriksaan posisi tidak dapat membaca `origin/staging`. Tidak ada file yang diubah dan tidak ada test atau gate yang dijalankan.
## Slice P4

Verdict: REVISE
Summary: [Certain] Revisi P4 telah memperbaiki sebagian temuan sebelumnya. Namun, masih ada konflik aturan idempotency, ownership file, dependensi task, dan cakupan pengujian frontend.

Round 1 findings of slice P4:
- P4-F1: fixed — T6 dan ownership ARC mencakup schema Prodev dan Discontinue.
- P4-F2: partly fixed — Caller telah disebutkan, tetapi alokasi file dan verifikasi filter belum lengkap.
- P4-F3: partly fixed — T32 memperbaiki aksi disabled dan T33 mencantumkan stage helper, tetapi ownership belum diperbarui.
- P4-F4: partly fixed — Invalidation writer WO ditambahkan, tetapi writer planning group, supplier, sign-off legacy, dan lifecycle PO belum tercakup.
- P4-F5: partly fixed — Lima signed action telah diidentifikasi, tetapi skenario FQ08 masih salah.
- P4-F6: fixed — T33b menyediakan komponen Hasil sebelum T34 dan T35.
- P4-F7: partly fixed — Pengujian UI ditambahkan, tetapi sebagian bergantung pada Sheet yang baru dibuat dalam T36.
- P4-F8: partly fixed — Parent page dan candidates card telah dicantumkan, tetapi pengujian akses dan lookup belum lengkap.
- P4-F9: partly fixed — Service dan hook delete telah dicantumkan, tetapi pengujian uncertain outcome belum eksplisit.
- P4-F10: partly fixed — Transport cancel dan penanganan field optional ditambahkan, tetapi kasus respons 2xx yang tidak dapat dibaca belum diuji.
- P4-F11: partly fixed — Ketiga print hook ditambahkan, tetapi renderer RM dan regresi legacy masih belum lengkap.
- P4-F12: partly fixed — Coverage matrix telah diperbarui, tetapi beberapa klausa AC masih ditempatkan pada task yang salah.
- P4-F13: fixed — T43 berakhir saat PR siap merge dan T45 melakukan merge.
- P4-F14: fixed — T31 menetapkan penggunaan default `staleTime` dari query client.

Findings:
- id: P4-R2-F1
  severity: high
  rule: FS10, FS12, FQ08
  path: docs/plans/2026-12-24-recommendation-approval.md:86
  evidence: T31 menetapkan "a changed identity or payload makes a new key" dan mengubah kegagalan refresh setelah commit menjadi uncertain outcome. FQ08 mewajibkan nol request ketika identitas berubah. Kegagalan refresh harus mempertahankan confirmed success.
  fix: Gunakan outcome layer yang tersedia. Tambahkan seluruh kasus FQ08 untuk kelima signed hook, termasuk pengujian UI replay dan saved-but-stale notice.

- id: P4-R2-F2
  severity: medium
  rule: FD04, L438
  path: docs/plans/2026-12-24-recommendation-approval.md:87
  evidence: T32 menyebut `use.rm.ts`, `rm.service.ts`, `detail-search.schema.ts`, dan `use.projection.ts` dalam Verification, tetapi beberapa file berada di luar Files. Test logic Prodev juga tidak dijalankan. `DISCONTINUE_MATERIAL_REPORT_COLUMN_KEYS` berasal dari shared schema, sedangkan perubahan tersebut belum ditugaskan secara eksplisit kepada ARC. Penambahan key memerlukan perubahan `REPORT_COLUMNS` pada `material.service.ts:339–350`.
  fix: Lengkapi Files T32, perubahan kontrak T6, caller backend terkait, dan pengujian URL, pagination, parameter request, periode Prodev, serta report.

- id: P4-R2-F3
  severity: medium
  rule: BR3, BR27, AC59, feature-plan → Ownership rules
  path: docs/plans/2026-12-24-recommendation-approval.md:88
  evidence: T33 menambahkan `components/signature/unit-stage.ts` dan `unit-lock-hint.tsx`. Ownership FE pada baris 212 masih tidak mencakup kedua file. Test `apps/web/src/test/components/signature/unit-stage.test.ts` juga belum ditugaskan.
  fix: Tambahkan ownership, test helper, dan regresi stage new-flow serta legacy.

- id: P4-R2-F4
  severity: medium
  rule: FD05, BR14b, BR22, PD9
  path: docs/plans/2026-12-24-recommendation-approval.md:87
  evidence: Audit invalidation T32 terbatas pada writer WO. `features/item/rm/use.rm.ts:49–55` hanya menginvalidasi item dan kategori. `features/purchase/po/use.po.ts:44–50` belum menginvalidasi query Recommendation secara eksplisit. PD1 juga menambah supplier sebagai writer perpindahan unit.
  fix: Alokasikan audit dan perubahan invalidation untuk seluruh writer tersebut. Uji pembaruan stage, blocker, totals, dan Riwayat setelah mutation.

- id: P4-R2-F5
  severity: medium
  rule: L268, L471, BR8
  path: docs/plans/2026-12-24-recommendation-approval.md:91
  evidence: T35 mewajibkan request kedua AC43 setelah "Muat lebih banyak", sedangkan Sheet yang menyediakan aksi tersebut baru dibuat pada T36. AC43c juga membutuhkan counts pada tab Sheet. Selain itu, Verification menyebut AC58 sebagai "the 2000-WO split", sedangkan AC58 menguji dua respons berbeda berupa request error 422 dan hasil 200 dengan unit cause.
  fix: Pertahankan test builder dan dialog terisolasi pada T35. Tempatkan pembuktian alur Sheet pada T36. Uji kedua respons AC58 secara eksplisit.

- id: P4-R2-F6
  severity: medium
  rule: FA01, BR21, BR27
  path: docs/plans/2026-12-24-recommendation-approval.md:93
  evidence: T37 mencantumkan AC56 untuk category picker. Namun, `candidates-card.tsx:44` menjalankan query approvers setelah list sukses, padahal `api.md:233` mensyaratkan purchase read key. Pengujian tidak memastikan pengguna forecast-only menghindari lookup terlarang.
  fix: Tambahkan test tab forecast-only, pembatasan tab Purchase, lookup berdasarkan permission, dan navigasi "Total Pembelian" dari Recommendation.

- id: P4-R2-F7
  severity: medium
  rule: DS-M07, BR17
  path: docs/plans/2026-12-24-recommendation-approval.md:94
  evidence: T38 menguji pengiriman `reason`, tetapi tidak menetapkan test lost answer → "Kirim Ulang" → 404. `po.service.ts:205` belum mengaktifkan `throwOnUnknownOutcome`.
  fix: Tetapkan perubahan transport, pengujian body dengan versi asli, uncertain state, dan hasil resend 404.

- id: P4-R2-F8
  severity: medium
  rule: DS-M07, AC62
  path: docs/plans/2026-12-24-recommendation-approval.md:95
  evidence: T39 telah mencakup AC62 dan `throwOnUnknownOutcome`. Namun, kasus respons 2xx yang gagal dibaca masih belum menjadi test eksplisit. File test service dan hook juga belum tercantum dalam Files.
  fix: Tambahkan `po.service.test.ts` dan `use.po.test.tsx`. Buktikan respons 2xx yang tidak dapat dibaca menghasilkan uncertain state dan resend mempertahankan body asli.

- id: P4-R2-F9
  severity: medium
  rule: BR23, AC30, DS-P01
  path: docs/plans/2026-12-24-recommendation-approval.md:96
  evidence: Renderer RM berada pada `features/forecast/rm/planning-report.ts:136–175` dan memanggil renderer bersama dari `features/forecast/components/forecast-print.ts`. Kedua file berada di luar Files T40. Verification juga belum membuktikan print CONFIRMED_EMPTY dan legacy.
  fix: Tambahkan kedua renderer dan test yang membuktikan signature image, CONFIRMED_EMPTY, serta perilaku print legacy.

- id: P4-R2-F10
  severity: medium
  rule: L217, L471, PD7
  path: docs/plans/2026-12-24-recommendation-approval.md:169
  evidence: AC3 mensyaratkan totals 3 Priority dan 5 Non-Priority. T32 mendahului T33 yang membuat totals pada unit panel. AC15c mensyaratkan snapshot Priority pada tab Draft PO per WO dan PO line, tetapi baris 172 hanya memetakan pembuktian UI ke T33.
  fix: Petakan klausa totals AC3 ke T33 dan klausa Priority PO line AC15c ke T38. Tambahkan assertion render masing-masing.

- id: P4-R2-F11
  severity: medium
  rule: docs/team.md:106–113
  path: docs/plans/2026-12-24-recommendation-approval.md:99
  evidence: T43 tetap menetapkan peer review oleh BE. Plan baris 234 menetapkan satu holder untuk seluruh posisi. Aturan team mode mewajibkan agent reviewer independen menjadi reviewer tunggal ketika peer holder ikut membangun track.
  fix: Tetapkan Codex sebagai reviewer tunggal untuk CODE FE. Pertahankan effort high.

- id: P4-R2-F12
  severity: low
  rule: R37, PD10
  path: docs/plans/2026-12-24-recommendation-approval.md:103
  evidence: T47 mengarahkan penghapusan pengecualian FS12 untuk dialog modul. `ui.md:369–370` secara eksplisit mempertahankan bagian FS12 sebagai Known Deviation untuk cancel dialog.
  fix: Catat bahwa cancel dialog telah mengadopsi DS-M07 dan tetap memiliki pengecualian FS12.

Coverage: Delta commit `6fc430c33b`, seluruh 14 temuan P4 sebelumnya, T31–T43 termasuk T33b, coverage matrix, ownership FE, disposisi PD1–PD10 yang relevan, module docs, source caller, dan aturan workflow terkait.

Limitations: Review statis dan read-only. Tidak ada file yang diubah atau test dan gate yang dijalankan. SHA mengikuti input review. Pemeriksaan `team:whoami` gagal karena `origin/staging` tidak terjangkau.
## Dispositions (orchestrator, 2026-12-24)

Rule: every finding is ACCEPTED. Duplicates share one fix. No finding changes an approved business rule (L022).
Most open findings share one cause: a fix added a file, test, or AC to a Verification cell without the Files column,
the Ownership table, the Depends column, or the Coverage matrix. The fix launch ends with a consistency sweep (PS).

Directions:
- PE1 Task order (P1-R2-F1, P2-R2-F1, P1-R2-F3, P2-R2-F7, P3-R2-F3, P4-R2-F5, P4-R2-F10, P2-R2-F6, P3-R2-F7): the
  caller and fixture task runs first after the contract hand-off; T8 accepts only the listed caller errors. Each
  cross-endpoint AC proof sits in the task that provides the last behavior it needs, with every dependency. AC16k is the
  equal `signed_at` case of README:211; keep the Priority fingerprint case as its own test.
- PE2 Task ids (P1-R2-F4): numeric ids only (`^T\d+$`, `plan-graph.ts`, `gh.ts`). Renumber and fix every reference.
- PE3 Supplier paths (P2-R2-F2, P2-R2-F3): use the real Fragrance keys (`fragrance.route.ts:87-104`); add both bulk
  import writers with their tests and the lock order.
- PE4 Revise writers (P2-R2-F4, P3-R2-F2, P3-R2-F1): audit every table that sets the open quantity
  (`purchase-coverage/coverage.ts`), the receipt corrections writer included; give BE ownership of each writer that needs
  a lock fix; delete re-reads the allocations after the unit locks, with its race test.
- PE5 Idempotency matrix N10 (P1-R2-F7, P2-R2-F8, P3-R2-F5): the key scope is actor + action. Another actor with the
  same key gets no stored replay; the request runs on its own state and scope. Bulk writes one activity log row per unit
  and none on replay. Add parallel identical calls per endpoint and the AC32 log attributes.
- PE6 Status codes and limits (P2-R2-F9, P2-R2-F11, P3-R2-F6): schema failures and duplicate ids are 400; 422 only for
  `RECOMMENDATION_BATCH_TOO_LARGE`; one unit of 2500 WOs passes; 413 and 429 with the limiter test pattern of
  `rate.limit.test.ts:58-60`; one test per classification error. Priority access follows `forecast:rm:submit` (api.md:35-40).
- PE7 Tests (P2-R2-F5, P2-R2-F10, P2-R2-F13, P2-R2-F14, P3-R2-F8, P3-R2-F9, P3-R2-F10, P1-R2-F2): writer files and
  their suites, query-count or batch-shape assertions with one and many rows, the reject-vs-approve race, revise under
  act-as, every fixture caller suite, the Forecast RM work-order route suite, the A19 formula per stage with numbers, and
  a mutation check for every migration C rule.
- PE8 Frontend (P4-R2-F1 … P4-R2-F9): FQ08 as written (a changed identity sends zero requests; a refresh failure after a
  confirmed commit keeps the success with the saved-but-stale notice); add the missing files, ownership, invalidations,
  lookups, transport changes, unreadable-2xx tests, and renderers.
- PE9 Reviewer and records (P3-R2-F11, P4-R2-F11, P1-R2-F5, P1-R2-F6, P1-R2-F8, P1-R2-F9, P4-R2-F12): Codex is the only
  CODE reviewer for each track (one holder builds both, team.md:109-110), effort high. The integration baseline and the
  CODE branch review belong to QA after the records hand-off, with both full verify skills. Put the report column
  constants in T6. Postman checks every api.md change. FS12 stays a Known Deviation for the cancel dialog (R37).
- PS Consistency sweep, last step of the fix: for every task, each file in Verification is in Files and in the
  Ownership row of its track; each AC in Verification is in the Coverage matrix with that task; each dependency exists
  and comes earlier. Report the sweep result.

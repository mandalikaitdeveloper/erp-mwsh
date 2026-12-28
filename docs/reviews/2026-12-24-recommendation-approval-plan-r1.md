# PLAN review r1 — Recommendation approval

- Reviewed commit: 976bc10834 (plan docs/plans/2026-12-24-recommendation-approval.md, module docs at that commit)
- Reviewer: Codex CLI 0.179.0, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 4 parallel slices
  (P1 contract, docs, QA, process; P2 be T10–T20; P3 be T21–T30; P4 fe T31–T43)
- Codex account: `CODEX_HOME=~/.codex` (the terminal account, promax plan), as the user chose (L658)
- Author: Claude Code (claude-sonnet-5-5), Orca worker ctx_84a05d4098e2
- Verdict: REVISE (P1, P2, P3, P4)
- Review checkout: detached scratch checkout at 976bc10834; `git status --short` empty before and after

## Slice P1

Verdict: REVISE

Summary: **[Certain]** Contract lock memiliki beberapa hambatan yang akan menggagalkan verifikasi sebelum track BE dan FE berjalan. Urutan hand-off, persiapan fixture, dan QA juga perlu diperbaiki agar pelaksanaan mengikuti workflow yang berlaku.

Findings:
- id: P1-F1
  severity: high
  rule: L148, D13
  path: docs/plans/2026-12-24-recommendation-approval.md:55
  evidence: T6 mewajibkan migration test tetap hijau. Namun `apps/api/src/test/migration/recommendation-sign-off.migration.test.ts:85–99` menguji daftar nama CHECK secara eksak. Migration B menambahkan tiga CHECK yang akan mengubah daftar tersebut.
  fix: Rencanakan penyesuaian assertion oleh BE sebelum gate migrasi yang mensyaratkan hasil hijau. Pertahankan seluruh pemeriksaan constraint lama.

- id: P1-F2
  severity: high
  rule: H01, H07
  path: docs/plans/2026-12-24-recommendation-approval.md:55
  evidence: `api.md:203` menambahkan field dan filter Priority pada tiga endpoint. T6 tidak mencantumkan `packages/shared/src/prodev/recommendation.schema.ts` dan `packages/shared/src/forecast/discontinue/discontinue.schema.ts`. Ownership pada baris 178 juga tidak mengizinkan ARC menulis `packages/shared/src/prodev/`.
  fix: Tambahkan kedua schema beserta test terkait ke T6 dan ownership ARC.

- id: P1-F3
  severity: high
  rule: L115, L148, L566
  path: docs/plans/2026-12-24-recommendation-approval.md:55–57
  evidence: `api.md:315` mewajibkan dua anggota baru pada `PurchaseRmCandidateBulkApproveCode`. `candidates.service.ts:143–150` mempunyai `Record<PurchaseRmCandidateBulkApproveCodeEnumDTO, string>` yang akan gagal typecheck. T8 dan T10 mensyaratkan API typecheck hijau, sedangkan perubahan candidates baru dijadwalkan pada T26. Assertion enum eksak juga terdapat pada `candidates.schema.test.ts:379–381` dan `sign-off.schema.test.ts:37`.
  fix: Cantumkan kedua schema test dan caller yang terdampak. Jadwalkan perbaikan narrowing candidates sebagai bagian dari tugas pertama BE. Selaraskan verifikasi T8 dengan aturan expected caller errors.

- id: P1-F4
  severity: high
  rule: BR20, T02, L137
  path: docs/plans/2026-12-24-recommendation-approval.md:57
  evidence: Migration B membiarkan `approval_released_at` null. CI hanya menjalankan `test:setup` sebelum integration tests (`.github/workflows/sop-gate.yml:300–306`). T8 hanya merencanakan perubahan urutan delete fixture. Selain itu, `sign-off.fixtures.ts:174–190` membuat sign-off lama tanpa membership legacy. Test legacy yang mengharapkan 200, seperti `candidates.workflow-gates.test.ts:52–60`, akan menemui guard baru.
  fix: Rencanakan inisialisasi release setting untuk database test biasa, fixture membership legacy yang terisolasi, cleanup, dan test khusus kondisi sebelum release yang menghasilkan 503.

- id: P1-F5
  severity: medium
  rule: D13, T07, L268, BR29
  path: docs/plans/2026-12-24-recommendation-approval.md:56
  evidence: T7 dijalankan sesudah B. Fixture yang baru mengisi `cancelled_qty` setelah B tidak memperoleh backfill `cancelled_line_qty`. Migration C dapat melewati fixture tersebut. T28 juga belum menyebut pengujian langsung terhadap partial unique index baru yang diwajibkan `data.md:193–199`.
  fix: Siapkan fixture pada database sebelum B, jalankan migration SQL A–C yang sebenarnya, dan verifikasi AC23g–AC23h. Tambahkan assertion urutan A < B < C serta pengujian penolakan duplikasi pada setiap unique constraint baru.

- id: P1-F6
  severity: medium
  rule: H07, flow §6.2, orchestrator O5
  path: docs/plans/2026-12-24-recommendation-approval.md:204–205
  evidence: Contract SHA menunjuk T6, sedangkan Fork SHA menunjuk T9. Migration C dan perubahan test setup berada di antara keduanya. O5 menggunakan contract SHA sebagai titik awal worktree apabila contract lock tersedia.
  fix: Tetapkan SHA hand-off setelah seluruh T6–T8 sebagai referensi contract yang lengkap untuk kedua track.

- id: P1-F7
  severity: medium
  rule: docs/team.md → Hand-offs
  path: docs/plans/2026-12-24-recommendation-approval.md:93–94
  evidence: T44 bergantung pada T30 dan T45 bergantung pada T43. Namun Verification T30 dan T43 sudah mensyaratkan track PR merged. T44 dan T45 merupakan tugas ARC yang melakukan merge tersebut.
  fix: Akhiri T30 dan T43 dengan track PR siap merge dan peer CODE review APPROVED. Jadikan T44 dan T45 sebagai pelaksana merge.

- id: P1-F8
  severity: medium
  rule: orchestrator O7, O7b
  path: docs/plans/2026-12-24-recommendation-approval.md:98–101
  evidence: T49 dapat berjalan segera setelah T48. CODE branch review berada dalam T50, sedangkan full gate baru disebut pada T52. O7 mensyaratkan integration baseline sebelum CODE branch review. O7b mensyaratkan CODE branch review APPROVED sebelum QA report.
  fix: Tegaskan urutan integration baseline, CODE branch review, black box dan white box QA, QA final review, lalu branch-finish. Gunakan kembali bukti baseline sesuai aturan.

- id: P1-F9
  severity: medium
  rule: L479, flow §7
  path: docs/plans/2026-12-24-recommendation-approval.md:216
  evidence: Plan memiliki satu tabel ledger. Track BE dan FE berjalan paralel, tetapi ownership masing-masing tidak mencantumkan hak menambahkan ledger miliknya. Flow §7 baris 534–538 mewajibkan tabel ledger terpisah untuk setiap track dalam team mode.
  fix: Sediakan tabel ledger BE dan FE secara terpisah. Izinkan masing-masing holder menambahkan baris pada tabel miliknya.

- id: P1-F10
  severity: medium
  rule: L557
  path: docs/plans/2026-12-24-recommendation-approval.md:197
  evidence: CODE reviewer ditetapkan pada effort medium, termasuk untuk T30 dan T43. `orchestrator/references/review-loop.md:11–12` mensyaratkan effort high untuk setiap slice CODE review Codex.
  fix: Selaraskan roster dan task hand-off CODE review dengan ketentuan tersebut.

- id: P1-F11
  severity: medium
  rule: module-documentation → ERP records
  path: docs/plans/2026-12-24-recommendation-approval.md:96
  evidence: T47 hanya memverifikasi keberadaan endpoint baru pada Postman. Endpoint lama juga berubah. Contohnya, deskripsi Candidates Fragrance masih mencantumkan permission lama pada koleksi Postman baris 18104. Contoh Delete PO Draft pada baris 17787 tidak mencantumkan reason. `postman:validate` hanya memeriksa validitas JSON.
  fix: Verifikasi seluruh endpoint baru dan berubah berdasarkan `api.md`, termasuk permission, filter Priority, pembatasan legacy, serta contoh penghapusan Recommendation Draft PO.

- id: P1-F12
  severity: medium
  rule: BR20, BR29, A20, S01
  path: docs/plans/2026-12-24-recommendation-approval.md:120–121
  evidence: Urutan deploy sudah dicantumkan, tetapi provisioning role yang diwajibkan `api.md:52–60` belum masuk deliverable runbook. Penanganan kegagalan setelah B juga belum disebut. Apabila API lama aktif kembali setelah B dan sebelum C berhasil, cancel berikutnya dapat membuat `cancelled_line_qty` tertinggal dari `cancelled_qty`.
  fix: Lengkapi runbook dengan provisioning permission, pemeriksaan release, dan prosedur berhenti apabila migrasi atau backfill gagal. Pertahankan API dan worker dalam keadaan berhenti sampai cutover aman dilanjutkan.

- id: P1-F13
  severity: low
  rule: feature-plan step 9
  path: docs/plans/2026-12-24-recommendation-approval.md:54
  evidence: T5 hanya menyebut placeholder `planned (<plan path>)`. Placeholder aktual terdapat pada `README.md:7` berupa `Plans: PENDING` dan `api.md:314–319` berupa kolom Plan `PENDING`.
  fix: Sebutkan kedua lokasi tersebut secara eksplisit dalam Verification T5.

- id: P1-F14
  severity: low
  rule: R37, docs/DESIGN.md → Change Process
  path: docs/plans/2026-12-24-recommendation-approval.md:96
  evidence: `ui.md:369–370` menetapkan bahwa bagian FS12 tetap menjadi Known Deviation pada cancel dialog. Tidak ada task records untuk memperbarui `docs/DESIGN.md` sesuai aturan pengecualian pada baris 959–960.
  fix: Tambahkan pembaruan Known Deviations ke T47 sesuai keputusan R37 yang telah disetujui.

Coverage: Seluruh plan, pemeriksaan mendalam T1–T9 dan T44–T52, contract lock, migration A–C, fixture, rehearsal, permission registry, hand-off, Ownership, Execution Context, GitHub, Ledger, serta cakupan QA dan disposisi DESIGN r1–r6.

Limitations: Review dilakukan secara statis dan read-only. SHA mengikuti input review. Tidak ada perintah Git, perubahan file, test, gate, atau akses database produksi. Implementasi BE dan FE berada di luar pemeriksaan mendalam slice P1.
## Slice P2

Verdict: REVISE

Summary: **[Certain]** T10–T20 masih memiliki celah integritas data, dependensi implementasi, dan cakupan pengujian. Satu defect desain berseverity high ditemukan pada jalur perubahan planning group melalui master supplier.

Findings:

- id: P2-F1  
  severity: high  
  rule: design, BR3, BR14b, BR22, D14  
  path: `docs/modules/forecast/recommendation-approval/flow.md:177–197`  
  evidence: Planning group bergantung pada `supplier.source` dan `supplier.deleted_at` (`rm-planning.item-scope.shared.ts:87–109`). `supplier.service.ts:143–224` mengubah kedua atribut tersebut tanpa pemeriksaan tahap Recommendation. WO dari unit APPROVED dapat berpindah dari FP_LOCAL ke FP_IMPORT setelah supplier berubah kategori, tanpa revision atau riwayat perpindahan. T13 hanya menangani perubahan melalui `item.service.ts`.  
  fix: Perluas desain dan task T13 untuk melindungi setiap jalur perubahan planning group, termasuk perubahan dan penghapusan supplier.

- id: P2-F2  
  severity: high  
  rule: D14, T07  
  path: `docs/plans/2026-12-24-recommendation-approval.md:62`  
  evidence: T13 menetapkan unit lock sebelum item lock. `item.service.ts:692–700` sudah mengambil supplier lock melalui `resolveItemSuppliers`. Jika mover mengambil supplier lock terlebih dahulu, approve dapat memegang unit lock sambil menunggu supplier yang sama. Kedua transaksi kemudian saling menunggu.  
  fix: Tetapkan urutan domain → unit → supplier → item pada T13. Tambahkan deterministic race test antara planning group move dan approve.

- id: P2-F3  
  severity: medium  
  rule: BR15, D14, T07  
  path: `docs/plans/2026-12-24-recommendation-approval.md:68`  
  evidence: `flow.md:236–253` mewajibkan audit seluruh writer data yang dibaca revise dan race test terhadap receipt serta cancel. T19 hanya menyebut held-lock test secara umum. T23–T25 belum menugaskan audit lengkap writer receipt, tracking, dan QC.  
  fix: Tambahkan audit writer beserta bukti PO row lock. Tetapkan pengujian revise terhadap receipt, cancel, draft replace, dan draft delete.

- id: P2-F4  
  severity: medium  
  rule: R21, A29, L167  
  path: `docs/plans/2026-12-24-recommendation-approval.md:61`  
  evidence: T12 menyebut `candidates.service.ts` dan `approval.service.ts` dalam writer audit. Kedua file menulis `rMWorkOrderChange.createMany` pada `candidates.service.ts:251` dan `approval.service.ts:89`. Kolom Files dan perintah Verification T12 tidak mencakup kedua writer Purchase tersebut.  
  fix: Berikan owner task dan service test yang dijalankan untuk setiap writer, termasuk writer `PRIORITY_UPDATED`, `RESET`, dan batch approval yang baru.

- id: P2-F5  
  severity: medium  
  rule: L268, L471  
  path: `docs/plans/2026-12-24-recommendation-approval.md:59–69`  
  evidence: Beberapa Verification hanya dapat membuktikan sebagian AC. AC48b pada T12 membutuhkan history read dari T15. AC23 dan AC23d pada T19 membutuhkan approval dari T21–T22. AC14 pada T20 membutuhkan Draft PO yang benar-benar dibuat. AC16k pada T10 juga meminta pembuktian melalui approve replay dan revise.  
  fix: Tetapkan pengujian komponen pada task awal dan pengujian AC lengkap pada task yang menyediakan seluruh perilaku. Perbarui Coverage matrix beserta dependensinya.

- id: P2-F6  
  severity: medium  
  rule: S11, T07, T08  
  path: `docs/plans/2026-12-24-recommendation-approval.md:60`  
  evidence: Held-lock test T11 mencakup permintaan yang berbagi unit. `flow.md:124–126` juga menetapkan race ketika dua request memakai key yang sama dengan unit berbeda. Kedua transaksi dapat melewati pemeriksaan awal dan baru bertemu pada unique constraint.  
  fix: Tambahkan race test dengan actor, action, dan key yang sama tetapi unit berbeda. Buktikan transaksi yang kalah mengalami rollback penuh dan mendapat `IDEMPOTENCY_CONFLICT`.

- id: P2-F7  
  severity: medium  
  rule: S11, BR12, BR25  
  path: `docs/plans/2026-12-24-recommendation-approval.md:66–68`  
  evidence: `api.md:297–300` mewajibkan pengujian missing key, replay, payload conflict, dan actor berbeda pada setiap signed endpoint. Verification T17–T19 belum mencakup seluruh matriks tersebut. AC32 tercantum pada Coverage matrix, tetapi belum disebut dalam pengujian reject dan revise.  
  fix: Tambahkan seluruh kasus idempotency per endpoint. Buktikan satu activity log pada eksekusi pertama serta tidak ada log tambahan saat replay.

- id: P2-F8  
  severity: medium  
  rule: BR14b, R35, AC16l  
  path: `docs/plans/2026-12-24-recommendation-approval.md:67`  
  evidence: T18 mengalokasikan recovery `EMPTY_ENDED` dan AC16l pada reject serta confirm-empty. AC16l secara eksplisit menguji submit, yang dibangun pada T17. `flow.md:32–35` mewajibkan recovery pada kelima signed action.  
  fix: Tempatkan recovery bersama dalam T10 atau T11. Uji AC16l saat T17 dan verifikasi pemakaiannya pada action yang lain.

- id: P2-F9  
  severity: medium  
  rule: S01, S05, D14, T02, L475  
  path: `docs/plans/2026-12-24-recommendation-approval.md:64–65`  
  evidence: T15 belum menguji 403 scope untuk Projection yang ada dan yang tidak ada pada kedua endpoint. T16 belum menyebut 401, 403, duplicate WO id, atau Priority terhadap submit. Seluruh kasus tersebut diwajibkan oleh `api.md:286–292`. N3 menyebut held-lock test Priority, tetapi T16 tidak tercantum sebagai pelaksananya.  
  fix: Tambahkan matriks akses, validasi, dan held-lock test yang sesuai pada T15–T16.

- id: P2-F10  
  severity: medium  
  rule: BR8, R24, D09, L471  
  path: `docs/plans/2026-12-24-recommendation-approval.md:63`  
  evidence: T14 memiliki `GET units`, tetapi Verification belum membuktikan cursor pagination, filter sebelum limit, dan tab counts seluruh halaman. AC43c dialokasikan pada T22, padahal logika READY dan EMPTY dibangun pada T14.  
  fix: Tambahkan service test AC43 dan AC43c pada T14. Buktikan pagination tanpa duplikasi serta READY dan EMPTY yang benar sebelum limit.

- id: P2-F11  
  severity: medium  
  rule: D09, T09  
  path: `docs/plans/2026-12-24-recommendation-approval.md:60–69`  
  evidence: `recommendation-stage.shared.ts:90–94` menjalankan satu query advisory lock per unit. Desain mensyaratkan operasi approve yang set-based (`README.md:358`). T11 tidak menugaskan perubahan primitive tersebut. T14 dan T20 juga belum menguji query count atau batch shape untuk satu dan banyak unit, sebagaimana diwajibkan `docs/conventions/testing-policy.md:15`.  
  fix: Rencanakan penggunaan lock set-based dengan urutan deterministik. Tambahkan verifikasi batch shape pada stage read, unit list, dan preview.

- id: P2-F12  
  severity: medium  
  rule: S15, S22, T02  
  path: `docs/plans/2026-12-24-recommendation-approval.md:69`  
  evidence: `api.md:108–120` mewajibkan preview memeriksa kedua batas batch, body 64 KiB, dan rate limit 10 request per menit per actor. T20 belum menetapkan Verification untuk batas tersebut atau duplicate unit. T22 menempatkan batas tersebut pada implementasi approve.  
  fix: Tambahkan implementasi dan route test batas preview pada T20, termasuk 400, 413, 422, 429, dan pembuktian bahwa preview tidak menulis data.

- id: P2-F13  
  severity: medium  
  rule: A02, T02, L319  
  path: `docs/plans/2026-12-24-recommendation-approval.md:63–69`  
  evidence: T14 menyebut registrasi di `app.routes.ts` tanpa menyebut `forecast.route.ts`. T20 belum memiliki file registrasi route. `forecast.route.ts:43–50` dan `po.route.ts:89–103` merupakan lokasi mount sub-router terkait. Kedua task juga menjalankan web typecheck, sedangkan task backend wajib menjalankan API typecheck.  
  fix: Tentukan parent router yang diubah pada masing-masing task. Verifikasi URL publik melalui `app.request()` dan jalankan API typecheck.

- id: P2-F14  
  severity: medium  
  rule: BR20, H06, L174  
  path: `docs/plans/2026-12-24-recommendation-approval.md:59`  
  evidence: Fixture lama menulis sign-off langsung tanpa membership legacy (`sign-off.fixtures.ts:173–190`). `sign-off.workflow.test.ts:47–69` mengharapkan DIAJUKAN dan DIRILIS. Setelah pemisahan flow, fixture tersebut membutuhkan membership legacy eksplisit. T10 hanya menjelaskan perubahan urutan delete fixture.  
  fix: Rencanakan fixture legacy dan new-flow secara eksplisit, termasuk pengaturan release flag. Jalankan pengujian seluruh caller fixture yang terdampak.

Coverage: Seluruh plan dibaca. Pemeriksaan mendalam mencakup T10–T20, lima module docs, dispositions D1–D9, R1–R37, G1–G5, L1–L4, aturan plan, flow §5–§7, serta source file terkait. Security checkpoint, CODE review, QA final review, migrasi dua fase, rehearsal, dan aturan launch telah tersedia dalam plan.

Limitations: Review bersifat statis. Test dan gate tidak dijalankan. SHA mengikuti input review. `team:whoami` tidak dapat memastikan posisi karena `origin/staging` tidak terjangkau. Tidak ada file yang diubah.
## Slice P3

Verdict: REVISE
Summary: [Certain] T21–T30 masih memiliki celah pada penguncian transaksi, verifikasi revisi, konversi alokasi, dan cutover. Seluruh temuan berikut mengikuti desain yang telah disetujui.

Findings:
- id: P3-F1
  severity: high
  rule: D14, T07
  path: docs/plans/2026-12-24-recommendation-approval.md:72-73
  evidence: `flow.md:236-242` mewajibkan replace dan delete mengunci unit dari alokasi lama dan baru sebelum mengunci PO, lalu membaca ulang alokasi. T23 dan T24 belum menugaskan perubahan tersebut. Kode delete saat ini mengambil PO lock terlebih dahulu pada `deleted-draft.service.ts:125`.
  fix: Tambahkan perubahan urutan lock, pemeriksaan ulang alokasi, dan held-lock test pada kedua operasi.

- id: P3-F2
  severity: high
  rule: D12, D14, T07
  path: docs/plans/2026-12-24-recommendation-approval.md:73
  evidence: `flow.md:244-253` mewajibkan audit seluruh writer yang memengaruhi pemeriksaan revisi, termasuk tracking dan QC count correction. T24 hanya mengaudit empat writer alokasi. Ownership BE juga belum mencakup folder QC. Race test revise terhadap receipt dan cancel belum ditugaskan.
  fix: Tambahkan audit writer yang lengkap beserta bukti PO lock dan dua race test tersebut. Tetapkan ownership untuk setiap perbaikan yang diperlukan.

- id: P3-F3
  severity: high
  rule: BR28, S05
  path: docs/plans/2026-12-24-recommendation-approval.md:73
  evidence: `api.md:209` mewajibkan 409 `RECOMMENDATION_FLOW_UNIT` untuk draft create dengan alokasi WO baru dan replace yang menaikkan alokasi. T24 hanya menyebut kasus `RECOMMENDATION_ALLOCATION_LOCKED`. AC41–AC41c belum membuktikan kedua jalur tersebut.
  fix: Tambahkan verifikasi direct create dan replace dengan alokasi new-flow baru atau lebih tinggi. Pastikan transaksi tidak mengubah data.

- id: P3-F4
  severity: high
  rule: BR29, L572, L174
  path: docs/plans/2026-12-24-recommendation-approval.md:74
  evidence: `amend.utils.ts:163-164` mengurangi cancelled quantity dalam satuan line dengan jumlah cancelled allocation. Setelah D9, kedua nilai menggunakan satuan berbeda. Contoh, line 4 ROLL, alokasi 300 PCS, manual 1 ROLL, dan cancel alokasi 1 ROLL dengan rasio 100 menghasilkan `manualActive = 100 ROLL` pada rumus lama.
  fix: Masukkan `amend.utils.ts` secara eksplisit dalam T25. Gunakan `cancelled_line_qty` untuk menghitung sisa manual. Tambahkan regresi amend setelah cancel dengan rasio non-1.

- id: P3-F5
  severity: medium
  rule: BR29, D13, T03
  path: docs/plans/2026-12-24-recommendation-approval.md:74
  evidence: AC23f dan AC23j menguji cancel berlebih ketika outstanding line juga terlampaui. Pemeriksaan outstanding pada `po.service.ts:1644-1658` dapat menutupi kegagalan guard alokasi. AC23i memiliki klausa penyimpanan server, tetapi matriks hanya menunjuk T39.
  fix: Tambahkan kasus mixed manual/allocation dengan outstanding yang mencukupi tetapi alokasi terlampaui. Uji juga nilai exact di atas batas yang membulat ke `allocated_qty`, serta klausa penyimpanan AC23i.

- id: P3-F6
  severity: medium
  rule: L268, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:70
  evidence: AC23 dan AC23d membutuhkan approve ulang, tetapi ditugaskan sebelum implementasi approve T21. AC10b, AC10c, AC11, dan AC42 memerlukan bukti Draft PO tersimpan, sedangkan T20 baru mengimplementasikan preview. Klausa approve AC8b juga berada di task sebelum T21.
  fix: Pertahankan pengujian tahap awal pada task asal. Tempatkan pengujian transaksi approve dan hasil persistensi pada T21 atau T22 setelah dependensinya tersedia.

- id: P3-F7
  severity: medium
  rule: H07, T02
  path: docs/plans/2026-12-24-recommendation-approval.md:69-70
  evidence: Endpoint preview dan approve belum memiliki task registrasi router. `purchase/po/po.route.ts:90-101` merupakan lokasi registrasi sub-router PO. File tersebut belum tercantum dalam T20 maupun T21.
  fix: Tugaskan registrasi router pada T20 bersama handler preview. Verifikasi kedua endpoint melalui `app.request()`.

- id: P3-F8
  severity: medium
  rule: BR10, BR11, D03, T01
  path: docs/plans/2026-12-24-recommendation-approval.md:70
  evidence: Verifikasi T21 belum membuktikan bahwa master price tetap sama, alokasi menunjuk APPROVER non-empty, dan seluruh transaksi rollback saat batch terakhir gagal. Ketiganya diwajibkan oleh `flow.md:357-374` dan `data.md:210-212`.
  fix: Tambahkan assertion untuk harga master, snapshot dan identitas APPROVER, serta kegagalan setelah sebagian batch ditulis. Jalankan juga regresi `createDraft` biasa karena T21 mengubah draft core bersama.

- id: P3-F9
  severity: medium
  rule: S11, T08, S02
  path: docs/plans/2026-12-24-recommendation-approval.md:71
  evidence: `api.md:297-300` mewajibkan pengujian missing key dan key milik actor berbeda. T22 mencakup replay, konflik hash, dan parallel request, tetapi belum menetapkan kedua kasus tersebut. `flow.md:113` juga mewajibkan replay tanpa activity log kedua.
  fix: Tambahkan pengujian actor scope, missing key, dan jumlah activity log setelah replay. Terapkan matriks T08 pada setiap signed endpoint.

- id: P3-F10
  severity: medium
  rule: S06, S15, S22, T01
  path: docs/plans/2026-12-24-recommendation-approval.md:71
  evidence: `api.md:117-120` menetapkan body limit dan rate limit pada preview serta approve. Verifikasi T22 belum membuktikan 429 atau penolakan body preview yang melebihi 64 KiB. Kasus `RATE_MISSING`, `RM_PERIOD_FINALIZED`, dan `RECOMMENDATION_GROUPING_REQUIRED` juga belum memiliki verifikasi eksplisit.
  fix: Tambahkan route test batas dan rate limit untuk kedua endpoint, serta setiap classification error yang terdokumentasi.

- id: P3-F11
  severity: medium
  rule: BR22, S17, D03
  path: docs/plans/2026-12-24-recommendation-approval.md:72
  evidence: AC47 membuktikan event created dan deleted. AC36 tidak membuktikan event `PO_ALLOCATED`. `api.md:189-193` mensyaratkan satu event per PO dan unit. `approval.service.ts:41-44` menggunakan `publishLockedPurchaseOrder` pada approve dan submit saat approval policy dinonaktifkan.
  fix: Tambahkan pengujian event `PO_ALLOCATED` pada kedua jalur publish, termasuk deduplikasi replay dan PO dengan beberapa unit.

- id: P3-F12
  severity: medium
  rule: BR27, D09, D14, T07, L568
  path: docs/plans/2026-12-24-recommendation-approval.md:75
  evidence: T26 belum menetapkan held-lock test dan pemeriksaan batch untuk legacy closure, sebagaimana `flow.md:405-416`. Verifikasinya juga tidak menjalankan direktori `src/test/forecast/rm/sign-off/` dan `src/test/prodev/sign-off/`, padahal keduanya memiliki route test yang terdampak. AC45 mencakup new endpoint, sementara file implementasinya berada di task lain.
  fix: Daftarkan seluruh endpoint dan test file terdampak. Uji closure setelah lock, batch lookup, serta seluruh legacy/new-flow refusal berdasarkan AC45.

- id: P3-F13
  severity: medium
  rule: BR21, BR27
  path: docs/plans/2026-12-24-recommendation-approval.md:76
  evidence: `candidates.service.ts:368` saat ini membuang WO fully allocated. AC49 hanya menguji DRAFT WO dalam revisi. Verifikasi T27 belum membuktikan seluruh formula A19, termasuk APPROVED WO fully allocated, remaining quantity, dan hasil campuran legacy/new-flow.
  fix: Tambahkan fixture campuran yang membuktikan ketiga total numerik dan filter berdasarkan permission.

- id: P3-F14
  severity: medium
  rule: BR20, T02
  path: docs/plans/2026-12-24-recommendation-approval.md:77
  evidence: `data.md:285-286` mewajibkan seluruh endpoint modul menjawab 503 sebelum aktivasi. T28 hanya menjalankan migration test. Migration B juga meninggalkan `approval_released_at` null, sementara task sebelumnya sudah menjalankan endpoint tests.
  fix: Tetapkan fixture aktivasi untuk test runtime. Tambahkan route test seluruh endpoint sebelum dan sesudah backfill, termasuk ownership file route yang memasang guard.

- id: P3-F15
  severity: medium
  rule: L009
  path: docs/plans/2026-12-24-recommendation-approval.md:77
  evidence: T6 dan T7 sudah menerapkan migration B dan C sebelum T28 menulis test keduanya. T28 tetap mensyaratkan seluruh kasus tersebut gagal dahulu. `docs/conventions/testing-policy.md:24-28` mewajibkan mutation check bagi test yang ditulis setelah kode.
  fix: Rencanakan pengujian terhadap schema sebelum migrasi dengan SQL migrasi aktual di schema sementara. Catat mutation check untuk test yang dibuat setelah migrasi.

- id: P3-F16
  severity: medium
  rule: S01
  path: docs/plans/2026-12-24-recommendation-approval.md:121
  evidence: `api.md:52-60` mewajibkan release runbook mencakup pemberian dua permission baru melalui RBAC editor beserta read key pendamping. N2 hanya mencantumkan penghentian layanan, migrasi, backfill, dan restart.
  fix: Tambahkan provisioning dan pemeriksaan akses PPIC serta Manager SC pada langkah release runbook.

- id: P3-F17
  severity: medium
  rule: L479, flow §6.1, team mode
  path: docs/plans/2026-12-24-recommendation-approval.md:79
  evidence: T30 mensyaratkan track PR sudah merged sebelum hand-off ke ARC, sementara T44 menugaskan merge kepada ARC. `docs/team.md:109-110` juga menetapkan agent reviewer sebagai reviewer tunggal jika peer holder turut membangun track. Plan mencatat satu holder untuk kedua track. Ledger hanya menyediakan satu tabel meskipun flow §7 mewajibkan tabel per track.
  fix: Akhiri T30 dengan PR terbuka dan CODE review APPROVED. Serahkan merge kepada T44. Gunakan reviewer independen sesuai team mode dan tabel ledger terpisah.

Coverage: Seluruh plan, T21–T30, baris Coverage matrix terkait, lima module docs, disposisi DESIGN r1–r6, feature-plan beserta referensinya, flow §5–§7, dan source file relevan. Two-phase migration, L215, security checkpoint, CODE review, QA final review, dan rehearsal production dump sudah tercantum. Pemeriksaan OWASP menemukan celah pada idempotency, concurrency, batching legacy, access control, data integrity, activity logging, error handling, resource consumption, dan route registration. Supply chain, cryptography, injection, SSRF, dan integrasi eksternal tidak menghasilkan temuan baru dalam slice ini.

Limitations: Review dilakukan secara read-only. SHA `976bc10834` diterima dari prompt dan tidak diverifikasi melalui Git. Tes, gate, database, dan rehearsal tidak dijalankan. Slice lain berada di luar pemeriksaan mendalam ini.
## Slice P4

Verdict: REVISE
Summary: [Certain] T31–T43 belum mencakup seluruh perubahan kontrak, caller frontend, dependensi, dan pengujian UI yang ditetapkan desain. Terdapat juga dependensi hand-off yang tidak dapat diselesaikan dengan urutan task saat ini.

Findings:
- id: P4-F1
  severity: medium
  rule: FT02, L111
  path: docs/plans/2026-12-24-recommendation-approval.md:55
  evidence: T6 tidak memiliki path `packages/shared/src/prodev/` dan `packages/shared/src/forecast/discontinue/`. Padahal `api.md:203` menetapkan perubahan query dan response pada kedua daftar tersebut. T32 bergantung pada kontrak itu.
  fix: Tambahkan kedua path beserta schema test ke T6 dan ownership ARC sebelum contract lock.

- id: P4-F2
  severity: medium
  rule: FD04, L103, L438
  path: docs/plans/2026-12-24-recommendation-approval.md:81
  evidence: T32 hanya mencakup komponen dan route RM. `use.rm.ts:203-222`, `rm.service.ts:64-85`, `detail-search.schema.ts:32-43`, `use.projection.ts:196-199`, dan `discontinue-state.ts:19-21` menyusun parameter secara eksplisit. Semuanya belum meneruskan `priority`. Prodev juga memiliki beberapa WO dari bulan berbeda dalam satu baris (`recommendation.schema.ts:58-66`). Daftar kolom laporan Discontinue menyaring kolom berdasarkan `DISCONTINUE_MATERIAL_REPORT_COLUMN_KEYS`.
  fix: Tambahkan caller dan kontrak laporan yang terdampak pada task pemiliknya. Uji URL, parameter request, reset pagination, filter bulan Prodev, dan hasil filter pada ketiga layar.

- id: P4-F3
  severity: medium
  rule: BR3, BR16, BR27, AC52, AC59
  path: docs/plans/2026-12-24-recommendation-approval.md:81
  evidence: T32 menyebut menu tanpa Reset atau Hapus. `ui.md:142` mensyaratkan kedua aksi tetap tampil dalam keadaan disabled beserta alasannya. Selain itu, `components/signature/unit-stage.ts:13` dan `unit-lock-hint.tsx:6` berada di luar Files dan Ownership FE. Desain secara eksplisit meminta perubahan helper tersebut pada `ui.md:31`. Caller tambahan terdapat pada `forecast-rm-tmp-list.tsx:193,252`.
  fix: Selaraskan Verification T32 dengan AC52. Berikan ownership helper, caller, dan test yang terdampak kepada FE. Uji new-flow serta legacy yang belum dan sudah selesai.

- id: P4-F4
  severity: medium
  rule: FD05, BR14b, BR22
  path: docs/plans/2026-12-24-recommendation-approval.md:80
  evidence: Plan tidak menugaskan perubahan invalidation pada writer WO yang sudah ada. `use.discontinue-material.ts:64-65` hanya menginvalidasi Discontinue dan Kandidat WO. Setelah WO positif dibuat pada unit CONFIRMED_EMPTY, panel Recommendation dapat tetap menampilkan konfirmasi lama. Masalah serupa berlaku untuk Riwayat setelah PO dihapus atau dialokasikan.
  fix: Tambahkan audit invalidation pada writer WO, planning group, sign-off legacy, dan lifecycle PO. Uji perubahan stage, blocker, totals, dan riwayat setelah mutation berhasil.

- id: P4-F5
  severity: medium
  rule: FS12, FQ08, S11
  path: docs/plans/2026-12-24-recommendation-approval.md:80
  evidence: T31 menyebut outcome states dan satu key per dialog, tetapi Verification tidak menentukan kasus wajib FQ08. Kasus tersebut meliputi replay dengan payload identik, resend yang tetap uncertain, perubahan identitas, dan refresh gagal setelah commit. Frasa "Each write hook" juga mencakup PATCH Priority, yang tidak memiliki `idempotency_key` dalam kontrak `api.md:77`.
  fix: Batasi outcome layer pada lima signed actions. Tambahkan kasus FQ08 per hook dan pengujian UI untuk hasil replay serta kegagalan refresh setelah commit.

- id: P4-F6
  severity: medium
  rule: L268, G5
  path: docs/plans/2026-12-24-recommendation-approval.md:83
  evidence: T34 harus membuktikan AC64 dan membuka dialog Hasil untuk bulk reject. Komponen Hasil baru dibuat dalam T35. T34 tidak memiliki dependensi yang menyediakan komponen tersebut.
  fix: Pindahkan komponen Hasil bersama ke task sebelum T34. Jadikan task tersebut dependensi dialog Tolak, Konfirmasi Kosong, dan Setujui.

- id: P4-F7
  severity: medium
  rule: L217, L268, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:84
  evidence: AC43b, AC43d, AC43e, AC43f, dan AC58 ditempatkan pada `test:logic` untuk batch builder. AC58 memerlukan Alert dan baris Hasil yang dirender. AC43b–AC43f memerlukan checkbox, request aktual, dan teks jumlah unit yang menunggu. AC43 pada T36 hanya membuktikan append, padahal AC43 juga meminta request kedua untuk unit tersisa.
  fix: Pertahankan test logic builder. Tambahkan test UI dialog dengan assertion payload, wait line, pembaruan scope, request kedua, dan pemisahan request error dari unit cause.

- id: P4-F8
  severity: medium
  rule: FA01, BR21, BR27, AC56
  path: docs/plans/2026-12-24-recommendation-approval.md:86
  evidence: T37 tidak mencantumkan `features/purchase/po/components/index.tsx`. Pada baris 83-89, file tersebut menentukan kategori berdasarkan permission baca PO. Pada baris 174-179, semua tab dirender. Test kategori sebenarnya berada pada `src/test/purchase/po/components/po-list-page.test.tsx:175`, di luar target test T37. `candidates-card.tsx:44-46` juga membaca approvers dan mensyaratkan permission baca PO.
  fix: Tambahkan parent page, caller guard, dan test terkait ke T37. Uji forecast-only, legacy candidate-only, read-only Purchase, pembatasan tab, lookup yang diizinkan, serta akses Total Pembelian dari Recommendation.

- id: P4-F9
  severity: medium
  rule: BR17, DS-M07, AC24
  path: docs/plans/2026-12-24-recommendation-approval.md:87
  evidence: T38 hanya mengalokasikan folder komponen. `use.po.ts:526-527` mengirim `expected_version` saja. `po.service.ts:201-205` juga tidak menerima `reason`. Penambahan field Alasan pada dialog belum dapat menghasilkan request yang valid melalui hook tersebut.
  fix: Tambahkan service, mutation hook, dan test logic terkait. Buktikan DELETE membawa alasan serta versi, dan resend setelah jawaban hilang menampilkan hasil yang ditentukan desain.

- id: P4-F10
  severity: medium
  rule: DS-M07, BR29, G4, G5
  path: docs/plans/2026-12-24-recommendation-approval.md:88
  evidence: T39 belum mengalokasikan transport dan mutation hook cancel. `po.service.ts:231-236` tidak mengaktifkan `throwOnUnknownOutcome`. `api.ts:273,334` hanya menghasilkan typed lost-answer error ketika opsi tersebut aktif. T39 juga belum membuktikan penanganan `active_line_qty` yang tidak tersedia, meskipun field tersebut optional pada contract lock.
  fix: Alokasikan perubahan service dan hook yang diperlukan untuk DS-M07 tanpa menambah idempotency key. Uji jawaban hilang, body 2xx tidak terbaca, resend dengan versi asli, dan response tanpa field kapasitas baru.

- id: P4-F11
  severity: medium
  rule: BR23, AC30, L055
  path: docs/plans/2026-12-24-recommendation-approval.md:89
  evidence: T40 mengubah renderer, tetapi tidak mencantumkan hook sumber tanda tangan. `use.planning-report.ts:40-50`, `prodev/sign-off/use.sign-off.ts:43-49`, dan `use.discontinue-material.ts:130-136` masih membaca endpoint sign-off lama. Test print Prodev dan Discontinue berada pada logic suite. T40 hanya menjalankan UI suite RM.
  fix: Tambahkan ketiga hook, renderer RM yang sebenarnya, dan test print terkait. Buktikan GET unit terbaru, gambar tanda tangan, CONFIRMED_EMPTY, serta perilaku print legacy.

- id: P4-F12
  severity: medium
  rule: L217, L230, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:143
  evidence: Coverage matrix hanya memetakan AC3 ke T16, AC15c ke T21, serta AC47–AC48b ke task backend. AC tersebut juga mensyaratkan nilai yang terlihat pada layar. AC49 memerlukan totals yang tetap terlihat selama revisi. T41 hanya memberikan sweep umum tanpa kasus render spesifik untuk skenario tersebut.
  fix: Tambahkan pemetaan dan assertion UI pada T32, T33, T37, dan T38. Buktikan angka Priority, snapshot Priority PO, riwayat setelah replace/delete/pindah unit, dan totals selama revisi.

- id: P4-F13
  severity: medium
  rule: flow §6.1
  path: docs/plans/2026-12-24-recommendation-approval.md:92
  evidence: T43 mensyaratkan PR FE sudah merged sebelum hand-off. T45 merupakan task ARC yang melakukan merge tersebut dan bergantung pada T43. Kedua kondisi selesai saling menunggu.
  fix: Jadikan CODE review APPROVED dan hand-off PR sebagai kondisi selesai T43. Jadikan merge commit sebagai kondisi selesai T45.

- id: P4-F14
  severity: low
  rule: L396
  path: docs/plans/2026-12-24-recommendation-approval.md:80
  evidence: T31 mengharuskan `staleTime` sama dengan bagian List loading mode. `ui.md:469-475` tidak menetapkan nilai tersebut.
  fix: Nyatakan nilai yang digunakan dalam Verification T31, termasuk apabila mengikuti default query client.

Coverage: Seluruh plan, T31–T43, Coverage matrix terkait FE, Ownership, Execution Context, Ledger, lima module docs, disposisi DESIGN r1–r6, serta skill dan source caller yang relevan. Security checkpoint, CODE review, QA final review, dan migration rehearsal tercantum dalam plan.

Limitations: Review dilakukan secara statis dan read-only. Test dan gate tidak dijalankan. SHA tidak diverifikasi secara independen. Pemeriksaan posisi melalui `team:whoami` tidak berhasil karena `origin/staging` tidak terjangkau.
## Dispositions (orchestrator, 2026-12-24)

Rule: every finding is ACCEPTED for the doc author to fix in the plan. Duplicates share one fix. The doc author checks
each cited path:line first; a claim that does not hold is reported back with evidence (L207). No finding changes an
approved business rule (L022).

Directions:
- PD1 Design extension (P2-F1, design): the planning group also moves through a supplier `source` change or a supplier
  delete (`rm-planning.item-scope.shared.ts:87-109`, `supplier.service.ts:143-224`). Extend the A14 move guard to those
  paths in flow.md and api.md (same 409 `RECOMMENDATION_LOCKED`, same lock order), and add the task and its tests.
- PD2 Lock order (P2-F2, P3-F1, P2-F11): fix the order domain → unit → supplier → item in T13; replace and delete lock
  the units of the old and new allocations before the PO; take the unit locks set-based in a deterministic order.
  Add the deterministic race tests that the design names.
- PD3 Contract scope (P1-F2, P1-F3, P4-F1, P1-F1): add the Prodev and Discontinue shared schemas, the affected callers
  (the `Record<PurchaseRmCandidateBulkApproveCode…>` narrowing), and the migration test CHECK list to the contract
  tasks and the ARC ownership.
- PD4 Test environment (P1-F4, P2-F14, P3-F14, P3-F15, P1-F5): plan the release-setting fixture for ordinary test
  databases, explicit legacy and new-flow fixtures, the 503 route tests before and after the backfill, and migration
  tests that run the real SQL A–C on a pre-migration schema (record the mutation check where a test follows the code).
- PD5 Hand-off chain (P1-F6, P1-F7, P1-F8, P3-F17, P4-F13, P1-F9): the contract SHA is the commit after T6–T8. Track
  tasks end at "PR ready, CODE review APPROVED"; ARC T44/T45 merge. Order: integration baseline → CODE branch review →
  QA black box and white box → QA final review → branch-finish. One ledger table per track (team mode, flow §7).
- PD6 CODE reviewer effort (P1-F10): effort high for every CODE slice (review-loop.md line 8-12). The start bundle
  shows it.
- PD7 Task placement and AC proof (P2-F5, P3-F6, P2-F8, P2-F10, P4-F6, P4-F7, P4-F12): keep component tests in the
  early task and move each full AC proof to the task that has every behavior it needs; update the matrix and the deps.
- PD8 Verification gaps (P2-F3, P2-F4, P2-F6, P2-F7, P2-F9, P2-F12, P2-F13, P3-F2, P3-F3, P3-F5, P3-F7, P3-F8, P3-F9,
  P3-F10, P3-F11, P3-F12, P3-F13, P4-F5, P4-F14): add each named test, writer audit, route registration, bound, rate
  limit, and classification error to its task.
- PD9 Missed callers (P3-F4, P4-F2, P4-F3, P4-F4, P4-F8, P4-F9, P4-F10, P4-F11): add `amend.utils.ts` (cancel units),
  the Priority filter callers, the stage helpers, the WO writer invalidations, the PO list parent page, the delete
  draft and cancel services and hooks, and the print sign-off hooks to their tasks and ownership.
- PD10 Records (P1-F11, P1-F12, P3-F16, P1-F13, P1-F14): Postman covers changed endpoints too; the release runbook
  covers role provisioning, the release check, and a stop procedure when a migration or the backfill fails; T5 names the
  real placeholders; T47 updates the DESIGN.md Known Deviations for FS12.

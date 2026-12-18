# Item S12b — CODE review be r1

Reviewed SHA: d3503e370 (track feature/item-s12b-removal-be) · codex gpt-6-luna high · diff 24b23a7ad..d3503e370 -- apps/api in 11 slices · Verdict: REVISE

## Slice s0

Verdict: REVISE  
Summary: Ada satu kesalahan pemetaan pada seed: barcode yang kebetulan sama dengan kode FG dianggap sebagai relasi pasangan. Akibatnya, seed dapat menghilangkan item RM dan menggabungkan stok serta pemasoknya ke item FG.

Findings:
- id: F1
  severity: medium
  rule: -
  path: apps/api/prisma/seed.ts:86
  evidence: Seed mengisi `paired_fg_id` dengan mencocokkan barcode ke semua kode FG. Dokumen acuan menyebut delapan benturan SKU berasal dari RM yang bukan pasangan FG tersebut. `buildIdentityMap` lalu melewatkan RM yang dianggap berpasangan, sehingga seed dapat menghilangkan RM itu dan mengarahkan datanya ke FG. Ini juga membuat `PAIRED_FG_CODES` dapat mengaktifkan `plan_purchase` pada FG yang tidak berpasangan.
  fix: Gunakan pemetaan pasangan yang otoritatif untuk fixture seed, terpisah dari pencocokan SKU. Tambahkan data pasangan eksplisit bila fixture belum menyimpannya.

Coverage: Membaca seluruh sembilan chunk berurutan, daftar berkas terhapus, README BR14–BR19, AC20–AC29 dan Q19–Q25, data.md §5, task T7 dan T9–T18 beserta catatan N1–N8, serta bukti keamanan berstatus PASS. Meninjau pemetaan seed, arch test tabel legacy, route channel, penolakan Q24, pembersihan repeatable job, dan guard perubahan role gudang. Pencarian sumber tidak menemukan import atau mount ke modul API yang dihapus; referensi schema bersama yang masih ada sesuai tahap T26.

Limitations: Tidak menjalankan tes, gate, atau perintah git sesuai instruksi. Karena itu, saya tidak memverifikasi hash checkout secara independen atau perilaku runtime.

## Slice s1

Verdict: APPROVED  
Summary: [Certain] Tidak ditemukan masalah pada slice yang ditinjau. Bukti security review berstatus PASS; saya mencocokkan fokus utama dengan sumber dan dokumen yang ditentukan.

Findings:
- No findings.

Coverage: Sembilan chunk dibaca berurutan. Saya memeriksa checklist backend-code-review, modul dan plan, bukti security, mount serta permission rute, penolakan Q24 dan dokumen LEGACY, pemeriksaan ID integrasi, pembersihan repeatable job, seed, guard perubahan role, dan allowlist tabel beku.

Limitations: Tes dan Git tidak dijalankan sesuai instruksi. Kecocokan snapshot dengan commit `d3503e370` tidak diverifikasi melalui Git.

## Slice s2

Verdict: REVISE
Summary: [Certain] Route dan permission, penolakan Q24, pembatasan dokumen LEGACY, pemeriksaan integration, cleanup job, dan seed sesuai fokus review. Satu pengecualian pembaca tabel legacy di allowlist arch test tidak tercantum dalam aturan pembaca pada dokumen rilis.

Findings:
- id: F1
  severity: medium
  rule: BR14
  path: apps/api/src/test/arch/frozen-legacy-tables.arch.test.ts:53
  evidence: Allowlist mengizinkan `warehouse.service.ts` membaca tabel legacy untuk menjaga guard perubahan peran gudang. `data.md` §5 menyebut pembaca yang diizinkan, tetapi tidak mencantumkan guard tersebut.
  fix: Catat pengecualian dan alasannya dalam dokumen rilis serta plan N5, atau hapus pengecualian jika pembaca itu tidak disetujui.

Coverage: Membaca sembilan chunk diff sesuai urutan, dokumen modul dan plan sasaran, serta bukti security PASS. Memeriksa route mount dan gate permission, urutan penolakan Q24, penolakan opname dan transfer LEGACY, pemeriksaan ID dokumen integration, scope cleanup repeatable jobs, seed item, dan guard perubahan peran gudang.

Limitations: Tidak menjalankan tes sesuai instruksi. `team:whoami` gagal memverifikasi posisi karena `origin/staging` tidak terjangkau.

## Slice s3

Verdict: REVISE  
Summary: **[Certain]** Ada satu pelanggaran terhadap cakupan BR14: guard perubahan peran gudang tetap membaca tabel legacy, dan pengecualian itu belum tercantum dalam BR14, §5 data.md, atau N5 plan. Bukti keamanan berstatus PASS; saya tidak menjalankan tes atau gate.

Findings:
- id: F1
  severity: high
  rule: BR14
  path: apps/api/src/test/arch/frozen-legacy-tables.arch.test.ts:54
  evidence: Allowlist mengizinkan `warehouse.service.ts`, yang membaca `stock_movements` melalui `tx.stockMovement.findFirst` di [warehouse.service.ts:111]. BR14 hanya mengizinkan skrip S12a, setup dan tes migrasi, tiga pembaca riwayat Q23, serta pemeriksaan ID dokumen integrasi; N5 dan §5 data.md juga tidak mencantumkan guard gudang.
  fix: Hapus pembacaan tabel legacy agar sesuai BR14, atau catat pengecualian guard ini secara eksplisit di BR14, §5 data.md, dan N5 plan dengan kriteria penerimaan serta tes.

Coverage: Membaca seluruh chunk diff s3 (`worker.ts`); memeriksa helper pembersihan repeatable job, bootstrap sheet-failure, konfigurasi queue, mount channel dan izin rutenya, serta guard perubahan peran gudang. Membaca target BR14–BR19, AC20–AC29, Q19–Q25, data.md §5, T7/T9–T18 dan N1–N8, serta bukti keamanan. Aturan ditinjau: S01, D09, D12–D14, J01, J09, C03, G06, dan seluruh baris OWASP. OWASP: Idempotency—tidak ditemukan; Race conditions—tidak ditemukan; N+1—tidak ditemukan; A01/API1/API5/API7—tidak ditemukan; A02/API8—tidak ditemukan; A03—n/a, tidak ada perubahan dependensi; A04—n/a, tidak ada perubahan kriptografi; A05—tidak ditemukan; A06/API6—temuan F1; A07/API2—n/a, tidak ada perubahan autentikasi; A08—temuan F1; A09—tidak ditemukan; A10—tidak ditemukan; API3—tidak ditemukan; API4—tidak ditemukan; API9—tidak ditemukan; API10—n/a, tidak ada perubahan konsumsi API pihak ketiga. Status bukti gate dari penulis: security PASS; laporan mencatat gate dan tes API lulus. Saya tidak menjalankannya.

Limitations: Saya tidak menjalankan Git, tes, atau gate sesuai instruksi; pencocokan SHA d3503e370 mengandalkan diff yang diberikan. `.agents/prompt-review.md` sempat dibaca dengan satu perintah yang menampilkan lebih dari 150 baris; pembacaan file lainnya mengikuti batas tersebut.

## Slice t0

Verdict: REVISE  
Summary: The removed tests cover legacy readers that S12b deletes, and the new frozen-table scanner replaces the removed scanner checks. The legacy fixture helper exceeds its stated seed-and-cleanup scope.

Findings:
- id: F1
  severity: medium
  rule: BR14 / N5
  path: apps/api/src/test/fixtures/legacy-rows.ts:80
  evidence: `legacyOn` exports frozen-table delegates, while `countLegacyRows` and `legacyFgStatus` read legacy data. These go beyond seeding and cleanup, and the fixture is outside the plan’s listed N5 allowlist.
  fix: Remove `legacyOn` and move legacy-row reads into the tests that assert them. Keep the fixture limited to seeding and cleanup, and align the allowlist documentation with this exception.

Coverage: Read all 12 diff chunks in order; checked BR14–BR19, AC20–AC29, Q19–Q25, data.md §5, plan T7 and T9–T18 with N1–N8, and the security evidence. Reviewed removed-test coverage against replacement scanner tests and plan reasons.

Limitations: Did not run tests or git commands, as requested.

## Slice t1

Verdict: REVISE  
Summary: **[Likely]** Satu tes tidak lagi menguji kasus lama RM dan item dengan SKU sama. Kasus lama ini belum memiliki pengganti yang setara.

Findings:
- id: F1
  severity: medium
  rule: T06
  path: apps/api/src/test/forecast/rm/rm-planning.scope.test.ts:115
  evidence: Tes menyebut item dan RM lama memiliki SKU sama, tetapi `createLegacyRm` membuat barcode berawalan `LGCY-`, sementara item memakai SKU `RMSC-R1`. Tes serupa di `rm-forecast.work-order.routes.test.ts:217` juga kehilangan kondisi SKU sama. Ini melemahkan cakupan untuk baris lama dengan SKU yang cocok.
  fix: Tambahkan opsi barcode pada helper, lalu gunakan SKU item yang sama untuk RM lama dalam kedua tes.

Coverage: Semua 11 chunk dibaca berurutan. Ditinjau terhadap T06, BR14, BR16, BR19, AC24–AC27, data.md §5, T7, T9–T18, catatan plan yang tersedia, dan bukti keamanan.
Limitations: Tes dan Git tidak dijalankan sesuai instruksi. `team:whoami` gagal karena `origin/staging` tidak terjangkau. Plan berisi catatan N1–N7; N8 tidak ditemukan.

## Slice t2

Verdict: APPROVED
Summary: [Certain] Tidak ditemukan masalah dalam slice t2. Perubahan tes yang menghapus skenario legacy memiliki alasan pada plan atau menjaga perilaku yang masih berlaku melalui fixture dan tes pengganti.

Findings:
No issues found.

Coverage: [Certain] Membaca seluruh 12 potongan diff sesuai urutan, checklist backend, README BR14–BR19/AC20–AC29/Q19–Q25, data.md §5, plan T7/T9–T18/N1–N8, helper `legacy-rows.ts`, dan bukti keamanan berstatus PASS. Meninjau cakupan tes yang dihapus atau diganti terhadap T01/T02/T05/T06/T11 dan aturan terkait.
Limitations: Tidak menjalankan git atau tes, sesuai instruksi.

## Slice t3

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan pada slice t3. Penghapusan tes memiliki alasan dalam cakupan S12b; tes aturan item dan filter baris lama tetap ada.

Findings:
- Tidak ada.

Coverage: Semua 12 potongan diff dibaca berurutan; dokumen modul, T7 dan T9–T18, catatan N1–N8, helper `legacy-rows.ts`, serta bukti keamanan berstatus PASS ditinjau. Fokus mencakup tes yang dihapus, helper fixture, dan tes yang tersisa untuk perilaku yang masih berlaku.

Limitations: Tes dan pemeriksaan gate tidak dijalankan sesuai instruksi. Status PASS pada bukti keamanan ditinjau, tetapi tidak diverifikasi ulang.

## Slice t4

Verdict: APPROVED
Summary: [Likely] Saya tidak menemukan temuan pada 11 chunk yang dibaca berurutan. Evidence keamanan berstatus PASS; saya tidak menjalankan tes.

Findings:
- Tidak ada.

Coverage: 11 chunk diff, termasuk perubahan dan penghapusan tes, fixture legacy, pengujian seed, receipt reversal, repeatable jobs, dan CSV opname. Membaca security evidence.
Limitations: Tidak membaca seluruh katalog aturan atau dokumen modul dan rencana. Gate dan tes tidak dijalankan. `team:whoami` gagal karena `origin/staging` tidak terjangkau; saya tidak menjalankan Git secara langsung.

## Slice t5

Verdict: REVISE  
Summary: [Certain] Dua aturan yang masih berlaku kehilangan cakupan tes pengganti. Helper legacy juga menyediakan akses baca di luar tugas seed dan cleanup yang diminta.

Findings:
- id: F1
  severity: medium
  rule: S06, T02
  path: apps/api/src/test/warehouse/stock-opname/stock-opname.routes.test.ts:245
  evidence: Tes batas unggahan CSV 1 MB dihapus, tetapi endpoint `POST /counts/preview` masih aktif untuk ITEM. Tes CSV ITEM yang tersisa memeriksa template dan parsing, tetapi tidak memeriksa respons 413 atau batas sebelum parsing.
  fix: Tambahkan tes rute untuk unggahan di atas 1 MB yang memastikan respons 413 sebelum parser berjalan.
- id: F2
  severity: medium
  rule: S01, T08
  path: apps/api/src/test/warehouse/stock-opname/item-opname.decision.test.ts:170
  evidence: Tes replay ITEM menguji actor yang sama dan actor berbeda. Tes lama yang memastikan replay ditolak dengan 403 setelah actor kehilangan permission tidak punya pengganti; tes token kedaluwarsa hanya mencakup percobaan approval pertama.
  fix: Tambahkan tes yang menyetujui opname, mencabut permission, lalu mengulang request dengan key yang sama; pastikan respons 403 dan tidak ada posting kedua.
- id: F3
  severity: low
  rule: BR14
  path: apps/api/src/test/fixtures/legacy-rows.ts:20
  evidence: Helper mengekspor delegate Prisma legacy mentah, serta pembaca `countLegacyRows` dan `legacyFgStatus`. Karena itu helper mendukung pembacaan dan pemeriksaan tabel legacy, bukan hanya seed dan cleanup.
  fix: Batasi helper pada API seed dan cleanup yang dibutuhkan. Hapus pembaca dan delegate mentah yang tidak diperlukan untuk fungsi tersebut.

Coverage: Seluruh 12 chunk diff dibaca berurutan. Saya memeriksa aturan checklist backend, rencana T7 dan T9–T18 beserta N1–N8, README BR14–BR19, AC20–AC29, klarifikasi Q19–Q25, data.md §5, bukti keamanan, helper legacy, dan tes pengganti opname serta CSV.

Limitations: Saya tidak menjalankan Git atau tes sesuai instruksi. Saya menilai bukti keamanan yang tercatat, tanpa mengulang gate atau scan.

## Slice t6

Verdict: REVISE  
Summary: **[Certain]** Tes AB16 kehilangan pemeriksaan bahwa replay ditolak setelah akses Warehouse dicabut. Alasan penghapusan menyebut posting pada ledger lama, padahal tes memakai dokumen ITEM dan jalur Send ITEM masih aktif.

Findings:
- id: F1
  severity: high
  rule: S05, T11
  path: apps/api/src/test/warehouse/transfer/transfer.scope.service.test.ts:269
  evidence: Tes menghapus Send dan replay sebelum pemeriksaan scope, dengan alasan keduanya memerlukan posting ledger lama. Dokumen tes kini ITEM; jalur Send dan replay ITEM masih aktif. Tes hanya memeriksa scope sebelum pemeriksaan status, sehingga tidak membuktikan replay tidak membocorkan dokumen kepada aktor yang kehilangan akses.
  fix: Jalankan Send sebagai `ra`, lalu pastikan replay ditolak untuk aktor dengan scope yang dicabut dan berhasil untuk `ra`.

Coverage: Checklist backend-code-review; seluruh 12 chunk secara berurutan; BR14–BR19, AC20–AC29, Q19–Q25, data.md §5; tugas T7 dan T9–T18 serta catatan rencana yang tersedia; security evidence berstatus PASS.  
Limitations: Tes tidak dijalankan sesuai instruksi. Catatan N8 tidak ditemukan di plan yang diperiksa.

## Dispositions

- s0-F1 (medium, seed pairs by barcode = FG code): deferred by the user (follow-up group "seed pair detection", 2026-12-18 instruction to group and defer follow-ups); development seed only, no production data path.
- s2-F1, s3-F1 (role-change guard reader not in BR14): accepted as a docs fix at 7bc550f48 (BR14, data.md §5, plan N5 list the guard and the legacy-rows helper); the reader keeps the pre-S12b rule (T18 finding 4).
- t0-F1, t5-F3 (legacy-rows helper scope): accepted; fix dispatch.
- t1-F1, t5-F1, t5-F2, t6-F1: accepted; fix dispatch.

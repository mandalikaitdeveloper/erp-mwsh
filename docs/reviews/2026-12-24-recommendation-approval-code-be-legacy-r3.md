# CODE review r3 — Recommendation approval, track be-legacy

- Reviewed commit: 6a211cc6c3 (delta 2438e07536..6a211cc6c3, apps and packages)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 1 slice, delta-only
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L658)
- Author: Claude Code (claude-sonnet-5-5), Orca worker ctx_14e2140723b8
- Verdict: REVISE (2 medium, 3 low; no high)
- Round: 3
- Review checkout: detached scratch checkout at 6a211cc6c3; `git status --short` empty before and after

## Slice R3

Verdict: REVISE
Summary: [Certain] Delta memperbaiki penyembunyian harga dan guard rilis `add-to-draft`. Pembacaan legacy masih memiliki dua regresi kontrak. Respons approver dapat kehilangan unit yang belum selesai, dan daftar Kandidat WO dapat mengembalikan 200 saat AC28d mensyaratkan 403.

Findings:
- id: R3-F1
  severity: medium
  rule: BR27, AC27e
  path: apps/api/src/modules/application/purchase/po/candidates/candidates.units.shared.ts:164
  evidence: [Certain] Jika unit A mengisi 500 baris pertama dan satu WO terbuka unit B berada di urutan 501, loop berhenti sebelum membaca B. `candidates.approvers.service.ts:46–54` memakai `units` dari loop tersebut, sehingga respons kehilangan kotak B. Ronde 2 membatasi `visibleIds` setelah mengumpulkan semua unit yang memenuhi syarat.
  fix: Terapkan batas 500 pada baris kandidat. Kumpulkan unit legacy yang belum selesai dengan kueri terpisah yang mencakup seluruh kategori dan periode.

- id: R3-F2
  severity: medium
  rule: BR27, AC28d
  path: apps/api/src/modules/application/purchase/po/candidates/candidates.open-work-orders.shared.ts:93
  evidence: [Certain] Kueri `EXISTS` memakai filter kandidat untuk menentukan status penutupan. Misalnya, unit legacy FFO berisi WO biasa 10 kg yang sudah teralokasi 10 kg dan WO General historis `FO-ALK` 5 kg tanpa alokasi. Jika keduanya punya pemasok utama aktif di kategori Fragrance, `EXISTS` menemukan `FO-ALK`. Namun `sign-off-content.shared.ts:151–155` mengecualikan SKU itu dari isi unit, sehingga klasifikasi menyatakan unit selesai. Token dengan izin kandidat saja menerima 200 dengan daftar kosong. Ronde 2 mengembalikan 403 pada keadaan ini.
  fix: Gunakan definisi isi unit dan saldo alokasi yang sama dengan `resolveUnitFlows` pada pemeriksaan `EXISTS`. Tambahkan kasus regresi untuk WO yang dikecualikan dari isi unit.

- id: R3-F3
  severity: low
  rule: D09
  path: apps/api/src/modules/application/purchase/po/candidates/candidates.units.shared.ts:167
  evidence: [Certain] Jika satu unit legacy DRAFT memiliki 10.000 WO tanpa pengecualian BR30, loop mengklasifikasikan 20 halaman tanpa menambah satu pun baris terlihat. Setiap halaman memuat ulang isi unit melalui pembacaan tahap dan pembacaan penutupan pada baris 94–97. Ronde 2 menjalankan kedua pembacaan itu sekali untuk unit tersebut.
  fix: Hitung tahap dan penutupan sekali per unit dalam snapshot yang sama. Gunakan kembali hasilnya saat memilih baris kandidat.

- id: R3-F4
  severity: low
  rule: "-"
  path: apps/api/src/test/purchase/po/candidates/candidates.legacy-params.test.ts:34
  evidence: [Certain] `maxParameters` mengembalikan 0 jika spy tidak menangkap kueri dengan `config.values`. Kedua asersi `<= 1050` di baris 63–64 tetap lulus dalam kondisi itu.
  fix: Untuk setiap pembacaan, pastikan spy menangkap setidaknya satu kueri berparameter sebelum memeriksa batasnya.

- id: R3-F5
  severity: low
  rule: G09, G11
  path: apps/api/src/modules/application/purchase/po/candidates/candidates.open-work-orders.shared.ts:31
  evidence: [Certain] `inLegacyUnitSql` memakai boolean posisi untuk mengubah cakupan WO. Pemanggilan di baris 78 dan 93 memakai `true` dan `false`. Fungsi baru `findEligibleOpenWorkOrderIds` juga menerima enam argumen posisi.
  fix: Namai pilihan cakupan dengan opsi atau union literal. Kelompokkan parameter periode dan halaman dalam objek.

Round 1 status:
- L1-R2-F1: fixed. `candidates.service.ts:130–150` memeriksa izin, melayani replay yang tersimpan, lalu menjaga permintaan tulis baru dengan `assertApprovalReleased`.
- L1-R2-F2: fixed. `candidates.service.ts:539–553` dan `candidates.schema.ts:69–75` memakai `null` di empat kolom harga tersembunyi. Respons tidak lagi menyajikan estimasi Rp0 sebagai harga.
- L1-R2-F3: fixed. `candidates.service.ts:94–98` membatasi kontribusi izin kandidat pada baris legacy. `candidates.totals.test.ts:328–343` mencakup gabungan izin Forecast dengan approve atau correction.
- L1-R2-F4: partly fixed. `candidates.open-work-orders.shared.ts:76–94` membatasi hasil SQL per halaman dan memakai `EXISTS`. `candidates.units.shared.ts:54–68` mengikat ID unit sebagai array. R3-F1 dan R3-F2 menunjukkan regresi cakupan unit dan status 403.
- L1-R2-F5: fixed. `candidates.totals.test.ts:362–366` menyimpan perubahan alokasi dan status WO dalam satu transaksi.
- L1-R2-F6: fixed. `candidates.legacy-closing.test.ts:497–510` dan `rm-forecast.work-order.routes.test.ts:297–308` membuat koreksi versi 1 dan membandingkan isinya setelah DELETE mendapat 503.
- L1-R2-F7: fixed. `candidates.service.ts:412–418` memakai objek `ListAccess` sebagai pengganti dua boolean posisi.
- L2-R2-F1: fixed. `recommendation-legacy-backfill.ts:111–119` membaca identitas unit legacy sekali dan memeriksa keanggotaan lewat `Set`.
- L2-R2-F2: fixed. `candidates.schema.ts:69–75` menerima `null` untuk harga tersembunyi. `candidates.totals.test.ts:259` memeriksa keempat nilai `null` pada respons mentah.
- L2-R2-F3: not fixed. `data.md:235–237` masih memuat penjelasan lama. Disposition yang disetujui menjadwalkan pembaruannya pada T81/T82.
- L2-R2-F4: fixed. `recommendation-approval.migration.test.ts:885–914` menambahkan WO General aktif untuk FP_IMPORT April 2027. Tes memeriksa unit itu absen setelah rollback dan muncul setelah percobaan ulang.

Coverage: Seluruh `delta-r3.diff` untuk `6a211cc6c3`, semua 11 temuan ronde 2, serta kode dan aturan modul yang terkait langsung dengan perubahan.

Limitations: Tinjauan statis berdasarkan delta yang diberikan. Git, tes, dan gate tidak dijalankan. Adaptasi konsumen web dijadwalkan pada merge T68 sesuai disposition.

## Dispositions (orchestrator, ARC)

All findings are accepted.

- R3-F1 (medium): accepted. The approvers read collects every eligible unit of the category and period in SQL (not from the paged scan), so a unit past the first 500 rows keeps its box; test the 501st-row case.
- R3-F2 (medium): accepted. The closed state of a legacy unit uses the same WO set as `sign-off` (the unit content, not the candidate filter), so a historical General WO without a supplier filter does not reopen a finished unit; test the finding case.
- R3-F3, R3-F4, R3-F5 (low): accepted as their fix lines say (one read per unit, a spy that fails when it captured nothing, named options instead of positional booleans).

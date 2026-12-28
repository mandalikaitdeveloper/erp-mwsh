# CODE review r2 — Recommendation approval, track be-legacy

- Reviewed commit: 2438e07536 (delta 1b96792902..2438e07536, apps and packages, branch feature/recommendation-approval-v3-be-legacy)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 2 parallel slices, delta-only
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L658)
- Author: Claude Code (claude-sonnet-5-5), Orca worker ctx_14e2140723b8
- Verdict: REVISE (L1: 4 medium, 3 low; L2: 2 medium, 2 low; one shared defect)
- Round: 2
- Review checkout: detached scratch checkout at 2438e07536; `git status --short` empty before and after

## Slice L1

Verdict: REVISE
Summary: [Certain] Guard rilis T47 masih melewatkan beberapa jalur tulis. Respons Kandidat WO masih dapat menyajikan harga semu, membuka harga lewat gabungan izin, dan gagal sebelum batas 500 baris diterapkan.

Findings:
- id: L1-R2-F1
  severity: medium
  rule: BR20, A20, T47
  path: apps/api/src/modules/application/purchase/po/candidates/candidates.service.ts:134
  evidence: [Certain] Migration B mengisi unit legacy Prodev dan Discontinue sebelum `approval_released_at` terisi (`migration.sql:144–163`). Permintaan baru `add-to-draft` untuk WO Discontinue yang sudah APPROVED dan masih memiliki sisa 10 kg dapat mencapai penulisan tanpa guard rilis. Jalur tanda tangan dan pencabutan juga langsung memeriksa penutupan unit (`sign-off.shared.ts:138,196` dan `sign-off.approver.shared.ts:65,117`).
  fix: Terapkan guard rilis setelah pemeriksaan izin dan sebelum klasifikasi unit pada jalur tulis tersebut. Pertahankan replay `add-to-draft` yang hanya membaca hasil lama.

- id: L1-R2-F2
  severity: medium
  rule: BR21, H04
  path: apps/api/src/modules/application/purchase/po/candidates/candidates.service.ts:526
  evidence: [Certain] Harga pemasok USD 1.234,50 berubah menjadi `unit_price: 0` dan `currency: "IDR"` bagi token Forecast saja. Skema bersama menerima nol sebagai harga dan respons tidak memiliki penanda penyembunyian. Pembaca API dapat menghitung estimasi Rp0 dari angka tersebut.
  fix: Nyatakan harga yang disembunyikan secara eksplisit dalam kontrak bersama. Perbarui pembaca API agar melewati perhitungan estimasi saat harga tidak tersedia.

- id: L1-R2-F3
  severity: medium
  rule: BR21, BR27, S05
  path: apps/api/src/modules/application/purchase/po/candidates/candidates.service.ts:89
  evidence: [Certain] Token dengan `forecast:rm:submit` dan `purchase:po:local:candidate-correction` mendapat harga, mata uang, minimum beli, dan kurs terkunci untuk baris new-flow LOCAL. Izin Forecast membuka total kuantitas. Izin koreksi hanya berlaku untuk unit legacy (`api.md:248`, `ui.md:460–463`).
  fix: Tentukan akses harga per baris. Batasi kontribusi izin kandidat pada baris legacy dan uji gabungan izin tersebut pada kedua alur.

- id: L1-R2-F4
  severity: medium
  rule: BR27, AC27e, AC28d, D09
  path: apps/api/src/modules/application/purchase/po/candidates/candidates.units.shared.ts:152
  evidence: [Certain] Kueri mengambil seluruh WO terbuka. `classifyOpenWorkOrders` menerima semua ID yang lolos filter keanggotaan sebelum `slice(0, 500)`. Untuk 70.000 WO terbuka dalam satu unit legacy Discontinue, `findLegacyWorkOrderIds` membentuk satu `IN` dengan 70.000 parameter (`recommendation-stage.shared.ts:350`). Itu melampaui batas parameter PostgreSQL dan menggagalkan kedua pembacaan.
  fix: Terapkan filter flow dan kelayakan legacy di SQL sebelum batas baris. Gunakan pemeriksaan keberadaan di SQL untuk keputusan 403.

- id: L1-R2-F5
  severity: low
  rule: T07
  path: apps/api/src/test/purchase/po/candidates/candidates.totals.test.ts:321
  evidence: [Certain] Fixture menyimpan alokasi 80 kg dan status APPROVED dalam dua commit. Keadaan DRAFT dengan alokasi 80 kg sempat tersimpan, meski komentar tes menyatakan keadaan itu tidak pernah ada.
  fix: Simpan perubahan alokasi dan status dalam satu transaksi pada koneksi penulis.

- id: L1-R2-F6
  severity: low
  rule: T06
  path: apps/api/src/test/purchase/po/candidates/candidates.legacy-closing.test.ts:494
  evidence: [Certain] Tes DELETE prarilis mengirim `expected_version: 1` tanpa menyiapkan koreksi yang bisa dihapus. Tes Forecast RM memakai pola yang sama di `rm-forecast.work-order.routes.test.ts:296–301`.
  fix: Siapkan koreksi versi 1 untuk kasus DELETE dan bandingkan isi baris sebelum dan sesudah respons 503.

- id: L1-R2-F7
  severity: low
  rule: G09, G11
  path: apps/api/src/modules/application/purchase/po/candidates/candidates.service.ts:399
  evidence: [Certain] `listCandidatesForSupplierWhere` menerima enam argumen posisi. Dua argumen terakhir adalah boolean yang mengendalikan cakupan baris dan akses harga.
  fix: Namai opsi akses dalam satu objek, atau teruskan pemeriksaan harga per baris saat memperbaiki L1-R2-F3.

Round 1 status:
- L1-R1-F1: fixed. Kedua approve tunggal memeriksa WO yang cocok setelah lock item. Keduanya mengembalikan `STALE_RM_WORK_ORDER` bila pembacaan awal tidak menemukan lock set.
- L1-R1-F2: partly fixed. Approve tunggal dan bulk serta simpan dan hapus koreksi kini memakai guard rilis. Jalur pada L1-R2-F1 masih dapat menulis sebelum rilis.
- L1-R1-F3: partly fixed. Respons mentah token Forecast saja menyembunyikan nilai pemasok asli. Harga Rp0 masih ambigu, dan gabungan izin koreksi membuka harga new-flow.
- L1-R1-F4: fixed. `listApprovers` membaca kelayakan, approver, dan kedua kotak tanda tangan dalam satu snapshot baca-saja.
- L1-R1-F5: fixed. Status WO dan jumlah alokasi memakai transaksi `RepeatableRead` yang sama. Fixture masih perlu satu commit penulis.
- L1-R1-F6: partly fixed. Batas 20 halaman hilang dan fixture mencakup 10.001 WO tersembunyi. Filter kelayakan dan keputusan 403 masih bergantung pada pembacaan tanpa batas.
- L1-R1-F8: fixed. Tes baru memakai unit legacy. Koreksi berhasil pada DIAJUKAN dan mendapat 422 setelah perubahan WO membuat tahap kembali DRAFT.

Coverage: Delta CODE putaran 2 untuk slice L1 pada `2438e07536`, mencakup T47, T48, tes yang berubah, serta kontrak dan helper yang diperlukan untuk memeriksa temuan putaran pertama.

Limitations: Tinjauan statis berdasarkan delta yang diberikan. Verifikasi commit, `team:whoami`, tes, dan gate tidak dijalankan sesuai batas review baca-saja dan larangan Git.

## Slice L2

Verdict: REVISE
Summary: [Certain] Backfill kini menahan rilis jika WO di Trash berada di luar set legacy. Respons Kandidat WO masih menyajikan harga tersembunyi sebagai harga Rp0, dan kueri kelengkapan baru dapat menghambat rilis pada data historis besar.

Findings:
- id: L2-R2-F1
  severity: medium
  rule: BR20, A20
  path: apps/api/scripts/recommendation-legacy-backfill.ts:109
  evidence: [Likely] Pemeriksaan mengirim satu cabang `OR` per WO, termasuk WO yang berbagi unit, melalui `sign-off-content.shared.ts:99–113`. Sebanyak 25.000 WO General dalam 25 unit menghasilkan 25.000 cabang dengan empat pembanding per cabang. Kueri ini dapat melampaui batas 65.535 parameter dan membatalkan rilis meski seluruh WO sudah tercakup. [Batas PostgreSQL](https://www.postgresql.org/docs/17/limits.html)
  fix: Baca identitas unit legacy sekali dalam transaksi. Cocokkan setiap WO dan sign-off dengan set identitas tersebut.
- id: L2-R2-F2
  severity: medium
  rule: BR21, H06
  path: apps/api/src/modules/application/purchase/po/candidates/candidates.service.ts:526
  evidence: [Certain] Harga pemasok disembunyikan, tetapi `unit_price: 0` dan `currency: "IDR"` lolos sebagai harga sah di `candidates.schema.ts:69–73`. Pembaca API dapat menghitung estimasi Rp0 untuk WO 100 kg karena respons tidak menandai harga yang disembunyikan.
  fix: Tambahkan penanda eksplisit pada kontrak respons. Gunakan penanda itu untuk menyembunyikan harga dan mengecualikan baris dari estimasi.
- id: L2-R2-F3
  severity: low
  rule: "-"
  path: docs/modules/forecast/recommendation-approval/data.md:236
  evidence: [Certain] Catatan migrasi masih menyebut `migrate deploy` mengirim pernyataan satu per satu. Komentar tes yang diperbarui di `recommendation-approval.migration.test.ts:1014–1016` mencatat satu batch per file.
  fix: Selaraskan catatan migrasi dengan perilaku batch Prisma dan jelaskan tujuan kedua bukti rollback.
- id: L2-R2-F4
  severity: low
  rule: T06
  path: apps/api/src/test/migration/recommendation-approval.migration.test.ts:883
  evidence: [Certain] Fixture hanya membuat satu WO yang langsung masuk Trash. Backfill tidak punya unit untuk disisipkan, sehingga asersi daftar kosong di baris 903 tidak membuktikan rollback atas sisipan.
  fix: Tambahkan satu WO General APPROVED dengan item aktif. Pastikan unitnya tidak tersimpan saat backfill gagal dan muncul setelah percobaan ulang.

Round 1 status:
- L2-R1-F1: fixed — `recommendation-legacy-backfill.ts:127–135` memeriksa kelengkapan setelah sisipan dan sebelum menyimpan waktu rilis. Gap melempar error dengan ID WO.
- L2-R1-F2: partly fixed — `recommendation-approval.migration.test.ts:1014–1016` menjelaskan perbedaan kedua bukti. `data.md:236` masih memuat penjelasan lama.
- L2-R1-F3: fixed — `recommendation-approval.migration.test.ts:668–703` menguji penolakan tiap tipe terkait dan menerima `po_number: null` untuk ketiga event PO.
- L2-R1-F4: fixed — `recommendation-approval.migration.test.ts:1123` dan `:1229` membandingkan definisi CHECK setelah gagal dengan definisi sebelum B.
- L2-R1-F5: fixed — `recommendation-approval.migration.test.ts:846–853` membatasi waktu rilis dengan jam database dan memeriksa bahwa pengulangan mempertahankan nilainya.
- L2-R1-F6: fixed — `recommendation-approval.migration.test.ts:938–941` mereset waktu rilis dan set legacy sebelum setiap tes transaksi.

Coverage: Delta L2/T49 untuk `2438e07536`, enam temuan ronde 1, dan makna nilai harga pengganti L1-R1-F3 pada kontrak respons.

Limitations: Tinjauan statis baca-saja. Saya tidak menjalankan Git, tes, atau gate. SQL yang dihasilkan pada volume besar dan perilaku pada klon produksi belum diverifikasi.

## Dispositions (orchestrator, ARC)

All findings are accepted. L1-R2-F2 and L2-R2-F2 are one defect.

- L1-R2-F2, L2-R2-F2 (medium): accepted, ARC contract change after the lock (scope extension for the be-legacy holder, recorded in the ledger): the four supplier price fields of a Kandidat WO row become nullable in the shared candidates row schema (`.nullable()`, no new key, L034), and a token without the PO read key gets `null` in all four, never a neutral 0 or IDR. A consumer that estimates a price skips a row with a null price. Risk note: a deployed web client before the release never receives a new-flow row (the release flag is stored by the backfill after both apps deploy). The fe-purchase consumers adapt at the merge (T68: web typecheck); the orchestrator records it there.
- L2-R2-F3 (low): accepted; the orchestrator updates data.md → Migration notes 2 at the records task (T81/T82). No change by the fix owner.
- L1-R2-F1, L1-R2-F3, L1-R2-F4, L2-R2-F1 (medium) and L1-R2-F5 to F7, L2-R2-F4 (low): accepted as their fix lines say.

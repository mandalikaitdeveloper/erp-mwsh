# CODE branch review r1 — PO cancel allocation unit (D9, T27)

- Reviewed commit: 74e2963530 (diff 72f15a9da9..74e2963530)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 2 slices (X1 integration, X2 migration, records, lesson)
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L655)
- Authors: Claude Code (claude-opus-5-5, claude-sonnet-5-5)
- Verdict: REVISE (X1 REVISE: 1 medium, 5 low; X2 REVISE: 1 high design, 6 low)
- Round: 1
- Review checkout: detached scratch checkout at 74e2963530; `git status --short` empty before and after

## Slice X1

Verdict: REVISE
Summary: [Certain] Kontrak pembatalan parsial dan penutupan konsisten dari skema shared hingga dialog. Satu race masih terbuka: “Periksa Data” dapat mereset kuantitas yang terlihat saat “Kirim Ulang” mengirim kuantitas sebelumnya.

Findings:
- id: X1-R1-F1
  severity: medium
  rule: DS-M07, AC23
  path: apps/web/src/features/purchase/po/components/actions/cancel-dialog.tsx:199
  evidence: Setelah jawaban PATCH untuk 1 ROLL hilang, pengguna bisa memulai “Periksa Data” lalu menekan “Kirim Ulang” saat GET masih berjalan. Jika GET selesai lebih dulu, `adopt` pada baris 99–102 mereset input menjadi 0 ROLL. Pengiriman ulang tetap membawa 1 ROLL dari `attempt.payload` di `apps/web/src/hooks/use-command-outcome.ts:239`.
  fix: Kunci kedua aksi selama salah satunya berjalan. Pertahankan kuantitas payload yang masih bisa dikirim ulang saat menampilkan hasil GET.
- id: X1-R1-F2
  severity: low
  rule: FQ02
  path: apps/web/src/test/purchase/po/po.cancel-dialog.integration.test.tsx:197
  evidence: C11 dan C13 hanya membuktikan bahwa dialog memblokir total 100 PCS ketika batas yang sudah dimuat adalah 40 atau 70 PCS. T22 tidak memakai respons 422 dari fixture untuk membuktikan bahwa dialog menampilkan pesan server ketika batas turun setelah GET.
  fix: Buka dialog dengan batas 100 PCS, lalu kembalikan `error_body` 422 dari C11 saat PATCH. Periksa pesan di field “Jumlah dibatalkan”.
- id: X1-R1-F3
  severity: low
  rule: T21, T22
  path: apps/api/src/test/purchase/po/po.cancel-dialog.integration.test.ts:395
  evidence: GET terakhir hanya diperiksa status dan skemanya. Jika PATCH C7 mengembalikan `room_qty: 0` tetapi GET berikutnya mengembalikan `room_qty: 0.02`, asersi ini tetap lulus. Mock T22 pada `apps/web/src/test/purchase/po/po.cancel-dialog.integration.test.tsx:183` memakai respons PATCH yang sama untuk GET.
  fix: Bandingkan kuantitas, status, versi, dan `cancel_capacity` dari GET terbaru dengan hasil PATCH.
- id: X1-R1-F4
  severity: low
  rule: T21, T22
  path: apps/api/src/test/purchase/po/po.cancel-dialog.integration.test.ts:80
  evidence: Fixture integrasi mencakup C1–C13. C1 berhenti setelah pembatalan pertama 1 ROLL menjadi 100 PCS, sedangkan G1 juga memeriksa pembatalan kedua hingga total 200 PCS. G1–G20 diperiksa oleh suite golden terpisah di `apps/api/src/test/golden/po-cancel-allocation-unit.golden.test.ts:143`.
  fix: Cantumkan pemetaan C1–C13 ke baris golden dan tambahkan langkah kedua G1 jika cakupan integrasi G1 penuh diperlukan.
- id: X1-R1-F5
  severity: low
  rule: AC22
  path: apps/web/src/features/purchase/po/components/form/po-conflict-notice.tsx:13
  evidence: Pada C2, PATCH pengguna sendiri sudah menutup 2 ROLL. Selama GET setelah resend 409, dialog mengatakan “Versi PO ini sudah berubah oleh pengguna lain.”
  fix: Gunakan pesan konflik yang menyebut perubahan versi tanpa menebak pelakunya.
- id: X1-R1-F6
  severity: low
  rule: T24
  path: apps/api/docs/postman/erp-flamboyan.postman_collection.json:17974
  evidence: Deskripsi “Cancel PO” menyebut 422 saat `reason` hilang. Skema rute mewajibkan `reason`, dan `apps/api/src/test/purchase/po/po.routes.test.ts:1143` memeriksa 400 `VALIDATION_ERROR`.
  fix: Catat `reason` yang hilang atau kosong sebagai kegagalan validasi HTTP 400.

Coverage: Skema `@erp/shared`, rute PATCH, konversi dan penyimpanan alokasi, pemetaan respons detail, dialog dan command hook, jalur 409 dan 422, fixture C1–C13, suite G1–G20, serta contoh Cancel PO di Postman.

Limitations: Review statis dari diff dan berkas yang disediakan. Git, tes, dan gate tidak dijalankan. Verifikasi deployment dan migrasi produksi berada di luar slice X1.

## Slice X2

Verdict: REVISE
Summary: [Certain] Prosedur deploy D9 membuka traffic sebelum `item:migrate` saat D9 ikut Release 1. Pada tiga clone T23, rollback dan deploy ulang D9 menjaga jumlah pembatalan. Deploy pendahulu baru berhasil setelah 17 nama migrasi QC ditandai `--applied` pada clone.

Findings:
- id: X2-R1-F1
  severity: high
  rule: BR12, S12f A8
  path: docs/modules/purchase/po-cancel-allocation-unit/data.md:207
  evidence: **design**. Langkah 6.4 membuka traffic setelah `migrate deploy`. Runbook Release 1 mewajibkan `item:migrate --apply` sebelum API dan worker mulai, karena pembaca sudah beralih ke tabel riwayat yang kosong. T23 mencatat 725 baris PO Mandalika masih tanpa rasio sebelum langkah tersebut. Pada jalur gagal, pemeriksaan rollback D9 juga dapat lulus setelah migrasi pendahulu menghapus scope yang masih dipakai API `main` (`docs/modules/item/release/runbook.md:160`).
  fix: Nyatakan prasyarat bahwa cutover Item sudah selesai untuk deploy D9 tersendiri. Jika keduanya satu release, ikuti langkah pembukaan traffic dan pemulihan dalam runbook Release 1.

- id: X2-R1-F2
  severity: low
  rule: N2, T23
  path: /tmp/po-cancel-allocation-unit/rehearsal/rehearse.sh:3
  evidence: Skrip menetapkan nama folder D9 secara literal. N2 mewajibkan skrip membaca nama dari checkout agar cutoff, injeksi gagal, dan recovery ikut berubah jika folder diganti nama.
  fix: Baca satu folder bersufiks `_po_allocation_cancel_unit` dari checkout. Hentikan rehearsal bila jumlah folder yang cocok berbeda dari satu.

- id: X2-R1-F3
  severity: low
  rule: T23, BR12
  path: /tmp/po-cancel-allocation-unit/rehearsal/metrics-after.sql:3
  evidence: `eligible` masih mencakup baris replay tertutup. `changed_qty` melewatkan perubahan yang hanya menyentuh `cancelled_line_qty`. Contohnya, alokasi uji `uuid(41)` berubah dari 100 menjadi 200 ROLL, sementara kuantitas item tetap 100 kg. Angka nol pada ketiga clone tetap konsisten.
  fix: Catat jumlah konversi dan replay sesuai definisi SQL migrasi. Hitung perubahan pada salah satu dari kedua kolom dan cocokkan totalnya dengan jumlah baris audit.

- id: X2-R1-F4
  severity: low
  rule: T24
  path: apps/api/docs/postman/erp-flamboyan.postman_collection.json:17977
  evidence: Contoh partial memakai `{{forecast_work_order_id}}` tanpa tanda kutip. Koleksi tidak mendeklarasikan variabel itu, sehingga body bukan JSON valid sampai pengguna mendefinisikannya sendiri.
  fix: Deklarasikan variabel pada koleksi dan jelaskan cara mengisinya dengan ID numerik dari alokasi PO yang dipilih.

- id: X2-R1-F5
  severity: low
  rule: BR11, T24
  path: apps/api/docs/postman/erp-flamboyan.postman_collection.json:17974
  evidence: Urutan pada deskripsi dimulai dengan 400, padahal `po.route.ts:102` memeriksa izin sebelum validasi body. Contoh 422 pada baris 18084 juga tidak memuat `requestId` yang dikirim oleh `error.handler.ts:17`.
  fix: Cantumkan pemeriksaan izin sebelum validasi body. Ambil contoh 422 dari respons kasus C11 dan isi `requestId` dengan nilai contoh.

- id: X2-R1-F6
  severity: low
  rule: L657, Writing Standard §Sentences
  path: .agents/skills/branch-finish/SKILL.md:61
  evidence: L657 meminta perbandingan nama sebelum rehearsal. Checklist hanya menyuruh membaca riwayat produksi sebelum rename, sehingga release tanpa rename baru dapat melewatkan perbandingan. Kalimat Rule di L657 juga menggabungkan perintah dan penjelasan dengan titik koma.
  fix: Tambahkan perbandingan nama sebagai langkah sebelum rehearsal. Tulis Rule sebagai satu kalimat perintah dan pindahkan alasannya ke Cause.

- id: X2-R1-F7
  severity: low
  rule: lessons-learned §Evidence
  path: docs/lessons/L657-compare-prod-migration-names-before-release.md:24
  evidence: `mandalika/run.log` yang dirujuk berisi deploy A yang berhasil setelah penyesuaian 17 nama. Log itu tidak memuat P3018 dari percobaan pertama.
  fix: Rujuk ledger T23 sebagai catatan insiden. Simpan keluaran setiap percobaan pada log terpisah agar bukti kegagalan tetap tersedia.

Coverage: SQL migrasi dan tesnya, Migration notes langkah 1–7, ledger T23/T24, log dan checksum tiga clone, peta 17 rename, status modul dan PRD, contoh Postman terhadap fixture C7 dan kode akhir, serta L657 dan `branch-finish`.

Limitations: Review statis tanpa akses produksi atau eksekusi tes dan gate. Keberhasilan rehearsal berlaku setelah penyesuaian riwayat pada clone. Keluaran P3018 dari percobaan pertama tidak tersedia pada log yang dirujuk.

## Dispositions (orchestrator, ARC and QA)

- X2-R1-F1 (high, design): accepted. data.md → Migration notes step 6 now says that D9 ships with release 1 and that the release runbook
  owns the order: the D9 migration runs in runbook §4 step 3, the writers start at runbook §4 step 6 after `item:migrate --apply`,
  and a failure follows runbook §8 (forward fix). It also names the 17-name reconcile (L657) as a release prerequisite. Fixed by the orchestrator (ARC).
- X1-R1-F1 (medium → low): the resend carries the payload captured at the confirmation with its `expected_version`. When the first PATCH
  committed, the resend answers 409, so no second cancel is stored. The defect is a shown quantity that differs from the one in flight.
  Fix it anyway: lock "Periksa Data" and "Kirim Ulang" while either runs, and keep the in-flight quantity on screen.
- X2-R1-F2, X2-R1-F3 (low, scratch rehearsal): fixed by the orchestrator. The script reads the one `*_po_allocation_cancel_unit` folder from the
  checkout, writes one log per attempt, and the metrics count the ratio scope of both repair kinds and audit rows that change either column.
  Rerun on the three clones: same results (ledger row T23 rerun).
- X2-R1-F6, X2-R1-F7 (low, lesson): fixed by the orchestrator. The L657 rule is one command sentence; the `branch-finish` line asks for the name
  comparison before a rename, a rehearsal, and a release PR; the evidence points to the ledger row T23.
- X1-R1-F2 to X1-R1-F6, X2-R1-F4, X2-R1-F5 (low): accepted as their fix lines say; fix dispatch to a worker.

# QA final review r1 — QC receive quantity difference

- Reviewed commit: `81e6415dc`
- Reviewer: codex (Codex CLI 0.179.0, `codex exec -s read-only`, detached review worktree), model `gpt-6.3-astra`, effort high
- Author: Claude Code (claude-opus-5-6); revision 1 of the report by Codex
- Review worktree `git status --short`: empty after the run

## Reply

Verdict: REVISE

Summary: [Certain] Seluruh AC1–AC28, BR1–BR9, dan AB1–AB5 memiliki baris QA. Namun, beberapa klaim PASS melampaui bukti pengujian, termasuk AC22 dan pemeriksaan alasan per batch. Saya tidak menemukan cacat produksi baru pada alur utama penerimaan dan notifikasi.

Findings:
- id: F1
  severity: medium
  rule: L235, AC22, BR7
  path: docs/qa/2026-12-21-qc-receive-quantity-difference.md:95
  evidence: [Certain] AC22 meminta hitungan 92 dari 100. `incoming.count-notification.test.ts:42,133–138` menggunakan `SURPLUS`, yaitu 1.860 dari 1.800 PCS. `incoming.count-outcome.test.ts:113–118` memeriksa kekurangan untuk RECHECK. Kasus HOLD pada baris 173–185 tidak memeriksa notifikasi. BB22 dan WB7 belum membuktikan kedua hasil untuk kekurangan.
  fix: Tambahkan kasus kekurangan dengan penerima yang memenuhi syarat untuk RECHECK dan HOLD. Periksa bahwa keduanya menghasilkan nol notifikasi. Perbarui BB22 dan WB7.

- id: F2
  severity: medium
  rule: L235, BR2, AB2
  path: docs/qa/2026-12-21-qc-receive-quantity-difference.md:116
  evidence: [Certain] WB2 mengklaim pemeriksaan alasan setiap batch. `incoming.routes.test.ts:293,304,329` hanya mengirim satu baris. Kasus dua batch pada baris 340–350 memberikan alasan kepada keduanya. Perubahan `rows.every` menjadi `rows.some` pada `incoming.receive.service.ts:296` akan tetap meluluskan kasus tersebut.
  fix: Uji dua batch dengan total 125 terhadap 100. Berikan konfirmasi kepada keduanya dan alasan hanya kepada satu batch. Pastikan respons 400 `QC_QUANTITY_MISMATCH` dan tidak ada receipt, posting stok, atau notifikasi.

- id: F3
  severity: medium
  rule: L235, AC18, S11
  path: docs/qa/2026-12-21-qc-receive-quantity-difference.md:91
  evidence: [Certain] AC18 mensyaratkan `IDEMPOTENCY_CONFLICT` ketika konfirmasi dihapus. `incoming.routes.test.ts:403–411` hanya memeriksa status 409 dan jumlah receipt. Pemeriksaan kode pada baris 397–399 menggunakan arah sebaliknya, yaitu menambahkan konfirmasi pada jumlah 110.
  fix: Periksa kode `IDEMPOTENCY_CONFLICT` langsung pada kasus penghapusan konfirmasi. Bandingkan receipt, pergerakan stok, dan notifikasi sebelum serta sesudah permintaan konflik.

- id: F4
  severity: low
  rule: L235, D03
  path: docs/qa/2026-12-21-qc-receive-quantity-difference.md:138
  evidence: [Certain] Laporan menyatakan alasan dan konfirmasi diperiksa sebelum penulisan pertama. `incoming.receive.service.ts:203,225,228,240–246` sudah menyimpan objek, nomor internal, ATA, atau data SJ sebelum pemeriksaan pada baris 295–303. Komentar baris 289 mengulang klaim tersebut. `incoming.direct-receive.test.ts:281–291` justru membuktikan rollback ATA.
  fix: Nyatakan bahwa pemeriksaan berlangsung sebelum pembuatan receipt dan posting stok. Jelaskan rollback transaksi serta pembersihan objek pada baris 443–448. Selaraskan komentar kode.

- id: F5
  severity: low
  rule: L235, AC9
  path: docs/qa/2026-12-21-qc-receive-quantity-difference.md:82
  evidence: [Certain] BB9 menyatakan skenario surplus diulang dalam mode act-as. `incoming.receive-notification.test.ts:126–131` menggunakan A sebesar 80 terhadap 100. Hasil pengecualian kedua identitas terbukti pada skenario kekurangan.
  fix: Sebutkan jumlah aktual pada langkah act-as atau tambahkan kasus act-as dengan surplus yang sama.

- id: F6
  severity: low
  rule: L235, AC11
  path: docs/qa/2026-12-21-qc-receive-quantity-difference.md:84
  evidence: [Certain] AC11 menggunakan PO LOCAL. `payment.notification.test.ts:23–27,34,70–74` menggunakan PO IMPORT. P1 mencatat pembayaran dengan izin tulis. Akun `noTrackingWrite` hanya menjadi calon penerima. Langkah BB11 tidak membedakan kedua akun tersebut.
  fix: Bedakan pembayar dan calon penerima dalam BB11. Catat penggunaan fixture IMPORT sebagai substitusi atau tambahkan kasus LOCAL sesuai AC11.

- id: F7
  severity: low
  rule: L235
  path: docs/qa/2026-12-21-qc-receive-quantity-difference.md:107
  evidence: [Certain] Tes pada `incoming-receive-dialog.test.tsx:470–476` hanya membuka dialog. Fixture `storedSjIncoming` pada baris 86–95 tidak menetapkan `coverage_rule: "COUNT"`. Tes baris 502–513 mengirim satu fixture. Bukti DIRECT dan COUNT yang sebenarnya tersedia di `.design-board/qa/receive-difference-1027/merge.test.tsx:123–153` pada worktree `thresher`.
  fix: Tambahkan referensi harness tersebut dan `merge-check.log` langsung pada BB34. Keduanya membuktikan pengiriman alasan, penghilangan `notes`, dan pengulangan payload untuk kedua mode.

- id: F8
  severity: low
  rule: T24, T25, T26
  path: docs/qa/2026-12-21-qc-receive-quantity-difference.md:47
  evidence: [Certain] Tabel pemeriksaan mencatat migrasi dan skenario pada `f24795b17`. Ledger rencana utama baris 228 dan 231 mencatat migrasi pada `b774150bb` serta skenario pada `27fbc64bb`. Ledger layout baris 48 juga mencatat migrasi pada `b774150bb`. Log lokal mendukung jumlah tes, tetapi tidak mencantumkan SHA eksekusi.
  fix: Bedakan SHA eksekusi dari SHA yang menggunakan kembali hasil. Catat keduanya secara konsisten dalam laporan dan ledger.

Coverage: [Certain] Saya memeriksa checkout `81e6415dc6f4866ff88a07e0c95f8e3b528e216c`, basis `ed062d6ff`, daftar perubahan, diff produksi yang relevan, dan delta setelah `1f6cf46fd`. Saya membaca laporan QA, kelima dokumen modul, kedua ledger, seluruh lokasi kode dan tes yang dirujuk laporan, serta 26 catatan review terkait.

- BB1–BB34 mencakup AC1–AC28. WB1–WB15 mencakup BR1–BR9 dan AB1–AB5, dengan keterbatasan pada temuan di atas.
- Self-review tercatat untuk SA `e58675195`, ARC `7b588aba7`, BE `ba99c5c39`, FE `1d5ca1182`, dan QA `27fbc64bb`. Self-review FE layout tercatat pada `4f2efe364`.
- Q1 berstatus fixed, Q2 closed, dan Q3 open low. Seluruh review sebelumnya telah menutup temuan high dan medium.
- Angka API, shared, migrasi, web, dan security sesuai dengan hasil yang dicatat. Log lokal menunjukkan 693 migrasi lulus, tiga dilewati, enam skenario API lulus, dan dua skenario formulir lulus.

### Coverage (owasp.md)
- Idempotency: not found. Pemeriksaan hash, scope aktor, replay serial dan paralel, serta penggunaan kembali payload tersedia. F3 mencatat kekurangan bukti konflik.
- Race conditions: not found. Urutan penguncian PO, shipment, Incoming, pemeriksaan versi, replay dalam transaksi, dan unique constraint diperiksa.
- N+1: not found. Pembacaan memakai nested select, penerima memakai satu query, dan pemasukan notifikasi memakai kelompok maksimal 500 baris. Tidak ada permintaan HTTP per item.
- A01 Access control / API1 / API5 / API7: not found. Izin receive, kategori PO, kepemilikan notifikasi, pengecualian aktor dan act-as diperiksa. Isolasi tenant n/a sesuai S09.
- A02 Misconfiguration / API8: n/a. Tidak ada perubahan konfigurasi, CORS, atau header dalam iterasi ini.
- A03 Supply chain: n/a. Tidak ada perubahan dependensi.
- A04 Cryptography: n/a. Tidak ada perubahan mekanisme kredensial atau pengelolaan kunci.
- A05 Injection: not found. SQL menggunakan tagged template. React merender teks notifikasi dan konfirmasi.
- A06 Insecure design / API6: not found. Server menghitung referensi, total, alasan wajib, ambang konfirmasi, dan penerima. F2 mencatat kekurangan pengujian.
- A07 Authentication / API2: n/a. Mekanisme autentikasi dan sesi tidak berubah.
- A08 Data integrity: not found. Snapshot referensi, transaksi posting, composite FK, CHECK sumber, dan unique constraint diperiksa.
- A09 Logging and alerting: not found. Receive mencatat aktivitas setelah sukses. Replay dan mark-read berulang menghindari log tambahan. Alerting tidak berubah.
- A10 Exceptional conditions: not found. Penanganan 400, 409, 422, rollback, pembersihan berkas, respons terlambat, dan hasil tidak pasti diperiksa.
- API3 Object properties: not found. Schema ketat, pemetaan DTO, dan sumber nilai otoritatif diperiksa.
- API4 Resource consumption: not found. Batas payload, jumlah item, baris box, pagination, dan kelompok penerima diperiksa.
- API9 Inventory: not found. Kontrak dan deskripsi Postman diperbarui. Tidak ada endpoint baru.
- API10 Third-party APIs: n/a. Tidak ada integrasi eksternal baru.

Limitations: [Certain] Review dilakukan secara statis tanpa perubahan berkas, tes, atau gate baru. `team:whoami` tidak dapat menjangkau `origin/main`, sehingga posisi sesi tidak dapat diverifikasi secara daring. Saya menggunakan ledger dan log lokal yang tersedia. Browser, E2E, kendala billing GitHub Actions, dan sign-off yang masih menunggu dikecualikan sesuai keputusan pengguna. Iterasi lain yang telah memperoleh persetujuan QA final tidak ditinjau ulang.

## Dispositions (QA, 2026-12-22)

- F1, F2, F3 (medium): accepted, fixed in `868c00600`. Each new case failed under a temporary mutation of the rule it proves. L235 repeat, no new lesson.
- F4 (low): accepted. The comment is fixed in `868c00600`, the text in the report.
- F5, F6, F7 (low): accepted. The report names the real quantity, the payer, the IMPORT fixture, and the harness.
- F8 (low): accepted. The migration suite and the scenarios ran again on `868c00600`; their logs start with the SHA.

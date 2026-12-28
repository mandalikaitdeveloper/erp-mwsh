# CODE review r2 — Recommendation approval, track be-core

- Reviewed commit: d0d59b802a (delta 1c4b1e897c..d0d59b802a)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 3 slices, delta-only
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L658)
- Author: Claude Code (claude-sonnet-5-5), Orca worker ctx_49138f40fd48
- Verdict: REVISE (C1 REVISE: 1 high, 2 low; C2 REVISE: 2 medium, 1 low; C3 APPROVED: 2 low)
- Round: 2
- Review checkout: detached scratch checkout at d0d59b802a; `git status --short` empty before and after.
  Two slices ran `bun run team:whoami` at boot (read-only; it failed to read `origin/staging`). No write happened.

## Slice C1

Verdict: REVISE
Summary: [Certain] Impor item masih dapat memindahkan WO ke unit `WAITING_APPROVAL` jika SKU baru muncul di antara pembacaan rencana dan penguncian baris. Dua temuan lain menyangkut cakupan pengujian.

Findings:

- id: C1-R2-F1
  severity: high
  rule: BR3, AC40e, D14
  path: apps/api/src/modules/application/item/import/bulk/bulk.upsert.ts:165
  evidence: `assertItemBatchFence` hanya membaca ID dari rencana awal. Jika SKU belum ada saat rencana dibaca, transaksi lain dapat membuat item dan menyimpan WO di `FP_IMPORT` saat impor menunggu lock unit untuk baris lain. Kueri `FOR UPDATE` di baris 158 kemudian menemukan SKU itu dan impor memasukkannya ke `toUpdate`. Jika kategori dari file memindahkan WO ke `FFO` yang sudah `WAITING_APPROVAL`, impor tetap dapat commit tanpa lock unit tujuan, pemeriksaan stage, atau event perpindahan.
  fix: Cocokkan setiap baris bertipe sesuai dari `lockedRows` dengan ID dan status Trash pada rencana awal. Kembalikan 409 `RECOMMENDATION_LOCK_SET_CHANGED` untuk ID yang baru muncul. Tambahkan uji interleave untuk skenario tersebut.

- id: C1-R2-F2
  severity: low
  rule: AC20d, T07
  path: apps/api/src/test/forecast/rm/rm-forecast.work-order-guards.test.ts:223
  evidence: Uji menetapkan urutan penulis dan memeriksa `ended_by` penulis pertama. Uji masih lulus jika penulis kedua menimpa hanya `ended_at`.
  fix: Rekam `ended_at` setelah penulis pertama commit. Bandingkan nilainya setelah penulis kedua selesai.

- id: C1-R2-F3
  severity: low
  rule: N4, D09
  path: apps/api/src/test/item/item-import-group-move.test.ts:258
  evidence: Uji 20 dan 100 baris memicu perpindahan WO dan memeriksa kedua event. Perbandingan statement hanya mencakup tiga tabel, sehingga penambahan satu query `items` per baris pada jalur perpindahan tetap lolos.
  fix: Bandingkan juga jumlah seluruh statement dari kedua transaksi.

Round 1 status:

- C1-R1-F1: fixed — Restore biasa mengambil lock shared `SUPPLIER_CATEGORY` sebelum membaca unit. Impor restore tanpa sel supplier mengulang rencana setelah mengambil lock yang sama.
- C1-R1-F2: partly fixed — Pemeriksaan baru menangkap perubahan status Trash untuk ID yang sudah direncanakan. ID yang baru terlihat saat `FOR UPDATE` masih lolos.
- C1-R1-F3: fixed — `planItemBatch` mengambil lock domain sebelum membaca supplier dari sel impor. `recordGroupMove` memeriksa grup akhir untuk item yang memiliki WO.
- C1-R1-F4: fixed — Trash dan restore berhenti jika penguncian baris dengan status yang disyaratkan gagal.
- C1-R1-F5: fixed — `plan_purchase` mengembalikan 409 jika baris live yang terkunci tidak tercakup dalam prediksi.
- C1-R1-F6: fixed — Restore yang mengubah grup masuk ke `guardGroupMove` dan menulis pasangan `WO_MOVED_OUT` serta `WO_MOVED_IN`.
- C1-R1-F7: fixed — Edit FG dan impor mengambil lock unit dan supplier sebelum mengunci baris `forecast_groups`.
- C1-R1-F8: partly fixed — Uji menetapkan urutan kedua penulis dan memeriksa `ended_by`. Ketetapan `ended_at` belum dibuktikan.
- C1-R1-F9: fixed — Uji HTTP mencakup 422 dan 409 Discontinue, serta 409 untuk reset General dan discard Prodev. Semua memeriksa WO dan alokasinya.
- C1-R1-F10: fixed — Uji memakai sel supplier yang memindahkan WO dan memeriksa baris supplier serta item dengan `NOWAIT`.
- C1-R1-F11: partly fixed — Dua ukuran batch benar-benar memindahkan WO dan menulis event. Uji membandingkan jumlah statement untuk tiga tabel saja.
- C1-R1-F12: fixed — Prodev memakai agregasi alokasi dan pembentuk error 422 yang sama dengan General.

Coverage: Review statis delta `d0d59b802a` untuk C1, T24–T26. Saya memeriksa urutan lock, pembacaan ulang, guard Trash dan restore, `EMPTY_ENDED`, identitas event perpindahan, serta tes yang berubah.

Limitations: Saya tidak mengubah berkas atau menjalankan tes dan gate. Saya menjalankan `bun run team:whoami` saat boot. Perintah itu memanggil Git secara internal dan gagal membaca `origin/staging`. Review dilanjutkan dari delta yang disediakan.

## Slice C2

Verdict: REVISE
Summary: [Certain] Dua masalah kontrak masih terbuka. Panel menjumlahkan kuantitas terbuka dari baris PO yang bisa memakai satuan berbeda, dan cursor dengan spasi pada `key` lolos validasi tetapi dipakai tanpa normalisasi.

Findings:
- id: C2-R2-F1
  severity: medium
  rule: BR15, BR24, D07
  path: apps/api/src/modules/application/forecast/recommendation/recommendation.read.shared.ts:180
  evidence: `loadUnitPos` kini menemukan alokasi lintas siklus, tetapi menjumlahkan `open_qty` dengan `Number` per PO. Untuk satu PO dengan 10 kg dan 3 PCS terbuka, panel dan Sheet mengirim `PO_OPEN_QTY` sebesar `13`. Aksi revisi pada `recommendation.revise.shared.ts:67` mengembalikan kuantitas per baris sesuai `flow.md:398–403`. `api.md:156` memakai bentuk `blocking_pos[]` yang sama untuk indikator panel.
  fix: Pertahankan kuantitas per baris PO untuk `PO_OPEN_QTY`. Hitung `draft_po_count` dari PO unik dan uji satu PO dengan dua satuan.
- id: C2-R2-F2
  severity: medium
  rule: H03, AC43
  path: apps/api/src/modules/application/forecast/recommendation/recommendation.service.ts:188
  evidence: Schema melakukan `.trim()` pada `key`, tetapi decoder hanya memakai `.success` lalu mengembalikan nilai mentah. Cursor `[2053,1,"RM_GROUP"," FFO"]` lolos dan menempatkan batas sebelum `FFO`. Respons 200 dapat memuat `FFO` lagi, padahal cursor menunjuk posisi setelah unit tersebut.
  fix: Gunakan nilai hasil parse sebagai batas cursor, atau tolak `key` yang berubah saat dinormalisasi. Tambahkan uji cursor dengan spasi di awal `key`.
- id: C2-R2-F3
  severity: low
  rule: N9, T02
  path: apps/api/src/test/forecast/recommendation/recommendation-guard.routes.test.ts:47
  evidence: AST kini mengenali path bertanda kutip tunggal, tetapi melewatkan `router.get(PATH, handler)` karena argumen pertama berupa identifier. Registrasi tanpa `requireReleased` itu tidak masuk daftar pemeriksaan. Tes tetap bisa lulus jika file tersebut memiliki registrasi lain yang terdeteksi.
  fix: Periksa argumen middleware pada registrasi meski path berupa identifier. Resolusi path hanya diperlukan untuk tes HTTP. Tambahkan fixture dengan path konstanta dan guard yang hilang.

Round 1 status:
- C2-R1-F1: fixed. `recommendation.service.ts:76–80,126–130,149–164,235–239` memakai satu transaksi baca `RepeatableRead` per respons. Pemeriksaan scope tetap mendahului lookup Projection.
- C2-R1-F2: fixed. `recommendation.history.shared.ts:40–55` membaca alokasi dari semua APPROVER untuk identitas unit dan mengambil snapshot Priority dari setiap alokasi. Tes mencakup persetujuan kedua dengan dan tanpa PO baru.
- C2-R1-F3: partly fixed. `recommendation.read.shared.ts:287–288` memakai WO unit untuk menemukan PO lintas siklus. Kuantitas blocker masih digabung per PO seperti dijelaskan di C2-R2-F1.
- C2-R1-F4: fixed. `recommendation.read.shared.ts:304` menentukan `empty` dari kuantitas WO. `recommendation.service.ts:222` tetap membatasi tab `EMPTY` pada alur Recommendation.
- C2-R1-F5: fixed. `recommendation.read.shared.ts:234,238` mensyaratkan status `OPEN` pada kedua jalur enumerasi. Tes memeriksa baris dan `counts.all` setelah Projection menjadi `FINISHED`.
- C2-R1-F6: fixed. `recommendation.read.shared.ts:281,317–318` memeriksa periode semua WO. Tes mencakup WO berkuantitas nol dalam periode finalized.
- C2-R1-F8: partly fixed. `recommendation.service.ts:183–194` memvalidasi rentang dan pasangan `kind`–`key`. Decoder masih memakai nilai mentah seperti dijelaskan di C2-R2-F2.
- C2-R1-F9: fixed. `recommendation.service.ts:87–91,235–239` membatasi pembacaan stage hingga 1.000 unit per batch dalam satu snapshot. Tes memasukkan 16.800 unit Prodev.
- C2-R1-F10: partly fixed. `recommendation-guard.routes.test.ts:80–92` membuktikan dukungan kutip tunggal dan nama router bebas. Registrasi dengan path konstanta masih terlewat seperti dijelaskan di C2-R2-F3.
- C2-R1-F11: fixed. `recommendation.priority.routes.test.ts:112–121` memakai jalur simpan normal dan memeriksa `NON_PRIORITY` untuk WO bulan berikutnya serta `PRIORITY` untuk WO awal.
- C2-R1-F12: fixed. `recommendation.units.routes.test.ts:414–434` memeriksa empat penyebab serentak, pemilik, tindakan, dan item terdampak.

Coverage: Review statis delta C2 pada `d0d59b802a`. Saya memeriksa izin dan urutan scope sebelum 404, snapshot empat endpoint baca, batching, blocker dan stage terhadap `flow.md` dan `ui.md`, tab, hitungan, cursor, serta tes guard 503. Saya menelusuri urutan lock, stage, versi, dan event PATCH Priority sebagai konteks perubahan.
Limitations: Git, tes, dan gate tidak dijalankan. Implementasi Priority pada list dan CSV berada di luar delta. Kontrak laporan mengikuti keputusan ARC pada T68.

## Slice C3

Verdict: APPROVED
Summary: [Certain] Review statis delta C3 tidak menemukan temuan high atau medium. Dua temuan low tersisa pada cakupan tes regresi.

Findings:
- id: C3-R2-F1
  severity: low
  rule: BR15, T07
  path: apps/api/src/test/prodev/projection/projection.trash-guard.test.ts:66
  evidence: Tes membuktikan Trash ditolak dan anggota tetap aktif. Fixture tidak membuat alokasi PO terbuka, sehingga tes belum membuktikan bahwa `revise` tetap ditolak setelah percobaan Trash.
  fix: Tautkan WO anggota ke baris PO terbuka. Setelah edit ditolak, pastikan `revise` mengembalikan 409 `RECOMMENDATION_HAS_OPEN_PO`.
- id: C3-R2-F2
  severity: low
  rule: BR15, T01
  path: apps/api/src/test/forecast/recommendation/recommendation.revise.routes.test.ts:187
  evidence: Kedua item memakai unit default `KG`. Assertion `[3, 10]` menangkap penjumlahan per PO, tetapi belum mencakup dua baris dengan satuan berbeda.
  fix: Gunakan satuan berbeda pada kedua baris PO dan pertahankan assertion kuantitas terbuka per baris.

Round 1 status:
- C3-R1-F1: partly fixed. `projection.service.ts:651` dan `:800` mengunci unit sebelum Projection. Guard memeriksa ulang WO sebelum Trash. Tes PO terbuka masih kurang.
- C3-R1-F2: fixed. `recommendation.service.ts:356` mengunci Projection sebelum supplier dan item. `recommendation.submit.routes.test.ts:582` memeriksa urutan tersebut dengan `NOWAIT`.
- C3-R1-F3: fixed. `recommendation.service.ts:504` mengunci Projection sebelum penyisipan APPROVER. Tes di `recommendation.confirm-empty.routes.test.ts:310` memeriksa 404 dan memastikan kedua tabel tetap kosong.
- C3-R1-F4: partly fixed. `recommendation.revise.shared.ts:59`–`:75` mengembalikan `open_qty` per baris. Tes belum memakai satuan berbeda.
- C3-R1-F6: fixed. Tes paralel di `recommendation.reject.routes.test.ts:284`, `recommendation.confirm-empty.routes.test.ts:292`, dan `recommendation.revise.routes.test.ts:336` memeriksa satu transisi, satu hasil tersimpan, dan satu activity log.
- C3-R1-F7: fixed. `po.lock-order.test.ts:109`–`:129` memakai dua baris pada PO yang sama dan memeriksa `revise` berhasil saat reversal menunggu.
- C3-R1-F8: fixed. `purchase-order.shared.ts:798`–`:805` memakai `Row[]` langsung dan memeriksa supplier di SQL. Cast ganda sudah dihapus.

Coverage: Delta C3 T30–T33 dan konteks yang diperlukan untuk memeriksa urutan replay, lock, dan validasi, scope dan hash idempotensi, MAKER dan APPROVER, batas 64 KiB, serta activity log. Saya juga memeriksa kode respons, retensi alokasi, pembacaan kuantitas setelah lock PO, dan urutan lock pada jalur Purchase, QC, serta receipt reversal yang berkaitan dengan delta.

Limitations: Review ini statis. Tes dan gate tidak dijalankan, dan tidak ada berkas yang diubah. Saat boot, `bun run team:whoami` memanggil Git secara internal dan gagal membaca `origin/staging`. Identitas commit mengikuti delta yang diberikan.

## Dispositions (orchestrator, ARC)

- C1-R2-F1 (high): accepted. Match every typed row of `lockedRows` against the ids and Trash state of the first plan.
  An id that appears only under the lock answers 409 `RECOMMENDATION_LOCK_SET_CHANGED`. Add the interleave test of the finding.
- C2-R2-F1 (medium): accepted (contract: `api.md` `blocking_pos[]` holds one entry per PO line). Keep `PO_OPEN_QTY` per PO line with its unit.
  Count `draft_po_count` from distinct POs. Test one PO with two units.
- C2-R2-F2 (medium → low): a crafted cursor only changes the page of the caller's own read, which the caller may read anyway.
  It writes nothing and shows no other scope. Fix it anyway: use the parsed value as the bound, and test a key with a leading space.
- C1-R2-F2, C1-R2-F3, C2-R2-F3, C3-R2-F1, C3-R2-F2 (low): accepted as their fix lines say.
- C2-R1-F7 and C3-R1-F5 stay ARC contract fixes at T68.

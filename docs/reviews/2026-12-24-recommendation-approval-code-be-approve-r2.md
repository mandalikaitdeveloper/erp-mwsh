# CODE review r2 — Recommendation approval, track be-approve

- Reviewed commit: a72dc85945 (delta 789d3104a4..a72dc85945, apps and packages, branch feature/recommendation-approval-v3-be-approve)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 3 parallel slices, delta-only
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L658)
- Author: Claude Code (claude-sonnet-5-5), Orca worker ctx_38a8ccbbd55b
- Verdict: REVISE (A1: 1 medium, 1 low; A2: 1 medium, 1 low; A3: 1 medium, 2 low; one shared defect; no high)
- Round: 2
- Review checkout: detached scratch checkout at a72dc85945; `git status --short` empty before and after

## Slice A1

Verdict: REVISE
Summary: [Certain] Approve dapat mengembalikan `RATE_MISSING` saat kontrak mewajibkan `SUPPLIER_CHANGED`. Sembilan temuan A1 sudah diperbaiki. A1-R1-F2 masih perlu perbaikan urutan pemeriksaan.

Findings:

- id: A1-R2-F1
  severity: medium
  rule: D14, AC55, AC55b
  path: apps/api/src/modules/application/purchase/po/recommendation-approval/recommendation-approval.service.ts:168
  evidence: WO dengan sisa 10 memakai supplier import A. Selagi approve menunggu lock item, supplier utama berubah ke B dengan mata uang USD. Tanpa snapshot kurs valid, `recommendation-approval.classify.shared.ts:315` menetapkan `RATE_MISSING`. Baris 170 melewati perbandingan supplier karena hasilnya sudah `SKIPPED`. Permintaan satu unit mendapat 422, padahal AC55b menetapkan 409 `RECOMMENDATION_SUPPLIER_CHANGED`.
  fix: Bandingkan peta supplier setelah pemeriksaan periode dan ketersediaan supplier, sebelum menghitung sisa dan memeriksa kurs. Uji pergantian supplier import tanpa snapshot kurs.

- id: A1-R2-F2
  severity: low
  rule: T07
  path: apps/api/src/test/purchase/po/recommendation-approval/recommendation-approval.approve.r1.test.ts:85
  evidence: Jika `waitUntilBlocked()` melempar setelah polling habis, tes melewati `writer.release()` dan `Promise.allSettled`. Transaksi pemegang lock dapat tetap terbuka hingga timeout 30 detik dan mengganggu pembersihan tes berikutnya.
  fix: Lepaskan lock dalam `finally` dan tunggu kedua transaksi selesai, termasuk saat polling gagal. Terapkan pola yang sama pada tes lock baru lainnya.

Round 1 status:

- A1-R1-F1 — fixed. `recommendation-approval.write.shared.ts:44` mengambil `FOR KEY SHARE` sesuai urutan ID sebelum lock item dan WO.
- A1-R1-F2 — partly fixed. `recommendation-approval.classify.shared.ts:218` mencakup WO positif yang sudah teralokasi penuh. Pemeriksaan kurs masih dapat mendahului perbandingan supplier.
- A1-R1-F3 — fixed. `recommendation-approval.classify.shared.ts:221` memasukkan periode WO nol ke set lock. Baris 274 memeriksa seluruh periode unit.
- A1-R1-F4 — fixed. `recommendation-approval.service.ts:165` memilih snapshot kurs setelah lock WO. Snapshot yang sama dipakai untuk WO dan Draft PO.
- A1-R1-F5 — fixed. `recommendation-approval.write.shared.ts:225` meneruskan kuantitas sebagai teks desimal. Tes regresi memeriksa `79999999999999.99` pada baris PO dan alokasi.
- A1-R1-F6 — fixed. `recommendation-approval.service.ts:71` menjalankan pembacaan tahap, batas WO, dan klasifikasi dalam satu transaksi baca-saja `RepeatableRead`.
- A1-R1-F7 — fixed. `recommendation-approval.classify.shared.ts:36` menormalkan ID sign-off. `recommendation-approval.service.ts:340` memakai bentuk huruf kecil yang sama untuk hash.
- A1-R1-F8 — fixed. `recommendation-approval.approve.r1.test.ts:54` memicu kegagalan insert event terakhir. Baris 62 memeriksa rollback seluruh hitungan penulisan.
- A1-R1-F9 — fixed. `recommendation-approval.preview.test.ts:99` menamai dua penolakan yang dibuktikan tes.
- A1-R1-F10 — fixed. `recommendation-approval.label.shared.ts:27` dipakai oleh approve, detail PO, dan log penghapusan dengan format periode masing-masing.

Coverage: Delta A1 pada `a72dc85945`, mencakup T35–T36, urutan lock, klasifikasi preview dan approve, presisi Draft PO, rollback, normalisasi ID, dan format label.

Limitations: Review statis berdasarkan delta, sumber lokal, dan bukti penulis. Saya tidak menjalankan tes atau gate dan tidak mengubah file. Saya menjalankan `team:whoami`, yang memanggil Git secara tidak langsung dan gagal membaca `origin/staging`.

## Slice A2

Verdict: REVISE
Summary: [Certain] Perubahan supplier masih dapat menghasilkan `RATE_MISSING` ketika kontrak mewajibkan `SUPPLIER_CHANGED`. Tes guard juga masih bisa lulus saat middleware belum dipasang.

Findings:
- id: A2-R2-F1
  severity: medium
  rule: D14, AC55, AC55b
  path: apps/api/src/modules/application/purchase/po/recommendation-approval/recommendation-approval.service.ts:168
  evidence: Jika supplier utama berubah dari A ke B dalam kategori yang sama, baris USD dengan sisa 10 kg dan tanpa snapshot kurs mendapat `RATE_MISSING` di `recommendation-approval.classify.shared.ts:313–317`. Service melewati perbandingan supplier karena hasilnya sudah `SKIPPED`. `flow.md:312–316` mewajibkan pemeriksaan perubahan supplier sebelum kurs. Untuk satu unit, responsnya menjadi 422 alih-alih 409.
  fix: Bandingkan peta supplier setelah lock item, sebelum memutuskan `RATE_MISSING`. Tambahkan kasus perubahan supplier dengan sisa positif dan tanpa snapshot kurs.

- id: A2-R2-F2
  severity: low
  rule: N9
  path: apps/api/src/test/purchase/po/recommendation-approval/recommendation-guard.routes.test.ts:234
  evidence: `route.post('/requireApprovalReleased', handler)` lolos `GUARD.test(args)` karena nama guard muncul dalam path. Registrasi itu hanya memasang `handler`.
  fix: Periksa argumen middleware sebagai identifier. Tambahkan kasus negatif dengan nama guard di string path.

Round 1 status:
- A2-R1-F1: fixed. Controller baris 28–44 mencatat `EMPTY_ENDED`. Tes route baru memeriksa jumlah log tetap dua setelah replay.
- A2-R1-F2: partly fixed. Peta mencakup item yang sudah teralokasi penuh. Pemeriksaan kurs masih bisa menutupi perubahan supplier.
- A2-R1-F3: fixed. Classifier baris 294–317 mensyaratkan kurs hanya untuk baris non-IDR dengan sisa positif.
- A2-R1-F4: fixed. Classifier baris 218–224 dan 270–278 mengunci dan memeriksa periode WO nol. Penulisan tetap memakai WO positif.
- A2-R1-F5: fixed. `recommendation-approval.write.shared.ts:44–50` mengembalikan `NOT_FOUND` saat Projection hilang. Tes route baru memeriksa 404 dan hitungan penulisan.
- A2-R1-F6: fixed. ID sign-off dinormalisasi untuk klasifikasi, hash, dan penulisan. Tes mengirim ID huruf besar lalu melakukan replay dengan ID huruf kecil.
- A2-R1-F7: partly fixed. Tes menolak import, komentar, dan guard yang hanya dipasang pada registrasi lain. String path masih bisa dianggap sebagai middleware.
- A2-R1-F8: fixed. `approve.order.test.ts:125–139` mengirim ulang body dan key yang sama, lalu memeriksa hasil serta hitungan penulisan.
- A2-R1-F9: fixed. `approve.order.test.ts:142–150` mengisolasi fingerprint request yang salah. Baris 204–214 memeriksa bahwa `NOT_EMPTY` mendahului fingerprint.
- A2-R1-F10: fixed. `approve.route.test.ts:46` menghitung WO change row. Baris 363 dan 370 membandingkan seluruh hitungan setelah respons pertama dan replay.
- A2-R1-F11: fixed. `approve.bound.test.ts:102–106` memeriksa tiga statement update, tiga statement insert, dan masing-masing 2.500 baris.
- A2-R1-F12: fixed. Middleware memanggil `assertReleased()` dari service. Impor Prisma berada di service.

Coverage: Delta A2 untuk POST approve, termasuk audit dan replay, lock supplier dan periode, kurs, validasi Projection, normalisasi ID, serta perubahan tes terkait.

Limitations: Review statis menggunakan delta dan sumber lokal. Perilaku runtime dan konkurensi belum diverifikasi melalui eksekusi. Git, tes, dan gate tidak dijalankan.

## Slice A3

Verdict: REVISE
Summary: [Certain] Penghapusan Draft PO Rekomendasi masih menerima alasan tanpa teks yang dapat dibaca. Karakter kontrol yang sama juga dapat tersimpan dalam label log.

Findings:
- id: A3-R2-F1
  severity: medium
  rule: BR17, AB6, S26, L139
  path: apps/api/src/modules/application/purchase/po/deleted-draft/deleted-draft.service.ts:186
  evidence: Alasan yang hanya berisi `U+0085` lolos `.trim().min(1)`. `withoutControlChars` hanya membuang `U+0000–U+001F` dan `U+007F`, sehingga guard baris 217 menerima alasan tersebut. Draft terhapus dan karakter itu tersimpan di event, audit, dan activity log. Karakter yang sama juga lolos dari sanitasi label di `deleted-draft.controller.ts:33`.
  fix: Buang seluruh karakter kontrol Unicode dan pemisah baris dari alasan dan label. Validasi hasil sanitasi alasan sebelum menghapus draft. Tambahkan kasus regresi `U+0085`.
- id: A3-R2-F2
  severity: low
  rule: T07
  path: apps/api/src/test/purchase/po/amend/amend.recommendation.test.ts:174
  evidence: `waitUntilBlocked()` menerima wait dari sesi mana pun dalam database tes. Wait yang tidak terkait dapat membuat tes melepas lock sebelum amend mencapainya, sehingga kedua transaksi bisa sukses tanpa menguji urutan lock.
  fix: Tunggu sampai transaksi amend terblokir oleh transaksi pemegang link harga. Lepas lock dalam `finally`.
- id: A3-R2-F3
  severity: low
  rule: "-"
  path: apps/api/src/modules/application/purchase/po/po.service.ts:1720
  evidence: Replace dengan target WO legacy membaca isi unit dan menghitung penutupannya melalui `resolveUnitFlows`. Baris 1724 mengulang pembacaan dan agregasi yang sama melalui `assertLegacyUnitsOpen` pada jalur yang lolos BR28.
  fix: Pakai hasil `resolveUnitFlows` sekali untuk memeriksa alur unit, menjalankan BR28, lalu memeriksa penutupan legacy.

Round 1 status:
- A3-R1-F1: fixed. Amend mengunci link harga pada baris 326–331 sebelum mengunci WO pada baris 345.
- A3-R1-F2: fixed. `amend.service.ts:391–398` menghitung pengecualian BR26 dari alokasi yang akan tersisa.
- A3-R1-F3: fixed. `po.service.ts:1720–1724` memeriksa alur baru, lalu BR28, lalu penutupan legacy.
- A3-R1-F4: fixed. Delete dan replace memeriksa izin kategori sebelum membaca alokasi, lalu mengulang pemeriksaan setelah PO terkunci.
- A3-R1-F5: partly fixed. Alasan `U+0007` ditolak, tetapi `U+0085` masih lolos. Lihat A3-R2-F1.
- A3-R1-F6: partly fixed. Baris baru ASCII dibuang dari label, tetapi `U+0085` masih lolos. Lihat A3-R2-F1.
- A3-R1-F7: fixed. `amend.recommendation.test.ts:205–218` memeriksa pengurangan alokasi dari 20 ke 10 dan kedua kolom snapshot.
- A3-R1-F8: fixed. `po.publish-recommendation.test.ts:90–92` menghapus label AC32 dari nama tes dan merujuk tes route yang membaca log.
- A3-R1-F9: fixed. Detail PO, approval, dan delete memakai formatter bersama dengan pilihan format periode.

Coverage: Delta A3 untuk T38–T40 pada `a72dc85945`, termasuk amend, replace, delete, formatter label, dan perubahan tes terkait.

Limitations: Pemeriksaan statis dari delta dan source lokal. Tes dan gate tidak dijalankan. Perintah boot `team:whoami` memanggil Git secara tidak langsung dan gagal membaca `origin/staging`. Tidak ada file yang diubah.

## Dispositions (orchestrator, ARC)

All findings are accepted. A1-R2-F1 and A2-R2-F1 are one defect.

- A1-R2-F1, A2-R2-F1 (medium): accepted. Run the supplier-change comparison of flow.md for every entry before the per-row classification can mark it SKIPPED (RATE_MISSING included), so a changed preferred supplier answers its own code; test the A-to-B USD case.
- A3-R2-F1 (medium): accepted. The reason check strips or refuses Unicode control and line-separator characters (the `\p{Cc}` class, U+0085, U+2028, U+2029) before `.trim().min(1)`, in the shared schema rule if it lives there (contract change after the lock, ARC: allowed for this track in the shared delete request schema only) and in the label sanitizer; test U+0085 only.
- A1-R2-F2, A2-R2-F2, A3-R2-F2, A3-R2-F3 (low): accepted as their fix lines say.

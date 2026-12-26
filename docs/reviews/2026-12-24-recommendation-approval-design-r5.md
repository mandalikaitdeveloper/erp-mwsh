# DESIGN review r5 — Recommendation approval

- Reviewed commit: 63e8b18bd4 (delta 7ef5211e2e..63e8b18bd4)
- Reviewer: Codex CLI 0.179.0, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 4 parallel slices
- Codex account: `CODEX_HOME=~/.codex` (the terminal account, promax plan), as the user chose (L658)
- Author: Claude Code (claude-sonnet-5-5), Orca worker ctx_a79c91f67c96
- Verdict: REVISE (S1, S2, S3, S4). Round 5 is the cap: medium findings stay open, so the loop stops for a user decision
- Review checkout: detached scratch checkout at 63e8b18bd4; `git status --short` empty before and after

## Slice S1

Verdict: REVISE
Summary: **[Certain]** Seluruh sembilan temuan S1 ronde 4 sudah diperbaiki. Namun, delta masih menyisakan dua masalah pada konversi sisa alokasi dan batas batch unit kosong.

Round 4 findings of slice S1:

- S1-R4-F1: fixed — `flow.md:466–475` menggunakan kuantitas kumulatif dengan konversi eksak.
- S1-R4-F2: fixed — `flow.md:116` memeriksa batas WO setelah unit lock dan pemeriksaan ulang key.
- S1-R4-F3: fixed — `flow.md:100–103` menggunakan expected row sesuai jenis aksi.
- S1-R4-F4: fixed — `flow.md:37–43` mempertahankan lifecycle ID sebelum dan sesudah `EMPTY_ENDED`.
- S1-R4-F5: fixed — `data.md:90` menggunakan snapshot ID tanpa foreign key.
- S1-R4-F6: fixed — `data.md:257–260` menetapkan urutan migration C setelah migration kolom rasio.
- S1-R4-F7: fixed — `api.md:223–224` mempertahankan endpoint pembacaan purchase totals.
- S1-R4-F8: fixed — `data.md:175–180` mengakui riwayat lama pada unit alur baru dan melanjutkan sequence.
- S1-R4-F9: fixed — `README.md:284` menghitung chunk berdasarkan jumlah baris setiap tabel.

Findings:

- id: S1-R5-F1
  severity: medium
  rule: BR29, R28
  path: docs/modules/forecast/recommendation-approval/flow.md:478
  evidence: Alokasi 1 kg pada 3 ROLL dengan rasio 1/3. Setelah pembatalan 2 ROLL, `cancelled_qty` menjadi 0,67 kg. Konversi sisa 0,33 kg menghasilkan 0,99 ROLL, padahal sisa alokasi sebenarnya 1 ROLL. Dialog dapat salah mendistribusikan 0,01 ROLL ke bucket manual.
  fix: Hitung kapasitas bucket dari `allocated_qty × d / n − cancelled_line_qty`. Tambahkan AC pembatalan bertahap melalui dialog dengan rasio pecahan.

- id: S1-R5-F2
  severity: medium
  rule: BR8, BR14, R18, R31, R32
  path: docs/modules/forecast/recommendation-approval/README.md:270
  evidence: AC43d mengharuskan pengiriman 200 unit kosong pertama. Jika setiap unit memiliki 11 WO berkuantitas nol, request berisi 2200 WO dan ditolak berdasarkan AC54.
  fix: Terapkan batas 2000 WO saat menambahkan setiap entry EMPTY. Terapkan pengecualian satu unit besar juga pada entry EMPTY.

Coverage: Sembilan temuan S1 ronde 4, penerapan D1–D9 dan R1–R37 yang relevan dengan delta S1, lifecycle, constraints, history, migrasi, cutover, dan integritas kuantitas.

Limitations: Review terbatas pada delta `63e8b18bd4` dan konteks sumber yang diizinkan. Tidak ada perubahan file, perintah Git, test, atau gate yang dijalankan.
## Slice S2

Verdict: REVISE
Summary: **[Certain]** Sebagian besar temuan ronde 4 telah diperbaiki. Masih terdapat masalah pada pembatalan dengan rasio pecahan, pembentukan batch, urutan validasi, dan pemulihan respons yang hilang.

Round 4 findings of slice S2:
- S2-R4-F1: fixed — `flow.md:466–475` menggunakan kuantitas pembatalan kumulatif dengan konversi eksak.
- S2-R4-F2: fixed — `flow.md:270–276` memeriksa replay dan batas WO setelah memperoleh lock.
- S2-R4-F3: partly fixed — Batas 200 entry dan pengecualian satu ready unit besar tersedia. Batas WO untuk kumpulan EMPTY masih bermasalah.
- S2-R4-F4: fixed — AC54 menghitung chunk berdasarkan jumlah row aktual setiap tabel.
- S2-R4-F5: fixed — `ui.md:303` menggunakan `ready = true` untuk menghitung kelayakan persetujuan.
- S2-R4-F6: fixed — AC58 menggunakan dua request terpisah dengan jumlah WO berbeda.
- S2-R4-F7: fixed — `flow.md:391–395` dan AC23k membatasi RESET pada WO yang sebelumnya APPROVED.

Findings:
- id: S2-R5-F1
  severity: medium
  rule: BR29, D9, R28
  path: docs/modules/forecast/recommendation-approval/flow.md:478–480
  evidence: Alokasi 0,01 kg pada 3 unit PO dengan rasio 1/300 telah dibatalkan sebanyak 1 unit. `cancelled_qty` dibulatkan menjadi 0,00. Konversi `active_qty` menghasilkan kapasitas 3 unit, padahal sisa alokasi hanya 2 unit. Dialog dapat mengirim pembatalan yang ditolak server meskipun sisa kuantitas PO mencukupi.
  fix: Hitung kapasitas bucket menggunakan ekuivalen alokasi dalam line unit dikurangi `cancelled_line_qty`. Sediakan nilai tersebut pada respons API dan tambahkan AC pembatalan bertahap melalui dialog.

- id: S2-R5-F2
  severity: medium
  rule: BR8, S22, R18, R32
  path: docs/modules/forecast/recommendation-approval/ui.md:187–190
  evidence: Sebuah unit EMPTY dapat memiliki WO dengan quantity 0. Jika masing-masing dari 200 EMPTY unit memiliki 11 WO, instruksi mengirim 200 entry menghasilkan 2200 WO dan server menolaknya dengan 422.
  fix: Terapkan kedua batas ketika menambahkan EMPTY maupun SIGNED. Izinkan satu unit yang melebihi batas WO diproses sendiri. Tambahkan AC untuk EMPTY unit yang memiliki WO quantity 0.

- id: S2-R5-F3
  severity: medium
  rule: BR12, R34
  path: docs/modules/forecast/recommendation-approval/flow.md:277–285
  evidence: Urutan umum pada baris 105–119 menetapkan pemeriksaan stage sebelum ID dan content. Cabang EMPTY memeriksa `NOT_EMPTY` sebelum stage. Entry EMPTY terhadap unit APPROVED dengan WO positif menghasilkan dua kemungkinan kode penolakan.
  fix: Selaraskan urutan pemeriksaan cabang EMPTY dengan R34. Pertahankan `NOT_EMPTY` untuk unit yang lolos pemeriksaan stage dan ID.

- id: S2-R5-F4
  severity: medium
  rule: DS-M07, R37
  path: docs/modules/forecast/recommendation-approval/README.md:444
  evidence: A30 mengandalkan respons 409 stale version setelah pembatalan berhasil. `po.service.ts:1586–1593` memeriksa status sebelum version. Jika pembatalan menghasilkan status terminal di luar status mutable, pengiriman ulang berhenti pada validasi status.
  fix: Periksa version sebelum validasi status setelah permission check. Tambahkan skenario AC62 untuk pembatalan yang menghasilkan status terminal.

- id: S2-R5-F5
  severity: low
  rule: BR8, R37
  path: docs/modules/forecast/recommendation-approval/ui.md:197–201
  evidence: Request yang hanya mengonfirmasi 200 EMPTY unit menghasilkan `approved_count = 0` dan `confirmed_empty_count = 200`. Aturan toast dan aturan pembukaan dialog Hasil memberikan instruksi berbeda untuk kondisi tersebut.
  fix: Tetapkan pesan sukses khusus konfirmasi kosong dan kondisi pembukaan dialog Hasil berdasarkan hasil aktual.

Coverage: Seluruh tujuh temuan S2 ronde 4, delta `63e8b18bd4`, serta penerapan D1–D9 dan R1–R37 yang relevan dengan S2, termasuk locking, grouping, allocation, replace, revision, dan Purchase approval.

Limitations: Review terbatas pada delta dan konteks sumber yang diizinkan. SHA mengikuti input review. Definisi konstanta status mutable berada di luar daftar sumber yang diizinkan. Tidak ada perubahan file, perintah Git, test, atau gate.
## Slice S3

Verdict: REVISE

Summary: **[Certain]** Tujuh temuan ronde 4 telah diperbaiki. Masih terdapat ketidaksesuaian pada batas bulk approval, kontrak pembatalan dengan rasio pecahan, dan pemetaan pesan hasil.

Round 4 findings of slice S3:

- S3-R4-F1: fixed — `api.md:109–115` memeriksa batas WO setelah unit lock dan pemeriksaan ulang idempotency key.
- S3-R4-F2: partly fixed — Pengecualian satu unit besar dan batas 200 entry tersedia, tetapi jumlah WO pada unit EMPTY belum ditangani secara konsisten.
- S3-R4-F3: fixed — `api.md:223–229` mempertahankan endpoint purchase totals dan menetapkan 403 bagi pemegang candidate key setelah penutupan legacy.
- S3-R4-F4: fixed — `ui.md:481–484` membedakan request error, single-unit error, dan bulk result.
- S3-R4-F5: fixed — AC9 menetapkan `WRONG_STAGE` sebelum pemeriksaan sign-off ID.
- S3-R4-F6: fixed — AC58 menggunakan dua request terpisah.
- S3-R4-F7: fixed — AC54 menetapkan jumlah chunk berdasarkan jumlah row setiap tabel.
- S3-R4-F8: fixed — AB16 menyatakan writer lama menyimpan 1 kemudian 2.

Findings:

- id: S3-R5-F1
  severity: medium
  rule: BR8, S22, R18, R32
  path: docs/modules/forecast/recommendation-approval/ui.md:190
  evidence: Unit EMPTY dapat memiliki WO dengan quantity 0. Sebanyak 200 unit EMPTY dengan masing-masing 11 WO menghasilkan 2200 WO, sehingga request yang dibentuk dialog menerima 422.
  fix: Terapkan batas gabungan jumlah WO saat memasukkan entry EMPTY dan SIGNED. Sertakan pengecualian satu unit besar untuk kedua jenis entry.

- id: S3-R5-F2
  severity: medium
  rule: BR29, R28
  path: docs/modules/forecast/recommendation-approval/api.md:207
  evidence: API menyimpan hasil konversi kumulatif dengan pembulatan, tetapi UI masih menghitung kapasitas pembatalan dari `active_qty` dalam item unit. Alokasi 1 kg pada 3 ROLL dengan rasio 1/3, setelah pembatalan 2,99 ROLL, menghasilkan `cancelled_qty` 1,00 kg. Jika `active_qty` dihitung dari nilai tersimpan, UI mendapat 0 meskipun 0,01 ROLL masih dapat dibatalkan.
  fix: Sediakan sisa quantity pembatalan dalam line unit berdasarkan `cancelled_line_qty` dan rasio eksak. Tambahkan AC pembatalan bertahap melalui UI.

- id: S3-R5-F3
  severity: low
  rule: R37
  path: docs/modules/forecast/recommendation-approval/ui.md:197–201
  evidence: Respons sukses yang hanya mengonfirmasi unit kosong memiliki `approved_count = 0` dan `confirmed_empty_count > 0`. Spesifikasi sekaligus mengarahkan respons tersebut ke success toast dan dialog Hasil.
  fix: Tetapkan pesan sukses khusus konfirmasi kosong. Buka dialog Hasil berdasarkan skipped count atau already-approved count.

Coverage: Seluruh temuan S3 ronde 4, delta penerapan D1–D9 dan R1–R37, serta dampaknya terhadap kontrak API, RBAC, idempotency, legacy retirement, batas bulk, dan konsumen endpoint UI.

Limitations: Pemeriksaan terbatas pada delta dan konteks dokumen yang diizinkan. SHA tidak diverifikasi secara independen. Tidak ada perubahan file, perintah Git, test, atau gate yang dijalankan.
## Slice S4

Verdict: REVISE

Summary: **[Certain]** Perbaikan ronde 4 sebagian besar telah diterapkan. Masih terdapat masalah pada batas batch unit kosong, konversi pembatalan dengan rasio pecahan, dan penyajian hasil tindakan.

Round 4 findings of slice S4:

- S4-R4-F1: fixed — `ui.md:187` dan AC43e mengizinkan satu ready unit dengan 2.500 WO diproses sendiri.
- S4-R4-F2: partly fixed — Batas 200 entri sudah diterapkan pada kedua cakupan dialog, tetapi batas WO untuk entri EMPTY belum lengkap.
- S4-R4-F3: fixed — `ui.md:315` dan AC61 menyediakan alasan khusus untuk unit legacy.
- S4-R4-F4: fixed — `ui.md:31` dan AC59 mencakup kontrol `approvalAction` pada toolbar.
- S4-R4-F5: fixed — `ui.md:32` membedakan alasan kekurangan permission baca dan tulis.
- S4-R4-F6: fixed — AC58 menggunakan dua request terpisah dan `ui.md:201–205` membedakan respons single-unit dan bulk.
- S4-R4-F7: fixed — `ui.md:199–201` dan AC60 membuka dialog Hasil untuk `ALREADY_APPROVED`.
- S4-R4-F8: fixed — AC9 dan flow menetapkan pemeriksaan stage sebelum lifecycle ID.
- S4-R4-F9: partly fixed — Pengiriman ulang menggunakan `expected_version`, tetapi penerapan DS-M07 belum lengkap.
- S4-R4-F10: fixed — AC23i membedakan hasil pengisian bucket dialog lama dan baru.

Findings:

- id: S4-R5-F1
  severity: medium
  rule: BR8, S22, R32
  path: docs/modules/forecast/recommendation-approval/ui.md:187
  evidence: Unit EMPTY dapat memiliki WO dengan quantity 0. Sebanyak 200 unit EMPTY dengan masing-masing 11 WO menghasilkan 2.200 WO. Dialog memasukkan seluruh entri kosong terlebih dahulu, sehingga server menolak batch dengan 422.
  fix: Terapkan kedua batas saat menambahkan setiap entri EMPTY dan SIGNED. Terapkan pengecualian satu unit besar pada keduanya.

- id: S4-R5-F2
  severity: medium
  rule: BR29, R28
  path: docs/modules/forecast/recommendation-approval/ui.md:365
  evidence: Alokasi 1 kg pada 3 ROLL dengan rasio 1/3 menghasilkan `cancelled_qty` 0,67 kg setelah pembatalan 2 ROLL. Konversi `active_qty` menghasilkan 0,99 ROLL, padahal masih tersedia 1 ROLL. Dialog tidak dapat mengisi pembatalan terakhir dengan benar.
  fix: Sediakan sisa kuantitas alokasi dalam line unit berdasarkan `cancelled_line_qty` dan rasio eksak. Tambahkan UI test pembatalan bertahap dengan rasio pecahan.

- id: S4-R5-F3
  severity: medium
  rule: DS-M01, DS-M02, AC43d
  path: docs/modules/forecast/recommendation-approval/ui.md:197
  evidence: AC43d menghasilkan request berisi 200 entri EMPTY tanpa SIGNED. Respons sukses memiliki `approved_count = 0` dan `confirmed_empty_count = 200`. Aturan toast dan kondisi pembukaan dialog Hasil pada baris 197–201 saling bertentangan untuk respons tersebut.
  fix: Gunakan toast "200 unit kosong dikonfirmasi" untuk keberhasilan penuh tersebut. Buka Hasil jika terdapat skipped, failed, atau already-approved unit.

- id: S4-R5-F4
  severity: low
  rule: R37
  path: docs/modules/forecast/recommendation-approval/ui.md:239
  evidence: Bulk Tolak menggunakan dialog Hasil, tetapi tabel Hasil pada baris 214 tidak mencakup `rejected_count`, yang tersedia pada kontrak `api.md:159`.
  fix: Tentukan ringkasan Hasil berdasarkan tindakan dan field respons yang tersedia.

- id: S4-R5-F5
  severity: low
  rule: DS-M07, R37
  path: docs/modules/forecast/recommendation-approval/ui.md:357
  evidence: Desain menetapkan teks "Hasil belum pasti". `docs/DESIGN.md:706–712` menetapkan judul "Status penyimpanan belum pasti", tindakan "Periksa Data", dan konfirmasi sebelum menutup dialog.
  fix: Selaraskan desain dialog cancel dan AC62 dengan komponen serta teks DS-M07.

Coverage: Seluruh 10 temuan S4 ronde 4, penerapan D1–D9 dan R1–R37 dalam lingkup S4, delta UI, kontrak API, acceptance criteria, kontrol legacy, batas batch, dan aturan DESIGN.md. Q30 tetap terpenuhi.

Limitations: Pemeriksaan terbatas pada delta commit `63e8b18bd4` dan konteks perbaikan yang diizinkan. SHA mengikuti input review. Tidak ada perubahan file, perintah Git, test, atau gate yang dijalankan.
## Open findings at the cap (orchestrator, 2026-12-24)

No high finding is open. The medium findings form five groups:

- G1 WO bound of EMPTY entries (S1-R5-F2, S2-R5-F2, S3-R5-F1, S4-R5-F1): an empty unit can hold WOs with qty 0, so
  200 EMPTY entries can exceed the 2000 WO bound. Apply both bounds to EMPTY and SIGNED entries; one large unit goes alone.
- G2 Cancel dialog capacity (S1-R5-F1, S2-R5-F1, S3-R5-F2, S4-R5-F2): the dialog converts the rounded `active_qty`.
  Return the line-unit remainder (`allocated_qty * d / n - cancelled_line_qty`) from the API and fill the buckets from it.
- G3 EMPTY check order (S2-R5-F3): the EMPTY branch checks NOT_EMPTY before the stage; align it with R34.
- G4 Stale version on PO cancel (S2-R5-F4): `po.service.ts:1586-1593` checks the status before the version, so a
  resend after a terminal cancel never reaches the 409 that A30 relies on.
- G5 Result messages (S4-R5-F3, S2-R5-F5, S3-R5-F3, S4-R5-F4, S4-R5-F5): an empty-only success needs its own toast;
  bulk reject needs `rejected_count` in the result; the cancel dialog uses the DS-M07 text.

Decision (user, 2026-12-24): fix G1–G5 and run one extra delta round r6 on the promax account. A medium finding
still open after r6 stops the loop again for a user decision. Every finding of this round is ACCEPTED; G1–G5 are the fix directions.

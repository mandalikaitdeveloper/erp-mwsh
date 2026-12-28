# QA final review r2 — Recommendation approval (T88)

- Reviewed commit: e382a4db43 (code: fix7 and fix8 test files after 4774048336)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 1 slice, delta-only
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L658)
- Verdict: REVISE (8 medium, 5 low)
- Round: 2
- Review checkout: detached scratch checkout at e382a4db43; `git status --short` empty before and after

## Slice S

Verdict: REVISE
Summary: [Certain] Tes baru membuktikan batas 200 unit untuk Tolak dan Konfirmasi Kosong, hitungan pratinjau untuk 130 baris, penguncian kuantitas pada unit APPROVED, dan status tombol untuk pilihan legacy. Beberapa baris QA masih menyatakan PASS untuk hasil yang belum dibuktikan oleh asersi yang dirujuk.

Findings:
- id: QA2-F1
  severity: medium
  rule: L379, S05
  path: apps/api/src/test/forecast/recommendation/recommendation.unit.routes.test.ts:240
  evidence: `codeOf` dapat mengembalikan `undefined` (`recommendation.fixtures.ts:38`). Dua respons 403 tanpa `code` akan lulus perbandingan. Q10 menutup klaim kesamaan kode berdasarkan asersi ini. Tes `draft-pos` dan `history` yang dikutip BB102 dan BB130 memiliki celah yang sama.
  fix: Periksa bahwa kedua respons pada setiap endpoint berisi kode 403 yang ditetapkan. Selaraskan kolom Expected dan Actual dengan asersi tersebut.
- id: QA2-F2
  severity: medium
  rule: L379, BR21b
  path: apps/api/src/test/purchase/po/recommendation-approval/recommendation-approval.approve.test.ts:396
  evidence: Tes baru membuktikan WO milik aktor approve menjadi APPROVED. `draftPosOf` mengambil semua PO milik pemasok tanpa filter status (`recommendation-approval.fixtures.ts:118–122`). PO berstatus selain DRAFT dengan satu baris tetap meluluskan tes. BB64 dan WB23 menyebutnya Draft PO. BB70 memakai helper yang sama tanpa memeriksa status PO baru.
  fix: Periksa `status: "DRAFT"` pada PO yang tersimpan. Periksa juga tautan baris PO ke WO yang disetujui pada kasus pembuat.
- id: QA2-F3
  severity: medium
  rule: L379, AC20f
  path: docs/qa/2026-12-24-recommendation-approval.md:111
  evidence: BB43 menyatakan `nothing stored`. Tes approve mengharapkan satu request tersimpan (`recommendation-approval.approve.order.test.ts:216`). Tes Konfirmasi Kosong juga sengaja menyimpan konfirmasi untuk unit kontrol (`recommendation.confirm-empty.routes.test.ts:240–251`).
  fix: Nyatakan perubahan yang diizinkan untuk catatan request dan unit kontrol. Batasi klaim tanpa perubahan pada unit yang dilewati dan sebutkan asersinya.
- id: QA2-F4
  severity: medium
  rule: L379, BR14b
  path: docs/qa/2026-12-24-recommendation-approval.md:106
  evidence: BB38 mencakup General, Discontinue, dan Prodev, tetapi hanya merujuk dua yang terakhir. Fixture Discontinue menggunakan target 10 kg (`material-work-order.guards.test.ts:216`). WB15 juga menyatakan bahwa WO berkuantitas nol tidak mengakhiri konfirmasi, tetapi tidak merujuk asersi yang membuktikannya.
  fix: Rujuk `rm-forecast.work-order-guards.test.ts:188–198` untuk General dan `:210–218` untuk kuantitas nol. Catat kuantitas fixture Discontinue yang sebenarnya.
- id: QA2-F5
  severity: medium
  rule: L379, BR25
  path: docs/qa/2026-12-24-recommendation-approval.md:137
  evidence: BB69 memasukkan Mulai Revisi, tetapi daftar bukti melewatkan operasinya. Rentang Tolak berakhir di `:212`, sebelum pemeriksaan ID, alasan, dan unit yang dilewati di `:213–219`. Rentang Konfirmasi Kosong juga berhenti sebelum asersi unit yang dilewati di `:203`.
  fix: Rujuk `recommendation.revise.routes.test.ts:298–316`. Perluas rentang bukti Tolak dan Konfirmasi Kosong hingga mencakup asersi tersebut.
- id: QA2-F6
  severity: medium
  rule: L379, BR14
  path: docs/qa/2026-12-24-recommendation-approval.md:109
  evidence: Bukti BB41 menunjukkan penolakan `EMPTY` lintas bulan. Tes approve yang dirujuk memakai `SIGNED` lintas bulan hanya dalam payload 201 unit yang ditolak (`recommendation-approval.approve.route.test.ts:146–161`). Payload itu tidak membuktikan bahwa permintaan `SIGNED` lintas bulan diterima.
  fix: Tautkan bukti positif lintas bulan dari BB88. Jika klaimnya mencakup validasi route, tambahkan asersi permintaan `SIGNED` lintas bulan melalui route.
- id: QA2-F7
  severity: medium
  rule: L379, BR20
  path: docs/qa/2026-12-24-recommendation-approval.md:206
  evidence: BB138 kini merujuk kelima mutasi yang sebelumnya terlewat. Klaim untuk seluruh API prarilis masih melewatkan tes preview yang ada di `purchase/po/recommendation-approval/recommendation-guard.routes.test.ts:50–54`. Tes approve menggunakan hanya `forecast:rm:approve` (`recommendation-approval.approve.route.test.ts:32`). Tes Priority memeriksa nilai Priority saja (`recommendation.priority.routes.test.ts:362–363`), sehingga perubahan versi atau penambahan log tidak akan menggagalkannya.
  fix: Rujuk tes preview dan catat key yang digunakan setiap kasus. Untuk Priority, periksa versi dan baris audit yang relevan, atau batasi klaim pada nilai yang diperiksa.
- id: QA2-F8
  severity: medium
  rule: L379, AC54, D09
  path: docs/qa/2026-12-24-recommendation-approval.md:174
  evidence: BB106 dan WB31 menyatakan aturan chunk untuk setiap statement. `recommendation-approval.approve.bound.test.ts:97–107` menghitung lima operasi. `flow.md:396–398` juga mencakup `purchase_order_changes` dan `recommendation_unit_events`, yang tidak dihitung oleh tes tersebut.
  fix: Periksa jumlah statement untuk kedua tabel yang tersisa, atau sebutkan hanya operasi yang benar-benar diukur.
- id: QA2-F9
  severity: low
  rule: L508
  path: docs/qa/2026-12-24-recommendation-approval.md:144
  evidence: Rujukan unknown field di BB76 mengarah ke tes preview, sedangkan baris menyebut approve. Bukti approve tersedia di BB121. Judul tes lama Tolak dan Konfirmasi Kosong masih menyebut 201 unit di `recommendation.reject.routes.test.ts:122` dan `recommendation.confirm-empty.routes.test.ts:106`, meski skenario itu sudah dipindahkan. WB13 mengutip judul Tolak tersebut.
  fix: Tautkan BB76 ke asersi approve di BB121. Perbarui judul kedua tes dan kutipan WB13.
- id: QA2-F10
  severity: low
  rule: T4
  path: docs/plans/2026-12-24-recommendation-approval.md:693
  evidence: Baris ARC kini membedakan review PLAN dari pemeriksaan konsumen yang terlambat. Kolom Command dan Exit masih menampilkan checklist, grep, dan `0`, sementara keterangannya menyatakan tidak ada hasil checklist ARC yang tersimpan dari waktu itu.
  fix: Catat pemeriksaan konsumen yang benar-benar dilakukan beserta tanggalnya. Gunakan `—` untuk hasil checklist yang tidak terdokumentasi.
- id: QA2-F11
  severity: low
  rule: "-"
  path: docs/plans/2026-12-24-recommendation-approval.md:947
  evidence: Keputusan QA method sudah ditambahkan. Tanda `|` di dalam `"decision | finish speed"` tidak di-escape, sehingga Markdown memecah kolom Agent dan menggeser kolom berikutnya.
  fix: Escape tanda `|` atau rujuk nama keputusan `finish speed` saja.
- id: QA2-F12
  severity: low
  rule: L384, L508
  path: docs/qa/2026-12-24-recommendation-approval.md:40
  evidence: Environment menyatakan `recommendation.unit.routes.test.ts` belum berubah dan belum dijalankan ulang sejak run awal. Baris 6 dan Q10 mencatat perubahan fix8 dan run worker 45 tes. Tabel Environment belum memuat kedua run fix8, dan aturan sitasi di baris 61 belum memuat pengecualian fix8 dari baris 6.
  fix: Catat run fix8 beserta SHA dan hasilnya di Environment. Satukan aturan pemetaan sitasi dan beri penanda historis pada keterangan run lama.
- id: QA2-F13
  severity: low
  rule: L208
  path: docs/qa/2026-12-24-recommendation-approval.md:11
  evidence: BB36 sudah memetakan hasil browser Konfirmasi Kosong. Screenshot tetap dirujuk dari `/tmp`, sementara `docs/qa/README.md:34–36` menetapkan `.design-board/qa/<topic>/` agar bukti bertahan setelah restart.
  fix: Simpan screenshot di direktori QA yang ditetapkan dan perbarui rujukannya.

Round 1 status:
- QA1-F1: fixed — Tes Tolak `:154–157` dan Konfirmasi Kosong `:136–139` membuktikan 200 lolos validasi dan 201 ditolak hanya karena panjang daftar.
- QA1-F2: fixed — BB7 dan BB8 merujuk snapshot tanda tangan aktif di `recommendation-cross-track.revise-flows.test.ts:281–286`. WB7 merujuk penolakan MAKER ID lama di `recommendation-approval.approve.order.test.ts:88–90`.
- QA1-F3: fixed — `recommendation-approval.preview.test.ts:263–273` memanggil pratinjau untuk 130 WO dan memeriksa `merge_po_count: 2`.
- QA1-F4: fixed — BB5 memetakan pembacaan ulang dan asersi render secara terpisah. `recommendation-blocker-strip.test.tsx:95–101` memeriksa kedua item, penyebab, pemilik, dan aksi.
- QA1-F5: fixed — BB4 merujuk tiga tes penulis WO pada unit APPROVED. Masing-masing memeriksa 409 `RECOMMENDATION_LOCKED` dan keadaan WO yang tersimpan.
- QA1-F6: partly fixed — GET `/unit` kini membandingkan kode pada `:240`. Kedua kode yang absen masih dapat meluluskan tes.
- QA1-F7: partly fixed — BB138 merujuk kelima mutasi dan asersi keadaan masing-masing. Klaim cakupan preview, token approve, dan tanpa penulisan pada Priority masih perlu diselaraskan.
- QA1-F8: fixed — BB121 menambahkan jalur `SIGNED` yang memeriksa kuantitas sisa WO, harga dari tautan pemasok, dan pengelompokan berdasarkan pemasok.
- QA1-F9: fixed — `recommendation.units.routes.test.ts:102–117` membuktikan unit Projection. Asersi `:98–99` memeriksa `APPROVED` dan `draft_po_count` sebagai atribut terpisah.
- QA1-F10: fixed — `recommendation-approval.approve.test.ts:385–395` membuktikan bahwa pembuat WO dapat menyetujui ketika akun lain menjadi pengubah terakhir. Bukti status Draft PO masih terbuka di QA2-F2.
- QA1-F11: fixed — `recommendation-sheet.test.tsx:369–375` memeriksa `aria-disabled`, melakukan klik, dan memastikan dialog konfirmasi tidak terbuka.
- QA1-F12: partly fixed — Ledger mencatat pemeriksaan konsumen yang terlambat dan memisahkannya dari hasil reviewer. Kolom Command dan Exit masih mengesankan checklist ARC lulus.
- QA1-F13: partly fixed — Keputusan dan tanggalnya tercatat di ledger `:947`. Pemisah Markdown merusak pemetaan kolom.
- QA1-F14: partly fixed — Header menyebut SHA produksi akhir. Ringkasan keamanan, WB19, dan judul `it` WB25 sudah diperbarui. Metadata run dan aturan sitasi fix8 masih bertentangan.
- QA1-F15: partly fixed — BB36 memetakan Konfirmasi Kosong. BB118 dan BB136 merujuk asersi state kosong Sheet dan Riwayat. Screenshot masih berada di `/tmp`.

Coverage: Review statis delta laporan QA dan kode tes fix7/fix8 untuk `e382a4db43`, seluruh 15 temuan ronde 1, sitasi pada baris yang berubah, snapshot Konfirmasi Kosong, dan dua baris ledger yang ditentukan.

Limitations: Identitas checkout dan hasil eksekusi mengandalkan delta serta bukti tersimpan. Saya tidak menjalankan Git, tes, gate, atau browser, dan tidak mengambil sampel ulang dari baris yang tidak berubah.
## Dispositions (orchestrator, ARC and QA)

All findings accepted; they are evidence precision of the report and two weak test assertions, no product defect. User decision 2026-12-26 "Satu fix, r3 cek fix": one fix pass, then round 3 checks only that the round 2 findings are fixed.

- QA2-F1, QA2-F2, the titles of QA2-F9: test assertions (fix9, dispatch ctx_447e11b6b318).
- QA2-F3 to QA2-F8, the BB76 link of QA2-F9, QA2-F12: the QA report narrows each claim to its stored assertions or cites the named test.
- QA2-F10, QA2-F11: ledger rows fixed by the orchestrator.
- QA2-F13: the screenshots and page snapshots of browser run 2 are copied to `.design-board/qa/recommendation-approval/` (gitignored, survives a restart, `docs/qa/README.md`).

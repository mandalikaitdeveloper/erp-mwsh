# QA final review r3 — Recommendation approval (T88)

- Reviewed commit: 551f39edb2
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 1 slice, check of the round 2 fixes only (user decision "Satu fix, r3 cek fix")
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L658)
- Verdict: REVISE (4 medium, 1 low); 9 of 13 round 2 findings fixed, 4 partly fixed; fix9 has no regression
- Round: 3
- Review checkout: detached scratch checkout at 551f39edb2; `git status --short` empty before and after

## Slice S

Verdict: REVISE
Summary: [Certain] Empat temuan medium masih terbuka karena laporan QA menyatakan PASS untuk hasil yang belum dibuktikan oleh asersi. Pemeriksaan statis atas enam perubahan fix9 tidak menemukan regresi pada tes.

Findings:
- id: QA3-F1
  severity: medium
  rule: L379, AC28c, AC33
  path: docs/qa/2026-12-24-recommendation-approval.md:137
  evidence: BB64 menyatakan Draft PO ada ketika Manager SC menjadi pengubah terakhir. `recommendation-approval.approve.test.ts:374–377` memeriksa hasil approve, identitas unit, dan jumlah baris PO. Asersi status `DRAFT` di `:396` memakai skenario pembuat WO. BB70 pada `:143` masih menandai AC33 PASS meski `:409–413` tidak memeriksa status PO baru.
  fix: Periksa status `DRAFT` pada PO yang tersimpan di kedua skenario tersebut.
- id: QA3-F2
  severity: medium
  rule: L379, AC20f
  path: docs/qa/2026-12-24-recommendation-approval.md:116
  evidence: BB43 menyatakan “The skipped units store nothing.” Pada Konfirmasi Kosong, `recommendation.confirm-empty.routes.test.ts:241–251` memeriksa hasil respons, ketiadaan sign-off pada tiga unit, dan status unit kontrol. Tes tetap lulus jika sign-off unit APPROVED yang dilewati ikut berubah.
  fix: Batasi klaim PASS pada hasil dan perubahan data yang diperiksa, atau tambahkan asersi untuk unit APPROVED yang dilewati.
- id: QA3-F3
  severity: medium
  rule: L379, BR25
  path: docs/qa/2026-12-24-recommendation-approval.md:142
  evidence: Bukti baru BB69 mengatribusikan identitas unit dan alasan ke setiap log Tolak. `recommendation.reject.routes.test.ts:213–215` menemukan log untuk kedua ID sign-off. Asersi `:216–218` hanya memeriksa `firstLog`, sehingga log kedua tanpa alasan `Ulang` atau label unit `FP_LOCAL` tetap lulus.
  fix: Periksa alasan dan identitas unit pada kedua log, atau nyatakan cakupan asersi per log.
- id: QA3-F4
  severity: medium
  rule: L379, BR20
  path: docs/qa/2026-12-24-recommendation-approval.md:211
  evidence: BB138 masih mengklaim “nothing is written” untuk Submit dan Konfirmasi Kosong. Helper di `recommendation.submit.routes.test.ts:74–77` dan `recommendation.confirm-empty.routes.test.ts:66–69` hanya memeriksa sign-off dan action request. Penambahan log audit tetap meluluskan kedua tes.
  fix: Sebutkan data yang diperiksa untuk setiap mutasi, seperti yang sudah dilakukan untuk Priority.
- id: QA3-F5
  severity: low
  rule: L508
  path: docs/qa/2026-12-24-recommendation-approval.md:168
  evidence: BB95 menunjuk `recommendation-approval.approve.route.test.ts:121, :123` untuk 200 dan `CONFIRMED_EMPTY`. Asersi berada di `:122` dan `:124`. Payload pada `:119–120` memuat satu entri `EMPTY` bersama entri `SIGNED` legacy.
  fix: Koreksi nomor asersi dan sebutkan payload campuran. Pertahankan bukti penyimpanan konfirmasi dari tes service `:435–441`.

Round 2 status:
- QA2-F1: fixed — Asersi unit `:240`, draft-pos `:211`, dan history `:386` mewajibkan `FORBIDDEN` pada kedua respons. Kode yang hilang menggagalkan tes.
- QA2-F2: partly fixed — `recommendation-approval.approve.test.ts:396` memeriksa PO `DRAFT` dan alokasi ke WO pembuat. Bukti untuk BB64 dan BB70 masih kurang pada skenario yang disebut di QA3-F1.
- QA2-F3: partly fixed — BB43 mencatat penulisan request approve dan konfirmasi unit kontrol. Klaim atas unit yang dilewati masih melebihi bukti.
- QA2-F4: fixed — BB38 menambahkan bukti General dan target Discontinue 10 kg. WB15 merujuk `rm-forecast.work-order-guards.test.ts:214–217` untuk kuantitas nol.
- QA2-F5: partly fixed — BB69 menambahkan bukti Mulai Revisi dan memperpanjang rentang Tolak serta Konfirmasi Kosong. Bukti log Tolak kedua masih kurang.
- QA2-F6: fixed — BB41 merujuk BB88 untuk approve `SIGNED` lintas bulan pada tingkat service. `recommendation-approval.approve.test.ts:202–212` menunjukkan satu PO yang terkait dengan dua bulan.
- QA2-F7: partly fixed — BB138 menambahkan preview, merinci permission, dan membatasi klaim Priority pada nilainya. Klaim tanpa penulisan masih terlalu luas.
- QA2-F8: fixed — BB106 dan WB31 membatasi bukti chunking pada lima operasi yang dihitung di `recommendation-approval.approve.bound.test.ts:97–107`.
- QA2-F9: fixed — BB76 merujuk asersi unknown field pada route approve `:128–142`. Kedua judul tes menghapus 201 unit, dan kutipan WB13 sesuai.
- QA2-F10: fixed — Ledger `:693` mencatat pemeriksaan konsumen pada 26 Desember dan memakai `—` untuk exit checklist ARC.
- QA2-F11: fixed — Ledger `:947` merujuk `finish speed` tanpa pemisah kolom di sel Agent.
- QA2-F12: fixed — Environment `:39–43` mencatat SHA dan hasil fix7–fix9. Aturan sitasi di `:66` menjelaskan pemetaan fix9.
- QA2-F13: fixed — Environment `:11` menetapkan `.design-board/qa/recommendation-approval/` sebagai direktori bukti browser.

Coverage: Pemeriksaan statis untuk `551f39edb2` mencakup 13 temuan ronde 2, enam baris fix9, sitasi QA yang berubah termasuk BB95, dan dua baris ledger yang diminta.

Limitations: Identitas commit dan hasil eksekusi mengandalkan delta dan catatan yang diberikan. Git, tes, gate, dan browser tidak dijalankan. Isi direktori screenshot tidak tersedia di checkout review.
## Dispositions (orchestrator, QA)

All five accepted. Each is a claim wider than its assertion; the fix narrows the claim, no test changes (commit after this record):

- QA3-F1: BB64 and BB70 claim the line, not the `DRAFT` status, except the creator case at `:396`.
- QA3-F2: BB43 names the rows each test checks; the skipped APPROVED unit of the confirm test is not checked.
- QA3-F3: BB69 says the actor, the unit, and the reason are asserted on the first Tolak log only.
- QA3-F4: BB138 says Submit and Konfirmasi Kosong check the sign-off rows and the action requests only.
- QA3-F5: BB95 cites `:122` and `:124` and names the mixed payload.

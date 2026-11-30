# QA final review r1 — issuance-mode

- Reviewed commit: 22bfaffd6
- Reviewer: Codex CLI 0.172.0 `codex exec -s read-only`, `gpt-6-luna`, effort `medium`
- Attempt 1 answered BLOCKED after the sandbox printed git stderr warnings around a correct hash (22bfaffd6); retried once without the git step (review-loop step 3).
- Review worktree `git status --short` before and after: empty

Verdict: REVISE
Summary: [Certain] Laporan mencakup AC1–AC42 dan BR1–BR14, tetapi belum memenuhi seluruh aturan QA. Ada kekurangan pada bukti screenshot, kasus black-box, dan pencatatan review CODE.

Findings:
- id: QF1
  severity: medium
  rule: docs/qa/README.md — Black box testing
  path: docs/qa/2026-11-30-issuance-mode.md:21
  evidence: BB4 mencakup AC41, tetapi catatannya menyatakan form edit diuji pada RM reguler dan perilaku “Save keeps `is_others`” tidak diuji. Jadi AC41 belum terbukti lengkap untuk edit Others RM dan penyimpanan nilai `is_others`.
  fix: Tambahkan kasus black-box untuk edit Others RM dan verifikasi payload atau hasil simpan mempertahankan `is_others: true`, atau tandai AC41 FAIL sampai kasus itu dijalankan.

- id: QF2
  severity: low
  rule: docs/qa/README.md — lokasi screenshot
  path: docs/qa/2026-11-30-issuance-mode.md:47
  evidence: BB28–BB29 merujuk `/tmp/issuance-mode/qa/BB28-toolbar.png` dan `BB29-catat-dialog.png`; README mensyaratkan screenshot disimpan di `.design-board/qa/<topic>/`. Kedua file yang dirujuk memang ada di `/tmp`, tetapi berada di lokasi yang tidak sesuai aturan.
  fix: Simpan screenshot di `.design-board/qa/issuance-mode/` dan perbarui referensi bukti.

- id: QF3
  severity: low
  rule: docs/qa/README.md — Black box testing
  path: docs/qa/2026-11-30-issuance-mode.md:46
  evidence: AC27 dan AC28 memiliki kasus BB1 dan BB7, tetapi tidak ada BB yang mengutip AC37, yang menguji dua perilaku black-box: pengaturan menunggu import yang sedang berjalan, serta rollback seluruh batch saat kegagalan chunk.
  fix: Tambahkan atau rujuk kasus black-box untuk AC37, atau ubah cakupan laporan agar tidak mengklaim black-box AC1–AC42.

- id: QF4
  severity: low
  rule: `.agents/prompt-review.md` — CODE review loop ends at first APPROVED
  path: docs/plans/2026-11-30-issuance-forecast-eligibility.md:285
  evidence: Ledger mencatat CODE FE r1 sebagai `REVISE` dan r3 sebagai `APPROVED`, tanpa baris r2 berstatus `APPROVED`; r2 juga tercatat `REVISE` pada baris 291. CODE BE mencatat pola yang sama: r1 dan r2 `REVISE`, lalu r3 `APPROVED` pada baris 310–313. Dengan demikian, klaim laporan bahwa setiap loop berakhir `APPROVED` tidak cocok dengan catatan putaran, dan syarat “loop ends at first APPROVED” tidak terpenuhi di ledger.
  fix: Koreksi ledger/review record agar putaran yang menyelesaikan temuan tercatat `APPROVED` pada putaran yang tepat, atau jelaskan secara eksplisit putaran lanjutan yang menutup setiap REVISE.

Coverage: Membaca aturan review dan QA, laporan, module README, plan ledger, security evidence BE/FE, review branch r1–r2, serta status CODE FE/BE. Memeriksa cakupan AC, keberadaan screenshot BB yang dirujuk, dan spot-check baris WB1 pada kode dan file tes.
Limitations: Tidak menjalankan tes atau `git`. Spot-check dibatasi pada WB1; pemeriksaan isi dan kecocokan semua path, judul tes, serta seluruh review design/plan tidak dilakukan. Tidak memeriksa screenshot secara visual.

## Dispositions

- QF1 (medium): **accepted** — run live as BB30 (edit of the Others RM `A10M-MAG` while active: no checkbox, save keeps `is_others = true`). PASS.
- QF2 (low): **accepted** — screenshots copied to `.design-board/qa/issuance-mode/`; the report references that folder.
- QF3 (low): **rejected** — AC37 is cited in BB18 (`docs/qa/2026-11-30-issuance-mode.md`, row BB18: "AC10, AC36, AC37, AB3", with `import.queue.test.ts`, `import.worker.test.ts`, `import.bulk.test.ts`).
- QF4 (low): **rejected** — `orchestrator/references/review-loop.md` step 3 and 6: a REVISE round is followed by fixes and a delta round; the loop ends at the first APPROVED. CODE fe: r1 REVISE → fix → r2 REVISE → fix → r3 APPROVED (first approval). CODE be: the same, r3 APPROVED. The ledger rows match that sequence.

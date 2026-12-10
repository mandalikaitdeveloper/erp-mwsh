# PLAN review r1 — qc-sampling-standard-simplify

Reviewed SHA: 52bd6ca09
Reviewer: codex:gpt-6.1-sol, effort high (Orca worker, detached review worktree `cusk-review`)
Author: claude:claude-opus-5-5
Run: run_85b2f10a0210, dispatch ctx_1a5f0f4bcf16

## Reply (verbatim)

Verdict: REVISE
Summary: [Certain] Rencana belum siap dieksekusi karena urutan verifikasi, cakupan tes, dan beberapa perubahan wajib belum lengkap. Pemilik migration test sudah benar, dan delta effective_from mempertahankan kolom required.

Findings:
- id: F1
  severity: medium
  rule: L115; docs/ai-development-flow.md §6.2
  path: docs/plans/2026-12-09-qc-sampling-standard-simplify.md:56
  evidence: T9 mewajibkan typecheck web di track BE sebelum integrasi FE. Setelah T4 menghapus samplingStandardManage, web lama masih menggunakannya pada sampling-standard-page.tsx:59 dan sampling-standard-create.tsx:18. standardStatus pada sampling-standard.labels.ts:4–7 juga belum memuat ARCHIVED. Perubahan T14–T15 berada di worktree FE terpisah, sedangkan BE dilarang mengubah apps/web.
  fix: Pindahkan pemeriksaan web ke verifikasi integrasi setelah kedua track digabung. Pertahankan typecheck API pada T9.

- id: F2
  severity: medium
  rule: L120; FQ01; feature-plan Task rules 3, 7
  path: docs/plans/2026-12-09-qc-sampling-standard-simplify.md:61
  evidence: T14 mengubah service, queries, hook, dan qc-mutation Incoming, tetapi Files tes dan perintah RED hanya mencakup sampling-standard serta rbac. Tes Incoming baru dijalankan pada T16. T15 menempatkan sidebar.permissions.test.ts dalam cakupan test:ui, lalu menjalankan test:logic hanya untuk sampling-standard. vitest.ui.config.ts:7 hanya menerima berkas JSX, sehingga tes sidebar tersebut tidak dijalankan.
  fix: Daftarkan tes service, queries, hook, dan mutation Incoming pada T14. Jalankan test:logic untuk direktori Incoming sejak RED T14. Tambahkan test:logic src/test/layout/sidebar.permissions.test.ts pada T15.

- id: F3
  severity: medium
  rule: L007; L217
  path: docs/plans/2026-12-09-qc-sampling-standard-simplify.md:62
  evidence: AC2 memiliki Screen, tetapi hanya dipetakan ke kalkulasi T7. AC6 dan AC8 hanya mempunyai skenario publish API T8. AC19 hanya mempunyai pemeriksaan API T11. AC32 hanya mempunyai tes logic T14. Tidak ada kasus UI bernama untuk nilai matriks AC2, hasil publish AC6/AC8, penolakan default berubah AC19, atau pesan dan aksi muat ulang AC32.
  fix: Tambahkan pemetaan setiap AC layar ke berkas tes UI dan nilai render yang diperiksa. Sertakan matriks AC1/AC2, publish AC6/AC8, perpindahan tanda default AC9, peran Incoming AC23, AC19, dan keadaan uncertain AC32. Pemeriksaan Elements umum pada T16 dan QA manual tidak menggantikan tes tersebut.

- id: F4
  severity: medium
  rule: L007; L268; T07; T08; T11
  path: docs/plans/2026-12-09-qc-sampling-standard-simplify.md:55
  evidence: Beberapa AC majemuk hanya dipetakan sebagian. T15 menyebut konfirmasi/refill AC5 tanpa kasus Batal yang mempertahankan koreksi. T16 memeriksa pilihan arsip hilang, tanpa kasus Pulihkan mengembalikannya dan Riwayat tetap setelah arsip pada AC11. T8 hanya menyebut published content frozen untuk AC12, bukan edit/delete pada ARCHIVED. Replay bentuk lama AC33 tidak menyebut key tanpa event yang harus menjawab 422 tanpa penulisan. AB7 tidak mempunyai kasus archive melawan set-default pada versi sama. AB9 menyebut replay, tetapi tidak menetapkan kasus held-lock untuk ketiga penulisan baru.
  fix: Pecah setiap klausul tersebut menjadi kasus eksplisit pada Verification tugas terkait. Tambahkan juga konflik payload, scope aktor, dan permintaan identik paralel untuk ketiga penulisan baru sesuai T08. Petakan preservasi stored plan dan tanggal historis BR17 ke tes migrasi. Verifikasi delta effective_from: tanggal pembuatan Asia/Jakarta, tetap saat save, serta tampilan hanya untuk versi legacy.

- id: F5
  severity: medium
  rule: L007; L121; L137; feature-plan Files
  path: docs/plans/2026-12-09-qc-sampling-standard-simplify.md:87
  evidence: N2 menganggap perubahan seed berada pada apps/api/prisma/seed-data/qc-sampling-standard.ts. Berkas itu hanya meneruskan header ke publishFirstSamplingStandard pada baris 35. Penulisan sebenarnya berada pada qc/internal/sampling-standard-seed.shared.ts:61–91, yang belum disebut dalam Files tugas. Insert tidak mengisi name/iso_based, publish tidak menetapkan is_default, dan pembacaan akhirnya masih memakai findActiveSamplingStandardId.
  fix: Tambahkan primitive seed tersebut ke tugas BE yang jelas. Pisahkan perubahan header milik ARC dan perubahan transaksi milik BE. Verifikasi fresh seed menghasilkan nama, iso_based, satu default, event versi baru, dan pembacaan tanpa seleksi tanggal.

- id: F6
  severity: medium
  rule: L174; L234; feature-plan Files
  path: docs/plans/2026-12-09-qc-sampling-standard-simplify.md:57
  evidence: T10 mengganti tuple plan key dengan slug, version_number, name, dan is_default. Tes terdampak apps/api/src/test/qc/sampling-standard/sampling-plan.calc.test.ts:118–119 masih mewajibkan perubahan document_code/revision mengubah key. Berkas ini tidak disebut dalam tugas perubahan, dan perintah T10 hanya menjalankan direktori Incoming. Daftar type error T6 tidak menjamin perubahan assertion perilaku ini.
  fix: Beri sampling-plan.calc.test.ts tugas pemilik eksplisit. Ganti kasus sensitivitas document_code/revision dengan kasus name/default, lalu jalankan berkas tersebut pada verifikasi perubahan kalkulasi.

- id: F7
  severity: medium
  rule: feature-plan Task rule 1
  path: docs/plans/2026-12-09-qc-sampling-standard-simplify.md:57
  evidence: Layer T10 secara eksplisit tertulis service, endpoint. Satu tugas ini mengubah kalkulasi/read service serta route/controller endpoint baru. Ini melanggar aturan satu tugas, satu commit, satu layer.
  fix: Pisahkan perubahan kalkulasi/read service dari endpoint. Tetapkan dependency, tes, skill, dan verifikasi masing-masing. Pertahankan satu track BE.

- id: F8
  severity: low
  rule: feature-plan Verification; testing-policy Bounded execution
  path: docs/plans/2026-12-09-qc-sampling-standard-simplify.md:51
  evidence: Verification T4 menetapkan cwd apps/api, lalu menulis “Then cd packages/shared”. Dari cwd itu, packages/shared tidak ada. Sesudah cd tersebut, perintah --cwd packages/shared juga memerlukan root repository agar path benar.
  fix: Nyatakan cwd setiap blok. Gunakan perintah bun run --cwd packages/shared dari root, atau tulis perpindahan direktori kembali secara eksplisit.

- id: F9
  severity: low
  rule: L227
  path: docs/plans/2026-12-09-qc-sampling-standard-simplify.md:87
  evidence: N2 menyebut berkas seed tanpa nomor baris. N6 pada baris 99–101 hanya menyebut nama term tanpa path:line. Keduanya belum memenuhi syarat kutipan present code yang diminta untuk setiap catatan. Kutipan N1:2, N3:56–71, N4:306–309, dan N5:117 cocok dengan sumber saat ini.
  fix: Tambahkan kutipan seed header/pemanggil dan primitive penulisnya pada N2. Tambahkan docs/product-context.md:56–69 pada N6.

- id: F10
  severity: medium
  rule: L055; docs/product-context.md Domain Vocabulary
  path: docs/plans/2026-12-09-qc-sampling-standard-simplify.md:99
  evidence: N6 membatasi perubahan term T19 pada daftar yang tidak mencakup Kepala QC. Namun docs/product-context.md:69 mendefinisikan Kepala QC sebagai pemegang qc:sampling-standard:manage. Setelah key itu dihapus, definisi kanonis tersebut menjadi salah.
  fix: Tambahkan Kepala QC ke cakupan N6/T19. Ubah definisinya mengikuti read/write/publish dan otorisasi pilihan standar yang disetujui.

- id: F11
  severity: low
  rule: docs/ai-development-flow.md §7
  path: docs/plans/2026-12-09-qc-sampling-standard-simplify.md:140
  evidence: Ledger DESIGN r1 mencatat REVISE dengan 4 high dan 8 medium, tetapi Exit bernilai 0. DESIGN r2 mencatat 4 medium dengan Exit 0. Stage memakai “review DESIGN r1/r2/r3” dan Task berisi tanda kosong. §7 meminta Stage review-<STAGE>, nomor round pada Task, dan jumlah temuan high/medium pada Exit.
  fix: Normalisasi ketiga baris review menjadi review-DESIGN dengan Task 1, 2, 3. Catat Exit 12, 4, 0 sesuai hasil masing-masing round.

Coverage: SHA 52bd6ca09; seluruh plan dan module docs; delta a035486f9..52bd6ca09; BR1–BR20, AC1–AC33, AB1–AB12; feature-plan dan plan-checks; ownership docs/team.md; flow §6.2, §6.3, §7; katalog backend/frontend; Screen Patterns docs/DESIGN.md; script/glob tes API, shared, dan web; grep manage key, samplingStandardManage, is_active, effective_from; sumber N1–N6. T4 tetap satu commit tanpa route, menyebut typecheck kedua app, dan mempertahankan effective_from required. Migration test berada pada BE sesuai ownership. Tidak ditemukan konflik path produksi antartrack atau pipe tambahan dalam sel tugas.
Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Bukti runtime, hasil migrasi, serta type error hand-off T6 belum tersedia karena implementasi belum dimulai.

## Dispositions

| Finding | Disposition | Change |
|---|---|---|
| F1 | accepted | T10 runs only the API type check; T21 runs both app type checks after the merges; note under the table |
| F2 | accepted | T16 lists and runs the Incoming service, queries, hook, and mutation tests; T17 runs `sidebar.permissions.test.ts` with `test:logic` |
| F3 | accepted | N8 and N9 name the UI case and rendered value of AC1, AC2, AC6, AC8, AC9, AC19, AC23, AC32 |
| F4 | accepted | N7 splits AC5, AC11, AC12, AC33, AB7, AB9 clauses, adds payload conflict, actor scope, parallel identical requests, and the `effective_from` creation date; N1 adds stored plans and old dates to the migration test |
| F5 | accepted | New T7 (contract adoption) owns `sampling-standard-seed.shared.ts:61-91`; the seed-data file does not change (N2) |
| F6 | accepted | T11 owns `sampling-plan.calc.test.ts` and replaces the cases at :118-119 |
| F7 | accepted | Old T10 split into T11 (calculation, service read) and T12 (endpoint) |
| F8 | accepted | T4 names the directory of each command block; shared tests run with `bun run --cwd packages/shared test` from the root |
| F9 | accepted | N2 and N6 cite path:line |
| F10 | accepted | N6 adds "Kepala QC" (:69) and "Tidak berlaku" (:67); T21 greps the removed key |
| F11 | accepted | Ledger review rows use `review-<STAGE>`, the round in Task, verdict and high/medium count in Exit |

Task numbers moved: T1–T26 (BE T7–T15, FE T16–T20, records T21–T22, QA T23–T26).

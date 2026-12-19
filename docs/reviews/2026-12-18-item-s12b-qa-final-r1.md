# Item S12b — QA final review r1

Reviewed SHA: f69909387 · agy (Gemini) effort high, plan mode, read-only checkout · Verdict: REVISE

Verdict: REVISE
Summary: **[Certain]** Cakupan AC24–AC27, AC32, AC33, AB4, Q23, Q24, catatan Rollout S12b, dan keamanan bukti (tanpa reset produksi, tanpa rahasia/token/nama orang di teks bukti, dan severitas hanya `low`) sebagian besar terpenuhi, tetapi prasyarat gerbang QA belum lengkap: CODE review cabang tergabung (T30) belum dijalankan sebelum QA final review (T31). Selain itu, disposisi `t0-F1`/`t5-F3` pada `legacy-rows.ts` belum sepenuhnya berlaku, laporan QA masih memakai `Result: PENDING` pada mode `team` dengan `Head commit` dan status browser yang usang, bukti/state QA masih mengarah ke `/tmp`, beberapa baris white box kekurangan `path:line`/nama berkas tes serta fungsi berubah, dan `Execution Context`/ledger rencana belum lengkap.

Findings:
- id: F1
  severity: high
  rule: T30, T31
  path: docs/qa/2026-12-18-item-s12b.md:80
  evidence: Baris 80–81 menyatakan belum ada CODE review untuk cabang tergabung (`25c178c6d`); `docs/reviews/` hanya memuat CODE review per track (`code-be-r2.md`, `code-fe-r2.md`, `code-contract-r2.md`). Pada `docs/plans/2026-12-18-item-s12b-removal.md:39,76-77`, T30 mewajibkan `CODE branch review APPROVED` dan T31 (`QA final review APPROVED`) bergantung pada T30; perubahan gabungan termasuk T27 dan perbaikan Q1 (`a253ca504`) belum ditinjau.
  fix: Jalankan whole-branch CODE review oleh model family lain (`codex:gpt-6-luna high`), simpan catatan `APPROVED` di `docs/reviews/2026-12-18-item-s12b-code-branch-r<n>.md`, tambahkan barisnya ke ledger rencana, lalu perbarui bagian Security review di `docs/qa/2026-12-18-item-s12b.md:77-81`.
- id: F2
  severity: medium
  rule: BR14
  path: apps/api/src/test/fixtures/legacy-rows.ts:21
  evidence: Disposisi `t0-F1` dan `t5-F3` yang diterima (`docs/reviews/2026-12-18-item-s12b-code-be-r1.md:78,157-158,184`), ledger (`docs/plans/2026-12-18-item-s12b-removal.md:178`), BR14 (`docs/modules/item/release/README.md:130`), dan `docs/modules/item/release/data.md:126` membatasi `legacy-rows.ts` hanya untuk seed dan cleanup tanpa mengekspor delegate Prisma legacy mentah. Faktanya `legacy-rows.ts:21-30` masih mengekspor 10 delegate mentah (`legacyRm` sampai `legacyRmAnchorGroupItem`), dipakai untuk query baca `.findMany()`/`.count()` di `apps/api/src/test/purchase/receipt/receipt.legacy-reversal.test.ts:30,46,52`, `apps/api/src/test/purchase/receipt/receipt.routes.test.ts:170,401-402`, dan `apps/api/src/test/setup.reset.test.ts:131,133,292`, serta 3 ekspor (`legacyFgCategory`, `legacyRmCategory`, `legacyRmIssuance`) tidak dipakai sama sekali.
  fix: Ganti ekspor delegate mentah di `apps/api/src/test/fixtures/legacy-rows.ts:21-30` dengan fungsi seed/cleanup/inspeksi sempit (dan hapus 3 ekspor tak terpakai), atau perbarui BR14, `data.md` §5, catatan N8, dan disposisi `code-be-r1.md` bila ekspor delegate mentah memang diterima hingga S12d.
- id: F3
  severity: medium
  rule: L384
  path: docs/qa/2026-12-18-item-s12b.md:5
  evidence: Tiga ketidaksesuaian pada header dan Environment: (1) baris 6 memakai `Result: PENDING (QA final review)` pada `Team mode: team`, padahal `docs/qa/README.md:65` membatasi `PENDING` untuk mode `solo` saja; (2) baris 5 (`Head commit: 25c178c6d`) dan baris 31 (`Run on head 25c178c6d`) tertinggal dari commit perbaikan Q1 dan eksekusi browser BB13–BB15 (`a253ca504`, `docs/plans/2026-12-18-item-s12b-removal.md:187`), melanggar L384 (`docs/qa/template.md:8`); (3) baris 23–24 menyatakan `Browser phase: not run by QA` dan `Servers stay running`, bertentangan dengan BB13–BB15 (`:48-50`), Sign-off (`:91`), dan ledger (`:187`: `servers stopped after the run`).
  fix: Perbarui `Head commit` dan baris 31 ke commit kode terakhir yang diuji, selaraskan baris 23–24 dengan eksekusi browser yang sudah selesai serta server yang telah dihentikan, dan ubah `Result` menjadi `PASS` dengan `Sign-off` bernama dan bertanggal setelah CODE branch review `APPROVED` dan temuan ditutup.
- id: F4
  severity: medium
  rule: L208
  path: docs/qa/2026-12-18-item-s12b.md:36
  evidence: BB1 (`:36`) menunjuk `seed log /tmp/item-s12b/qa/seed.log` sebagai bukti, dan Environment (`:23-24`) menyimpan `browser.md` serta `pids` di `/tmp/item-s12b/qa/`. Ini melanggar `docs/qa/README.md:35` (L208) yang mewajibkan penyimpanan harness, state, dan bukti QA di bawah `.design-board/qa/<topic>/`, bukan `/tmp`.
  fix: Pindahkan `seed.log` dan `browser.md` (serta state non-rahasia QA lainnya) ke `.design-board/qa/item-s12b/` dan perbarui path pada `docs/qa/2026-12-18-item-s12b.md:23-24,36`.
- id: F5
  severity: medium
  rule: L508
  path: docs/qa/2026-12-18-item-s12b.md:60
  evidence: (1) WB2 (`:60`) mencantumkan tiga lokasi kode tanpa nomor baris dan memakai elipsis path (`.../stock-opname/plan/plan.service.ts`, `.../transfer/internal/transfer.shared.ts`), melanggar `docs/qa/README.md:48,55` (lokasi aktual: `stock-opname.shared.ts:290-303` yang bahkan tidak memiliki pemanggil di `apps/api/src/`, `plan.service.ts:198-200`, `transfer.shared.ts:546-547,575-577`; baris allowlist adalah `:50-52`, bukan `:49-52`); (2) WB6 (`:64`) menyebut direktori `apps/api/src/test/sheet-failure-cleanup/` alih-alih berkas tes `apps/api/src/test/sheet-failure-cleanup/processor.test.ts:128`, dan tidak mencantumkan `apps/api/src/queues/sheet-failure-cleanup.processor.ts:49-56` di kolom Code location; (3) bagian White box belum mencakup beberapa jalur kode berubah S12b (`docs/qa/README.md:41,46`): pemindahan route channel (`apps/api/src/modules/application/item/issuance/channel/channel.route.ts:17-53`, T9), penolakan ubah transfer LEGACY (`transfer-item.shared.ts:21`, diuji BB7 tanpa baris WB), dan penghapusan key legacy di `@erp/shared` (`packages/shared/src/rbac/permissions.ts`, T26/`data.md` §6).
  fix: Tulis path penuh beserta `:line` pada WB2, ganti direktori di WB6 menjadi `apps/api/src/test/sheet-failure-cleanup/processor.test.ts` (tambah `sheet-failure-cleanup.processor.ts:49-56` di Code location), dan tambahkan baris WB untuk route channel, penolakan tulis transfer LEGACY, serta penghapusan key di `@erp/shared`.
- id: F6
  severity: medium
  rule: T31
  path: docs/plans/2026-12-18-item-s12b-removal.md:137
  evidence: (1) `Execution Context` (`:137-140`) masih meninggalkan `Contract SHA`, `Fork SHA`, `Base commit`, dan `Environment per track` bernilai `PENDING`, padahal Contract SHA `24b23a7ad` sudah tercatat di ledger `:158` (`docs/ai-development-flow.md:420`); (2) ledger belum memiliki baris `self-review QA` (wajib oleh T31 `:77` dan `docs/team.md:102`) maupun baris ber-Stage `qa` yang menyebut laporan QA dan hasilnya (`docs/ai-development-flow.md:531`); (3) baris ledger `:186` menulis `WB1–WB9 PASS` padahal laporan QA memuat `WB1–WB10` (`docs/qa/2026-12-18-item-s12b.md:59-68`); (4) baris `:176` dan `:177` menduplikasi `review-CODE be r1`, sedangkan `T13` dan `T25` tidak memiliki baris ledger.
  fix: Isi empat bidang `PENDING` di `Execution Context` (`:137-140`), hapus duplikasi baris `:176-177`, perbaiki `WB1–WB9` menjadi `WB1–WB10` pada `:186`, lengkapi baris `T13`/`T25` bila tersedia, serta tambahkan baris `self-review QA` dan `qa` saat T31 selesai.
- id: F7
  severity: low
  rule: H06
  path: docs/modules/item/release/README.md:305
  evidence: (1) Rollout note 1 (`README.md:305`) mencakup `/inventory/*` dan pemindahan `/item/issuance/channels`, tetapi melewatkan penghapusan endpoint `/master/fg-category` dan `/master/rm-category` yang disebut breaking (H06) di ringkasan rencana (`docs/plans/2026-12-18-item-s12b-removal.md:25`) dan diuji 404 di BB3 (`docs/qa/2026-12-18-item-s12b.md:38`); (2) `AB4` (`README.md:190`) masih berstatus `planned` walau `BR15` (`:131`) sudah `implemented (S12b)`; (3) `docs/modules/item/release/data.md:5` dan `docs/modules/item/release/flow.md:5` masih menyebut `S12a implemented (QA pending) ... S12b–S12d designed`, tidak selaras dengan `README.md:5`.
  fix: Tambahkan `/master/fg-category` dan `/master/rm-category` ke Rollout note 1 (`README.md:305`), ubah status `AB4` (`README.md:190`) menjadi `implemented (S12b)`, dan selaraskan baris `Status` di `data.md:5` serta `flow.md:5` dengan `README.md:5`.
- id: F8
  severity: low
  rule: -
  path: docs/qa/2026-12-18-item-s12b.md:48
  evidence: (1) Baris 48–50 menutup backtick sebelum nama berkas tangkapan layar (`` `.design-board/qa/item-s12b/browser/`BB13a–e.png ``, `BB14a–c.png`, `BB15a.png, BB15b.png`); (2) `docs/reviews/2026-12-18-item-s12b-fe-security.md:19` menulis `POST, PUT, and DELETE`, padahal `apps/api/src/modules/application/item/issuance/channel/channel.route.ts:42` memakai `PATCH`.
  fix: Masukkan nama berkas penuh ke dalam span kode di `docs/qa/2026-12-18-item-s12b.md:48-50` dan ubah `PUT` menjadi `PATCH` di `docs/reviews/2026-12-18-item-s12b-fe-security.md:19`.

Coverage: Membaca penuh `docs/qa/README.md`, `docs/qa/template.md`, `docs/qa/2026-12-18-item-s12b.md`, `docs/qa/2026-12-17-item-s12a.md` (pembanding konvensi), `docs/plans/2026-12-18-item-s12b-removal.md`, `docs/modules/item/release/README.md`, `docs/modules/item/release/data.md`, `docs/modules/item/release/flow.md`, `docs/architecture/0031-item-release-migration.md`, `docs/team.md`, `docs/ai-development-flow.md`, serta seluruh catatan review S12b di `docs/reviews/2026-12-18-item-s12b-*`. Memverifikasi setiap lokasi kode dan judul tes persis pada WB1–WB10 di `frozen-legacy-tables.arch.test.ts`, `stock-opname.shared.ts`, `plan.service.ts`, `transfer.shared.ts`, `stock-opname.legacy-history.test.ts`, `transfer.legacy-history.test.ts`, `receipt.service.ts`, `receipt.legacy-reversal.test.ts`, `receipt.routes.test.ts`, `stock-document.service.ts`, `stock-document.service.test.ts`, `warehouse.service.ts`, `warehouse.item-stock-guard.test.ts`, `legacy-repeatable-jobs.cleanup.ts`, `worker.ts`, `legacy-repeatable-jobs.test.ts`, `sheet-failure-cleanup.processor.ts`, `sheet-failure-cleanup/processor.test.ts`, `20261218120000_remove_legacy_permission_keys/migration.sql`, `remove-legacy-permission-keys.migration.test.ts`, `item-stock.migration.test.ts`, `prisma/seed.ts`, `item-seed.test.ts`, `channel.route.ts`, `channel.routes.test.ts`, `category.route.ts`, `sidebar.config.ts`, `legacy-rows.ts`, `config/queue.ts`, `docs/product-context.md`, `docs/modules/inventory/README.md`, `docs/modules/forecast/README.md`, `docs/modules/forecast/paired-fg-stock/README.md`, `docs/modules/qc/handover-to-fg/README.md`, `docs/testing/fg-paired-rm-fe-uit.md`, dan `docs/testing/large-data-benchmark.md`. Memeriksa keberadaan rahasia, token, dan nama orang pada laporan QA dan seluruh catatan review di repo.
Limitations: Tidak menjalankan perintah `git`, `bun test`, gate, atau pemeriksaan runtime sesuai instruksi read-only, sehingga hash commit `f69909387` dan hasil eksekusi tes tidak diverifikasi langsung. Direktori `.design-board/qa/item-s12b/` (skrip harness, berkas JSON `evidence/BB*.json`, dan tangkapan layar `browser/BB13–BB15`) tidak tersedia di checkout read-only ini (di-gitignore), sehingga isi klausa asersi tersimpan (L379) dan tangkapan layar tidak dapat diperiksa langsung.

## Dispositions

- F1 (high): accepted; the whole-branch CODE review runs after these fixes.
- F2 (medium): accepted in part. The reads in receipt.legacy-reversal, receipt.routes, and setup.reset tests prove rules still in force (Q24 refusal leaves legacy rows unchanged; the test reset clears frozen tables). Docs (BR14, data.md §5, plan N8) now allow read-back assertions of such tests through the one helper; the three unused exports are removed.
- F3–F8: accepted.

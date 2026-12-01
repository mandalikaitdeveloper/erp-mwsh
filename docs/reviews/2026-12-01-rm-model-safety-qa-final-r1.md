# QA final review, round 1

Reviewer: Codex `gpt-6.2-sol`, effort `high` (owner choice, 2026-12-01). Read-only Orca dispatch `ctx_a9d3489e1e53` in the
detached review worktree `mackerel-review` at `1e09ae06c`. `git status --short` was empty before and after the review.
Stage: QA final review (`.agents/prompt-review.md` → Team mode), solo mode, Full tier. Base `248b98294`.
Authors: code by Claude (T6–T12) and Codex (fix-2), QA report by Antigravity Gemini 4 Neon, reconciliation by Codex.
The reviewer marked its own commit `49c718577` where a finding touches it.

## Reviewer verdict as received

The reviewer answered in Indonesian. The text below is verbatim.

```text
Verdict: REVISE
Summary: [Certain] Saya meninjau QA final pada 1e09ae06c terhadap AC, BR, AB, kode, ledger, dan bukti tersimpan. BB24 dan BB26 mencatat PASS untuk cakupan yang lebih luas daripada yang diperiksa harness. Lengkapi bukti dan rekonsiliasi laporan sebelum meminta tanda tangan pemilik.

Findings:
- id: QF1
  severity: medium
  rule: T17 / docs/qa/README.md → Black box testing
  path: docs/qa/2026-11-30-rm-model-safety.md:70
  evidence: BB26 menyatakan kelima layar menampilkan empty state. browser-qa-results.json:741–747 merekam Materials dalam kondisi loading, terisi, 404, 403, dan 500. Hanya empat layar punya empty390Visible. Empty state Materials ada di apps/web/src/features/forecast/recipe/materials/components/material-allocations.tsx:35. Bukti HTTP BB-AC18B-REG juga hanya merekam status 400 dan pesan, sementara Expected BB26 menyebut BAD_REQUEST.
  fix: Uji Materials tanpa alokasi dan simpan bukti tampilnya empty state. Catat sumber bukti terpisah untuk kode BAD_REQUEST atau periksa kode itu di harness HTTP. Perbarui BB26, Q2, dan cakupan pada ledger T19.
- id: QF2
  severity: medium
  rule: T17 / AC19 a
  path: docs/qa/2026-11-30-rm-model-safety.md:68
  evidence: BB24 mengharapkan detail dan planning report memberi semua nilai AC1 dan AC2. blackbox-api-results.json:49–53 dan blackbox-api-harness.ts:354–359 hanya memeriksa Safety Stock dan Net Stock pada detail, serta Safety Stock dan Need Produce pada planning report. Urutan 500, 440 dan paginasi AC19 b cocok. Tes route di rm-forecast.routes.test.ts:411–442 mencakup nilai lengkap sebagai bukti otomatis terpisah.
  fix: Periksa dan catat source_need, Safety Stock, Net Stock, current_stock, total_demand, dan need_produce untuk kedua respons HTTP. Atribusikan bukti tes route secara eksplisit jika dipakai untuk bagian yang belum diperiksa oleh harness.
- id: QF3
  severity: medium
  rule: docs/qa/README.md → Findings and result / T19–T20
  path: docs/qa/2026-11-30-rm-model-safety.md:168
  evidence: Baris 6, 168, dan 171 adalah own commit (49c718577). Header dan QA sign-off masih menunggu browser checks. Checklist menyebut Q2 terbuka, sedangkan tabel pada baris 160 menutupnya. Ledger baris 237 menyebut hanya tanda tangan pemilik yang tersisa, padahal QF1 dan QF2 masih terbuka.
  fix: Selaraskan hasil, checklist, dan ledger dengan temuan yang masih terbuka. Setelah bukti lengkap, catat nama dan tanggal QA holder. Sisakan Result dan Black box sign-off PENDING untuk tanda tangan pemilik pada end stop.
- id: QF4
  severity: low
  rule: docs/qa/README.md → White box testing
  path: docs/qa/2026-11-30-rm-model-safety.md:131
  evidence: WB1 menyebut pengujian tiap kondisi, tetapi daftar tes melewatkan skenario tanpa M1 yang ada di recipe-bom.shared.test.ts:323. WB6 mengklaim rumus stok anggota anchor, tetapi kutipannya hanya menunjukkan pairedPlanningStock untuk PS1. Rumus anggota ada di rm-planning.source.shared.ts:265–275. WB9 mengutip pembacaan Work Order, tetapi pemetaan quantity ada di rm-forecast.mapper.utils.ts:194. WB12 mengutip route dan skema, tetapi pemanggilan logActivity ada di forecast.controller.ts:62.
  fix: Tambahkan lokasi dan judul tes yang membuktikan tiap klausa. Pakai path lengkap untuk nama file yang dipakai backend dan frontend.
- id: QF5
  severity: low
  rule: docs/qa/README.md → Black box testing and White box testing
  path: docs/qa/2026-11-30-rm-model-safety.md:41
  evidence: Prosa masih menyebut seluruh browser check PENDING; WB9 dan WB10 juga menyebut BB15 dan BB16 masih pending. Bukti Chromium ada pada kedua kasus. BB16 hanya mencatat redirect untuk T1, sedangkan AC13 meminta T1 diperiksa pada kolomnya. Tes komponen yang sudah ada untuk bagian itu berada di apps/web/src/test/forecast/rm/components/columns.test.tsx:403.
  fix: Perbarui status bukti BB15 dan BB16. Tautkan tes kolom T1 secara eksplisit dari BB16 dan beri label bahwa bukti T1 berasal dari tes komponen.
- id: QF6
  severity: low
  rule: docs/qa/README.md → Findings and result
  path: docs/qa/2026-11-30-rm-model-safety.md:161
  evidence: Pemicu FormulaHint di base columns.tsx:29, kontainer scroll di data.tsx:411, dan listener Radix 1.2.16 mendukung penyebab Q3. Namun harness baris 518 dan 550 memindahkan kolom ke viewport sebelum Tab, sehingga artefak tersimpan tidak merekam tooltip tertutup saat fokus menggulir tabel. Untuk Q4, base material-summary.tsx:13 memang tidak memberi batas lebar lokal; tooltip.tsx:47 tetap membatasi lebar berdasarkan ruang viewport. Screenshot T5 mengonfirmasi lebar hampir 1440px pada branch ini.
  fix: Cantumkan Q3 sebagai observasi manual dengan langkah dan buktinya, atau beri label bahwa penyebabnya disimpulkan dari kode. Untuk Q4, sebutkan batas lokal dan ruang viewport dengan tepat.
- id: QF7
  severity: low
  rule: AC13 / ui.md → Texts
  path: docs/modules/forecast/rm-model-safety/ui.md:110
  evidence: Ringkasan baris 35 dan 110 masih menyebut hanya satu teks Forecast FG yang berubah. Baris 115–116 dan 131–134 mencatat dua teks, T3 dan T6. README AC13 di baris 225 masih menyebut visual QA pending, sementara bukti browser BB16 tersedia.
  fix: Selaraskan ringkasan dengan T3 dan T6. Arahkan status verifikasi AC13 ke BB16 dan tes komponen T1.

Checks:
1. pass — Lima self-review ditemukan: SA be6a4ec67, ARC e952185cc, BE dc29a14f3→bf5ca763d, FE d3e8dd586→e0f60b8a5, QA 4d96932b7. Semua commit adalah leluhur HEAD.
2. partial — AC1–AC19 dan BR1–BR11 punya baris. AB1–AB3 dan AB5 punya bukti, dan AB4 N/A karena tanpa scope warehouse, outlet, atau client (README:244, BE security:172). AC19 a belum lengkap sebagai black box.
3. fail — BB1 S=80 memberi M1 440 dan total 1.160; BB5 dua Final memberi 0/160/720; BB6 memberi 220/80, 440/160, 1.160 dan −160; BB15 cocok pada 160/840/600 dan tombol tersembunyi; BB16 cocok untuk T2–T6 dan redirect T1; BB17 memberi 0/120/190/190 dan total 660; BB19 cocok pada 440 dan redirect. BB26 hanya cocok sebagian (QF1).
4. partial — Lokasi WB1–WB12 dapat ditelusuri di 1e09ae06c. WB6, WB9, dan WB12 perlu lokasi tambahan untuk sebagian klaimnya.
5. partial — Q1 closed didukung dua verdict. Q2 harus mencerminkan gap BB26. Mekanisme Q3 dan konfigurasi lebar Q4 ada di base; screenshot mendukung Q4 pada branch ini.
6. pass — Kedua bukti berstatus PASS. SHA dan hasil re-review track serta scan integrasi cocok dengan ledger baris 188, 192, 194, 208, 214, 222, dan 226.
7. fail — Chromium 159, empat hasil harness dan 38 screenshot tersedia, terpisah dari jsdom. Cakupan PASS yang dinyatakan untuk BB24 dan BB26 melampaui assertion yang tersimpan.
8. fail — Baris 6, 168, dan 171 masih menyebut browser QA sebagai pending, bertentangan dengan baris 160. Tanda tangan pemilik pada baris 172 tetap PENDING.

Coverage: Laporan QA, QA README, README modul BR1–BR11/AC1–AC19/AB1–AB5, ui.md T1–T6, plan T17–T20 dan ledger, serta 23 catatan DESIGN/PLAN/CODE/security. Saya memeriksa diff 248b98294..1e09ae06c untuk jalur yang dikutip, perubahan tes fe62ac6fc, rekonsiliasi 49c718577, kedua JSON, kedua harness, dan screenshot T5. Semua 38 path screenshot tersedia.

Limitations: Review read-only. Saya tidak menjalankan tes atau gate. Hitungan suite dan gate historis berasal dari catatan eksekusi dan ledger karena log mentah terpisah tidak disertakan. Saya tidak mereproduksi perilaku Q3 di Chromium pada base.
```

## Dispositions

The coordinator (claude:opus-5-5) checked each finding against the saved evidence before it accepted it.

| ID | Severity | Disposition | Evidence and owner |
|---|---|---|---|
| QF1 | medium | accepted | `browser-qa-results.json` → `screen3_materials` has no empty-state check; four screens have `empty390Visible`. `BB-AC18B-REG` records status and message only. Fix dispatch to the QA executor (Gemini, `ctx_64c088cedcde`): browser check of the Materials empty state and the error code of the BR11 response |
| QF2 | medium | accepted | `BB-AC19A` actual records `detail(ss, net)` and `report(ss, need)` only. Same fix dispatch: assert all six values in both HTTP responses |
| QF3 | medium | accepted | QA report lines 6, 168 and 171 still wait for browser checks; the checklist contradicts the Q2 row. Ledger row `self-review QA` (`1e09ae06c`) said only the owner signature remained; a new ledger row supersedes it, because ledger rows are append-only. Same fix dispatch for the report. Solo mode: the QA holder is the owner, so the QA sign-off and the black box sign-off stay PENDING for the owner at the end stop (`docs/qa/README.md` → Findings and result) |
| QF4 | low | accepted | White box citations need the cited tests and locations. Same fix dispatch |
| QF5 | low | accepted | QA report line 41 and WB9, WB10 still say pending. Same fix dispatch, with the T1 column test labeled as component test evidence |
| QF6 | low | accepted | The saved harness scrolls the column into view before Tab, so no artifact shows Q3. Same fix dispatch: reproduce Q3 or label it as inferred from code, and reword Q4 |
| QF7 | low | fixed in `c99947aaa` | Coordinator, as the doc author: `ui.md:35` now says two texts, `ui.md:110` names T3 and T6, and README AC13 points to BB16 and `columns.test.tsx:403`. Round 2 reviews this module docs delta (POLICY manual merge rule, item 3) |

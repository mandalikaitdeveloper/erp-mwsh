# Item master — PLAN review r2

- Reviewed commit: `c632f3857`
- Reviewer: Codex CLI 0.169.0, model `gpt-6.1-sol`, effort high, `codex exec -s read-only`
- Author: Claude Code, `claude-opus-5-5`

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Sembilan finding r1 tertutup; lima masih terbuka sebagian. Empat finding baru ditemukan. Sisa terbuka: tujuh medium, dua low; keputusan DESIGN tetap dipertahankan.

Findings:

- id: F1
  severity: medium
  rule: feature-plan Verification; flow §6.2; N1
  path: docs/plans/2026-11-15-item-master.md:33
  evidence: STILL OPEN sebagian. Batas kontrak T20 kini benar, tetapi T3 menjalankan seluruh `src/test/inventory/fg/`, termasuk builder milik T6. `builder.service.ts:84` membuat FG lama; baris 101 memasukkan forecast param. Setelah retarget T1, FK param membutuhkan role row baru. Tes tersebut belum dapat hijau pada T3. Checklist impact baris 19 dan 72 juga masih mewajibkan gate penuh sebelum slice berikutnya.
  fix: Gunakan filter tes sesuai tahap kesiapan kode. Jadwalkan tes lintas modul setelah dependensinya tersedia. Selaraskan phase gate checklist dengan N1 sebelum eksekusi.

- id: F2
  severity: high
  rule: H01, H06, H07; ownership
  path: docs/plans/2026-11-15-item-master.md:31
  evidence: CLOSED. T1 kini mencakup kontrak forecast, outlet, purchase, QC, stock-condition, dan tesnya. Ownership backend mencakup shared; pengecualian frozen dinyatakan.
  fix: Tidak diperlukan.

- id: F3
  severity: medium
  rule: feature-plan dependency; orchestrator O5–O7
  path: docs/plans/2026-11-15-item-master.md:49
  evidence: CLOSED. T19 bergantung pada T10 dalam worktree backend serial yang sama. Frontend baru fork setelah T20.
  fix: Tidak diperlukan.

- id: F4
  severity: medium
  rule: ownership; T05
  path: docs/plans/2026-11-15-item-master.md:31
  evidence: CLOSED. T1 memiliki `qc-destination-kind.migration.test.ts` dan `setup.reset.test.ts`; N4 mengulang kepemilikan tersebut.
  fix: Tidak diperlukan.

- id: F5
  severity: medium
  rule: IM1b; FF02; FQ01
  path: docs/plans/2026-11-15-item-master.md:51
  evidence: CLOSED untuk cakupan r1. T21 memiliki schema/converter FG dan RM, builder schema, `step-product.tsx`, serta helper error. T22 memiliki builder components.
  fix: Tidak diperlukan.

- id: F6
  severity: medium
  rule: IM3, IM5; H01; FD01
  path: docs/plans/2026-11-15-item-master.md:15
  evidence: CLOSED. Method dan path RM status dikunci. T1 memiliki request schema; T4 memiliki implementasi, tes permission, dan race; T23 memiliki aksi UI.
  fix: Tidak diperlukan.

- id: F7
  severity: medium
  rule: E01; T01
  path: docs/plans/2026-11-15-item-master.md:68
  evidence: CLOSED untuk kasus r1. N7 menetapkan status dan kode role aktif, role terakhir, removal guard, serta fractional obligation. T5 mengaitkan assertion dengan N7.
  fix: Tidak diperlukan. Kesalahan kecil pada kode fragrance dilaporkan sebagai F18.

- id: F8
  severity: medium
  rule: Verification; FQ01
  path: docs/plans/2026-11-15-item-master.md:54
  evidence: CLOSED. T24 menjalankan tes FG stock melalui `test:ui` dan `test:logic`. T11 mencantumkan root forecast tests yang sebelumnya terlewat.
  fix: Tidak diperlukan.

- id: F9
  severity: medium
  rule: AC8; IM-INT-C01; IM-RMF-C03; IM-RMF-W05
  path: docs/plans/2026-11-15-item-master.md:30
  evidence: STILL OPEN sebagian. T0 sudah mendahului T1, tetapi hanya menetapkan fixture deterministik. Checklist baris 320 meminta baseline Recommendation pada copy produksi. Baseline integrasi T0 juga tidak menyebut PO list/detail. Endpoint tersebut membaca RM slug, barcode, dan category (`apps/api/src/modules/integration/purchase-order/purchase-order.service.ts:24,85`), yang terdampak penggabungan.
  fix: Tambahkan baseline Recommendation pada copy produksi serta PO list/detail sebelum T1. Simpan data sensitif di luar repo; catat hash dan perbandingan setelah migrasi.

- id: F10
  severity: medium
  rule: module-documentation; IM-DOC-W02
  path: docs/plans/2026-11-15-item-master.md:55
  evidence: STILL OPEN sebagian. Folder FG dan anchor-group sudah tercakup, tetapi integration dan purchase belum dimiliki T25. Contoh operasional: `docs/modules/integration/stock-document/flow.md:84` masih memeriksa `fg_stocks`, yang akan membeku. `docs/modules/purchase/wo-single-approval/README.md:184` masih menetapkan syarat pasangan FG.
  fix: Tambahkan seluruh dokumen aktif terdampak ke T25 dan ownership docs. Perbarui query operasional serta aturan pasangan menjadi aturan role.

- id: F11
  severity: medium
  rule: feature-plan Task rules, REQUIRED SKILL
  path: docs/plans/2026-11-15-item-master.md:38
  evidence: STILL OPEN sebagian. Skill export/print sudah ditambahkan pada tugas sebelumnya. Namun T8 memindahkan seluruh issuance beserta report tanpa `export-csv` dan `print-report`. Endpoint terkait ada di `apps/api/src/modules/application/inventory/issuance/fg/issuance.route.ts:22,29,36,43`.
  fix: Tambahkan kedua skill pada T8. Verifikasi output, permission, header SKU, batas baris, dan escaping yang terdampak.

- id: F12
  severity: medium
  rule: ownership; orchestrator O6; flow §7
  path: docs/plans/2026-11-15-item-master.md:127
  evidence: CLOSED. Backend dan frontend memiliki path security evidence berbeda. Review records serta ledger dimiliki orchestrator, dengan kedua security files dikecualikan.
  fix: Tidak diperlukan.

- id: F13
  severity: low
  rule: D07
  path: docs/plans/2026-11-15-item-master.md:55
  evidence: CLOSED. T25 kini memiliki katalog `backend-dev-flow/references/rules.md`, detail `rules/data.md`, dan skill database.
  fix: Tidak diperlukan.

- id: F14
  severity: low
  rule: D02; D09; T09
  path: docs/plans/2026-11-15-item-master.md:64
  evidence: STILL OPEN sebagian. N6 menetapkan review dan EXPLAIN untuk enam tugas, tetapi melewatkan T19. T19 menambah penggabungan live catalog dan tombstone, filter, serta keyset sebelum limit (`api.md:73`). Query baru tersebut belum mendapat verifikasi rencana query atau catatan keterbatasan helper.
  fix: Perluas N6 ke seluruh list/detail query terdampak, termasuk T19. Gunakan `EXPLAIN ANALYZE` sesuai aturan detail D02/T09.

- id: F15
  severity: medium
  rule: IM1b; FT02; FD01; feature-plan coverage
  path: docs/plans/2026-11-15-item-master.md:51
  evidence: NEW. Verifikasi SKU belum mencakup header dan preview import. `apps/web/src/features/inventory/fg/import/import.schema.ts:12,24` menyimpan `"CODE"` dan DTO lokal `code`. Preview membacanya pada `components/sections/preview-section.tsx:108`. Mirror lokal ini dapat tetap lolos typecheck ketika backend mengirim `sku`. RM wizard juga masih menampilkan “Barcode” pada `rm/import/components/index.tsx:197`.
  fix: Tetapkan perubahan import schema, preview, dan header dalam tugas frontend. Gunakan DTO/header shared, lalu verifikasi payload preview SKU dan visual kedua import screen.

- id: F16
  severity: medium
  rule: H01; H06; FD01; flow.md QC handover BR2
  path: docs/plans/2026-11-15-item-master.md:65
  evidence: NEW. N8 mengizinkan removed pair fields menjadi pembacaan aman terhadap `undefined`, tetapi kontrak penggantinya belum dikunci. PO memakai `paired_fg` untuk menawarkan gudang FG (`apps/web/src/features/purchase/po/components/form/po-destination.ts:7`). PO detail juga membawa field tersebut (`packages/shared/src/purchase/po/po.schema.ts:327`). Mengosongkannya membuat item dual-role kehilangan pilihan gudang FG.
  fix: Kunci field pengganti berbasis active FG role pada T1, termasuk PO detail. Tetapkan mapper backend dan konsumsi frontend. Tambahkan verifikasi create/edit PO untuk item dual-role dan RM-only.

- id: F17
  severity: medium
  rule: ownership; E03; T01; IM-MST-W03
  path: docs/plans/2026-11-15-item-master.md:39
  evidence: NEW. T9 melewatkan `master/unit/unit.service.ts`. Delete dan bulk delete masih menghitung `finishGoods` serta `rawMaterials` pada baris 135 dan 164. Unit yang hanya dipakai item baru tidak terdeteksi guard. Relasi lama tetap tersedia, sehingga catch-all compile fixes T20 tidak menangkapnya. Tes sekarang juga hanya membuat FG lama (`src/test/master/unit/unit.service.test.ts:100`).
  fix: Tambahkan unit service ke T9. Adaptasikan guard terhadap referensi item dan frozen references yang masih berlaku. Uji delete/bulk delete untuk unit yang hanya dipakai item baru.

- id: F18
  severity: low
  rule: E01; T01
  path: docs/plans/2026-11-15-item-master.md:82
  evidence: NEW. N7 menyatakan `ForbiddenError` tanpa kode. Implementasinya selalu memakai default `FORBIDDEN` (`apps/api/src/lib/errors.ts:31`). Kontrak assertion dan pemetaan error frontend menjadi tidak akurat.
  fix: Ganti entri N7 menjadi `FORBIDDEN`, status 403.

Coverage: Commit `c632f3857f62de9cf483f1f9cb0f803b932de444`; review r1 beserta disposisinya; AGENTS.md, CLAUDE.md, product context, flow §2/§5/§6/§7; seluruh lima module docs; seluruh plan T0–T25, N1–N8, ownership, coverage, Execution Context, ledger; seluruh impact checklist §0–§7; ADR 0006. Ditelusuri IM1–IM23 termasuk IM1a/IM1b, AC1–AC17, AB1–AB15; AB4 n/a sesuai desain. Diperiksa feature-plan, orchestrator O3–O7, katalog backend/frontend, testing policy, serta checklist auth/security/review terkait. Path checklist ditelusuri dengan rg; package scripts dan partisi Vitest diperiksa terhadap filter verifikasi. Kode pendukung diperiksa pada builder, ledger, unit, import frontend, PO destination, shared contracts, dan integrasi.

Limitations: Review statis PLAN; tanpa perubahan file, tes, gate, migrasi, atau akses database. Baseline runtime dan data produksi belum diverifikasi. RTK.md tidak tersedia pada commit target. CodeGraph MCP tidak tersedia; CLI tidak menyediakan `explore`, sehingga penelusuran memakai git/rg. HEAD tetap cocok; working tree bersih.
## Dispositions (author)

Closed by the reviewer: F2, F3, F4, F5, F6, F7, F8, F12, F13.

| ID | Sev | Disposition | Fix |
|---|---|---|---|
| F1 | medium | accepted | T3 runs only FG master tests (builder, import, sheet, stock in T6 and T7; `paired-rm/` in T5); checklist §0 rule 6 aligned with N1 |
| F9 | medium | accepted | T0 adds PO list and detail baselines and a copy-of-production baseline kept under `/tmp/item-master/baseline-prod/` (never committed), with hashes in the ledger |
| F10 | medium | accepted | T25 owns `docs/modules/integration/` and `docs/modules/purchase/` |
| F11 | medium | accepted | T8 gains `export-csv` and `print-report` with a SKU header check |
| F14 | low | accepted | N6 covers T8 and T19 and uses `EXPLAIN ANALYZE` |
| F15 | medium | accepted | T21 replaces the local import mirrors with the shared DTO; T22 and T23 own the import previews with visual checks |
| F16 | medium | accepted | T1 replaces PO `paired_fg` with `fg_role`; T16 maps it; T24 `po-destination.ts` reads it; verification for dual-role and RM-only items |
| F17 | medium | accepted | T9 owns `master/unit/unit.service.ts` delete guards with a test |
| F18 | low | accepted | N7 uses `FORBIDDEN` |

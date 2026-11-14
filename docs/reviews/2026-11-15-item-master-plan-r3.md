# Item master — PLAN review r3

- Reviewed commit: `05e48c7ce`
- Reviewer: Codex CLI 0.169.0, model `gpt-6.1-sol`, effort high, `codex exec -s read-only`
- Author: Claude Code, `claude-opus-5-5`

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Tujuh temuan r2 tertutup; F1 dan F10 masih terbuka sebagian. Empat temuan baru ditemukan, sehingga enam medium masih terbuka. Keputusan DESIGN tetap dipertahankan.

Findings:
- id: F1
  severity: medium
  rule: feature-plan Verification; N1; flow §6.2
  path: docs/plans/2026-11-15-item-master.md:33
  evidence: STILL OPEN sebagian. Filter T3 masih menjalankan `prodev-guard.test.ts`. File tersebut mengimpor worker FG dan layanan Prodev, milik T6/T15 (`apps/api/src/test/inventory/fg/prodev-guard.test.ts:5`). T4 juga menjalankan seluruh folder RM, termasuk import worker. Tes worker membuat forecast param setelah membuat RM lama (`apps/api/src/test/inventory/rm/import/import.worker.test.ts:157`). Setelah retarget T1, parent role baru belum tersedia. N1 hanya mengizinkan typecheck lintas modul merah; Verification tes tetap harus hijau.
  fix: Audit seluruh filter T2–T19. Pisahkan tes campuran dan jalankan kasus integrasi setelah dependensi implementasinya tersedia. Pertahankan semua assertion pada checkpoint akhir.

- id: F9
  severity: medium
  rule: AC8; IM-INT-C01; IM-RMF-C03; IM-RMF-W05
  path: docs/plans/2026-11-15-item-master.md:30
  evidence: CLOSED. T0 kini mencakup Recommendation pada copy produksi serta PO list/detail sebelum T1. Baseline sensitif disimpan di luar repo, dengan hash dan perbandingan T13/T19.
  fix: Tidak diperlukan untuk temuan r2.

- id: F10
  severity: medium
  rule: module-documentation; IM-DOC-W02
  path: docs/plans/2026-11-15-item-master.md:55
  evidence: STILL OPEN sebagian. Integration dan purchase sudah tercakup. Namun T25 belum memiliki `docs/modules/forecast/README.md`, yang masih menetapkan `FAVOURITE` sebagai eligible pada baris 33. Baris 22 masih menyatakan paired-stock setting aktif. `docs/modules/inventory/rm-stock/README.md:70` juga masih merujuk Recommendation paired FG stock. Kedua dokumen berada di luar daftar T25.
  fix: Tambahkan kedua dokumen aktif tersebut ke T25. Audit dokumen terkait lainnya, lalu tandai aturan lama sebagai superseded sesuai desain.

- id: F11
  severity: medium
  rule: feature-plan Task rules; REQUIRED SKILL
  path: docs/plans/2026-11-15-item-master.md:38
  evidence: CLOSED. T8 kini memakai `export-csv` dan `print-report`. Verification mencakup header SKU.
  fix: Tidak diperlukan untuk temuan r2.

- id: F14
  severity: low
  rule: D02; D09; T09
  path: docs/plans/2026-11-15-item-master.md:64
  evidence: CLOSED. N6 kini mencakup T8 dan T19. Verifikasi menyebut `EXPLAIN ANALYZE`, penggabungan katalog/tombstone, filter, dan keyset.
  fix: Tidak diperlukan.

- id: F15
  severity: medium
  rule: IM1b; FT02; FD01
  path: docs/plans/2026-11-15-item-master.md:51
  evidence: CLOSED untuk lokasi yang dilaporkan pada r2. T21 mengganti mirror import master dengan DTO/header shared. T22/T23 memiliki preview dan pemeriksaan visual FG/RM.
  fix: Tidak diperlukan untuk temuan r2. Cakupan layar tambahan dilaporkan pada F20.

- id: F16
  severity: medium
  rule: H01; H06; FD01; QC handover BR2
  path: docs/plans/2026-11-15-item-master.md:31
  evidence: CLOSED. T1 mengunci pengganti `paired_fg` menjadi `fg_role`, termasuk kontrak PO. T16 memverifikasi detail PO. T24 memverifikasi pilihan gudang FG saat create/edit untuk dual-role dan RM-only.
  fix: Tidak diperlukan.

- id: F17
  severity: medium
  rule: E03; T01; IM-MST-W03
  path: docs/plans/2026-11-15-item-master.md:39
  evidence: CLOSED. T9 kini memiliki `master/unit/unit.service.ts`. Verification mencakup penolakan delete dan bulk delete untuk unit yang hanya dipakai item baru.
  fix: Tidak diperlukan.

- id: F18
  severity: low
  rule: E01; T01
  path: docs/plans/2026-11-15-item-master.md:82
  evidence: CLOSED. N7 kini memakai kode `FORBIDDEN`, status 403, sesuai default `ForbiddenError`.
  fix: Tidak diperlukan.

- id: F19
  severity: medium
  rule: feature-plan ownership; T01; T05; D06
  path: docs/plans/2026-11-15-item-master.md:31
  evidence: NEW. T1 menjalankan seluruh `test:migration`, tetapi hanya menamai dua tes migrasi terdampak. Tes lain memakai schema final dengan parent lama. Contoh: `apps/api/src/test/migration/rm-planning-notes.test.ts:46` memasukkan `raw_materials`, lalu baris 61 memasukkan note. FK note akan menunjuk `raw_material_details`, sehingga fixture tersebut gagal. Pola serupa ditemukan pada `prodev.test.ts:49`, `forecast-discontinue.test.ts:50`, `qc-incoming.migration.test.ts:75`, dan `supplier-material-currency.migration.test.ts:54`. T20 hanya menjanjikan compile fixes; SQL tersebut tetap valid secara TypeScript.
  fix: Milikkan adaptasi seluruh tes migrasi schema final kepada T1. Buat parent item/role dan perbarui assertion FK/delete. Pertahankan tes migrasi historis yang memakai schema terisolasi.

- id: F20
  severity: medium
  rule: IM1b; feature-plan coverage; L055
  path: docs/plans/2026-11-15-item-master.md:54
  evidence: NEW. Preview import stock RM belum mendapat perubahan label dan Verification. `apps/web/src/features/inventory/rm/stock/import/components/steps/preview.tsx:75` menampilkan “Barcode”; baris 108 membaca `row.barcode`. T23 hanya menamai import master RM; T24 hanya menamai stock FG. Preview issuance FG juga menyimpan label “Code” pada `apps/web/src/features/inventory/issuance/fg/import/components/preview-table.tsx:92`. Mechanical fixes N8 tidak menangkap literal label tersebut.
  fix: Tetapkan task untuk preview stock RM dan issuance terkait. Verifikasi field/header SKU, alias header lama, serta visual setiap layar terdampak.

- id: F21
  severity: medium
  rule: feature-plan Task rules; REQUIRED SKILL
  path: docs/plans/2026-11-15-item-master.md:51
  evidence: NEW. T21–T23 mengubah kontrak atau komponen import tanpa `import-pipeline`. Aturan skill mewajibkannya pada kedua track (`.agents/skills/feature-plan/SKILL.md:61`). T11 mengubah forecast reports tanpa `export-csv`/`print-report`. T12 juga melewatkan `print-report`, sementara recipe memiliki `/report/print` dan `/export/print` (`apps/api/src/modules/application/forecast/recipe/recipe.route.ts:22`).
  fix: Tambahkan skill lintas track pada task terkait. Sesuaikan Verification untuk round trip header, permission, batas baris, escaping, dan kontrak output terdampak.

- id: F22
  severity: medium
  rule: IM18; IM21; T01; feature-plan checklist L007
  path: docs/plans/2026-11-15-item-master.md:102
  evidence: NEW. Coverage IM18 hanya menunjuk T1 dan T17: mapping migrasi serta reversal dokumen lama. Belum ada Verification untuk lookup runtime melalui legacy slug. Skenario: pasangan F/R memakai slug berbeda; setelah merge, URL detail/edit dengan slug lama R harus tetap mengakses item F. RC5 membuktikan jumlah legacy refs, bukan penggunaan fallback oleh endpoint. Prioritas canonical slug dan penolakan collision saat create/edit juga belum mendapat assertion runtime eksplisit.
  fix: Tambahkan tes gagal terlebih dahulu pada T3/T4. Uji detail/mutasi melalui legacy slug, prioritas canonical, pemisahan sumber FG/RM, dan collision canonical terhadap legacy slug.

Coverage: Commit `05e48c7ce2dce58489d89bd38d5908f69f5925ab`; review r2 dan disposisinya; AGENTS.md, CLAUDE.md, product context, flow §2/§5/§6/§7. Seluruh lima module docs, ADR 0006, plan T0–T25/N1–N8, coverage, ownership, Execution Context, ledger, dan impact checklist §0–§7 diperiksa. Ditelusuri IM1–IM23, AC1–AC17, dan AB1–AB15; AB4 n/a sesuai desain. Diperiksa feature-plan, orchestrator O3–O7, katalog backend/frontend, detail data/testing, testing policy, serta skill api-engineer. Package scripts dan partisi Vitest dicocokkan dengan filter tes. Path checklist ditelusuri memakai rg; kode pendukung diperiksa pada import, Prodev guard, migrasi, reports, shared contracts, dan preview frontend.

Limitations: Review statis PLAN. Tanpa perubahan file, tes, gate, migrasi, browser, atau akses database. Baseline produksi dan perilaku runtime belum dibuktikan. RTK.md tidak ditemukan. CodeGraph MCP tidak tersedia; CLI menolak `explore`, sehingga penelusuran memakai rg dan pembacaan sumber. HEAD tetap cocok; working tree bersih.
## Dispositions (author)

Closed by the reviewer: F9, F11, F14, F15, F16, F17, F18.

| ID | Sev | Disposition | Fix |
|---|---|---|---|
| F1 | medium | accepted | Filters audited: T3 drops `prodev-guard.test.ts` (runs in T15 after T6); T4 runs only RM master and race tests (import, sheet, stock in T6 and T7) |
| F10 | medium | accepted | T25 owns `docs/modules/forecast/README.md`, `docs/modules/inventory/rm-stock/README.md`, and every `docs/modules/` hit of the old-rule grep |
| F19 | medium | accepted | T1 owns every final-schema migration test that uses old parents or FK targets (17 files named) |
| F20 | medium | accepted | T23 owns the RM stock import preview and RM stock summary; T24 owns both issuance import previews and the FG stock summary, with their tests and visual checks |
| F21 | medium | accepted | `import-pipeline` on T21–T23; `export-csv` and `print-report` on T11; `print-report` on T12 |
| F22 | medium | accepted | T3 and T4 test legacy slug lookup, canonical priority, source separation, and canonical versus legacy collisions (IM18, IM21) |

# Item master — PLAN review r1

- Reviewed commit: `016203e51`
- Reviewer: Codex CLI 0.169.0, model `gpt-6.1-sol`, effort high, `codex exec -s read-only`
- Author: Claude Code, `claude-opus-5-5`

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Plan `016203e51` belum siap dieksekusi. N1 bertentangan dengan contract lock dan checkpoint trek; cakupan kontrak, caller frontend, serta beberapa tes belum lengkap. Keputusan DESIGN tetap dipertahankan.

Findings:

- id: F1
  severity: high
  rule: G13, H07, flow §6.2, orchestrator O4–O7
  path: docs/plans/2026-11-15-item-master.md:48
  evidence: N1 mengizinkan API typecheck merah setelah contract SHA. Flow §6.2:240–242 mewajibkan API/web typecheck hijau sebelum SHA tersebut. Setiap fork juga memuat konsumen trek lain yang belum dipindahkan. Karena merge menunggu trek selesai, syarat gate penuh sebelum checkpoint setiap trek tidak dapat dipenuhi.
  fix: Susun ulang migrasi konsumen, fork, dan integrasi agar setiap checkpoint dapat hijau. Jika memerlukan pengecualian lifecycle, nyatakan eksplisit. Filter diagnostik dengan hitungan nol tidak membuktikan typecheck berhasil.

- id: F2
  severity: high
  rule: H01, H06, H07, IM3; feature-plan ownership
  path: docs/plans/2026-11-15-item-master.md:20
  evidence: T1 hanya mencakup kontrak inventory tertentu. Kontrak forecast, outlet, purchase, dan QC dalam checklist §3.2 tidak mempunyai pemilik perubahan. Contoh konkret: `packages/shared/src/outlet/safety-stock/safety-stock.schema.ts:18` masih menetapkan default `ACTIVE,FAVOURITE`; `forecast/settings/fg-option.schema.ts:16` memakai enum lama; `forecast/rm/rm-planning.schema.ts:113` mempunyai `paired_fg_stock`. Trek konsumennya dilarang menulis `packages/`.
  fix: Masukkan seluruh kontrak terdampak dan tesnya ke T1 serta ownership contract. Pertahankan kontrak frozen historis dan integrasi sesuai keputusan DESIGN.

- id: F3
  severity: medium
  rule: feature-plan dependency rules; orchestrator O5–O7
  path: docs/plans/2026-11-15-item-master.md:39
  evidence: T20 bergantung pada T10 dari `be-core`. Namun `be-ops` berangkat dari commit T2 menurut baris 122. Tidak ada langkah memasukkan T10 sebelum T20; merge trek baru dilakukan pada O7. Dependensi tercatat selesai tidak menyediakan kodenya dalam worktree.
  fix: Tempatkan T10 sebelum fork terkait, atau jadwalkan integrasi dependensi sebelum T20. Catat SHA dan batas diff review setelah integrasi tersebut.

- id: F4
  severity: medium
  rule: feature-plan ownership, T05
  path: docs/plans/2026-11-15-item-master.md:97
  evidence: Ownership hanya mencakup satu tes migrasi baru dan `setup.ts`. `apps/api/src/test/migration/qc-destination-kind.migration.test.ts:40` masih mengharapkan FK ke `finish_goods`, yang diubah T1. `apps/api/src/test/setup.reset.test.ts:7–22` membuat RM lama lalu memasukkannya ke anchor group yang FK-nya juga diretarget. Kedua file tidak mempunyai tugas atau pemilik adaptasi.
  fix: Tambahkan kedua file ke tugas dan ownership terkait. Adaptasikan assertion terhadap schema akhir, atau isolasikan pengujian migrasi historis tanpa melemahkan coverage.

- id: F5
  severity: medium
  rule: IM1b, H06, FF02, FQ01; feature-plan task rules
  path: docs/plans/2026-11-15-item-master.md:41
  evidence: T22 menghapus paired stock setting dalam `fg/components/`, tetapi caller builder belum mempunyai tugas UI. `apps/web/src/features/inventory/fg/builder/components/step-product.tsx:3` mengimpor komponen tersebut; `builder/builder.schema.ts:13` membaca field yang dihapus T1. Form utama `fg.schema.ts:22–45` juga masih memakai `code` dan setting lama. Checklist §5 menyebut `lib/utils/error.ts`, tetapi file itu tidak termasuk May write frontend.
  fix: Tambahkan tugas eksplisit untuk schema/converter form, builder beserta caller-nya, dan helper error terkait. Sertakan tes logic, UI yang relevan, dan ownership lengkap.

- id: F6
  severity: medium
  rule: IM3, IM5, H01, FD01
  path: docs/plans/2026-11-15-item-master.md:23
  evidence: Desain `ui.md:14` menetapkan aksi RM “Ubah status”. API RM saat ini tidak mempunyai endpoint status; `RequestRMSchema` juga tidak mempunyai field status (`rm.schema.ts:52–61`). T4/T21 tidak menetapkan method, path, payload, atau verifikasi aksi tersebut. Menambah `status` pada response tidak menyediakan jalur mutasinya.
  fix: Kunci kontrak perubahan status RM dalam T1. Tetapkan implementasi T4, konsumsi frontend, dan tes permission setiap role serta race IM4/IM5.

- id: F7
  severity: medium
  rule: E01, T01
  path: docs/plans/2026-11-15-item-master.md:24
  evidence: Desain `api.md:49` secara eksplisit menunda pilihan error codes ke plan: “codes fixed in the plan”. Plan belum menentukan kode untuk role sudah aktif, role terakhir, fractional obligation, dan removal guards. T5 hanya menyebut sebagian status HTTP.
  fix: Tambahkan tabel error code stabil beserta status dan kasusnya. Kaitkan assertion service/route dan penanganan frontend dengan kontrak tersebut.

- id: F8
  severity: medium
  rule: feature-plan Verification rules, FQ01
  path: docs/plans/2026-11-15-item-master.md:43
  evidence: T24 mengubah FG stock, tetapi filter verifikasinya hanya mencakup outlet, forecast, purchase, dan QC. Tes inventory yang dijalankan T21/T22 mendahului perubahan T24. T12 juga memakai filter `src/test/forecast/forecast`, sehingga melewatkan root tests seperti `stock-condition-availability.test.ts` dan `prodev-seed.test.ts`.
  fix: Sertakan direktori tes FG stock pada verifikasi T24. Daftarkan seluruh root tests terdampak pada T12 atau tugas pemiliknya.

- id: F9
  severity: medium
  rule: AC8; IM-INT-C01, IM-RMF-C03, IM-RMF-W05
  path: docs/plans/2026-11-15-item-master.md:39
  evidence: Baseline integrasi baru disebut sebagai fixtures T20, setelah T1 mengubah schema. Baseline Recommendation disebut dalam verifikasi T14, setelah perubahan engine. Tidak ada tugas sebelum T1 untuk menyimpan hasil build lama, identitas dataset, dan expected differences. Checklist mensyaratkan baseline sebelum pekerjaan modul dimulai.
  fix: Jadwalkan capture baseline sebelum T1, dengan build lama dan dataset tetap. Catat sumber, hash fixtures, serta perbandingan setiap selisih sesudah migrasi.

- id: F10
  severity: medium
  rule: module-documentation; IM-DOC-W02, IM-DOC-W03
  path: docs/plans/2026-11-15-item-master.md:44
  evidence: T25 hanya memiliki README beberapa modul. Dokumen aktif lain tetap bertentangan: `docs/modules/inventory/fg/api.md:27` memakai permission restore lama, baris 43 mendokumentasikan endpoint paired-rm, dan `forecast/anchor-group/data.md:39–42` masih menetapkan FK serta pairing lama. Tidak ada tugas yang memperbarui file tersebut.
  fix: Miliki seluruh dokumen API/data/flow/UI yang berubah. Perbarui atau tandai bagian yang digantikan dengan tautan ke aturan item-master.

- id: F11
  severity: medium
  rule: feature-plan task rule 61
  path: docs/plans/2026-11-15-item-master.md:22
  evidence: Aturan plan mewajibkan skill lintas trek pada setiap tugas fitur terkait. T3/T4 mengubah export/report inventory; T13 mencakup `recipe-export.service.ts`; T22 mencakup komponen print. Tugas tersebut belum memuat `export-csv` atau `print-report`.
  fix: Tambahkan skill export/print pada tugas backend dan frontend terkait. Kaitkan verifikasi dengan rename SKU, header, permission, batas baris, dan proteksi output yang terdampak.

- id: F12
  severity: medium
  rule: feature-plan ownership; orchestrator O6; flow §7
  path: docs/plans/2026-11-15-item-master.md:95
  evidence: O6 mewajibkan setiap trek menulis security evidence dalam `docs/reviews/`. Tidak ada baris May write yang memberikan ownership file tersebut. Baris docs juga terbatas pada file T25 dan ledger. Worker yang mengikuti ownership tidak dapat menghasilkan artefak checkpoint wajib.
  fix: Berikan setiap trek satu path security evidence yang unik. Tetapkan ownership review records dan ledger kepada orchestrator tanpa overlap.

- id: F13
  severity: low
  rule: D07
  path: docs/plans/2026-11-15-item-master.md:44
  evidence: T25 mengubah detail `rules/data.md` dan skill database, tetapi melewatkan katalog pengikat `backend-dev-flow/references/rules.md:113`. Katalog itu masih menyatakan “whole-unit FG stock is Int”.
  fix: Tambahkan indeks aturan tersebut ke T25 dan ownership docs. Selaraskan D07 dengan keputusan Decimal yang sudah disetujui.

- id: F14
  severity: low
  rule: D02, D09, T09
  path: docs/plans/2026-11-15-item-master.md:22
  evidence: Plan mengubah banyak list/detail queries, tetapi belum menetapkan verifikasi query plan atau mencatat keterbatasan statement-count helper. `rules/testing.md:143–146` mewajibkan pencatatan “T09 helper missing” serta pemeriksaan query terkait.
  fix: Tambahkan bukti review N+1 dan EXPLAIN untuk query baru yang penting. Catat keterbatasan helper secara eksplisit.

Coverage: Commit `016203e510f6e8eab490a0311181ddfe2b9379d1`; AGENTS.md, CLAUDE.md, product context, flow §2/§5/§6/§7; seluruh lima dokumen item-master; seluruh plan T1–T25, N1–N5, coverage, ownership, Execution Context; seluruh impact checklist §0–§7; ADR 0006; feature-plan dan orchestrator O3–O7; katalog backend/frontend dan testing policy. Ditelusuri IM1–IM23 termasuk IM1a/IM1b, AC1–AC17, AB1–AB15; AB4 memang n/a. Path kontrak, caller, tes, package scripts, dan konfigurasi Vitest terkait diperiksa. Disposisi DESIGN r6 digunakan sebagai konteks.

Limitations: Review statis PLAN; tanpa perubahan file, tes, gate, migrasi, atau akses database. Data produksi dan baseline runtime belum diverifikasi. RTK.md tidak tersedia pada commit target. CodeGraph MCP tidak tersedia; CLI tidak menyediakan `explore`, sehingga penelusuran memakai git/rg. Working tree tetap bersih.


## Dispositions (author)

| ID | Sev | Disposition | Fix |
|---|---|---|---|
| F1 | high | accepted | Serial `be` track T0–T20; contract SHA = T20, the first commit with every flow §6.2 step 4 command green; `fe` forks from it; N1 rewritten as progress evidence only; N8 adds the mechanical web compile fixes to the contract lock (L115) |
| F2 | high | accepted | T1 owns every affected shared contract (forecast settings and RM, outlet safety stock, PO, QC incoming, stock condition) and their tests; frozen PO and integration wire schemas stay |
| F3 | medium | accepted | Solved by the serial track: T19 runs after T10 in one worktree |
| F4 | medium | accepted | T1 owns `qc-destination-kind.migration.test.ts` and `setup.reset.test.ts` |
| F5 | medium | accepted | T21 owns `fg.schema.ts`, the builder schema and `step-product.tsx`, the RM form schema, and `lib/utils/error.ts`; T22 owns the builder components |
| F6 | medium | accepted | `PATCH /api/app/inventory/rm/status/:slug` fixed in the change brief; T1 contract and api.md row; T4 implementation and IM4/IM5 tests; T23 UI |
| F7 | medium | accepted | N7 error code table; tasks cite the codes |
| F8 | medium | accepted | T24 runs the FG stock tests; T11 lists every root forecast test |
| F9 | medium | accepted | New T0 captures the integration and RM Recommendation baselines on the base commit with deterministic fixtures and hashes |
| F10 | medium | accepted | T25 owns every changed file of the affected module doc folders |
| F11 | medium | accepted | `export-csv` and `print-report` added to T3, T4, T9, T12, T13, T16, T17, T22, T23 |
| F12 | medium | accepted | One security evidence path per track in Ownership; review records and ledger belong to the orchestrator |
| F13 | low | accepted | T25 owns `backend-dev-flow/references/rules.md` |
| F14 | low | accepted | N6: batch-read review, `EXPLAIN`, and "T09 helper missing" when no helper exists |

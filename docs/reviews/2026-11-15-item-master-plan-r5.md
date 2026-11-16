# Item master — PLAN review r5 (cap)

- Reviewed commit: `974ac7042`
- Reviewer: Codex CLI 0.169.0, model `gpt-6.1-sol`, effort high, `codex exec -s read-only`
- Author: Claude Code, `claude-opus-5-5`
- Note: the first launch returned an empty reply (Codex usage limit); the user switched the Codex account and the round ran again on the same commit

## Reviewer reply

Verdict: REVISE
Summary: [Certain] F1 masih terbuka: pemetaan N9 melewatkan dependensi langsung, fixture, dan subprocess. F23 tertutup; satu finding medium baru ditemukan pada urutan migrasi helper kategori. Keputusan DESIGN tetap dipertahankan.

Findings:

- id: F1
  severity: medium
  rule: feature-plan Verification; T05; N1; N9
  path: docs/plans/2026-11-15-item-master.md:66
  evidence: |
    STILL OPEN. Kasus r4 sudah dipindahkan, tetapi audit N9 belum lengkap:
    - T6 mencakup `inventory/fg/builder/`. `apps/api/src/test/inventory/fg/builder/builder.bom.test.ts:5` mengimpor `fetchBomSalesMap`; baris 6 mengimpor `findEligibleRmsForRun`. Keduanya dipanggil pada baris 43 dan 71, tetapi implementasi `forecast/rm/` baru dipindahkan T13.
    - T12 menjalankan seluruh `forecast/recipe/`. `apps/api/src/test/forecast/recipe/prodev-guard.test.ts:7` mengimpor `seedProjection`, lalu memanggilnya pada baris 23. Helper memanggil `projectionService.create` pada `apps/api/src/test/prodev/prodev.seed.ts:32`, milik T15.
    - T13 mencakup `prodev-supply.test.ts` dan `rm-forecast.read.shared.test.ts`. Keduanya memakai helper Prodev tersebut: masing-masing pada baris 86 dan 664.
    - T13 mencakup `anchor-group/anchor-group.qc.test.ts`. Baris 6 mengimpor `receiveAndCount`; baris 64 memanggilnya. `apps/api/src/test/qc/qc-flow.fixture.ts:11` memanggil layanan QC yang baru dipindahkan T17.
    - T11 mencakup seluruh `forecast/settings/` selain `prodev-group.test.ts`. Namun `forecast-growth.seed.test.ts:17` menjalankan `prisma/seed.ts` melalui `Bun.spawn`. `forecast-percentages.repair.test.ts:11` juga mengimpor script repair. Kedua implementasi baru dipindahkan T20.
    N1 hanya mengizinkan typecheck lintas modul merah. N1 tidak menyediakan pengecualian untuk Verification runtime tersebut.
  fix: Audit dependensi transitif, fixture, dan subprocess. Jadwalkan kasus Builder setelah T13, Prodev setelah T15, QC setelah T17, serta seed/repair setelah T20. Perbarui filter dan Depends tanpa membuat siklus. Pertahankan seluruh assertion yang masih berlaku.

- id: F23
  severity: low
  rule: feature-plan Task rules; REQUIRED SKILL
  path: docs/plans/2026-11-15-item-master.md:54
  evidence: CLOSED. REQUIRED SKILL T24 kini mencantumkan `import-pipeline`, sesuai perubahan preview import issuance FG/RM.
  fix: Tidak diperlukan.

- id: F24
  severity: medium
  rule: feature-plan Depends; AGENTS.md coding guideline 3; IM16
  path: docs/plans/2026-11-15-item-master.md:36
  evidence: |
    NEW. Migrasi `apps/api/src/lib/get-or-create.ts` ditempatkan pada T6, setelah CRUD T3/T4.
    FG create memakai `getOrCreateCategory` pada `apps/api/src/modules/application/inventory/fg/fg.service.ts:268`.
    RM create memakai `getOrCreateRMCategory` pada `apps/api/src/modules/application/inventory/rm/rm.service.ts:155`.
    Helper masih menulis `finishGoodCategory` dan `rawMatCategories`, masing-masing pada `apps/api/src/lib/get-or-create.ts:15` dan baris 39.
    Setelah CRUD memakai `items.category_id`, kategori baru belum dibuat dalam `item_categories`.
    Contoh nyata Verification T3: `fg.routes.test.ts:87` mengirim kategori `RT-Category`.
    Mempertahankan helper lama menghasilkan target kategori salah atau FK gagal; membuat salinan lokal melanggar aturan reuse.
  fix: Pindahkan migrasi kedua helper kategori sebelum Verification T3/T4. Berikan ownership task tersebut. T6 kemudian memakai helper yang sudah dipindahkan.

Coverage: Commit `974ac7042a55dc50e19da57e6fb86c997a8b42fb`; review r4 dibaca pertama. Diperiksa AGENTS.md, CLAUDE.md, product context, flow §2/§5/§6/§7, feature-plan, orchestrator O3–O7, katalog backend/frontend, serta testing policy. Dibaca seluruh lima module docs, ADR 0007, plan T0–T25/N1–N9, ownership, Execution Context, ledger, dan impact checklist §0–§7. Ditelusuri IM1–IM23 termasuk IM1a/IM1b, AC1–AC17, dan AB1–AB15; AB4 n/a sesuai desain. Path checklist dicocokkan dengan sumber; impor tes N9, fixture terkait, script package, dan partisi Vitest diperiksa.

Limitations: Review statis PLAN. Tanpa perubahan file, tes, gate, migrasi, browser, atau akses database. Baseline produksi dan hasil runtime belum dibuktikan. RTK.md dan indeks `.codegraph/` tidak tersedia; CodeGraph MCP tidak terhubung, CLI tidak menyediakan `explore`. Penelusuran memakai rg dan pembacaan sumber. HEAD tetap cocok; working tree bersih.
## Dispositions (author)

Closed by the reviewer: F23.

| ID | Sev | Disposition | Fix |
|---|---|---|---|
| F1 | medium | accepted | Transitive audit of all 435 test files (direct imports, test helpers followed recursively, `prisma/seed.ts` and `apps/api/scripts/` subprocess references; `setup.ts` and `app.ts` excluded with reasons in N9). The planned assignment was checked against it with 0 violations. N9 now lists the test files of every backend task; T20 runs the full suite including the seed, fixture, and repair tests. Dependencies of T13, T16, T17 follow N9. N1 keeps `@erp/shared` exports until their last importer moves, so `app.ts` keeps loading |
| F24 | medium | accepted | `apps/api/src/lib/get-or-create.ts` moves in T3 (both category helpers); T4 and T6 reuse it |

The review cap (5) is reached with all findings fixed. Next: one fix-only verification round (r6) on `974ac7042..<fix SHA>`.

# Item master — PLAN review r4

- Reviewed commit: `c20b74054`
- Reviewer: Codex CLI 0.169.0, model `gpt-6.1-sol`, effort high, `codex exec -s read-only`
- Author: Claude Code, `claude-opus-5-5`

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Lima finding r3 tertutup; F1 masih terbuka karena verifikasi mendahului implementasi dependensinya. Satu finding low baru ditemukan pada T24. Keputusan DESIGN tetap dipertahankan.

Findings:

- id: F1
  severity: medium
  rule: feature-plan Verification; T05; N1; flow §6.2
  path: docs/plans/2026-11-15-item-master.md:33
  evidence: STILL OPEN sebagian. Filter T3 masih menjalankan `group-assignment.service.test.ts`. Baris 23 memanggil Builder, milik T6. Builder membuat `finish_goods` pada `apps/api/src/modules/application/inventory/fg/builder/builder.service.ts:84`, lalu forecast param pada baris 101. Setelah retarget T1, FK param membutuhkan role row baru. T4 juga menjalankan `supplier-currency.races.test.ts`, yang memanggil import, createDraft, dan amend (`apps/api/src/test/inventory/rm/supplier-currency.races.test.ts:94`, baris 100 dan 111). Implementasinya baru dipindahkan pada T6/T16. N1 hanya menunda typecheck lintas modul; checkpoint tes tersebut belum dapat hijau.
  fix: Pisahkan kasus campuran. Jalankan kasus Builder setelah T6; race import setelah T6; race PO setelah T16. Audit filter lain berdasarkan panggilan aktual. Pertahankan semua assertion yang masih berlaku pada checkpoint akhir.

- id: F10
  severity: medium
  rule: module-documentation; IM-DOC-W02
  path: docs/plans/2026-11-15-item-master.md:55
  evidence: CLOSED. T25 kini memiliki `docs/modules/forecast/README.md`, `docs/modules/inventory/rm-stock/README.md`, serta setiap hasil grep aturan lama dalam `docs/modules/`. Setiap hit diperbarui atau ditandai superseded.
  fix: Tidak diperlukan untuk finding r3.

- id: F19
  severity: medium
  rule: feature-plan ownership; T01; T05; D06
  path: docs/plans/2026-11-15-item-master.md:31
  evidence: CLOSED. T1 memiliki seluruh tes migrasi schema akhir yang memakai parent atau target FK lama. Plan menyebut 17 file, adaptasi parent item/role, dan assertion FK baru. Tes historis tetap memakai schema terisolasi.
  fix: Tidak diperlukan untuk finding r3.

- id: F20
  severity: medium
  rule: IM1b; feature-plan coverage; L055
  path: docs/plans/2026-11-15-item-master.md:53
  evidence: CLOSED. T23 memiliki preview import stok RM dan summary RM. T24 memiliki kedua preview issuance serta summary FG. Filter verifikasi mencakup tes terkait; pemeriksaan visual preview juga dicantumkan.
  fix: Tidak diperlukan untuk finding r3.

- id: F21
  severity: medium
  rule: feature-plan Task rules; REQUIRED SKILL
  path: docs/plans/2026-11-15-item-master.md:41
  evidence: CLOSED untuk cakupan r3. T11 kini memakai `export-csv` dan `print-report`; T12 memakai `print-report`. T21–T23 kini memakai `import-pipeline`.
  fix: Tidak diperlukan untuk cakupan r3. Kekurangan pada scope baru T24 dicatat sebagai F23.

- id: F22
  severity: medium
  rule: IM18; IM21; T01; L007
  path: docs/plans/2026-11-15-item-master.md:34
  evidence: CLOSED. Verification T3 menguji legacy FG slug dan pemisahan sumber FG/RM. T4 menguji legacy RM slug pasangan gabungan, prioritas canonical slug, serta penolakan collision saat create/edit.
  fix: Tidak diperlukan untuk finding r3.

- id: F23
  severity: low
  rule: feature-plan Task rules, REQUIRED SKILL
  path: docs/plans/2026-11-15-item-master.md:54
  evidence: NEW. Scope T24 kini mencakup preview import issuance FG/RM. Namun REQUIRED SKILL hanya berisi `frontend-ui`, `frontend-api-client`, dan `frontend-testing`. `.agents/skills/feature-plan/SKILL.md:61` mewajibkan skill lintas track pada setiap task fitur terkait. `import-pipeline` secara eksplisit mencakup perubahan preview dan wizard.
  fix: Tambahkan `import-pipeline` pada T24.

Coverage: Commit `c20b74054ebcbf0b35b579a27b71bfb60c79b51a`; review r1–r3 dan disposisinya; AGENTS.md, CLAUDE.md, product context, flow §2/§5/§6/§7. Seluruh lima module docs, ADR 0006, plan T0–T25/N1–N8, ownership, Execution Context, ledger, dan impact checklist §0–§7 diperiksa. Ditelusuri IM1–IM23 termasuk IM1a/IM1b, AC1–AC17, serta AB1–AB15; AB4 n/a sesuai desain. Diperiksa feature-plan, orchestrator O3–O7, katalog backend/frontend, aturan data/testing, dan testing policy. Path serta simbol checklist ditelusuri dengan rg. Script API/shared/web dan partisi Vitest dicocokkan. Kode pendukung diperiksa pada Builder, race supplier/import/PO, migrasi, shared contracts, serta preview frontend.

Limitations: Review statis PLAN. Tanpa perubahan file, tes, gate, migrasi, browser, atau akses database. Baseline produksi dan perilaku runtime belum dibuktikan. RTK.md tidak ditemukan; CodeGraph MCP dan indeks `.codegraph/` tidak tersedia. Penelusuran memakai rg dan pembacaan sumber. HEAD tetap cocok; working tree bersih.
## Dispositions (author)

Closed by the reviewer: F10, F19, F20, F21, F22.

| ID | Sev | Disposition | Fix |
|---|---|---|---|
| F1 | medium | accepted | Replaced the per-file patches with an import audit of every test file in the T2–T19 filters. N9 assigns each file to the latest task among the modules it imports (for example `warehouse.service.test.ts` → T18, `supplier-currency.races.test.ts` → T16, Builder callers → T6). Dependencies of T15, T16, and T18 updated. Every file still runs at T20 |
| F23 | low | accepted | `import-pipeline` added to T24 |

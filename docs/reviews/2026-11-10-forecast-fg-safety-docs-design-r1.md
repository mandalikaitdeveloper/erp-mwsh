# Forecast FG safety stock docs — DESIGN review r1 (docs against code)

Date: 2026-11-10
Stage: DESIGN
Reviewed commit: 78eedf2e (branch `docs/forecast-fg-safety-sop-alignment`, base `cf838daa`); code read at `9ffb7942`
Author: Claude Code (`claude-fable-5-2`)
Reviewer: Codex CLI 0.167.0, `gpt-6-luna`, effort high, `codex exec -s read-only` (user choice 2026-11-10)
Target: `docs/modules/forecast/fg-safety-stock/` (five files), the forecast module index entries, the
UIT document, the Postman folder, the SOP audit record, and lessons L098 and L099.

The review asks one question: does each doc sentence match the code? The code is the authority
(`module-documentation` rule 2).

## Reply (verbatim)

```text
Verdict: REVISE  
Summary: **[Certain]** BR4 menyederhanakan perilaku alokasi sehingga aturan di README bertentangan dengan kode dan AC2. API docs juga tidak mencantumkan endpoint laporan dan ekspor Recipe BOM yang dirujuk oleh bagian report.

Findings:
- id: F1
  severity: medium
  rule: BR4
  path: docs/modules/forecast/fg-safety-stock/README.md:54
  evidence: Kode membatasi gross M1 negatif menjadi 0 sebelum menambahkan Safety Stock jika penambahan positif; alokasi sesudahnya juga dapat mengubah final M2. Lihat `apps/api/src/modules/application/forecast/internal/forecast.mapper.utils.ts:102-108` dan `apps/api/src/test/forecast/forecast.mapper.test.ts:226-235,247-251`. AC2 sendiri menunjukkan perubahan final M2.
  fix: Nyatakan bahwa gross M2–Mn tidak mendapat penambahan langsung. Jelaskan bahwa alokasi dapat mengubah nilai finalnya, dan dokumentasikan batas bawah M1 saat penambahan berlaku.
- id: F2
  severity: low
  rule: module-documentation 2
  path: docs/modules/forecast/fg-safety-stock/README.md:53
  evidence: BR3 menyebut formula dan sumber Safety Stock Toko tetap, tetapi tidak menjelaskan formulanya. Kode memakai ROUND(sample SD mingguan per outlet dan produk × Z), lalu menjumlahkan outlet valid; sumbernya Sales M−1. Lihat `apps/api/src/modules/application/forecast/internal/forecast.outlet-safety-stock.shared.ts:11-14,23-39`.
  fix: Tulis formula dan sumber Safety Stock Toko di BR3, atau tautkan ke dokumentasi yang menjelaskannya.
- id: F3
  severity: medium
  rule: module-documentation 2
  path: docs/modules/forecast/fg-safety-stock/api.md:23
  evidence: Tabel hanya mencantumkan GET untuk Recipe dan materials, sementara bagian report menyebut kolom Recipe BOM. Route juga menyediakan POST `/report/print`, POST `/report/csv`, GET `/export/csv`, dan GET `/export/print` dengan `forecast:recipe:read`. Lihat `apps/api/src/modules/application/forecast/recipe/recipe.route.ts:22-23,40-48`.
  fix: Cantumkan metode, path, permission, status sukses, dan error untuk endpoint laporan dan ekspor Recipe BOM yang terdampak.
- id: F4
  severity: low
  rule: module-documentation checklist
  path: docs/modules/forecast/fg-safety-stock/data.md:10
  evidence: Diagram menyalin tipe atribut seperti `int`, `bool`, `string`, dan `decimal`; model Prisma mendefinisikan tipe kolom tersebut. Contoh: `apps/api/prisma/schema.prisma:501-512`.
  fix: Hapus anotasi tipe kolom dari diagram. Pertahankan nama model, relasi, dan keputusan data.

Coverage: **[Certain]** Saya memeriksa BR1–BR20, perhitungan AC dan nama serta assertion test-nya, abuse cases, endpoint dan permission, status validator/controller, kontrak bersama, label report, schema dan migrasi, diagram flow dan urutan sort, route serta teks UI, UIT dan payload Network, Postman, ledger, lesson rows, tautan, panjang README, SOP decisions, dan checklist module-documentation.

Limitations: File review CODE r1/r2 yang dirujuk ledger audit **not in this commit**. Saya tidak dapat memastikan keberadaannya di branch lain dari snapshot yang tersedia; baris ledger menyebut nama file, tetapi tidak memberi commit yang memuatnya.
```

## Dispositions

- F1 (medium, BR4, `README.md:54`): **accepted**. Checked `forecast.mapper.utils.ts` (the clamp
  `Math.max(0, storedGross) + safetyAdditionQty` and the allocation after it) and AC2. BR4 now says:
  a negative stored gross M1 starts from 0 when the addition is above 0; the gross of M2–Mn gets no
  addition; their final values can change through the allocation.
- F2 (low, `README.md:53`): **accepted**. BR3 now states the Toko formula and its source file.
- F3 (medium, `api.md:23`): **accepted**. Added the Recipe report endpoints (`POST /recipe/report/print`,
  `/recipe/report/csv`) with their value change, and the legacy exports (`GET /recipe/export/csv`,
  `/recipe/export/print`) as unchanged: `recipe-export.service.ts` reads no BOM projection and holds no
  safety column. While checking, the author also removed `/recipe/:fg_slug` from the BOM row: the
  recipe detail returns no BOM calculation (`recipe.service.ts`, `detail`).
- F4 (low, `data.md:10`): **rejected**. Mermaid `erDiagram` needs a type token before each attribute
  name, and the module template uses the same form (`.agents/skills/module-documentation/templates/data.md:10-18`:
  `int id PK`, `string slug`); the neighbor `docs/modules/forecast/buffer/data.md` does too. The
  checklist item "no column types copied" is about Prisma column types such as `@db.Decimal(18, 2)`;
  the diagram holds none.
- Limitation in the reply (ledger files not in `78eedf2e`): the CODE r1 and r2 records were on the
  bugfix branch at review time. They are on `main` since PR #237 (`579d112a`), and this branch holds
  them through the merge of `main`. The audit record now says where the files are.

Verdict of the round: REVISE (0 high, 2 medium, 2 low; 3 accepted and fixed, 1 rejected with evidence).

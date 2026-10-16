# Plan review r1 — inventory stock condition

- Reviewed commit: `c8f18110`
- Reviewer: Codex CLI `codex exec -s read-only -m gpt-6.1-sol`
- Exit: 0

```text
Verdict: REVISE
Ringkasan: Plan pada commit c8f18110 belum siap dieksekusi. Ada satu gap alur import dan tiga gap kontrak, kepemilikan file, serta checkpoint pipeline.

Findings:
- id: F1
  severity: high
  path: docs/superpowers/plans/2026-10-16-inventory-stock-condition-plan.md:275
  evidence: S05 mengubah preview dan bulk upsert, tetapi tidak mencantumkan kedua worker import. Worker RM pada `apps/api/src/modules/application/inventory/rm/stock/import/queue/rm-stock-import.worker.ts:80` membentuk baris hanya dengan rm_id/location_id/qty. Worker FG melakukan hal sama pada `apps/api/src/modules/application/inventory/fg/stock/import/queue/fg-stock-import.worker.ts:83`. CONDITION dari preview tidak mencapai bulk writer. Jika field kondisi diwajibkan, worker gagal typecheck; jika diberi default, baris REJECT dapat diposting ke GOOD. Ini menghalangi ST-15.
  fix: Tambahkan kedua worker sebagai Modify milik S05. Teruskan kondisi dari cache sampai bulk writer. Tambahkan test alur preview → worker → saldo untuk GOOD, REJECT, dan QTY nol.

- id: F2
  severity: medium
  path: docs/superpowers/plans/2026-10-16-inventory-stock-condition-plan.md:187
  evidence: Spec §9 mewajibkan idempotency_key pada semua mutasi stok. Namun, S02 tidak mengunci perubahan kontrak adjustment lama; S05 hanya menyebut idempotency receipt. `RequestAdjustFGStockSchema` pada `packages/shared/src/inventory/fg/stock/stock.schema.ts:21` tidak memiliki idempotency_key; schema RM juga demikian. Retry adjustment IN 5 masih dapat menghasilkan dua penambahan jika executor hanya menambahkan kondisi. Kontrak adjustment harus selesai sebelum shared fork.
  fix: Nyatakan field, scope key/hash, hasil replay, dan conflict adjustment RM/FG pada S02. Tambahkan implementasi serta test retry identik dan payload berbeda pada S05. Cantumkan file form dan test consumer yang harus berubah.

- id: F3
  severity: medium
  path: docs/superpowers/plans/2026-10-16-inventory-stock-condition-plan.md:259
  evidence: S04 menunda penetapan exact path consumer tambahan ke eksekusi. Baseline sudah menunjukkan pembacaan langsung di `forecast/internal/forecast.mutation.shared.ts:531`, `forecast/rm/internal/rm-forecast.run.shared.ts:612`, `forecast/rm/internal/rm-forecast.mutation.shared.ts:206` dan `:350`, serta `forecast/recipe/materials/materials.service.ts:77`, semuanya di bawah `apps/api/src/modules/application/`. Pembacaan tersebut tidak otomatis berubah melalui dua helper forecast yang tercantum. Agregasi RM masih memasukkan HOLD/REJECT/QC; query FG dapat memilih satu kondisi melalui DISTINCT ON. Kepemilikan perubahan dan regresinya belum tercantum untuk ST-08.
  fix: Masukkan consumer tersebut ke daftar file S04 sekarang. Tetapkan test untuk run, mutation, dan material projection. Buktikan bahwa setiap jalur memakai saldo operasional yang sama.

- id: F4
  severity: medium
  path: docs/superpowers/plans/2026-10-16-inventory-stock-condition-plan.md:447
  evidence: S09 baru menjalankan security/code review setelah S06 dan S08 terintegrasi. Sebaliknya, `.agents/skills/orchestrated-pipeline/SKILL.md:103` mewajibkan setiap worker berhenti pada security checkpoint dan menulis evidence sendiri. Continuation dan review lintas agent per track harus selesai sebelum integrasi. S03–S08 belum memiliki pembagian checkpoint, evidence ownership, atau gate review per track tersebut.
  fix: Tambahkan penutupan track BE dan FE sebelum S09. Cantumkan security evidence masing-masing, disposition coordinator, continuation, dan review lintas agent per track. Pertahankan review seluruh branch setelah integrasi.

Coverage: Spec penuh, ST-01–ST-15, plan penuh S00–S10, kontrak §2–§6 dan §12–§14, approval spec, serta handoff QC Q00. Pemeriksaan mencakup instruksi repository, SOP, testing policy, DESIGN.md, skill yang diminta, dan referensi pipeline. Baseline yang diperiksa mencakup model stok/Warehouse/movement, service stok RM/FG/outlet, import preview/bulk/worker, pembacaan forecast, posting receipt/reversal, resolver tujuan PO, registry permission, serta bagian frontend dan test terkait. Semua path Modify/Read diperiksa keberadaannya; report yang belum tersedia memang dibuat oleh S00.

Limitations: Test baseline diperiksa secara selektif pada fixture, assertion, dan skenario terkait. Tidak ada test, gate, atau browser verification yang dijalankan, sesuai instruksi. CodeGraph tidak memiliki index; pemeriksaan memakai pembacaan file dan pencarian teks. Tidak ada file yang diubah, dibuat, atau dihapus.
```

## Disposition (coordinator, receiving-code-review)

- F1 (high) — Accepted. Evidence verified: `rm-stock-import.worker.ts:80` builds `{ rm_id, location_id, qty }` only; the FG worker does the same. Fix: S05 owns both workers, Step 2b passes CONDITION to the bulk writer without a default, and new `worker.test.ts` files cover GOOD, REJECT, and QTY 0.
- F2 (medium) — Accepted. Evidence verified: `RequestAdjustFGStockSchema` (`packages/shared/src/inventory/fg/stock/stock.schema.ts:21`) has no `idempotency_key`; the RM schema is the same. Spec §9 requires it on all stock mutations. Fix: S01 Step 3b adds nullable idempotency columns and a unique key on StockMovement (adjustment has no header document); S02 Step 4b adds the field; S05 Step 2c defines scope, hash, replay, and 409; S07 Step 6 and S08 Step 5b cover the FE key lifecycle and the adjust dialog tests.
- F3 (medium) — Accepted. Evidence verified at all five cited lines; each sums `qty` without a condition filter. Fix: S04 lists the four source files and four test files, Step 4 defines the operational balance (GOOD on STANDARD warehouses) with one fixture, and Step 4b stops the worker if S00 finds another reader.
- F4 (medium) — Accepted. Evidence verified: `orchestrated-pipeline` SKILL.md requires a security checkpoint per track. Fix: new tasks S06R (BE) and S08R (FE) own the security evidence, continuation, and code-be/code-fe review; S09 keeps the whole-branch review.

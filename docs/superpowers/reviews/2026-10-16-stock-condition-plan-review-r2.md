# Plan review r2 — inventory stock condition

- Reviewed commit: `0b90ca6a`
- Reviewer: Codex CLI `codex exec -s read-only -m gpt-6.1-sol`
- Exit: 0

```text
Verdict: REVISE
Ringkasan: [Certain] Plan commit 0b90ca6a menutup temuan r1 F1 dan F4. Perbaikan F2 masih kekurangan kepemilikan controller/test route; perbaikan F3 menambahkan aturan lokasi FG yang bertentangan.

Findings:
- id: F1
  severity: medium
  path: docs/superpowers/plans/2026-10-16-inventory-stock-condition-plan.md:320
  evidence: S05 mewajibkan replay tanpa activity log kedua, tetapi tidak memiliki kedua stock.controller.ts. Controller RM pada apps/api/src/modules/application/inventory/rm/stock/stock.controller.ts:29 selalu memanggil logActivity setelah service berhasil; controller FG melakukan hal sama. Replay melalui HTTP tetap menghasilkan log kedua. Kedua stock.routes.test.ts juga belum dimiliki S05. Test sukses RM pada apps/api/src/test/inventory/rm/stock/stock.routes.test.ts:96 mengirim payload tanpa idempotency_key, sehingga ditolak setelah perubahan S02.
  fix: Tambahkan kedua controller dan kedua test route sebagai Modify milik S05. Tambahkan backend-controller-routes pada anotasi skill. Teruskan identitas actor server untuk scope idempotency. Atur logging berdasarkan hasil replay. Tambahkan test HTTP retry identik, conflict payload, serta jumlah movement dan activity log.

- id: F2
  severity: medium
  path: docs/superpowers/plans/2026-10-16-inventory-stock-condition-plan.md:272
  evidence: Langkah 4 membatasi kelima pembacaan forecast/material ke “GOOD pada gudang STANDARD”, termasuk pembacaan FG. Namun, langkah 3 mewajibkan mempertahankan scope lokasi consumer. Query baseline pada apps/api/src/modules/application/forecast/internal/forecast.mutation.shared.ts:531 menghitung snapshot seluruh lokasi, termasuk outlet. Contoh: GOOD gudang 50 dan GOOD outlet 20 menghasilkan 70 pada baseline. Pembatasan gudang STANDARD menghasilkan 50, sehingga stok outlet hilang dari perhitungan kebutuhan.
  fix: Bedakan aturan lokasi RM dan FG secara eksplisit. Pertahankan GOOD outlet dalam scope forecast FG yang sudah berlaku. Tambahkan fixture gudang dan outlet untuk membuktikan stok operasional tetap 70, sementara REJECT tidak dihitung.

Coverage: Spec penuh dan ST-01–ST-15; plan penuh S00–S10; kontrak stok §2–§6 dan §12–§14; approval spec; disposisi r1; diff c8f18110..0b90ca6a; handoff S10 → QC Q00. Pemeriksaan mencakup aturan repository, SOP, testing policy, DESIGN.md, seluruh skill yang diminta, serta referensi pipeline. Baseline yang diperiksa meliputi Prisma, stok RM/FG/outlet, import preview/worker/bulk, consumer forecast, receipt/reversal, Warehouse, tujuan PO, registry RBAC, serta frontend dan test terkait. Seluruh 102 entri Modify/Read diperiksa keberadaannya; report yang belum ada memang dibuat S00.

Limitations: Test baseline diperiksa secara selektif pada fixture dan assertion terkait. Tidak ada test, gate, atau browser verification yang dijalankan. CodeGraph tidak memiliki index; pemeriksaan memakai pembacaan file dan pencarian teks. Tidak ada file yang diubah, dibuat, atau dihapus.
```

## Disposition (coordinator, receiving-code-review)

- F1 — Accepted. Evidence verified: `inventory/rm/stock/stock.controller.ts:24-31` calls `logActivity` after every successful service call; the FG controller is the same. Fix: S05 owns both controllers and both route tests, adds `backend-controller-routes`, and Step 2d defines actor scope, `replayed`, conditional logging, 201/200, and the HTTP RED cases.
- F2 — Accepted. Evidence verified: `forecast/internal/forecast.mutation.shared.ts:526-535` sums the latest snapshot for every FG location, including outlets. Fix: S04 Step 4 separates the RM rule (GOOD on STANDARD warehouses) from the FG rule (GOOD on all baseline locations), with a warehouse + outlet fixture that must give 70.

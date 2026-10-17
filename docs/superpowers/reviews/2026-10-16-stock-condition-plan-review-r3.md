# Plan review r3 — inventory stock condition

- Reviewed commit: `6bd11c88`
- Reviewer: Codex CLI `codex exec -s read-only -m gpt-6.1-sol`
- Exit: 0

```text
Verdict: REVISE
Ringkasan: [Certain] Kedua temuan r2 sudah ditutup; perbaikan r1 tetap tercakup. Ada satu gap kepemilikan test frontend yang dapat menggagalkan gate track FE.

Findings:
- id: F1
  severity: medium
  path: docs/superpowers/plans/2026-10-16-inventory-stock-condition-plan.md:420
  evidence: S07 mengubah service outlet, tetapi tidak memiliki `apps/web/src/test/outlet/stock/stock.service.test.ts`. Fixture sukses pada baris 26 dan 35 belum memuat field kondisi, physical_qty, atau available_qty. S02 mewajibkan field tersebut dan menolak response tanpa kondisi. Service baseline memakai shared schema melalui safeParse. Fixture sukses tersebut akan menghasilkan 502 setelah kontrak berubah. Worker FE tidak dapat memperbaikinya dalam batas ownership pipeline saat ini.
  fix: Tambahkan test tersebut sebagai Modify milik S07. Perbarui fixture sukses sesuai kontrak baru. Pertahankan test penolakan response invalid. Masukkan file tersebut dalam verifikasi terarah S07.

Coverage: Spec penuh ST-01–ST-15; plan penuh S00–S10; kontrak stok §2–§6 dan §12–§14; approval spec; review serta disposisi r1/r2; diff 0b90ca6a..6bd11c88. Pemeriksaan mencakup instruksi repository, SOP, testing policy, DESIGN.md, skill yang diminta, dan referensi pipeline. Baseline diperiksa pada Prisma, stok RM/FG/outlet, import preview/worker/bulk, forecast, receipt/reversal, Warehouse, tujuan PO, registry RBAC, serta frontend dan test terkait. Sebanyak 106 entri Modify/Read diperiksa keberadaannya; report yang belum tersedia dibuat oleh S00. Handoff S10 → QC Q00 juga diperiksa.

Limitations: Pembacaan test dan frontend baseline bersifat selektif pada bagian terkait. Tidak ada test, gate, atau browser verification yang dijalankan. CodeGraph tidak memiliki indeks. Tidak ada file repository yang diubah, dibuat, atau dihapus.
```

## Disposition (coordinator, receiving-code-review)

- F1 — Accepted. Evidence verified: `apps/web/src/test/outlet/stock/stock.service.test.ts:24-36` uses success fixtures without condition fields. The coordinator also searched all FE tests that import the stock, outlet stock, or warehouse features. Fix: S07 owns the outlet service/queries/hook tests and the RM/FG `use.stock` tests (Step 5b, extra verification line). S08 owns the component, stock-summary, import component, and warehouse component tests, runs `test:ui`, and stops with `failed` if another test outside its list breaks.

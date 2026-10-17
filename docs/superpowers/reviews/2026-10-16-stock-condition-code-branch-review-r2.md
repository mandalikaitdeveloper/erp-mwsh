# Code review r2 — stock condition, whole branch

- Reviewed commit: `77e3cf08`
- Reviewer: Codex CLI `codex exec -s read-only -m gpt-6.1-sol`
- Exit: 0

```text
Verdict: REVISE
Ringkasan: [Certain] F1 dan F2 ronde sebelumnya tertutup melalui perubahan kode, test regresi, dan bukti recovery disposable. Ada satu temuan medium baru pada kontrak saldo agregat BE–FE.

Findings:

- id: F3
  severity: medium
  path: packages/shared/src/outlet/stock/stock.schema.ts:14
  evidence: Field saldo agregat memakai `FGStockNonnegativeQuantitySchema`, yang membatasi nilai menjadi 1.000.000.000 (`inventory/stock-condition/stock-condition.schema.ts:22`). Skenario: import GOOD 600.000.000 untuk masing-masing dua FG pada outlet yang sama. Kedua baris sah. Backend menjumlahkannya menjadi 1.200.000.000 (`apps/api/src/modules/application/outlet/stock/stock.service.ts:83`). FE kemudian menolak response melalui `safeParse` dan menghasilkan `ApiClientError(502)` (`apps/web/src/features/outlet/stock/stock.service.ts:42`). Daftar dan detail outlet gagal meskipun data sumber sah.
  fix: Pisahkan schema saldo agregat dari batas kuantitas command. Gunakan batas angka aman untuk agregat. Tambahkan regresi response dan transport dengan total di atas 1.000.000.000.

Coverage: Memeriksa spec, kontrak §2–§6/§12/§13, plan termasuk A1 dan ledger, disposisi review track, security evidence, verification, cutover, serta UIT. Memeriksa migration dan test legacy/backfill, ledger, reader/writer RM/FG, import, reject/reversal/attachment, dokumen kondisi, forecast, Warehouse, dan perubahan PO/receipt. Memeriksa transport FE, factory query key, invalidasi, serta perubahan integrasi dan test terkait. Menelusuri matriks evidence ST-01–ST-15. Pencarian marker bridge tidak menemukan sisa pada source yang diperiksa. Memeriksa log recovery disposable untuk penutupan F2.

Limitations: Tidak mengubah file atau menjalankan test maupun gate. Skenario F3 berasal dari penelusuran statis. Tidak melakukan verifikasi browser independen atau memeriksa setiap screenshot. Data produksi, isi aktual issue #131, dan CI PR tidak diverifikasi. Gate komposisi saldo lama dan saldo negatif produksi tetap terbuka.
```

## Disposition (coordinator)

- r1 F1 and F2 are closed.
- F3 (medium) — Accepted; regression of this branch. Verified: baseline `main:packages/shared/src/outlet/stock/stock.schema.ts` has `total_qty: z.number().int()` without an upper cap, while the new balance fields use `FGStockNonnegativeQuantitySchema` (max 1_000_000_000). The fix is a shared-contract change: separate response balance schemas, with re-verification of the BE and FE consumers.

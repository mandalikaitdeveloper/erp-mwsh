# Code review r3 — stock condition, track FE

- Reviewed commit: `d8bd89f3` (branch `feature/qc-incoming-po-fe`)
- Reviewer: Codex CLI `codex exec -s read-only -m gpt-6.1-sol`
- Exit: 0 (2026-10-17; the 2026-10-16 attempt ended on the Codex usage limit without a verdict)

```text
Verdict: REVISE
Ringkasan: [Certain] F6, F11, dan F12 tertutup secara statis. F7 tertutup sebagian: input RM menerima desimal, tetapi validasi native browser masih aktif. Dua temuan tambahan terdapat pada invalidasi cache dan label pembalikan.

Findings:

- id: F7
  severity: medium
  path: apps/web/src/features/inventory/fg/stock/components/adjust-dialog.tsx:91
  evidence: Input memakai `step="1"` dan `required`, sedangkan Form pada `components/ui/form/main.tsx:16` tidak memasang `noValidate`. Input FG `10.55` memicu validasi browser sebelum `handleSubmit`. Pesan Zod yang diharapkan test tidak muncul melalui alur browser tersebut. Ini masih melanggar DS-N02.
  fix: Pasang `noValidate` pada Form proyek. Pertahankan validasi Zod dan periksa penolakan pecahan melalui submit browser.

- id: F13
  severity: medium
  path: apps/web/src/features/inventory/fg/stock/use.stock.ts:64
  evidence: Adjustment hanya menginvalidasi `inventory.fg.stock` dan cache recipe/BOM. Key `inventory.fg.stock.summary`, `outlet-stock`, `forecast`, dan `forecast-others` tidak tercakup. Hook RM:64 juga melewatkan `inventory.rm.stock.summary`. Summary memiliki `staleTime: 30_000`; kembali ke summary setelah adjustment dapat menampilkan saldo lama. Kontrak §13 mewajibkan invalidasi consumer stok terkait.
  fix: Invalidasi summary RM/FG dan consumer outlet/forecast yang terpengaruh. Uji invalidasi dengan key factory aktual.

- id: F14
  severity: low
  path: apps/web/src/features/inventory/fg/stock/reject/components/reject-detail.tsx:192
  evidence: Label selalu menampilkan `GOOD (Berkurang)` dan `REJECT (Bertambah)`. Histori juga membuka dokumen REVERSAL. Untuk GOOD 5→10 dan REJECT 5→0, kedua label menunjukkan arah yang terbalik.
  fix: Tentukan label dari operation atau perubahan before/after. Tambahkan pemeriksaan tampilan dokumen REVERSAL.

Coverage: Seluruh 48 file dalam diff dibuka, termasuk 13 file test dan evidence keamanan. Pemeriksaan mencakup spec penuh terbaru, kontrak §2/§3/§5/§6/§12/§13, S07/S08/S08R, Amendment A1, empat laporan builder, dan review r1/r2. Bridge FE 53–56 telah diganti dengan key dari hook. Pemeriksaan statis mencakup ST-12, ST-14, bagian FE ST-15, schema shared, transport, query, permission, native UI, dan checklist kelima skill. Header import RM menggunakan BARCODE; FG menggunakan CODE.

Limitations: Tidak ada file yang diubah. Tidak ada test atau gate yang dijalankan. Browser, responsive, keyboard, dan permission runtime belum diverifikasi; builder menundanya ke S09. Pemeriksaan BE terbatas pada route permission terkait. Hasil test builder tidak diverifikasi ulang.
```

## Disposition (coordinator)

- F7 (medium) — Accepted. Verified: `components/ui/form/main.tsx` renders `<form {...rest}>` without `noValidate`, so browser validation runs before Zod. Fix: pass `noValidate` per owned form (no change to the shared component).
- F13 (medium) — Accepted. Verified: FG adjust invalidates only `["inventory.fg.stock"]` (`use.stock.ts:64`).
- F14 (low) — Accepted. Verified: the labels are hard-coded at `reject-detail.tsx:192`.

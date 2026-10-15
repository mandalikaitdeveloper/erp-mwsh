# Code review FE r1 — outlet inventory view

- Reviewed commit: `ac6baa0f`
- Reviewer: Codex CLI `codex exec -s read-only -m gpt-6.1-sol`
- Exit: 0

```text
Verdict: APPROVED
Ringkasan: Review commit ac6baa0f tidak menemukan masalah high atau medium. Ada satu penyimpangan kecil terhadap interaksi tabel pada spec §6.2.

Findings:
- id: F1
  severity: low
  path: apps/web/src/features/outlet/stock/components/summary-table.tsx:181
  evidence: Spec §6.2 mewajibkan klik baris membuka detail. DataTable tidak menerima handler navigasi baris; hanya kode dan tombol “Detail →” yang menyediakan link.
  fix: Tambahkan navigasi baris yang mempertahankan period_month, dengan akses keyboard yang sesuai.

Coverage: Spec penuh, plan penuh dengan fokus Tasks 9–14 dan Review Focus #5, serta seluruh file FE dalam diff. Pemeriksaan mencakup kedua route, sidebar, detail-header, detail outlet, link daftar, seluruh komponen stock, format, access helper, service, queries, hooks, routeTree.gen.ts, seluruh test yang berubah, dan evidence keamanan. Guard, prefetch loader, matriks izin × trash, urutan hook React, kontrak shared, validasi respons, cache key, serta larangan UI native telah diperiksa.

Limitations: Test dan gate tidak dijalankan sesuai instruksi; hasilnya mengacu pada bukti author dan koordinator. Verifikasi visual/browser menunggu integrasi. Track BE tidak direview ulang.```

## Disposition

- **F1 — rejected.** `DataTable` (`apps/web/src/components/ui/table/data.tsx`) has no row-click API; adding one changes a shared component used by 42 files, outside this feature's scope. Spec §6.2 says "Klik baris **atau** 'Detail →'": the code link and the "Detail →" link both open `/outlet/$slug` with the same `period_month` and are keyboard accessible. Recorded as a low accepted UX gap; a row-click API for `DataTable` is a separate change.

FE code review loop closed with APPROVED at round 1.

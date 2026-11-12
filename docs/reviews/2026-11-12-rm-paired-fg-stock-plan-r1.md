# PLAN review r1 — rm-paired-fg-stock

- Reviewed SHA: 2a62e418
- Reviewer: codex:gpt-6-luna, effort high, `codex exec -s read-only` (Codex 0.167.0)
- Author: claude:claude-opus-5-5

```text
Verdict: REVISE  
Summary: [Certain] Rencana belum memetakan verifikasi untuk seluruh kriteria yang disetujui. AC7a juga belum memiliki pemilik dan tes UI yang memastikan Master RM memakai stok gabungan.

Findings:
- id: F1
  severity: medium
  rule: L007
  path: docs/plans/2026-11-12-rm-paired-fg-stock.md:25
  evidence: T7 hanya mencantumkan kolom Recommendation, Planning, dan Work Order. AC7a di baris 23 hanya menguji `current_stock` serta Master RM adjust. Kode Master RM di `apps/web/src/features/forecast/rm/components/columns.tsx:290` memakai `current_stock` untuk rumus Need Purchase hanya saat `anchor` ada; selain itu, ia memakai `need_produce`. PS1 mengecualikan RM anchor.
  fix: Tambahkan pemilik dan verifikasi UI Master RM untuk baris non-anchor dengan setting aktif. Pastikan Need Purchase memakai stok gabungan.

- id: F2
  severity: medium
  rule: L007
  path: docs/plans/2026-11-12-rm-paired-fg-stock.md:25
  evidence: AC7 mensyaratkan hasil cetak menampilkan jumlah stok saja. T5 menguji endpoint `/report/print`, tetapi T7 hanya menguji sel tabel dan dialog. Tidak ada verifikasi keluaran print frontend; `planning-report.ts:65` mengambil nilai kolom langsung dari row.
  fix: Tambahkan tes atau verifikasi visual untuk hasil print pada T7, dan cantumkan file atau jalur frontend terkait bila perlu perubahan.

- id: F3
  severity: medium
  rule: L007
  path: docs/plans/2026-11-12-rm-paired-fg-stock.md:22
  evidence: Verifikasi T4 mencantumkan AC1–AC6b dan AC8, tetapi tidak menguji PS6. PS6 menetapkan bahwa stok “Di QC” dihitung sebelum handover dan stok FG sesudah handover, tanpa menghitung lot dua kali (`docs/modules/forecast/paired-fg-stock/README.md:60`).
  fix: Tambahkan skenario verifikasi handover yang memastikan kontribusi QC dan FG tidak dihitung bersamaan.

- id: F4
  severity: low
  rule: L007
  path: docs/plans/2026-11-12-rm-paired-fg-stock.md:20-23
  evidence: Tidak ada Verification yang memeriksa PS8: setting hanya mengubah hasil baca dan tidak menulis forecast, override, Work Order, atau PO (`docs/modules/forecast/paired-fg-stock/README.md:62`).
  fix: Tambahkan pemeriksaan tanpa efek samping pada tes T2 atau T4 untuk memastikan data tersebut tetap sama setelah setting dibaca atau diubah.

Coverage: Plan lengkap; dokumen forecast paired FG stock dan bagian terkait dokumen FG; AGENTS.md, CLAUDE.md, product context, ai development flow §§2, 6, 7; skill feature-plan; katalog backend dan frontend; kode dan jalur yang disebut rencana; serta skrip verifikasi di `apps/api/package.json` dan `apps/web/package.json`.  
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. CodeGraph tidak tersedia karena repositori tidak memiliki indeks.```

## Dispositions

- F1 (medium): accepted in part. The premise is wrong: `anchor` in `apps/web/src/features/forecast/rm/components/columns.tsx:289` is the first-period `monthly_data` entry, not an anchor group, so a non-read-only Master RM row already computes Need Purchase from `current_stock`. The missing UI verification is real: T7 adds a Master RM Need Purchase case. AC7a is clarified: a read-only period shows the stored `need_produce`, as today (`columns.tsx:290`).
- F2 (medium): accepted. T7 adds `paired-fg-stock.report.test.ts` for the print and CSV stock column (`planning-report.ts` default branch reads `row[id]`), and lists `planning-report.ts` only if it needs a change.
- F3 (medium): accepted. T4 Verification adds PS6 (QC before handover, FG after, never both).
- F4 (low): accepted. T2 adds PS8 for a setting change; T4 adds PS8 for a read.

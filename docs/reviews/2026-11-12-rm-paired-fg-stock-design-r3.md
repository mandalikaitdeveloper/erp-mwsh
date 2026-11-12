# DESIGN review r3 — rm-paired-fg-stock

- Reviewed SHA: 75bf0630
- Reviewer: codex:gpt-6-luna, effort high, `codex exec -s read-only` (Codex 0.167.0)
- Author: claude:claude-opus-5-5

```text
Verdict: REVISE  
Summary: **[Certain]** Temuan r2 F1–F3 sudah ditutup. Masih ada konflik cakupan antara aturan dan API untuk Master RM, serta satu klaim data tanpa sumber yang dapat diperiksa.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/modules/forecast/paired-fg-stock/api.md:11
  evidence: Baris ini mencakup “Master RM and the Recommendation groups” dan menyatakan `current_stock` menjadi jumlah RM + FG. README membatasi cakupan ke Recommendation dan Planning (`README.md:41-42`), tetapi PS5 juga menerapkan stok gabungan dalam mode `RM_ENGINE` (`README.md:58`). Akibatnya, Master RM dapat ikut berubah tanpa cakupan, tampilan, dan kriteria penerimaan yang jelas.
  fix: Tegaskan apakah Master RM termasuk cakupan. Jika ya, tambahkan cakupan serta kriteria UI dan laporan Master RM. Jika tidak, batasi perubahan API dan pembacaan stok pada Recommendation dan Planning.
- id: F2
  severity: low
  rule: -
  path: docs/modules/forecast/paired-fg-stock/README.md:24
  evidence: Klaim “77 paired RM” dan “Only `KEM-GIF`” tidak menyebut path, query, atau sumber yang bisa diperiksa. Klaim ini mendukung penilaian bahwa hanya `KEM-GIF` dipakai di FG lain.
  fix: Cantumkan sumber atau query read-only yang menghasilkan angka dan pemetaan tersebut.

Coverage: Membaca instruksi repo dan review r1–r2; dokumen forecast paired-FG dan bagian inventory FG yang ditargetkan; katalog aturan backend/frontend; `DESIGN.md`; kode pembaca forecast, proyeksi BOM, stok, perencanaan, scope ordering, kontrak FG, dan route FG. Memeriksa penutupan temuan sebelumnya, pembaca stok, PS3–PS6, F2, serta keputusan SOP. Tidak menjalankan tes atau gate.  
Limitations: Review terbatas pada desain di commit `75bf0630`; tidak memeriksa implementasi perubahan atau memverifikasi data restore.```

## Dispositions

- F1 (medium): accepted. Master RM reads the same row with the planning overlay for non-Others RM (`rm-forecast.read.shared.ts:358,589`), as anchor members do today. README Scope adds Master RM: its "Need Purchase" cell uses the sum (`columns.tsx:283-290`); the stored `need_produce` of the Master RM adjust stays RM only (Out of scope). AC7a and ui.md item 7 added.
- F2 (low): accepted. README Codebase findings name the database, the read-only queries, and the FG codes.

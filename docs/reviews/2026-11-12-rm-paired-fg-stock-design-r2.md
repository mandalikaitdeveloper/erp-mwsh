# DESIGN review r2 — rm-paired-fg-stock

- Reviewed SHA: b6ad77a1
- Reviewer: codex:gpt-6-luna, effort high, `codex exec -s read-only` (Codex 0.167.0)
- Author: claude:claude-opus-5-5

```text
Verdict: REVISE  
Summary: **[Certain]** Temuan r1 F1–F4 sudah ditutup. Masih ada satu konflik cakupan yang dapat membuat laporan Planning terlewat, serta dua detail yang perlu diperjelas.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/modules/forecast/paired-fg-stock/README.md:42
  evidence: Cakupan menyebut CSV dan print Recommendation saja. Namun `ui.md:19` meminta print dan CSV kedua layar, dan `api.md:13` mencakup `planning/report`.
  fix: Selaraskan cakupan dengan UI dan API: masukkan laporan Planning, atau batasi kedua dokumen tersebut ke Recommendation.

- id: F2
  severity: low
  rule: -
  path: docs/modules/forecast/paired-fg-stock/README.md:73
  evidence: AC6 menguji `DISCONTINUE` dan Trash. PS1 juga mengecualikan status `NEW_LAUNCHING`, dan `forecast.types.shared.ts:3` menetapkan hanya `ACTIVE` serta `FAVOURITE` yang eligible.
  fix: Tambahkan acceptance criterion bahwa FG `NEW_LAUNCHING` tidak menambahkan stok FG ke stok RM.

- id: F3
  severity: low
  rule: -
  path: docs/modules/forecast/paired-fg-stock/ui.md:17
  evidence: Subteks menampilkan `FG <y>`, sedangkan API mendefinisikan nilai FG setelah dikalikan multiplier. Misalnya, stok FG 5 dengan multiplier 2 menghasilkan kontribusi stok RM 10; label `FG 10` dapat terbaca sebagai jumlah fisik FG.
  fix: Jelaskan bahwa nilai FG pada subteks adalah kontribusi yang sudah dikonversi ke unit RM.

Coverage: Membaca instruksi repo, product context, dokumen paired-FG dan bagian FG yang ditargetkan, katalog aturan backend/frontend, `DESIGN.md`, serta kode pembaca stok, proyeksi BOM, perencanaan, scope ordering, kontrak FG, dan route FG. Memeriksa penutupan temuan r1 dan keputusan SOP.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Meninjau desain saja; hanya menjalankan `git show b6ad77a1 --stat` untuk commit.```

## Dispositions

- F1 (medium): accepted. README Scope now includes the Planning CSV and print (`planning/report`), as ui.md and api.md say.
- F2 (low): accepted. AC6 adds `NEW_LAUNCHING` (`FORECAST_ELIGIBLE_FG_STATUSES`).
- F3 (low): accepted. ui.md item 4 says `<y>` is the FG contribution in RM units (FG stock × multiplier).

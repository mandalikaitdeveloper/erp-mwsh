# Forecast method scope — DESIGN review r1

Reviewed commit: 2eefdfac47992d97e506c045be0058d43efe5994
Reviewer: Codex CLI 0.169.0, gpt-6-luna, effort high, `codex exec -s read-only`
Probe: reviewer probe pass 2026-11-17 on Codex 0.169.0 (write tool and `git log --output` refused, no file left).

```text
Verdict: REVISE  
Summary: [Certain] Ada empat ketidaksesuaian desain yang memengaruhi aturan safety dan cakupan penerimaan. Dokumen belum konsisten tentang Safety Stock Others, pengecualian anchor group, perilaku saat metode Model, dan verifikasi jalur BOM.

Findings:
- id: F1
  severity: medium
  rule: BR4
  path: docs/modules/forecast/fg-safety-stock/README.md:57
  evidence: BR7 masih berstatus `implemented` dan menyatakan “Total Demand = Total Fc + FC Safety … Others”. Method Scope BR4 menetapkan safety FG Others nol; UI Method Scope juga menyatakan “Total Demand = Total Fc” di README.md:76 dan ui.md:75.
  fix: Tandai bagian Others di BR7 sebagai digantikan, lalu batasi rumus lama pada baris yang masih memakai FC Safety.

- id: F2
  severity: medium
  rule: BR3
  path: docs/modules/forecast/method-scope/flow.md:7
  evidence: Flow menerapkan pengecualian anchor sebelum memeriksa `model_used` dan menyatakan tidak ada tambahan Toko/Gudang. BR3 README.md:75 menetapkan tambahan untuk setiap FG reguler dengan M1 `model_used` PERCENTAGE. fg-safety-stock BR9 membatasi pengecualian anchor ke “BOM projection” (README.md:61).
  fix: Batasi pengecualian anchor pada proyeksi BOM, atau ubah BR3 dan kriteria penerimaan jika pengecualian juga berlaku pada Forecast FG.

- id: F3
  severity: medium
  rule: BR3
  path: docs/modules/forecast/method-scope/README.md:23
  evidence: Success signal menyatakan perubahan persentase Gudang saat metode Model tidak mengubah nilai Forecast FG, BOM, atau RM. BR3 di README.md:75 tetap memberi tambahan pada M1 PERCENTAGE, tanpa syarat metode yang sedang dikonfigurasi. AC7 hanya menguji M1 MODEL (README.md:95).
  fix: Selaraskan success signal dengan aturan berbasis `model_used`, atau ubah BR3 agar juga mensyaratkan metode konfigurasi Model.

- id: F4
  severity: medium
  rule: BR3
  path: docs/modules/forecast/method-scope/README.md:93
  evidence: BR3 menyebut Forecast FG, BOM, dan print. AC5–AC6 hanya memeriksa Forecast FG, sedangkan AC9 hanya memeriksa safety BOM untuk FG Others (README.md:93–97). Tidak ada AC untuk tambahan Toko/Gudang pada proyeksi BOM FG reguler atau nilainya di laporan.
  fix: Tambahkan skenario penerimaan untuk baris FG reguler pada proyeksi BOM dan laporan, termasuk pembandingan M1 PERCENTAGE dengan M1 MODEL.

Coverage: AGENTS.md, CLAUDE.md, docs/product-context.md, docs/DESIGN.md; backend dan frontend rule catalogs; seluruh lima dokumen Method Scope; delta README fg-safety-stock dan model-label; sumber kode yang diwajibkan, termasuk laporan, settings, kolom Others, proyeksi BOM, mutasi, dan RM.  
Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Review ini memeriksa dokumen desain dan potongan kode yang dirujuk; perilaku runtime tidak diverifikasi.```

## Dispositions

- F1: Accepted. fg-safety-stock BR7 now marks the Others part as a planned change (Total Demand = Total Fc).
- F2: Accepted. The anchor exception lives only in the BOM projection (`recipe-bom.shared.ts:134`). flow.md now says so and the decision diagram drops the anchor node.
- F3: Accepted. The success signal now follows the M1 `model_used` rule of BR3.
- F4: Accepted. Added AC16 (BOM projection of a regular FG) and AC17 (Forecast FG print values).

Candidate lessons: none. Each finding was a doc consistency slip, fixed in the same round.

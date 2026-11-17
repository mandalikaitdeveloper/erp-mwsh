# Forecast method scope — DESIGN review r2

Reviewed commit: cbb5c5822
Reviewer: Codex CLI 0.169.0, gpt-6-luna, effort high, `codex exec -s read-only`, delta round

```text
Verdict: REVISE  
Summary: [Certain] F1 belum tuntas: BR7 masih menyatakan Others memakai rumus Total Demand lama, lalu menetapkan perubahan yang bertentangan. Angka AC16 dan AC17 sesuai dengan aturan BR3 serta sumber kode yang diperiksa.

Findings:
- id: F1
  severity: medium
  rule: BR4
  path: docs/modules/forecast/fg-safety-stock/README.md:57
  evidence: Kalimat awal BR7 memasukkan `Others` dalam aturan `Total Demand = Total Fc + FC Safety`, tetapi kalimat berikutnya menetapkan perubahan terencana bahwa Others memiliki FC Safety 0 dan Total Demand = Total Fc.
  fix: Hapus `Others` dari cakupan rumus lama di kalimat awal BR7, lalu pertahankan aturan perubahan terencana untuk Others.

Coverage: Delta Round 2; disposisi F1–F4 Round 1; AC5–AC6 sebagai dasar AC16–AC17; `recipe-bom.shared.ts:125-150`; `forecast-report.ts`.  
Limitations: Tidak menjalankan tes sesuai instruksi. Tidak membaca ulang seluruh target; perilaku runtime tidak diverifikasi.```

## Dispositions

- F1: Accepted. BR7 no longer names Others in the old Total Demand formula; the Others rule names its planned change and the rule until merge.

Candidate lessons: none.

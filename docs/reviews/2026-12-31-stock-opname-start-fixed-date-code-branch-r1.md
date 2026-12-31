# CODE review r1 — stock opname start test with a fixed date

Reviewed commit: `170ba69d9` · Reviewer: Codex CLI, `gpt-6.1-sol`, effort high

Verdict: APPROVED

Summary: [Certain] Perbaikan mengatasi akar masalah dan mempertahankan pembuktian BR7/AC9 tanpa melemahkan assertion. Tidak ada temuan high atau medium. Bukti RED/GREEN dan mutasi berasal dari Record; verifikasi akhir masih terbuka.

Findings:

- **R1 — low**
  - **Rule:** Writing standard, satu instruksi per kalimat.
  - **Path:line:** `docs/lessons/L700-date-rule-test-needs-fixed-clock.md:16`; salinannya di `docs/lessons/README.md:762`.
  - **Evidence:** Kalimat menggabungkan instruksi “Pass a fixed clock…” dan “never compare…” dengan titik koma.
  - **Fix:** Pisahkan menjadi dua kalimat: “Pass a fixed clock to every date rule test. Never compare a fixed future day with the real clock.”

Coverage:

- Membaca AGENTS.md, testing-policy, diff lengkap, dan kelima file perubahan pada bagian terkait.
- Memeriksa `start`, `jakartaToday`, fixture, BR7, dan AC9.
- Tes lama mereproduksi gejala saat tanggal jadwal tercapai. Clock baru menetapkan sehari sebelum jadwal dalam Asia/Jakarta.
- Memeriksa folder tes stock-opname: tidak ada assertion `STOCK_OPNAME_NOT_SCHEDULED` lain.
- Security mencakup diff; aturan T06 sesuai akar masalah. Gap L698/L699 diterima sesuai konteks PR 1241.
- Tidak mengubah file atau menjalankan git, tes, maupun gate.

## Disposition

- R1 (low): rejected. The lesson script takes the rule as one sentence, and the index has the same form in every row.

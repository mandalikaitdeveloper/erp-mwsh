# QA final review r1 — po-date-lock

- Reviewer: codex gpt-6-luna high (read-only)
- Reviewed commit: bab668bc5
- Prompt: /tmp/po-date-created-day/review/qa-final-r1-A.prompt

Verdict: REVISE  
Summary: [Certain] QA meliputi AC1–AC14 dan BR1–BR8. Laporan memuat nama supplier dan item, padahal laporan publik harus memakai kode saja.

Findings:
- id: F1
  severity: medium
  rule: docs/qa/README.md — data sintetis untuk laporan publik
  path: docs/qa/2027-01-01-po-date-lock.md:14
  evidence: Baris live run menyebut supplier `SUP-005` dan item `KTB-GOR`, tetapi juga menampilkan kode item lain dengan nama supplier/item pada WB19: “Botol”, “Tutup Botol”, “SINAR”, dan “Label” di baris 78.
  fix: Hapus nama supplier dan item dari laporan; gunakan kode saja.

Coverage: [Certain] Saya membaca `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, empat dokumen modul, plan lengkap, laporan QA, `docs/qa/README.md`, serta review CODE r1/r2 dan review keamanan BE/FE. BB mencakup AC1–AC14; WB mencakup BR1–BR8. Q1 berstatus accepted; Q2 dan Q3 menunjuk commit `4572f217c` yang tercantum di daftar commit; Q4 punya disposisi “closed, not reproduced”. Bukti `.design-board/qa/po-date-lock/` yang dirujuk ada di disk. Ledger mencatat self-review SA, ARC, BE, dan FE dengan commit; baris self-review QA belum ada, sesuai tahap review ini.

Limitations: [Certain] Saya tidak menjalankan tes atau gate sesuai instruksi. Saya tidak menemukan password dalam teks laporan yang diperiksa.
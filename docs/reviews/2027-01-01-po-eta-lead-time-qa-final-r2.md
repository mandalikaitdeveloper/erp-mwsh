# QA final review r2 — po-eta-lead-time

- Reviewer: codex gpt-6-luna high (read-only)
- Reviewed commit: 1e5eafaab
- Prompt: /tmp/po-eta-lead-time/review/qa-final-r2-A.prompt

Verdict: REVISE  
Summary: Laporan QA mencakup AC1–AC19 dan BR1–BR10. Satu bukti untuk Q1 menunjuk ke `/tmp`, sehingga tidak memenuhi lokasi bukti QA yang diwajibkan.

Findings:
- id: F1
  severity: medium
  rule: docs/qa/README.md — Black box evidence location
  path: docs/qa/2027-01-01-po-eta-lead-time.md:97
  evidence: Catatan N1 merujuk ke `/tmp/po-eta-lead-time/q-tests.log`. Instruksi QA mewajibkan bukti tersimpan di `.design-board/qa/<topic>/`; file di `/tmp` juga tidak tersedia di folder bukti yang diperiksa.
  fix: Pindahkan atau salin log bukti ke `.design-board/qa/po-eta-lead-time/` lalu perbarui referensi N1.

Coverage: Membaca `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, empat dokumen modul, seluruh plan, `docs/qa/README.md`, laporan QA, review CODE dan security, daftar commit, serta isi folder bukti. BB mencakup AC1–AC19; WB mencakup BR1–BR10. Q1 berstatus fixed pada `beda01ac7`, dan commit tersebut tercantum sebagai commit. Ledger memiliki self-review SA, ARC, BE, dan FE dengan commit bernama; self-review QA belum ada, sesuai instruksi untuk round ini. Laporan hanya mencantumkan supplier dan item sebagai kode, serta tidak memuat password.

Limitations: Tidak menjalankan tes atau gate, sesuai instruksi. Tidak meninjau ulang kode secara mendalam karena CODE loop telah disetujui.
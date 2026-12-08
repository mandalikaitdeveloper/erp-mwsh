# QA final review r3 — item S8 Forecast FG on items

Reviewed commit: 9079b33ae (delta)
Reviewer: Codex gpt-6-luna, effort medium, cli row

## Reply

Verdict: **REVISE**

Summary: **[Certain]** F1 dan F2 dari r2 sudah diperbaiki. Namun pemeriksaan baris menemukan satu baris BB dengan pemisah tabel tambahan, sehingga syarat format belum terpenuhi.

Findings:

- **F1 — medium**
  - **Rule:** `docs/qa/README.md` — Black box testing
  - **Path:** `docs/qa/2026-12-08-item-s8-forecast-fg.md:75`
  - **Evidence:** BB55 memiliki pipe tanpa escape pada kolom Steps dan Actual. Pemisahan baris menghasilkan 10 sel, bukan 8.
  - **Fix:** Escape atau ganti pipe dalam teks BB55, lalu pastikan barisnya memiliki 8 kolom dan Result `PASS`.

Coverage: BB1–BB61 diperiksa secara terprogram; BB28 kini memiliki 8 kolom dan Result `PASS`. Ledger mencatat 61 BB rows. Diff r3 hanya mengubah BB28 dan memperbarui ledger; kedua perubahan tersebut tidak menambah defect lain.

Limitations: Tidak menjalankan git atau tes, sesuai instruksi.

## Dispositions

- F1 (medium): accepted; BB55 rewritten without pipes. Programmatic check after the fix: every BB row has 8 cells and Result PASS; every WB row has 7 cells.

Candidate lesson: the orchestrator script flagged the bad row before the r2 commit and the commit went ahead; check the row format result before a QA report commit.

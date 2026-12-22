# Item S12f — DESIGN+PLAN review r8

- Reviewed SHA: `30d9c6d0a`; delta `560ba1e1d..30d9c6d0a` (N0 gate after the #995 port merge: index attribute renames, AC58 part 1 moved to the T4 migration test, 3 new `pj` test callers in N3 and T7).
- Reviewer: `codex:gpt-6-luna` medium, `cli` read-only, `CODEX_HOME=~/.codex`; review worktree at `30d9c6d0a`, `git status --short` empty after the run.
- Result: **APPROVED** (low only).
- R81 rejected with evidence: on PostgreSQL 18.4, `ALTER INDEX qc_incomings_delivery_note_date_idx RENAME COLUMN sj_date TO delivery_note_date` fails with `ERROR: syntax error at or near "column"`. `ALTER TABLE qc_incomings_delivery_note_date_idx RENAME COLUMN sj_date TO delivery_note_date` succeeds and renames the attribute (scratch `_test` database, both in a rolled-back transaction). The plan text stays.

Verdict: APPROVED  
Summary: Delta konsisten pada AC58/AC66, data §10, dan tugas plan terkait. Semua tiga test caller baru tercantum di T7 dan berkasnya ada.  
Findings:
- id: R81
  severity: low
  rule: -
  path: docs/plans/2026-12-21-item-s12f-full-history.md:46
  evidence: N1 menyebut `ALTER TABLE … RENAME COLUMN` “on each index for its attribute.” PostgreSQL memakai `ALTER INDEX … RENAME COLUMN` untuk rename atribut indeks.
  fix: Ubah menjadi `ALTER INDEX <index> RENAME COLUMN <old> TO <new>` agar bentuk statement tepat.
Coverage: Diff 107 baris; README AC58, AC66, N0; data.md §10; plan T4, T7, N0, N1, N3, Ledger; keberadaan tiga test file.  
Limitations: Pemeriksaan baca statis saja. Tidak menjalankan query katalog, `rg` AC58, migrasi, atau test.
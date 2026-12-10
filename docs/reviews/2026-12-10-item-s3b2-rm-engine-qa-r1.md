# QA final review r1: item S3b-2 RM engine on items

Reviewed commit: `d95dfa377` (QA report commit; code head `f0983b1b8`)
Stage: CODE (QA final review, team mode, `.agents/prompt-review.md` → Team mode)
Reviewer CLI: Codex CLI 0.172.0, `codex exec -s read-only` · Model: gpt-6-luna · Effort: medium (plan Execution Context: QA final reviewer)
Inputs: QA report, plan and ledger, module docs, review files of the branch, `git diff 9e74fa0b5..d95dfa377 -- apps packages`
(`/tmp/item-s3b2-rm-engine/qa/branch.diff`, 8911 lines, 64 chunks of ≤ 140 lines, L513), live evidence quoted to `/tmp/item-s3b2-rm-engine/qa/`.
Prompt: `/tmp/item-s3b2-rm-engine/qa/qa-r1.prompt`. Raw reply: `/tmp/item-s3b2-rm-engine/qa/qa-r1.out`.

## Reply

Verdict: REVISE  
Summary: **[Certain]** Laporan QA mencakup AC27–AC33 dan BR22–BR27, dan bukti keamanan sesuai dengan berkas review. Namun, ledger tidak mencantumkan commit untuk self-review SA, dan ada pesan hasil yang keliru saat semua SKU gagal dibaca.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/plans/2026-12-10-item-s3b2-rm-engine.md:165
  evidence: Baris `self-review SA` mencantumkan `–` pada kolom commit masuk/keluar. Laporan QA menyatakan self-review SA tercatat di ledger, tetapi syarat review meminta commit bernama untuk setiap posisi.
  fix: Cantumkan SHA commit yang memuat hasil self-review SA.
- id: F2
  severity: low
  rule: -
  path: apps/api/src/modules/application/forecast/rm/internal/rm-forecast.run.shared.ts:454
  evidence: Jika seluruh item gagal dibaca dan `skippedSkus` kosong, `ratioOverflowCount === skippedSkus.length` bernilai benar. Hasil global lalu menyebut semua item dilewati karena rasio sistem, dengan `(0 RM)`, meski penyebabnya SKU tidak terbaca.
  fix: Tangani `unreadableSkippedCount` saat membentuk pesan hasil kosong, dan uji kasus ketika semua SKU gagal dibaca.

Coverage: AGENTS.md, `docs/qa/README.md`, template, laporan QA, plan dan ledger, modul README/API/UI/flow, bukti QA, berkas review branch dan keamanan, tes yang dikutip, lokasi kode terkait, serta diff dalam chunk yang disediakan.  
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. `team:whoami` gagal karena `origin/staging` tidak terjangkau; HEAD cocok dengan commit review.

## Dispositions (QA)

- F1 (medium, ledger `self-review SA` has no commit): accepted. The SA hand-off note with the self-review result is in README
  `## Ready`, added in `00fe8571c` (`docs(forecast): design item s3b rm recommendation`), and present at the base `9e74fa0b5`.
  Fix: a new ledger row `self-review SA` names `00fe8571c` (a new row, not an edit, so the CODE reviews stay valid: rule 4).
  The QA report names the commit too.
- F2 (low, `resolveEmptyBatchOutcome` message when every eligible item row is corrupt and no SKU can be read): accepted after a
  check. `rm-forecast.run.shared.ts:454`: with `skippedSkus` empty, `ratioOverflowCount === skippedSkus.length` is `0 === 0`, so
  the global result reads "Semua RM dilewati karena system ratio di luar batas … (0 RM)". The counts (`skipped_rm_count`) are
  right; only the message names a wrong cause. `cdf0b32bd` made this reachable: before it, `skipped_items` held ids, so the list
  was never empty in this branch. With readable SKUs, the same branch reads "0 RM tanpa pemakaian …, 0 RM dengan system ratio
  …" (the cause is a corrupt row, not usage or ratio); the reviewer did not name that case. QA does not fix code: this is QA
  report finding Q3, owner BE, open → orchestrator fix dispatch (test-first: all rows corrupt with unreadable SKUs, and with
  readable SKUs).

Candidate lessons: none new. F2 is a gap of the CODE be r1 fix round (a fix changed a precondition of an older branch); the
review-loop rule to re-read callers of a changed return value already covers it [Likely].

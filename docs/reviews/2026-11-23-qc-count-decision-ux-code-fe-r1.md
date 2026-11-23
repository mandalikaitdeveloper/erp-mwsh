# CODE review r1 — qc-count-decision-ux, fe track

- Stage: CODE (track) · Reviewed commit: `f5e34a45079222d59f311fffb646bf8122da933d` (`5fe11f502..f5e34a450`, worktree `qccdux-fe`) · Round 1
- Builder: Codex `gpt-6-luna` high (Orca)
- Reviewers: slice logic — AGY 1.5.14 `gemini-4-neon-high` high, `--mode plan --sandbox`; slices dialogs and attach — Claude 2.1.323 Opus high, `claude -p --tools Read,Grep,Glob` (AGY 429 quota; user decision 2026-11-23)
- Verdicts: logic REVISE (2 medium, 2 low); dialogs REVISE (2 medium, 5 low); attach APPROVED (5 low)
- Fix dispatch: `ctx_52c3f3d1ae22`

| ID | Severity | Disposition |
|---|---|---|
| L-F1 | medium | accepted: toggle item grows on wrap, keeps size variants |
| L-F2 | medium | accepted: session idempotency tests for count and decide, correct field |
| L-F3 | low | accepted: independent negative checks, reason check kept |
| L-F4 | low | accepted: negative REJECT clamped |
| D-F1 | medium | accepted: unchecked lot shows remaining HOLD = HOLD |
| D-F2 | medium | accepted: reference line SJ and Diterima per ui.md |
| D-F3 | low | accepted: untouched GOOD follows the reloaded HOLD |
| D-F4 | low | accepted: one final-quantity helper |
| D-F5 | low | accepted: server paths of hidden fields go to the form root |
| D-F6 | low | accepted: positive permission cases |
| D-F7 | low | accepted: dialog-level AC2, AC5, AC6, AC16 tests |
| A-F1 | low | accepted: preview header title, type label for INCOMING only |
| A-F2 | low | accepted: tooltip on Aksi lainnya |
| A-F3 | low | accepted: no lost click between preview and download |
| A-F4 | low | accepted: AttachmentList Lihat and Unduh tests |
| A-F5 | low | accepted: hidden-iframe download (plan N5 changed, `3c058071b`) |

Candidate lessons: AGY quota ran out mid-review (429); keep a second reviewer family probed before a long run.

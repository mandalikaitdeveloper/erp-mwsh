# CODE review r1 — qc-count-decision-ux change 2, fe track

- Stage: CODE (track) · Reviewed commit: `5753bb4a4` (`d891e10bb..5753bb4a4`, worktree `qccdux-fe`) · Round 1
- Reviewer: Claude 2.1.323 Opus high, `claude -p --tools Read,Grep,Glob` (builder Codex)
- Verdict: REVISE (1 high, 3 medium, 2 low); all accepted

| ID | Severity | Disposition |
|---|---|---|
| F1 | high | accepted: the Koreksi Hitung over-receipt bound is the source count's `previous_qty` (the API reverses before it checks) |
| F2 | medium | accepted: a 422 over-receipt detail never lands on a hidden field, in both dialogs |
| F3 | medium | accepted: the dialog derives item, lot, and count from the current detail; a 409 reload refreshes the versions |
| F4 | medium | accepted: exact request-body test for AC24 and a no-request test for AC29 |
| F5 | low | accepted: `InputForm` for "Alasan koreksi" |
| F6 | low | accepted: one `countReference` helper and one "above" helper |

Candidate lessons: a correction that reverses before it re-checks must compare against the value before the source event, not the current one.

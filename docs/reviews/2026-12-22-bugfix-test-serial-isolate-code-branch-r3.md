# Bugfix test serial isolate — CODE review branch r3

- Reviewed SHA: `5af2bdca4` (branch `bugfix/qc-back-merge-s3-spy-restore`), delta `ba175e4d8..5af2bdca4` (plan revision 4 and `apps/web/src/test/qc/penyerahan/penyerahan.render.tsx`, 58 diff lines).
- Reviewer: `codex:gpt-6-luna` high, `cli` read-only (`codex exec -s read-only`), account `CODEX_HOME=$HOME/.codex`.
- Round: 3. Earlier rounds: r1 (APPROVED on `5b54e2309`), r2 (APPROVED on `99d30d089`).
- Scope: T5, the `tableRow` helper waits on `findAllByText(name)` before `findByRole("row", { name })` (L027).
- Result: **APPROVED**, no findings.

## Reviewer reply

Verdict: APPROVED  
Summary: `findAllByText(name)` may match text outside the table, but the unchanged role query still requires a unique matching row. Missing or duplicated rows still fail, and no assertion is weakened.

Findings:
- None

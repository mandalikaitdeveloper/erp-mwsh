# Item S12f — CODE review fe r2

- Reviewed SHA: `273310e76`, delta `e0446c18a..273310e76` (fixes of r1 Fc1, Fc2 and the error code `STOCK_OPNAME_PIC_INVALID`).
- Reviewer: `codex:gpt-6-luna` medium, `cli` read-only, detached review worktree, `git status --short` empty after the run.
- Result: **APPROVED**.

Verdict: APPROVED
Summary: [Certain] Both review findings fixed. Each LEGACY regression test uses `stock_domain: "LEGACY"` and checks badge or edit guard behavior; `STOCK_OPNAME_PIC_INVALID` replaces old code in web code and tests. No weakened tests or new defects found.
Findings:
- None
Coverage: `fe-r2.diff` lines 1–603; `rg` results across `apps/web/src`.
Limitations: Tests not run. Review limited to supplied diff and requested search; no Git commands run.
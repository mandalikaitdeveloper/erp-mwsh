# QC: no destructive special test

Status: draft. The user accepted the requirements on 2026-12-23. The tasks and the ownership table follow after the DESIGN review
(`feature-plan`). No code before the start bundle.

Requirements: [`docs/modules/qc/special-test/README.md`](../modules/qc/special-test/README.md): BR25–BR30, AC46–AC54, AB13–AB15,
assumptions A7 and A8.

## Notes for the design

- `feature/qc-full-inspection` is in build and reads the destructive flag. Its session reports these dependencies:
  `destructiveTestAtRe`, `needsDeviationReason`, `takenByRecheck`, and `recheckIssues` in `decision-calculation.ts`; the reason of a
  move (its BR14); its AC17, AC23, and AC24. This change merges first (user, 2026-12-23). That branch then removes these parts.
- The reversal block `LOT_SORTED` of that branch also covers other Goods Issues. That branch keeps it, and adds `reversal_blocked` again.
- `hotfix/qc-auto-sj-number` uses the migration `20261222230000_qc_internal_sj`. The migration of this change needs a later timestamp.
- `staging` holds the special test with a renumbered migration. The port to `staging` needs its own migration.

## Execution Context

- Execution mode: `PENDING`
- Transport: `orca`
- Orchestrator and doc author: `claude:claude-opus-5-6`
- Doc reviewer: `codex:gpt-6.3-astra` high
- Main executor (contract): `claude:claude-opus-5-5`
- Parallel executors: `be = claude:claude-opus-5-5; fe = claude:claude-opus-5-5`
- Code reviewer: `codex:gpt-6.3-astra` high; fallback `antigravity:gemini-4-neon-high`
- Review cap: 5 per stage
- Finish: stop before push
- GitHub tracking: `no`
- Team mode: `team`
- Positions: `SA=Kujangga; ARC=Kujangga; BE=Kujangga; FE=Kujangga; QA=Kujangga`
- Base commit: `0369fc96a` (`origin/main`)

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| discovery | – | claude:claude-opus-5-6 | `63743280d` → `d4a913fa8` | `bun run check:workflow` | 0 | the module README and the PRD row; the Ready stop is open |
| discovery | Ready | user | – | – | – | "ya": BR25–BR30, A7, A8, the removal merges first; not deployed; one answer per executor (2026-12-23) |
| self-review SA, ARC | – | claude:claude-opus-5-6 | – | `bun run check:workflow` | 0 | `feature-design` step 6, parts A and B |

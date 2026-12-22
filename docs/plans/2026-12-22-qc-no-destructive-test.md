# QC: no destructive special test

Status: draft. The user accepted the requirements on 2026-12-23. The tasks and the ownership table follow after the DESIGN review
(`feature-plan`). No code before the start bundle.

Requirements: [`docs/modules/qc/special-test/README.md`](../modules/qc/special-test/README.md): BR25–BR31, AC46–AC58, AB13–AB15,
assumptions A7 and A8.

## Notes for the design

- `feature/qc-full-inspection` merges to `main` first (user, 2026-12-23). No code of this change starts before that merge. This branch
  then merges `main`, and the plan checks the names in README → Codebase findings against the merged code.
- The docs of `docs/modules/qc/full-inspection/` need a records task: its BR2, BR14, BR19, AC17, AC23, AC24, and the rows that name them.
- `hotfix/qc-auto-sj-number` uses the migration `20261222230000_qc_internal_sj`. The migration of this change needs a later timestamp.
- `staging` holds the special test with a renumbered migration. The port to `staging` needs its own migration.

## Execution Context

- Execution mode: `PENDING`
- Transport: `orca` for workers; `cli` for the reviewer (`agy --mode plan --sandbox`, read-only)
- Orchestrator and doc author: `claude:claude-opus-5-6`
- Doc reviewer: `antigravity:gemini-4-neon-high` (user, 2026-12-23: the Codex quota is almost used)
- Main executor (contract): `claude:claude-opus-5-5`
- Parallel executors: `be = claude:claude-opus-5-5; fe = claude:claude-opus-5-5`
- Code reviewer: `antigravity:gemini-4-neon-high`; no Codex in this change (user, 2026-12-23)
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
| probe | reviewer | antigravity:gemini-4-neon-high (AGY 1.6.2, cli) | `0e5b81345` | `agy --mode plan --sandbox` write probe and shell probe | 0 | both auto-denied, no file left, `git status --short` empty |
| discovery | merge order | user | – | – | – | "Sortir 100%" merges first; BR31 and AC55–AC57 added; AGY for every review (2026-12-23) |
| review-DESIGN | r1 | antigravity:gemini-4-neon-high | `6ff7b8b31` | `agy --mode plan --sandbox` | REVISE, 0 high, 6 medium | `docs/reviews/2026-12-23-qc-no-destructive-test-design-r1.md`; all 9 accepted |
| review-DESIGN | r2 | antigravity:gemini-4-neon-high | `7e21b0078` | `agy --mode plan --sandbox` | REVISE, 0 high, 1 medium | `docs/reviews/2026-12-23-qc-no-destructive-test-design-r2.md`; accepted |

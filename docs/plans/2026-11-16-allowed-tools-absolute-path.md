# Plan: allowed tools absolute path

Date: 2026-11-16 · Branch: `docs/allowed-tools-absolute-path` (flow §2.0) · Tier: Fast · Job: docs
Modules: `-`

## Brief

- Goal: a Claude worker allowlist rule `Edit(/<absolute path>)` never matches, so the worker gets every edit denied. `orchestrator/references/transports.md:155` tells the orchestrator to write that form.
- Expected result: `transports.md` gives the `//` form for an absolute path, its smoke table records the probe, and lesson L172 holds the incident with that line as its guard.
- Non-goals: no change to the other allowlist rules (`Bash(...)` rules match command text, not paths); no change to `.claude/settings.json` (it has no path rule).

## Design

- Evidence: the follow-ups executor (`docs/plans/2026-11-16-retention-follow-ups.md`, ledger row "T1–T3 run 1") had every Edit denied with `Edit(/Users/…)` rules.
- Probe (2026-11-16, Claude CLI 2.1.311, `claude -p --permission-mode default`, model `sonnet`): `Edit(/tmp/retention-follow-ups/p1.txt)` denied; `Edit(//tmp/retention-follow-ups/p2.txt)` allowed, the file changed.
- Fix: `transports.md:155` → `Edit(//tmp/<topic>/**)`, with one sentence on the rule: a single `/` is relative to the project root, `//` starts an absolute path. Add the probe as a row of the §4 smoke table.
- Lesson: L172 (`lessons.ts new`), area `tooling`, source `execution`, guard = the `transports.md` line. Same commit as the fix (L032).
- Coverage: Clear — the grep of `.agents`, `.claude`, `docs`, `AGENTS.md`, `CLAUDE.md`, and `scripts` finds no other single-slash absolute path rule (history folders excluded).

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | docs | ARC | docs | `.agents/skills/orchestrator/references/transports.md`, `docs/lessons/L172-<slug>.md`, `docs/lessons/README.md` | `lessons-learned`, `orchestrator` | `bun .agents/skills/lessons-learned/scripts/lessons.ts check`; `bun run check:workflow`; `git diff --check`; grep finds no `Edit(/` followed by a non-slash in `.agents` | – |

## Execution Context

- Plan approved: user, 2026-11-16 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline
- Main executor: `claude:sonnet` (user, Plan stop); headless `claude -p --model sonnet` in this worktree with `Edit(//<absolute path>)` rules, `--max-budget-usd 5`
- Code reviewer: `agy:gemini-3.8-flash-high`, effort `high` (user, Plan stop); one DESIGN-stage review of `git diff 5ac20974f..<head>` plus this plan mini (flow §2.0)
- Review cap: 2
- Finish: stop before push
- Team mode: solo
- Positions: SA=n/a; ARC=Mikael Aditya N; BE=n/a; FE=n/a; QA=n/a

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| task | T1 | claude:sonnet | `54bbdd654` → `3f8a1071f` | `lessons.ts new`; `lessons.ts check`; `bun run check:workflow`; `git diff --check` | 0; 0; 0 error; clean | L172, `transports.md:155-156`, smoke row; the run itself used `Edit(//…)` rules and no edit was denied |
| verify | T1 recheck | claude:claude-opus-5-5 | `3f8a1071f` | same checks; grep in `.agents` for an `Edit`, `Read`, or `Write` rule that starts with one slash | 0; only the two intended negative examples (`transports.md:156`, `:308`) | session output |
| review-DESIGN | r1 | agy:gemini-3.8-flash-high (high) | `855462bb2` | `.agents/prompt-review.md` stage DESIGN (workflow docs), diff `5ac20974f..855462bb2` + plan mini | APPROVED, `855462bb2`, 0 high/medium; 2 low accepted as risks | `docs/reviews/2026-11-16-allowed-tools-absolute-path-design-r1.md` |
| cleanup | lessons | claude:claude-opus-5-5 | `2ee0190c8` → `de20b5dff` | `lessons.ts new`; `lessons.ts check` | ok | L173: the push of this branch ran before the go-ahead; the user kept it and chose the draft PR |
| review-DESIGN | r2 | agy:gemini-3.8-flash-high (high) | `de20b5dff` | `.agents/prompt-review.md` stage DESIGN, delta `2ee0190c8..de20b5dff` | APPROVED, `de20b5dff`, 0 high/medium; 1 low fixed in this ledger | `docs/reviews/2026-11-16-allowed-tools-absolute-path-design-r2.md` |

## Record

QA report: n/a — docs-only change.

Verify (docs-only, no build or app test): `lessons.ts check` ok; `bun run check:workflow` 0 error; `git diff --check` clean.

Merge order: PR #343 (`docs/retention-follow-ups`) first; L172 cites its plan ledger.

Lessons: L172, L173 (the branch was pushed before the user's go-ahead)

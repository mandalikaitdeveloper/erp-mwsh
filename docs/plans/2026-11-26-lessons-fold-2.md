# Plan: lessons-fold-2

Date: 2026-11-26 · Branch: `docs/lessons-fold-2026-11-26` (flow §2.0) · Tier: Fast · Job: docs
Modules: `-`

## Brief

- Goal: fold the last 5 active lessons (L316 to L320) into their owner files, so `lessons.ts check` shows 0 active. Main added L318 to L320 on 2026-11-26 (PR #480); L316 and L317 came from PR #476. This plan continues [the first fold plan](2026-11-26-lessons-fold.md) (T1 to T3, built, 19 lessons) on the same branch and in the same PR #478.
- Expected result: 5 lesson files deleted; 5 index rows set to `folded → <owner file>`; each owner file cites the id and keeps every condition of the rule.
- Non-goals: no new rule; no meaning change; no edit of a historical review or plan; no change to `scripts/`.

## Design

Why a second plan mini: the first plan mini holds 3 tasks. A fourth task escalates the tier (flow §2.0 rule 4). The extra work is the same mechanical fold, so it gets its own plan mini on the same branch. Both plans are Fast; no escalation trigger of flow §2 applies (no schema, contract, endpoint, RBAC, or cross-module change).

Audit on the merged tree (`5815874a6`, `lessons.ts check`: 5 active, 310 folded). Only L316 to L320 are active. `git fetch origin --prune` shows no open PR that changes a file in `docs/lessons/` other than this one (#478).

- L316 was kept in the first fold because `check:plan-gate` had no field history. The user asked on 2026-11-26 to fold everything now ("biar sekalian bersih").
- L316: its rule already sits in the two Fast path lines; add the id.
- L317, L318, L319, L320: no owner line cites them; each gets one line (20 words at most).
- Fold table: see N1.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | docs | ARC | docs | `docs/lessons/` (L316, L317, L318 removed; `README.md` rows), `.agents/skills/backend-dev-flow/SKILL.md`, `.agents/skills/frontend-dev-flow/SKILL.md`, `docs/ai-development-flow.md`, `.agents/skills/feature-discovery/SKILL.md`, `.agents/skills/feature-design/SKILL.md`, `.agents/skills/feature-plan/SKILL.md` (Gate) | `lessons-learned` | `bun .agents/skills/lessons-learned/scripts/lessons.ts check` passes; `rg -n -e L316 -e L317 -e L318` hits each owner file of N1; `bun run check:workflow` 0 error | – |
| T2 | docs | ARC | docs | `docs/lessons/` (L319, L320 removed; `README.md` rows), `.agents/skills/feature-plan/SKILL.md` (Task rules), `.agents/skills/feature-execute/SKILL.md`, `docs/ai-development-flow.md` (§8.2), `docs/conventions/check-conventions.md` (the L320 line was added in T2 and moved out again after review F2; net no change) | `lessons-learned` | `lessons.ts check` passes with 0 active; `rg -n -e L319 -e L320` hits each owner file of N1; `bun run check:workflow` 0 error; hand-off: stop, CODE review by another model family | T1 |

Notes:
- N1: Fold table. Every new or changed line ends with its id and has 20 words or fewer per instruction.

| Lesson | Decision | Owner file → section | New or changed line |
|---|---|---|---|
| L316 | Fold | `backend-dev-flow/SKILL.md` line 26 and `frontend-dev-flow/SKILL.md` line 35 (Fast path) | Add `(L316)` after "Wait for the Plan stop." The lines already name the plan mini and the Plan stop. README owner: `backend-dev-flow/SKILL.md` |
| L317 | Fold | `docs/ai-development-flow.md` §8.2, after the table of explicit checks | "Judge a plan gate on the plan state in each commit's parent, never on the first approval (L317, ADR 0018)." |
| L318 | Fold | `feature-discovery/SKILL.md` → Gate (line 16), `feature-design/SKILL.md` → Gate, `feature-plan/SKILL.md` → Gate (review F1: a session that starts at design or plan has no roster answers) | Same sentence in the three gates: "Run `start-feature` steps 0–4, the roster included, before this skill, also when the user starts here (L318)." README owner: `feature-discovery/SKILL.md` |
| L319 | Fold | `feature-plan/SKILL.md` → Task rules (new item 10) and `feature-execute/SKILL.md` §3 step 7 (Commit) | feature-plan: "Name the app typecheck in the Verification of every test task: `bun test` does not type-check (L319)." feature-execute: "Chain a commit after a check with `&&`, never `;` (L319)." README owner: `feature-plan/SKILL.md` |
| L320 | Fold | `docs/ai-development-flow.md` §8.2, after the L317 sentence (review F2: the rule is about writing an explicit CI check, so it sits with the list of explicit checks; moved from `check-conventions.md`) | "Decide a protected-path rule from the changed paths under the folder, not from parsed content (L320, ADR 0019)." README owner: `docs/ai-development-flow.md` |

## Execution Context

- Plan approved: user, 2026-11-26 (Plan stop, flow §5; route: a second plan mini on the same branch and PR)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:opus (chosen by the user at the Plan stop, 2026-11-26). This session (claude:sonnet) coordinates, verifies the diff against the plan, and copies the ledger rows
- Code reviewer: codex:gpt-6-luna, effort high, `codex exec -s read-only` (chosen by the user at the Plan stop; another model family, flow §2.0)
- Review cap: 3
- Finish: push to PR #478 (the user said "lalu push ke PR ini", 2026-11-26)
- Team mode: solo
- Positions: SA=n/a; ARC=this developer; BE=n/a; FE=n/a; QA=n/a

A plan mini has no `Parallel executors`, `Doc reviewer`, `GitHub tracking`, `Base commit`, or
`Environment per track` field. `feature-execute` §1 checks only the fields above.

## Record

QA report: n/a — docs-only change, no endpoint, screen, or form

Lessons: none — this job folds lessons; it adds no new one. Fold due is cleared: `lessons.ts check` shows 0 active

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before
its hand-off.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| Build | T1 | claude:opus | 00476d9e3 → f4b4eee0c | `lessons.ts check` in the commit command; `rg -n -e L316 -e L317 -e L318` over 4 owner files; `bun run check:workflow`; `bun run check:plan-gate` | 0 | lessons ok (2 active, 313 folded); hits `backend-dev-flow:26`, `frontend-dev-flow:35`, `ai-development-flow.md:517`, `feature-discovery:16`; workflow 0 error; plan-gate ok. No lesson |
| Build | T2 | claude:opus | f4b4eee0c → 936009ac6 | same checks; `rg -n -e L319 -e L320` over 3 owner files | 0 | lessons ok (0 active, 315 folded); hits `feature-plan:181`, `feature-execute:115`, `check-conventions.md:70`. The executor reported three N1 lines weaker than their rules (L320, L319, L318). The N1 wording was the coordinator's mistake. No lesson |
| Build | fix | claude:opus | 936009ac6 → bc663b376 | `rg`; `bun run check:workflow`; `bun run check:plan-gate`; `lessons.ts check` in the commit command | 0 | L320 line now "Decide a protected-path rule from the changed paths under the folder, not from parsed content (L320)." L319 line now "Chain a commit after a check with `&&`, never `;` (L319)." L318 stays as N1 wrote it (only `feature-discovery` Gate carries it); the reviewer judges it |
| verify | T1, T2, fix | claude:sonnet (coordinator) | bc663b376 | `git diff` of every owner line; `lessons.ts check`; `bun run check:workflow`; `bun run check:plan-gate` | 0 | Independent check of the executor reports: 5 lesson files deleted (L316 to L320), 0 active lessons, only the 7 owner files and `README.md` changed, every added line read in the diff |
| review r1 | T1, T2 | codex:gpt-6-luna high | bc663b376 | `codex exec -s read-only` (workflow-docs review, diff `00476d9e3..bc663b376`) | 0 | REVISE: 3 findings (1 medium, 2 low), all accepted. Record: `docs/reviews/2026-11-26-lessons-fold-2-review.md` |
| Review fix | F1, F2 | claude:opus | 082295595 → 6daca76d6 | `rg -n -e L318`; `rg -n -e L320`; `bun run check:workflow`; `bun run check:plan-gate`; `lessons.ts check` in the commit command | 0 | L318 now in the Gates of `feature-discovery:16`, `feature-design:20`, `feature-plan:47`. L320 only at `ai-development-flow.md:519`, removed from `check-conventions.md`; README row points to the flow. lessons ok (0 active, 315 folded). No lesson |
| review r2 | T1, T2 | codex:gpt-6-luna high | 46bfe4e6f | `codex exec -s read-only` (delta `bc663b376..46bfe4e6f`) | 0 | APPROVED with 1 low finding (F3, T2 Files list); fixed as the reviewer named it |
| finish | T1, T2 | claude:sonnet | 46bfe4e6f | `check-protected-branch`; `check-commit-msg --range origin/main..HEAD`; `check:bun`; `check:workflow`; `lessons.ts check`; `check:plan-gate`; `test:scripts`; `typecheck:scripts`; `check:security` | 0 | All exit 0: 20 subjects ok; Bun 1.4.5; workflow 0 error; lessons ok (0 active, 315 folded, 5 retired); plan-gate ok; 260 script tests pass; typecheck exit 0; security-quality PASS (18 files, 0 security scopes). No build or app test: docs-only. Behind `origin/main`: 0 |

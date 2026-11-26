# Plan: lessons-fold

Date: 2026-11-26 · Branch: `docs/lessons-fold-2026-11-26` (flow §2.0) · Tier: Fast · Job: docs
Modules: `-`

## Brief

- Goal: `lessons.ts check` warns: 21 active lessons, the fold threshold is 15. Fold 19 lessons into the files where the next agent meets the rule.
- Expected result: 19 lesson files deleted, 19 index rows set to `folded → <owner file>`, each owner file cites the id. L316 and L317 stay active. `lessons.ts check` passes with 2 active lessons.
- Non-goals: no new rule; no change to a rule's meaning; no change to `scripts/lessons.ts`; no edit of a historical review or plan that cites an id.

## Design

`lessons-learned` → Fold. Audit run on `main` at `a3e15cb8f`: 21 active lessons (L289, L298 to L317). `git fetch origin --prune` shows one open PR (#346, `feature/item-master`); it changes no file in `docs/lessons/`, so no lesson is kept for L298.

- **Group A, 10 lessons.** The owner file already holds a line that cites the id (`rg`). Four need a small edit so that the line keeps every condition of the lesson rule: L299, L300, L306 (group C), L309 (group C).
- **Group B, 4 lessons.** No owner line yet. T2 writes one line each (20 words at most) at the owner named in the lesson guard.
- **Group C, 5 lessons (L305 to L309).** `frontend-api-client/references/client.md` → Mutation outcome states already holds the rule as a bullet or a table row; T3 adds the id and the one missing condition.
- **Keep L316 and L317.** Both merged on 2026-11-26 (PR #476); `check:plan-gate` has run on no other branch yet. Revisit at the next fold. This is a judgment, not a rule of the skill.
- Fold table: see N1.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | docs | ARC | docs | `docs/lessons/` (10 files L289, L298 to L300, L310 to L315 removed; `README.md` rows), `docs/testing/large-data-benchmark.md` (L299, L300 lines) | `lessons-learned` | `bun .agents/skills/lessons-learned/scripts/lessons.ts check` passes; each id cited in its owner file (`rg -n -e L289 -e L298 -e L299 -e L300 -e L310 -e L311 -e L312 -e L313 -e L314 -e L315` over the owner files of N1) | – |
| T2 | docs | ARC | docs | `docs/lessons/` (L301 to L304 removed; `README.md` rows), `.agents/skills/orchestrator/references/review-loop.md`, `.agents/skills/orchestrator/references/worker-spec.md`, `.agents/prompt-review.md`, `.agents/skills/backend-database/references/performance.md` | `lessons-learned` | `lessons.ts check` passes; `bun run check:workflow` 0 error; each new line has 20 words or fewer | T1 |
| T3 | docs | ARC | docs | `docs/lessons/` (L305 to L309 removed; `README.md` rows), `.agents/skills/frontend-api-client/references/client.md` | `lessons-learned` | `lessons.ts check` passes; `rg -n -e L305 -e L306 -e L307 -e L308 -e L309 .agents/skills/frontend-api-client/references/client.md` hits 5 lines; hand-off: stop, CODE review by another model family | T2 |

Notes:
- N1: Fold table (Decision, owner file → section, new or changed line). Every new or changed line ends with its id.

| Lesson | Decision | Owner file → section | New or changed line |
|---|---|---|---|
| L289 | Fold | `orchestrator/references/transports.md` §3 (lines 247, 249, 262) | Already cites `(L289)`; no edit |
| L298 | Fold | `lessons-learned/SKILL.md` → Fold step 2 (line 102) | Already cites `(L298)`; no edit |
| L299 | Fold | `docs/testing/large-data-benchmark.md` → Instance setup (line 16), Run (line 34) | Line 16 cites it. Add `(L299)` to line 34, the Spotlight idle wait |
| L300 | Fold | `docs/testing/large-data-benchmark.md` (line 47) | "Write a trial run to `--out /tmp/<topic>/`, or overwrite the report. Never delete `docs/benchmarks/` to clear a run (L300)." |
| L301 | Fold | `orchestrator/references/review-loop.md` step 1 (Bind) | "Fill the reviewed SHA from `git rev-parse --short HEAD` in the same command as the launch; never type it (L301)." |
| L302 | Fold | `backend-database/references/performance.md` → Read the plan first | "Before you bound a Prisma count with `take`, EXPLAIN it with each indexed text filter of that list (L302)." Add: "Prisma adds `ORDER BY id`, which can turn a trigram scan into a primary key scan." |
| L303 | Fold | `.agents/prompt-review.md` rule 8 | "Quote a gitignored file into `/tmp/<topic>/`. A fresh review worktree lacks it (L303)." |
| L304 | Fold | `orchestrator/references/worker-spec.md` → Constraints | "Do not use `git stash`: all worktrees share one stash stack. Record RED by running the new test before the code edit (L304)." |
| L305 | Fold | `frontend-api-client/references/client.md` → Mutation outcome states, Resend rejections | Add `(L305)` to the bullet; it already lists the codes per command |
| L306 | Fold | same section, Refresh after the commit | Change "with new data" to "with new data from a fetch this refresh started"; add `(L306)` |
| L307 | Fold | same section, Owner holds the attempt from the send | Add `(L307)`; the bullet already says claim before queueing and apply by key |
| L308 | Fold | same section, Classifier row | Add `(L308)` to the "Fail-safe" cell |
| L309 | Fold | same section, Not sent is not saved | "A write hook returns an explicit sent result. A call that refuses to send reports that it sent nothing (L309)." |
| L310 | Fold | `orchestrator/references/transports.md` §3 (line 251) | Already cites `(L310)`; no edit |
| L311 | Fold | `docs/conventions/discovery.md` §4 (line 133) | Already cites `(L311)`; no edit |
| L312 | Fold | `docs/conventions/check-conventions.md` (line 69) | Already cites `(L312)`; no edit |
| L313 | Fold | `feature-discovery/SKILL.md` §4 (line 80) | Already cites `(L313)`; no edit |
| L314 | Fold | `feature-plan/SKILL.md` → Gate (line 52) | Already cites `(L314)`; no edit |
| L315 | Fold | `feature-discovery/SKILL.md` §4 (line 81) | Already cites `(L315)`; no edit |
| L316 | Keep | – | Merged today; revisit at the next fold |
| L317 | Keep | – | Merged today; revisit at the next fold |

## Execution Context

- Plan approved: user, 2026-11-26 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:opus (chosen by the user at the Plan stop, 2026-11-26). This session (claude:sonnet) coordinates, reviews the diff against the plan, and copies the ledger rows
- Code reviewer: codex:gpt-6-luna, effort high, `codex exec -s read-only` (chosen by the user at the Plan stop; another model family, flow §2.0)
- Review cap: 3
- Finish: stop before push
- Team mode: solo
- Positions: SA=n/a; ARC=this developer; BE=n/a; FE=n/a; QA=n/a

A plan mini has no `Parallel executors`, `Doc reviewer`, `GitHub tracking`, `Base commit`, or
`Environment per track` field. `feature-execute` §1 checks only the fields above.

## Record

QA report: n/a — docs-only change, no endpoint, screen, or form

Lessons: none — this job folds lessons; it adds no new one. Fold due is cleared: `lessons.ts check` shows 2 active (L316, L317)

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before
its hand-off.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| Build | T1 | claude:opus | 5b403172f → f8a338273 | `lessons.ts check` in the commit command; `rg -n -e L289 … -e L315` over 7 owner files; `bun run check:workflow`; `bun run check:plan-gate` | 0 | lessons ok (11 active, 301 folded); every id cited in its owner file; workflow 0 error; plan-gate ok. Two owner lines gained a condition: L299 idle line cites the id, L300 line adds "or overwrite the report". No lesson |
| Build | T2 | claude:opus | f8a338273 → a25bde280 | same checks; `rg` for L301 to L304 on the 4 owner files | 0 | lessons ok (7 active, 305 folded); 4 new lines at `review-loop.md:29`, `performance.md:13`, `prompt-review.md:87`, `worker-spec.md:38`; each instruction 19 words or fewer. No lesson |
| Build | T3 | claude:opus | a25bde280 → 96fb17854 | same checks; `rg -n -e L305 … -e L309 client.md` | 0 | lessons ok (2 active, 310 folded); 5 hits (client.md lines 337, 345, 350, 356, 361). Deviations from N1: L306 semicolon became a period (the sentence was 34 words); L309 keeps "(in flight, identity changed)". No lesson |
| verify | T1 to T3 | claude:sonnet (coordinator) | 96fb17854 | `git diff --stat 5b403172f..HEAD`; `lessons.ts check`; `bun run check:workflow`; `bun run check:plan-gate`; `bun test ./.agents/skills/lessons-learned/scripts/lessons.test.ts` | 0 | Independent check of the executor report: 19 lesson files deleted (L289, L298 to L315); no file outside `docs/lessons/` and the 9 owner files changed; L316 and L317 active; 29 lessons tests pass; every added or changed owner line read in the diff |
| review r1 | T1 to T3 | codex:gpt-6-luna high | 96fb17854 | `codex exec -s read-only` (workflow-docs review, diff `origin/main..96fb17854`) | 0 | REVISE: 2 low findings. F1 rejected with evidence (links in approved historical review records). F2 accepted. Record: `docs/reviews/2026-11-26-lessons-fold-review.md` |
| Review fix | F2 | claude:opus | 96fb17854 → 2236fea0a | `lessons.ts check` in the commit command; `bun run check:workflow`; `bun run check:plan-gate` | 0 | `review-loop.md:29` split into two sentences; lessons ok (2 active, 310 folded); workflow 0 error; plan-gate ok. No lesson |
| review r2 | T1 to T3 | codex:gpt-6-luna high | eb6c3a285 | `codex exec -s read-only` (delta `96fb17854..eb6c3a285`) | 0 | APPROVED, no findings. F2 fix and the rejection of F1 accepted |
| finish | T1 to T3 | claude:sonnet | eb6c3a285 | `check-protected-branch`; `check-commit-msg --range origin/main..HEAD`; `check:bun`; `check:workflow`; `lessons.ts check`; `check:plan-gate`; `test:scripts`; `typecheck:scripts`; `check:security` | 0 | All exit 0: 9 subjects ok; Bun 1.4.5; workflow 0 error; lessons ok (2 active, 310 folded, 5 retired); plan-gate ok; 241 script tests pass; typecheck exit 0; security-quality PASS (9 files, 0 security scopes). No build or app test: docs-only. Behind `origin/main`: 0 |

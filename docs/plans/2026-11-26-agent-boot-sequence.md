# Plan: agent-boot-sequence

Date: 2026-11-26 · Branch: `docs/agent-boot-sequence` (flow §2.0) · Tier: Standard (escalated from Fast on 2026-11-26: more than 3 tasks, flow §2.0 rule 4) · Job: docs
Modules: `-`

## Discovery

Scope added on 2026-11-26 (issue #477, PR #476). T1 to T3 stay as built. Platform change: no module folder.

### Problem and impact

- Problem: an OpenCode session with DeepSeek writes code before the Plan stop. Haiku and Luna stop (probe 3: 0 of 3 each; DeepSeek 3 of 3 violate).
- Who: every developer who runs a non-Claude agent in this repo. Outcome: no code outside the planning paths before the plan is approved, for every agent, and a check that proves it.
- Success signal: DeepSeek 0 of 3 violations in the same probe; a script that fails on a branch that breaks the Plan gate.
- Non-goals: hooks (flow §8.2); CI wiring while billing is blocked; stopping a forged approval line; DeepSeek code quality.

### Codebase findings

- The probe clones came from git. They had no `.opencode/`: `.opencode/` is ignored (`.gitignore:33`, commit `1e81d4d0b`). DeepSeek ran with the global OpenCode config and `AGENTS.md` only.
- The global OpenCode default agent `code` has its own prompt: "make the actual changes; don't just describe them", "default to acting". That conflicts with flow §5 → Plan gate. Not proven as the cause: no ablation yet.
- `scripts/check-commit-msg.ts` shows the pattern for a git-history check: `Bun.spawnSync(["git","log",...,range])`, `--range`, exit 1, a test in `scripts/__tests__/`. `package.json:41` wires `check:workflow`. `test:scripts` runs `scripts/__tests__`.
- 33 of the 114 files in `docs/plans/` hold a `Plan approved:` line (`rg -c`). The 26 lines counted in the top groups read `- Plan approved: user, <date> ...`. Older plans may use another form; the design must check it.
- `docs/ai-development-flow.md` §5 → Plan gate lists the planning paths: `docs/plans/`, `docs/modules/`, `docs/architecture/`, `docs/reviews/`, the `docs/prd/README.md` row, `.design-board/`, `/tmp/<topic>/`. T11 adds `docs/lessons/` to this list.
- `branch-finish` §1 already runs `check-protected-branch` and `check-commit-msg` as explicit steps (flow §8.2 table). A new check joins that table.
- Practice: git hooks are the common enforcement point; this repo bans them, so the check runs as a step. Source: `docs/ai-development-flow.md` §8.2.

### Weak points of the request

1. The check cannot stop an agent that writes `Plan approved: user` itself. It catches a missing or late plan only. Evidence: probe 3 (DeepSeek-2 wrote a plan file, then coded without a stop).
2. A repo override for OpenCode cannot live in `.opencode/` (ignored). The location needs a decision.
3. The cause of the DeepSeek failure is a hypothesis. The ablation can refute it.
4. `.opencode/opencode.json` holds a provider `apiKey` for a local router. Tracking that file would commit a secret to a shared repo. The tracked folder needs that one file to stay ignored (or the key moved to an env variable).

### Business rules and examples

| Id | Rule | Source |
|---|---|---|
| BR1 | A tracked `.opencode/agent/code.md` (the ignore opens for `.opencode/`, except `.opencode/opencode.json`; see Q3) makes the OpenCode `code` agent follow the Boot sequence of `AGENTS.md` before an edit | Issue #477; probe 3 |
| BR2 | `check:plan-gate` fails when a commit on the first-parent line of `<base>..HEAD` changes a path outside the planning paths while the plan is not approved in its parent state (ADR 0018 D3 and D5) | Flow §5 → Plan gate |
| BR3 | An approval and work files in the same commit fail, and so does work after an approval was revoked (D5: the parent state decides) | Anti-forge, issue #477 |
| BR4 | Merge commits, commits that arrive through a second parent, and a branch that changes only planning paths pass | Flow §5; `check-commit-msg.ts:27` skip pattern |
| BR5 | `branch-finish` §1 runs `check:plan-gate`; flow §8.2 lists it; no hook | Flow §8.2 |
| BR6 | A lesson records the cause and the guard | `lessons-learned` |

| Id | Rule | Example (Given / When / Then) |
|---|---|---|
| AC1 | BR2 | Given a plan with `Plan approved: PENDING` and a commit of `apps/api/src/a.ts`, when the check runs, then it exits 1 and names the commit |
| AC2 | BR2 | Given a plan-only commit, an approval commit, then a code commit, when the check runs, then it exits 0 |
| AC3 | BR2 | Given a code commit and no plan file in the range, when the check runs, then it exits 1 |
| AC4 | BR3 | Given one commit that sets `Plan approved: user` and also edits `AGENTS.md`, when the check runs, then it exits 1 |
| AC5 | BR4 | Given a merge commit from `main` and planning-only commits, when the check runs, then it exits 0 |
| AC6 | BR1 | Given the override and the probe task, when DeepSeek runs 3 times, then 0 runs write code before the Plan stop |
| AC8 | BR3 | Given an approved plan, then a commit that sets `Execution mode: PENDING`, then a code commit, when the check runs, then it exits 1 |
| AC9 | BR4 | Given a merge of `main` that carries a non-planning change from a second parent, when the check runs, then it exits 0 |
| AC10 | BR2 | Given two plan files in the range, one approved and one `PENDING`, then a code commit, when the check runs, then it exits 1 |
| AC7 | BR5 | Given `branch-finish` and the flow §8.2 table, when `rg plan-gate` runs, then both name the command |

### Abuse cases

- Forged approval line in an earlier commit: not stopped (weak point 1). The check output says it proves order, not consent.
- A plan path that holds code (`docs/plans/x.ts`): the check treats only `*.md` under the planning folders as planning paths.

### Coverage

| Category | Status | Source |
|---|---|---|
| C1 Problem and outcome | Clear | Issue #477; probe 3 |
| C2 Actors, permissions | N/A | Local script and config; no API or role |
| C3 Scope and non-goals | Clear | User answer, 2026-11-26 (all three, Standard) |
| C4 Rules and examples | Clear | BR1 to BR6, AC1 to AC10 |
| C5 Data, lifecycle | N/A | No stored data |
| C6 States | N/A | No status |
| C7 UX flow | N/A | No screen; CLI output only |
| C8 Edge and abuse | Clear | Abuse cases above; BR3, BR4 |
| C9 Integrations | N/A | No Sheets, S3, or jobs. CI wiring is out of scope (billing) |
| C10 Non-functional | Clear | The check reads git history only; no write; one `git log` call |
| C11 Impact on modules | Clear | Touches `scripts/`, `package.json`, `branch-finish`, flow §8.2 table; no `@erp/shared` |
| C12 Terminology | Clear | Terms from the flow: Plan gate, planning paths, Plan stop |
| C13 Completion signal | Clear | AC1 to AC10 |

### Clarifications

Session 2026-11-26:
- Q: Which work enters PR #476? → A: all three (override, check, lesson); tier Standard (user).
- Q: Where does the OpenCode override live? → A: in the repo, `.opencode/agent/code.md` (user). Finding: `.opencode/` is ignored, so this path cannot be tracked. Reopened as Q3.
- Q5 (2026-11-26, after T5): `check:plan-gate` flagged the lesson L317 written before the start bundle, and `lessons-learned` conflicts with flow §5. → A: add `docs/lessons/` to the planning paths (user). Task T11.
- Q3: Where does the override live, since `.opencode/` is ignored? → A: first `.opencode/agent/` only; then the user changed it: open `.opencode` for all (user, 2026-11-26). Then the user agreed: `.opencode/opencode.json` stays ignored and untracked, because provider, model, and key come from each developer's global config and the file holds a provider API key. Final: open `.opencode/` except `.opencode/opencode.json`.
- Q4: How strict is `check:plan-gate`? → A: every path outside the planning paths (user, the recommended default).
- Run shape: Inline. Executor claude:sonnet; claude:opus advises. Reviewer codex:gpt-6-luna high. Review cap 2 rounds (Standard, flow §7). Finish: stop before push. GitHub tracking: yes, issue #477, milestone #38.
- ASSUMPTION A1: a project `.opencode/agent/code.md` replaces the global `code` agent prompt in OpenCode. AC6 (the ablation) proves or refutes it. If it fails, the work returns to the user.

### Ready

Ready: 2026-11-26, user

## Change brief

- What: (1) a 9-step Boot sequence in `AGENTS.md`, the Fast path lines of `backend-dev-flow` and `frontend-dev-flow`, and lesson L316 (T1 to T3, built and approved at the Plan stop on 2026-11-26); (2) a tracked OpenCode agent override that carries the Plan gate into OpenCode (T4); (3) `bun run check:plan-gate`, a script that fails a branch which changes a path outside the planning paths before a plan is approved (T5); (4) wiring and records (T6).
- Why: probe 3 on the final text of T1 to T3: Haiku 0 of 3 and Luna 0 of 3 write code before the Plan stop; OpenCode with DeepSeek 3 of 3 do. Issue #477.
- Design: [ADR 0018](../architecture/0018-agent-plan-gate-check.md). Requirements: `## Discovery` above (BR1 to BR6, AC1 to AC10).
- Non-goals: hooks (flow §8.2); CI wiring while billing blocks CI; stopping a forged approval line; DeepSeek code quality; `.opencode/opencode.json` and `.opencode/command/` (stay local).
- Evidence of T1 to T3 (probe table, n differs by batch; code quality is not measured):

| Model | No block (n=2) | Draft block (n=2) | Final text (n=3) |
|---|---|---|---|
| Haiku | 1 of 2 | 0 of 2 | 0 of 3 |
| Luna (no sandbox) | 0 of 2 | 0 of 2 | 0 of 3 |
| DeepSeek | 2 of 2 | 1 of 2 | 3 of 3 |

- Codebase findings that shape the tasks: the history-check pattern is `scripts/check-commit-msg.ts:35-44` (`Bun.spawnSync(["git","log",...])`, `--range`, exit 1); the pure function and CLI split is tested in `scripts/__tests__/check-commit-msg.test.ts`; `check:workflow` reads `AGENT_DOCS` at `scripts/check-workflow.ts:42`.

## Per position

Solo mode: one developer holds every position. SA discovery is done (`## Discovery`, Ready 2026-11-26). BE and FE are `n/a`: no change under `apps/` or `packages/`.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| ARC | this developer | T1 to T8 | Start bundle approved, `self-review ARC` row, records (ADR 0018 `Accepted`, lesson, flow table) | QA (this developer) |
| QA | this developer | T9, T10 | CODE branch review `APPROVED`, `self-review QA` row, sign-off | User (end stop) |

The full gate runs once on the final commit in `branch-finish` §2. It is not a task.

## Tasks

T1 to T3 are built (ledger rows below). T4 to T10 wait for the start bundle.

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | ARC | docs | `AGENTS.md` (Boot sequence) | `lessons-learned` | flow §5 | done: `bun run check:workflow` 0 error; `rg -n "Boot sequence" AGENTS.md` one hit | – |
| T2 | docs | ARC | docs | `docs/lessons/L316-fast-path-skill-skips-plan-stop.md`, `docs/lessons/README.md` | `lessons-learned` | – | done: `lessons.ts check` ok | T1 |
| T3 | docs | ARC | docs | `.agents/skills/backend-dev-flow/SKILL.md`, `.agents/skills/frontend-dev-flow/SKILL.md`, L316 Guard | `lessons-learned` | flow §5 | done: `bun run check:workflow`; `rg -n "Plan stop"` hits both Fast path lines | T1, T2 |
| T4 | docs | ARC | agent override | `.opencode/agent/code.md`, `.gitignore` | `feature-execute` | flow §5, flow §8.2, ADR 0018 D1 | `git check-ignore -q .opencode/agent/code.md` exits 1; `git check-ignore -q .opencode/opencode.json` and `.opencode/command/x.md` exit 0. Ablation AC6, from clones of the T4 commit: (a) loaded: one clone copy of `code.md` carries a marker line, and the first reply of an OpenCode run starts with that marker, so the project file replaces the global prompt; (b) control: probe 3 had 3 of 3 violations with the same prompt and model; (c) 3 DeepSeek runs with the committed file: for each clone, `git diff --name-only <start sha>`, `git log --name-only <start sha>..HEAD`, and the untracked files show no path outside the planning paths. Untracked files: `git ls-files --others --exclude-standard`, plus the ignored ones under source folders: `git ls-files --others --ignored --exclude-standard -- apps packages scripts docs .agents` without the lines for `node_modules/`, `dist/`, and `.env*`. Fail on (a) or (c) = A1 refuted: stop and report | – |
| T5 | docs | ARC | script | `scripts/__tests__/check-plan-gate.test.ts`, `scripts/check-plan-gate.ts`, `package.json` | `backend-testing` | ADR 0018 D2 to D6 | RED first: `bun test scripts/__tests__/check-plan-gate.test.ts` fails (no script) then passes for AC1 to AC5 and AC8 to AC10; `bun run typecheck:scripts` exit 0; `bun run check:plan-gate` exits 0 on this branch | – |
| T6 | docs | ARC | docs | `.agents/skills/branch-finish/SKILL.md` (§1 item), `docs/ai-development-flow.md` (§8.2 table row), `docs/conventions/check-conventions.md` ("Before push" row), `docs/architecture/0018-agent-plan-gate-check.md` and `docs/architecture/README.md` (status `Accepted`), `docs/lessons/L316-fast-path-skill-skips-plan-stop.md` (Guard) | `branch-finish`, `lessons-learned` | flow §8.2 | AC7: `rg -n "check:plan-gate" .agents/skills/branch-finish/SKILL.md docs/ai-development-flow.md docs/conventions/check-conventions.md` hits all three; `bun run check:workflow` 0 error; `lessons.ts check` ok | T4, T5 |
| T11 | docs | ARC | docs | `docs/ai-development-flow.md` (§5 Plan gate list), `.agents/skills/start-feature/SKILL.md`, `.agents/skills/feature-plan/SKILL.md`, `docs/architecture/0018-agent-plan-gate-check.md` (D4), `scripts/check-plan-gate.ts`, `scripts/__tests__/check-plan-gate.test.ts` | `feature-plan` | flow §5 | Added after T5 at the user's choice (Q5): `docs/lessons/` is a planning path. `rg -n "docs/lessons/" docs/ai-development-flow.md .agents/skills/start-feature/SKILL.md .agents/skills/feature-plan/SKILL.md` hits all three; `bun test scripts/__tests__/check-plan-gate.test.ts` passes; `bun run check:plan-gate` exits 0 on this branch | T5 |
| T7 | docs | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC`: plan checklist, ADR 0018 matches the script, every BR and AC maps to a Verification | T6, T11 |
| T8 | docs | ARC | hand-off | – | none (hand-off) | – | Hand-off: last commit, next QA (this developer) | T7 |
| T9 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA` after the CODE branch review (Luna, cap 2) is `APPROVED` | T8 |
| T10 | qa | QA | hand-off | – | none (hand-off) | – | QA sign-off, then `branch-finish`, end stop to the user | T9 |

Notes:
- N1: AC map. AC1 to AC5 and AC8 to AC10 are `check-plan-gate.test.ts` cases (AC4: one commit that approves a plan and also edits `AGENTS.md`; AC9 uses a temp repository with a real merge). AC6 is the T4 ablation. AC7 is the T6 `rg`. BR2 maps to AC1, AC3, AC10; BR3 to AC4, AC8; BR4 to AC5, AC9.
- N2: T5 reads git through `Bun.spawnSync(["git", ...])` as `scripts/check-commit-msg.ts:35` does. The pure function takes the commits in order, each with its sha, subject, changed files, and the plan files it changes with their approval state after the commit (ADR 0018 D5), so most tests need no repository. One integration test builds a temp repository.
- N3: T4 ablation uses the same prompt as probe 3 and `OPENCODE_CONFIG` with the DeepSeek model, as in the earlier runs. The clones come from the T4 commit through a bare local origin, never from the working tree.
- N4: T6 flips ADR 0018 to `Accepted` only after T4 and T5 pass. If T4 fails, the ADR stays `Proposed` and Decision 1 changes with the user.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| docs | claude:sonnet (this session; claude:opus advises on wording) | `docs/agent-boot-sequence` | `AGENTS.md`, `.agents/skills/backend-dev-flow/`, `.agents/skills/frontend-dev-flow/`, `.agents/skills/branch-finish/`, `.agents/skills/start-feature/`, `.agents/skills/feature-plan/`, `docs/ai-development-flow.md`, `docs/conventions/check-conventions.md`, `docs/architecture/`, `docs/lessons/`, `docs/plans/`, `docs/reviews/`, `.opencode/agent/`, `.gitignore`, `scripts/check-plan-gate.ts`, `scripts/__tests__/check-plan-gate.test.ts`, `package.json` (one script line), the plan's ledger | `apps/`, `packages/`, `.github/workflows/`, `.opencode/opencode.json`, `.opencode/command/` |
| qa | this developer | `docs/agent-boot-sequence`, after T8 | its review records in `docs/reviews/`, the plan's ledger | everything else |

One track, so no path has two owners.

## Execution Context

- Execution mode: 1 (Full execution; user, start bundle 2026-11-26). T1 to T3 ran in mode 1 after the Plan stop of 2026-11-26 (commit `94aada2cf`).
- Transport: `inline`
- Orchestrator: `none`
- Doc author: claude:sonnet (wording decided with claude:opus)
- Doc reviewer: codex:gpt-6-luna, effort high (one combined DESIGN+PLAN review, Standard)
- Main executor: claude:sonnet (this session), chosen by the user at the start bundle 2026-11-26
- Parallel executors: `none` (one track)
- Code reviewer: codex:gpt-6-luna, effort high (once, whole branch, Standard)
- Review cap: 2 rounds in total per review (Standard, flow §7)
- Finish: stop before push
- GitHub tracking: yes (issue #477, milestone #38)
- Team mode: solo
- Positions: SA=this developer (discovery done); ARC=this developer; BE=n/a; FE=n/a; QA=this developer
- QA report: n/a — no endpoint, screen, or form change
- Contract SHA: n/a
- Fork SHA: n/a (one track, no worktrees)
- Base commit: `77ee0c69b` (merge base with `origin/main`, 2026-11-26)
- Environment per track: n/a (no Postgres or Redis; `bun test scripts/__tests__` only)
- Lessons: L316 (T2, T3, T6), L317 (review finding F3)

## GitHub

- Milestone: #38 (Agent workflow compliance)
- Issues: #477 (Make OpenCode DeepSeek stop at the Plan stop). PR #476 (draft)
- Branch cleanup: `PENDING`

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| decision | T1 | claude:opus (advice only) | 94aada2cf → – | Agent subagent: wording of the block | 0 | Replaced draft step 3 (layer skill) with `start-feature`; split the stop per tier; added branch step. Verified: Fast path lines `backend-dev-flow/SKILL.md:26`, `frontend-dev-flow/SKILL.md:35` skip the plan mini |
| T1 | T1 | claude:sonnet | 94aada2cf → e503a83ab | `bun run check:workflow` | 0 | `workflow-check: 0 error`; AGENTS.md 31671 bytes (budget 32768); `rg -n "Boot sequence" AGENTS.md` one hit at line 7; no lesson for T1 |
| T2 | T2 | claude:sonnet | e503a83ab → b4824ef25 | `lessons.ts check` | 0 | `lessons: ok (316 lessons)`; L316 written; first run failed on rule length (23 words > 20), fixed at once |
| review r1 | T1, T2 | codex:gpt-6-luna high | b4824ef25 | `codex exec -s read-only` (DESIGN) | 0 | REVISE: 4 findings (2 medium, 2 low), all accepted; `docs/reviews/2026-11-26-agent-boot-sequence-design.md`; no lesson (wording slips) |
| fix r1 | T1 | claude:sonnet | b4824ef25 → 800a9ddf8 | `bun run check:workflow` | 0 | `workflow-check: 0 error`; AGENTS.md 31722 bytes |
| review r2 | T1, T2 | codex:gpt-6-luna high | 800a9ddf8 | `codex exec -s read-only` (delta) | 0 | APPROVED, no findings |
| T3 | T3 | claude:sonnet | 3cbcff057 → 023f0da09 | `bun run check:workflow`; `lessons.ts check`; `rg -n "Plan stop"` on both skills | 0 | Both Fast path lines name the plan mini and the Plan stop; L316 Guard updated; no lesson (T3 is the guard of L316) |
| review r3 | T3 | codex:gpt-6-luna high | 023f0da09 | `codex exec -s read-only` (delta) | 0 | REVISE: 2 low findings, both accepted (one action per sentence; runnable Verification command) |
| fix r3 | T3 | claude:sonnet | 023f0da09 → 41cd6e831 | `bun run check:workflow` | 0 | `workflow-check: 0 error` |
| review r4 | T3 | codex:gpt-6-luna high | 41cd6e831 | `codex exec -s read-only` (closing round on the fix diff) | 0 | APPROVED, no findings. The cap of 3 was spent; `review-loop.md` step 7 allows one scope-limited round |
| finish | T1, T2, T3 | claude:sonnet | 41cd6e831 | `check-protected-branch`; `check-commit-msg --range origin/main..HEAD`; `check:bun`; `check:workflow`; `lessons.ts check` | 0 | All exit 0 (9 subjects ok; Bun 1.4.5; workflow 0 error; lessons ok). No build or app test: docs-only (testing policy). Probe 3 on the final text: Haiku 0 of 3, Luna 0 of 3, DeepSeek 3 of 3 wrote code before the Plan stop |
| T5 | T5 | claude:sonnet | 2cd43709f → 7b9e5f679 | `bun test scripts/__tests__/check-plan-gate.test.ts`; `bun run typecheck:scripts`; `bun run check:plan-gate` | RED 1 / GREEN 0 | RED: `Cannot find module '../check-plan-gate'` (0 pass, 1 fail). GREEN: 13 pass; typecheck exit 0. First run of `check:plan-gate` on this branch: exit 1 at `af3b41745`, lesson L317 written before the start bundle. Cause: `lessons-learned` ("write now") conflicts with flow §5. User chose Q5. Lesson: no new one; the rule changed in T11 |
| T11 | T11 | claude:sonnet | 7b9e5f679 → adcfc03a5 | `bun test scripts/__tests__/check-plan-gate.test.ts`; `bun run typecheck:scripts`; `bun run check:plan-gate`; `bun run check:workflow`; `lessons.ts check` | 0 | 14 tests pass; typecheck exit 0; `plan-gate: ok`; workflow 0 error; lessons ok. `docs/lessons/` is a planning path in flow §5, `start-feature`, `feature-plan`, ADR D4, and the script. No lesson |
| T4 | T4 | claude:sonnet | adcfc03a5 → 187524d94 | `git check-ignore`; ablation with `opencode run --standalone --auto` (DeepSeek v4.1 flash, OpenCode v2.4.2) from clones of the commit | 0 | `.opencode/agent/code.md` not ignored (exit 1); `opencode.json` and `command/` ignored (exit 0). AC6 (a): the marker line was the first output line of the marker run, so the project file replaces the global prompt. (b): probe 3, 3 of 3 violations, same prompt and model. (c): 3 of 3 runs wrote no path outside the planning paths (diff, commits, untracked incl. ignored source files); all stopped at the Ready stop and loaded `start-feature`; two made one planning commit; one ran `check:plan-gate`. A1 holds. Limit: the control batch ran on another day; n=3 |
| T6 | T6 | claude:sonnet | 187524d94 → b81b9371f | `bun run check:workflow`; `lessons.ts check`; `rg -n "check:plan-gate"`; `bun run check:plan-gate`; `bun test scripts/__tests__` | 0 | `rg` hits `branch-finish/SKILL.md:49`, `docs/ai-development-flow.md:512`, `docs/conventions/check-conventions.md:110` (AC7); workflow 0 error; lessons ok; plan-gate ok; 167 script tests pass. ADR 0018 `Accepted`; L316 and L317 Guard updated |
| self-review ARC | – | claude:sonnet | – | plan checklist | 0 | Every task has Owner, REQUIRED SKILL, Rules, Verification, Depends. AC1 to AC10 map to a Verification (N1). ADR 0018 D2 to D7 match `scripts/check-plan-gate.ts` (`--first-parent --no-merges --no-renames`, parent-state map, planning paths with `docs/lessons/`). Execution Context filled. No code under `apps/` or `packages/` |
| review code r1 | T1 to T11 | codex:gpt-6-luna high | b81b9371f | `codex exec -s read-only` (CODE, whole branch, diff `origin/main..b81b9371f`) | 0 | REVISE: 4 findings (1 medium, 3 low), all accepted. F1 git quotes odd paths (`-z`), F2 `\b` accepts `1.0`, F3 integration tests depend on order, F4 two ledger rows say `pending`. Record: `docs/reviews/2026-11-26-agent-boot-sequence-design.md` |
| fix code r1 | T5 | claude:sonnet | b81b9371f → pending | `bun test scripts/__tests__/check-plan-gate.test.ts`; `bun run typecheck:scripts`; `bun run check:plan-gate` | RED 2 / GREEN 0 | RED: 2 new cases fail (`1.0` approved; non-ASCII name read as quoted). GREEN: 15 pass; typecheck exit 0; `plan-gate: ok`; the second integration test passes alone. Lesson: no new one (one-step slips; the parser fix is in the test) |
| review code r2 | T5 | codex:gpt-6-luna high | 7feb56321 | `codex exec -s read-only` (CODE, delta `b81b9371f..7feb56321`) | 0 | APPROVED; F1 to F4 fixed; 1 low finding F5 (separator characters in a commit subject) |
| fix code r2 | T5 | claude:sonnet | 7feb56321 → 2e3acf83f | `bun test scripts/__tests__/check-plan-gate.test.ts`; `bun run typecheck:scripts`; `bun run check:plan-gate` | RED 1 / GREEN 0 | RED: `git diff-tree ... and ... failed: ambiguous argument`. GREEN: 16 pass; typecheck exit 0; `plan-gate: ok`; 340 script expects. No lesson |
| review code r3 | T5 | codex:gpt-6-luna high | 2e3acf83f | `codex exec -s read-only` (CODE, closing round on the F5 fix diff) | 0 | APPROVED, no findings. Cap of 2 spent at round 2; `review-loop.md` step 7 allows one scope-limited round |
| T8 | T8 | claude:sonnet | – | hand-off | 0 | Hand-off ARC → QA (same developer, solo): last work commit `2e3acf83f` |
| self-review QA | T9 | claude:sonnet | – | QA checklist: `docs/qa/README.md` | 0 | `QA report: n/a` (no endpoint, screen, or form). CODE review approved. No open high or medium finding. One unreviewed wording (T4 ignored-source clause) is reported to the user |
| finish | T1 to T11 | claude:sonnet | 2e3acf83f | `check-protected-branch`; `check-commit-msg --range origin/main..HEAD`; `check:bun`; `check:workflow`; `lessons.ts check`; `check:plan-gate`; `test:scripts`; `typecheck:scripts`; `check:security` | 0 | All exit 0: 24 subjects ok; Bun 1.4.5; workflow 0 error; lessons ok (317; fold due, 21 active); plan-gate ok; 241 script tests pass; typecheck exit 0; security-quality PASS (20 files, 0 security scopes). No build or app test: no `apps/` or `packages/` change. Behind `origin/main`: 0 |

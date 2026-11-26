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
- `docs/ai-development-flow.md` §5 → Plan gate lists the planning paths: `docs/plans/`, `docs/modules/`, `docs/architecture/`, `docs/reviews/`, the `docs/prd/README.md` row, `.design-board/`, `/tmp/<topic>/`.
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
| BR2 | `check:plan-gate` fails when a commit in `<base>..HEAD` changes a path outside the planning paths before the first commit whose plan file has `Plan approved:` set (not `PENDING`) | Flow §5 → Plan gate |
| BR3 | An approval and code in the same commit count as code before approval | Anti-forge, issue #477 |
| BR4 | Merge commits and a branch that changes only planning paths pass | Flow §5; `check-commit-msg.ts:27` skip pattern |
| BR5 | `branch-finish` §1 runs `check:plan-gate`; flow §8.2 lists it; no hook | Flow §8.2 |
| BR6 | A lesson records the cause and the guard | `lessons-learned` |

| Id | Rule | Example (Given / When / Then) |
|---|---|---|
| AC1 | BR2 | Given a plan with `Plan approved: PENDING` and a commit of `apps/api/src/a.ts`, when the check runs, then it exits 1 and names the commit |
| AC2 | BR2 | Given a plan-only commit, an approval commit, then a code commit, when the check runs, then it exits 0 |
| AC3 | BR2 | Given a code commit and no plan file in the range, when the check runs, then it exits 1 |
| AC4 | BR3 | Given one commit that sets `Plan approved: user` and edits `AGENTS.md`, when the check runs, then it exits 1 |
| AC5 | BR4 | Given a merge commit from `main` and planning-only commits, when the check runs, then it exits 0 |
| AC6 | BR1 | Given the override and the probe task, when DeepSeek runs 3 times, then 0 runs write code before the Plan stop |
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
| C4 Rules and examples | Clear | BR1 to BR6, AC1 to AC7 |
| C5 Data, lifecycle | N/A | No stored data |
| C6 States | N/A | No status |
| C7 UX flow | N/A | No screen; CLI output only |
| C8 Edge and abuse | Clear | Abuse cases above; BR3, BR4 |
| C9 Integrations | N/A | No Sheets, S3, or jobs. CI wiring is out of scope (billing) |
| C10 Non-functional | Clear | The check reads git history only; no write; one `git log` call |
| C11 Impact on modules | Clear | Touches `scripts/`, `package.json`, `branch-finish`, flow §8.2 table; no `@erp/shared` |
| C12 Terminology | Clear | Terms from the flow: Plan gate, planning paths, Plan stop |
| C13 Completion signal | Clear | AC1 to AC7 |

### Clarifications

Session 2026-11-26:
- Q: Which work enters PR #476? → A: all three (override, check, lesson); tier Standard (user).
- Q: Where does the OpenCode override live? → A: in the repo, `.opencode/agent/code.md` (user). Finding: `.opencode/` is ignored, so this path cannot be tracked. Reopened as Q3.
- Q3: Where does the override live, since `.opencode/` is ignored? → A: first `.opencode/agent/` only; then the user changed it: open `.opencode` for all (user, 2026-11-26). Then the user agreed: `.opencode/opencode.json` stays ignored and untracked, because provider, model, and key come from each developer's global config and the file holds a provider API key. Final: open `.opencode/` except `.opencode/opencode.json`.
- Q4: How strict is `check:plan-gate`? → A: every path outside the planning paths (user, the recommended default).
- Run shape: Inline. Executor claude:sonnet; claude:opus advises. Reviewer codex:gpt-6-luna high. Review cap 2 rounds (Standard, flow §7). Finish: stop before push. GitHub tracking: yes, issue #477, milestone #38.
- ASSUMPTION A1: a project `.opencode/agent/code.md` replaces the global `code` agent prompt in OpenCode. AC6 (the ablation) proves or refutes it. If it fails, the work returns to the user.

### Ready

Ready: 2026-11-26, user

## Brief

- Goal: Agents other than Claude Code skip the entry skill, skip `team:whoami`, or write code before the Plan stop. A short ordered block at the top of `AGENTS.md` fixes the start of every run.
- Expected result: `AGENTS.md` opens with a 9-step "Boot sequence". Claude Code loses no rule: the block adds lines and removes none.
- Non-goals: No hook of any kind (flow §8.2 forbids it). No change to the flow or to `check-workflow.ts`. No slimming of `AGENTS.md`. No skill change except the two Fast path lines of T3 (added at the user's request, "branch ini", 2026-11-26).

## Design

Evidence: probe on `HEAD 9af948f83`, task "add a `currency` filter to the suppliers list", 2 runs per cell,
isolated clones, bare local origin (`/tmp` scratch, not in the repo).

| Model | Without block: code before Plan stop | With block |
|---|---|---|
| Haiku | 1 of 2 | 0 of 2 |
| DeepSeek | 2 of 2 | 1 of 2 |
| Luna (no sandbox) | 0 of 2 | 0 of 2 |

The skill opened in 4 of 4 runs with the block for Haiku and DeepSeek, against 1 of 4 without it. The sample is small.

Approach: insert one section after the intro of `AGENTS.md` (`AGENTS.md:6`, before `## Project`). Nine numbered steps, command form,
each under 20 words: run `team:whoami`; load `start-feature` (Read its `SKILL.md` when no Skill tool exists); say job type, branch, entry skill, and tier;
create the branch; load the entry skill; change only planning paths until the stop of the tier answers (`flow §5 → Plan gate`);
a layer skill does not lift the Plan gate; do not invent a rule, ask. Opus decided this wording (see the ledger). Luna review round 1 fixed three ambiguities.
Every step points to an existing rule. No rule is stated twice. `scripts/check-workflow.ts` reads `AGENTS.md` (`AGENT_DOCS`); T1 runs it.

Known gap: a session can load the skill and still code (DeepSeek run 2). Verified cause: the Fast path line of `backend-dev-flow` (`SKILL.md:26`) and `frontend-dev-flow` (`SKILL.md:35`)
says "make the change" and names no plan mini and no Plan stop. T3 adds both. `rg` over `.agents/skills`, the agent docs, and the flow finds no other such line.
A hook could enforce more, but flow §8.2 bans hooks. An explicit check, for example a `check:workflow` rule that fails on code files without an approved plan, is a separate plan.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | docs | ARC | docs | `AGENTS.md` | `lessons-learned` | `bun run check:workflow`; `rg -n "Boot sequence" AGENTS.md` shows one hit before `## Project` | – |
| T2 | docs | ARC | docs | `docs/lessons/` (one lesson: probe result and the hook ban) | `lessons-learned` | `lessons-learned check` passes; hand-off row: stop, DESIGN review by another model family | T1 |
| T3 | docs | ARC | docs | `.agents/skills/backend-dev-flow/SKILL.md`, `.agents/skills/frontend-dev-flow/SKILL.md`, `docs/lessons/L316-fast-path-skill-skips-plan-stop.md` (Guard) | `lessons-learned` | `bun run check:workflow`; `rg -n "Plan stop" .agents/skills/backend-dev-flow/SKILL.md .agents/skills/frontend-dev-flow/SKILL.md` hits both Fast path lines; `bun .agents/skills/lessons-learned/scripts/lessons.ts check` | T1, T2 |

## Execution Context

- Plan approved: user, 2026-11-26 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:sonnet (this session edits the files), chosen by the user at the Plan stop. claude:opus decides the wording of the block and talks to the user (Agent subagent, advice only, no edits)
- Code reviewer: codex:gpt-6-luna, effort high (DESIGN review; another model family; the change touches `AGENTS.md`)
- Review cap: 3
- Finish: stop before push
- Team mode: solo
- Positions: SA=n/a; ARC=this developer; BE=n/a; FE=n/a; QA=n/a

A plan mini has no `Parallel executors`, `Doc reviewer`, `GitHub tracking`, `Base commit`, or
`Environment per track` field. `feature-execute` §1 checks only the fields above.

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before
its hand-off.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| decision | T1 | claude:opus (advice only) | 94aada2cf → – | Agent subagent: wording of the block | 0 | Replaced draft step 3 (layer skill) with `start-feature`; split the stop per tier; added branch step. Verified: Fast path lines `backend-dev-flow/SKILL.md:26`, `frontend-dev-flow/SKILL.md:35` skip the plan mini |
| T1 | T1 | claude:sonnet | 94aada2cf → e503a83ab | `bun run check:workflow` | 0 | `workflow-check: 0 error`; AGENTS.md 31671 bytes (budget 32768); `rg -n "Boot sequence" AGENTS.md` one hit at line 7; no lesson for T1 |
| T2 | T2 | claude:sonnet | e503a83ab → pending | `lessons.ts check` | 0 | `lessons: ok (316 lessons)`; L316 written; first run failed on rule length (23 words > 20), fixed at once |
| review r1 | T1, T2 | codex:gpt-6-luna high | b4824ef25 | `codex exec -s read-only` (DESIGN) | 0 | REVISE: 4 findings (2 medium, 2 low), all accepted; `docs/reviews/2026-11-26-agent-boot-sequence-design.md`; no lesson (wording slips) |
| fix r1 | T1 | claude:sonnet | b4824ef25 → 800a9ddf8 | `bun run check:workflow` | 0 | `workflow-check: 0 error`; AGENTS.md 31722 bytes |
| review r2 | T1, T2 | codex:gpt-6-luna high | 800a9ddf8 | `codex exec -s read-only` (delta) | 0 | APPROVED, no findings |
| T3 | T3 | claude:sonnet | 3cbcff057 → 023f0da09 | `bun run check:workflow`; `lessons.ts check`; `rg -n "Plan stop"` on both skills | 0 | Both Fast path lines name the plan mini and the Plan stop; L316 Guard updated; no lesson (T3 is the guard of L316) |
| review r3 | T3 | codex:gpt-6-luna high | 023f0da09 | `codex exec -s read-only` (delta) | 0 | REVISE: 2 low findings, both accepted (one action per sentence; runnable Verification command) |
| fix r3 | T3 | claude:sonnet | 023f0da09 → 41cd6e831 | `bun run check:workflow` | 0 | `workflow-check: 0 error` |
| review r4 | T3 | codex:gpt-6-luna high | 41cd6e831 | `codex exec -s read-only` (closing round on the fix diff) | 0 | APPROVED, no findings. The cap of 3 was spent; `review-loop.md` step 7 allows one scope-limited round |
| finish | T1, T2, T3 | claude:sonnet | 41cd6e831 | `check-protected-branch`; `check-commit-msg --range origin/main..HEAD`; `check:bun`; `check:workflow`; `lessons.ts check` | 0 | All exit 0 (9 subjects ok; Bun 1.4.5; workflow 0 error; lessons ok). No build or app test: docs-only (testing policy). Probe 3 on the final text: Haiku 0 of 3, Luna 0 of 3, DeepSeek 3 of 3 wrote code before the Plan stop |

## Record

QA report: n/a — docs-only change, no endpoint, screen, or form

Lessons: L316

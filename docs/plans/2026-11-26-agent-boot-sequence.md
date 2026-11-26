# Plan: agent-boot-sequence

Date: 2026-11-26 · Branch: `docs/agent-boot-sequence` (flow §2.0) · Tier: Fast · Job: docs
Modules: `-`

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

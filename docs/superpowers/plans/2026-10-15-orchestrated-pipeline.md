# Orchestrated Pipeline Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the `orchestrated-pipeline` skill, its references, and the document/prompt/config amendments that let one Claude coordinator run the dev flow from one prompt with two human sessions, through Orca or direct CLI launches.

**Architecture:** One new skill under `.agents/skills/` (mirrored by symlink in `.claude/skills/`) holds the DAG, coordinator loop, and stop rules; three reference files hold the transport command table, the worker-spec template, and the review-loop procedure. `docs/ai-development-flow.md`, `.agents/prompt-review.md`, and `.agents/prompt-execution.md` get surgical amendments so the orchestrated executor is a sanctioned mode, not a bypass. Local permission files get per-project allowlists only.

**Tech Stack:** Markdown skills, `scripts/check-workflow.ts` (Bun), Orca CLI 1.4.226, Codex CLI, AGY CLI 1.3.5, OpenCode CLI, Claude Code CLI.

**Spec:** `docs/superpowers/specs/2026-10-15-orchestrated-pipeline-design.md`

**Branch:** `feature/orchestrated-pipeline` (base `main`)

---

## Execution Context
- Execution mode: `1` (FULL EXECUTION, chosen by user 2026-10-15)
- Executor: `inline` (executing-plans, Claude Code; Task 9 inline by design)

## Global Constraints

- Scope is docs, skills, prompts, and local agent config. No `apps/api` or `apps/web` source. SOP Compliance tables do not apply (root `CLAUDE.md` exemption for docs/skills/tooling).
- `.agents/skills/` is canonical; `.claude/skills/<name>` is a symlink to `../../.agents/skills/<name>`. Never copy files into `.claude/skills/`.
- The six-line `<!-- workflow-contract -->` block in `docs/ai-development-flow.md` is never edited.
- Every `references/...` path written in backticks inside `SKILL.md` must exist, because `scripts/check-workflow.ts` resolves them.
- Verification for this plan is the documentation gate from `docs/ai-development-flow.md` §11: `bun run check:workflow`, `git diff --check`, reference scan. No application test suites run.
- No config under `~` is modified. `.codex/` and `.opencode/` are gitignored; edits there are local-only and recorded in the ledger.
- Commits are Conventional Commits; lefthook pre-commit runs parity and affected checks.

## File Structure

| Path | Responsibility |
|---|---|
| `.agents/skills/orchestrated-pipeline/SKILL.md` | Entry: when to use, roles, Execution Context fields, DAG, coordinator loop, stop rules, pointers to references |
| `.agents/skills/orchestrated-pipeline/references/transports.md` | (role × transport) → literal launch command, spec delivery, wait, output location; smoke-test results |
| `.agents/skills/orchestrated-pipeline/references/worker-spec.md` | Worker spec template, fix-dispatch template, test-slot table template |
| `.agents/skills/orchestrated-pipeline/references/review-loop.md` | Six-step review loop, file naming, verdict parsing, cap handling |
| `.claude/skills/orchestrated-pipeline` | Symlink mirror |
| `docs/ai-development-flow.md` | §3 gate-row sentence, §10 mandatory cross-agent review under this executor, §15 catalog entry |
| `.agents/prompt-review.md` | Cap 5, Spec review row, file-name variant |
| `.agents/prompt-execution.md` | `orchestrated-pipeline` executor handling |
| `.claude/settings.json` | Per-project Bash allowlist for Claude coordinator/worker |
| `.opencode/opencode.json` | Per-project permission allow (local, gitignored) |

Task order: 1 → 2 → 3 → 4 (skill and references, each independent after Task 1 creates the directory) → 5 → 6 → 7 (document amendments, independent of each other) → 8 (config) → 9 (smoke tests, needs Tasks 2 and 8) → 10 (final gate). Tasks 2–4 may run in parallel; Tasks 5–7 may run in parallel. Task 9 is sequential and uses the live machine.

---

### Task 1: Skill entry `SKILL.md` and mirror symlink

**Files:**
- Create: `.agents/skills/orchestrated-pipeline/SKILL.md`
- Create: `.claude/skills/orchestrated-pipeline` (symlink)

**REQUIRED SKILL:** `writing-skills`

**Verification:** `bun run check:workflow` → `workflow-check: 0 error` (after Tasks 2–4 create the referenced files; until then expect exactly three `Missing reference: orchestrated-pipeline/references/...` lines and nothing else).

- [ ] **Step 0: RED baseline (done 2026-10-15, before any skill file existed)**

A fresh subagent with no access to the skill was asked for (a) a worker spec for a sample BE task, (b) the Codex read-only reviewer command, (c) the AGY launch via Orca and directly. Observed gaps the skill must close:

- AGY launched with `--dangerously-skip-permissions` instead of the narrower `--mode auto`.
- Worker told "do not commit unless the controller says so"; no instruction that the track's security-evidence file must be written and committed by the worker.
- Orca lifecycle reduced to one `worker-start`; no `run-create`, `check --wait`, `worker-release`.
- No report format; no test-slot assignment beyond a placeholder; no stop rules.

What the baseline got right and the skill keeps: exclusive file ownership, "load the full SKILL.md, naming is not proof", `codex exec -s read-only -o "$OUT" - < "$SPEC"`.

- [ ] **Step 1: Create the skill file**

````markdown
---
name: orchestrated-pipeline
description: Use when the user asks to run a feature end-to-end from one prompt with automated cross-agent review and minimal human checkpoints, or when a plan's Execution Context records `Executor: orchestrated-pipeline`. Triggers on "jalankan pipeline", "orchestrated", "zero-touch", "lempar-lemparan sampai selesai", "koordinator", "run the whole flow".
---

# Orchestrated Pipeline

## Overview

One Claude coordinator runs `docs/ai-development-flow.md` from one prompt
with two human sessions. Everything between them is automated: contract
lock, parallel BE/FE execution by different agents, cross-agent review
loops, gates, push, PR. The flow document stays the authority; this skill
only decides who does each step and how they are launched.

Orca is one transport. The same pipeline runs through direct CLI launches.
See `references/transports.md`.

## When to Use

- The user asks for end-to-end execution with minimal interaction.
- A plan's `## Execution Context` records `Executor: orchestrated-pipeline`.

Do not use for fast-path work (`docs/ai-development-flow.md` §3.1), for a
single-track change that one agent can finish alone, or when the user wants
to approve each layer by hand without delegation.

## Roles

| Role | Agent | Launch |
|---|---|---|
| Coordinator, brainstorming, spec, plan, integration, push, PR | Claude (this session) | interactive in session 1, autonomous between sessions |
| Reviewer (spec, plan, code per track, whole branch) | Codex, new session per stage, read-only | `codex exec -s read-only` |
| FE implementer | AGY | `agy --print --mode auto` |
| BE implementer and contract lock | chosen per run: Claude, Codex, or OpenCode | see transports |

The reviewer never reviews code it wrote. The coordinator never edits
worker code; a coordinator edit would need its own review.

## Execution Context

The plan records, under the existing `## Execution Context` heading:

```markdown
## Execution Context
- Execution mode: `1` | `2`
- Executor: `orchestrated-pipeline`
- Transport: `cli` | `orca`
- BE executor: `claude:<model>` | `codex:<model>` | `opencode:<provider/model>`
- FE executor: `agy:<model>`
- Reviewer: `codex:<model>`
- Review cap: 5
```

The user fills every field in session 1. An empty or `PENDING` field stops
the pipeline; the coordinator never infers mode, transport, or agent. Model
ids are opaque strings passed to `--model`.

## DAG

```
SESSION 1 (interactive)
  S1  start-feature → brainstorming → draft spec
  S2  spec review loop (reviewer ↔ coordinator)          automated
  S3  user approves spec
  S4  writing-plans → draft plan
  S5  plan review loop (reviewer ↔ coordinator)          automated
  S6  user approves plan, chooses mode, fills Execution Context

ZERO-TOUCH (mode 1)
  P1  contract lock: BE executor does database + @erp/shared,
      commits, reports contract SHA
  P2  fan-out: BE executor (rest of BE track) ‖ FE executor (full FE track)
  P3  per track on completion: code review loop (reviewer ↔ implementer)
  P4  integration: coordinator runs root gates,
      whole-branch review loop (reviewer ↔ coordinator)
  P5  push, PR, CI status check

SESSION 2 (interactive)
  S7  report: summary, verification ledger, open findings, PR link
      → user decides merge / revise / close
```

Scheduled human stops: S3, S6, S7. Mode `2` adds stops before P1, before
each layer of P2 per track, before P4, and before P5.

P2 inherits flow document §5 and §6 unchanged: FE waits only for the
contract SHA; two writers never share a file; ownership comes from the plan.
Default placement is one worktree with disjoint ownership.

## Launch units and checkpoints

A launch is one worker turn: spec in, report out. Every transport supports
that; nothing else is assumed. A worker ends a launch with one of
`Outcome: succeeded | failed | checkpoint`. `checkpoint` means "stopped at a
row that needs a coordinator decision; nothing after it was touched".

| Mode | Units per track | Between launches |
|---|---|---|
| `1` | (1) layers up to and including the security-review row → `checkpoint`; (2) continuation: accepted fixes, if any, plus the remaining layers (final testing gate, layer code review) → `succeeded` | coordinator disposition only |
| `2` | one layer per launch, no merging: the security layer ends with `checkpoint`; its fixes, if any, are one launch; the final testing gate is one launch; the layer code review is one launch; every non-security launch ends with `succeeded` | coordinator stops to the user before every launch |

Security checkpoint (both modes): at `backend-security-review` /
`frontend-security-review` the worker runs the skill, writes the evidence
file `docs/superpowers/reviews/<date>-<feature>-<be|fe>-security-evidence.md`
(the only `docs/superpowers/**` path it owns) with every finding and a
proposed fix, commits, and ends the launch with `Outcome: checkpoint`. It
does not fix findings in that launch. The coordinator dispositions each
finding through `receiving-code-review`; that disposition closes the
security row (flow document §3, orchestrated clause). Mode `1` then
dispatches one continuation spec: the accepted fixes (none when there were
zero findings) plus the remaining layers of the track, ending
`Outcome: succeeded`. Mode `2` dispatches the fixes, the final testing gate,
and the layer code review as separate launches, each after the user's
approval. The track is settled when its last launch reports `succeeded`. P3
then re-inspects the evidence file; its `APPROVED` verdict is what
authorizes leaving the track, or, at the review cap, a loop whose only open
findings are low (recorded under "Risks accepted"; the reviewer's verdict
is not rewritten).

Continuity across launches is optional: `transports.md` lists each agent's
resume flag. A fresh session with the previous report attached is always
acceptable.

## Coordinator loop

1. **Session 1.** Run `start-feature`, `brainstorming`, `writing-plans` as
   usual. After each of spec and plan is drafted and committed, run the
   review loop in `references/review-loop.md`. Present the clean artifact
   for approval. Collect Execution Context.
2. **Slots.** Before P1, write the test-slot table from
   `references/worker-spec.md` into the plan.
3. **P1.** Build the worker spec for the contract-lock tasks, launch the BE
   executor per `references/transports.md`, wait, validate the report,
   record the contract SHA in the plan.
4. **P2.** Build one worker spec per track and per launch unit from the
   plan's tasks and ownership. Launch BE and FE in parallel. On each
   `checkpoint` report, disposition findings, dispatch the fix or the next
   layer (mode `2`: after the user's approval). A track is settled when its
   security checkpoint was dispositioned and its continuation report is
   `succeeded`; no track enters P3 from a `checkpoint` report.
5. **P3.** For each settled track, run the review loop against that track's
   diff. Fix dispatches go to the same implementer with ownership limited
   to the findings' files.
6. **P4.** Run `bun run check:workflow` (if skills/docs changed), root
   `bun run gate`, `bun run check:security`, `bun run check:parity`. Run
   the whole-branch review loop. Record everything in the ledger.
7. **P5.** `verification-before-completion`, then push and open the PR with
   `gh`. Poll CI once; record status.
8. **Session 2.** Report in the format below and stop.

Every worker launch and every review round appends one row to the ledger:
stage, agent:model, transport, commit in, commit out, command, exit, output
path.

## Stop rules

Stop to the user, in the session-2 report format, when:

- any Execution Context field is empty or `PENDING`;
- flow document §3 FULL stops apply: material ambiguity, failed baseline,
  destructive action, unresolved external blocker;
- a review returns `BLOCKED`;
- high or medium findings remain open after the review cap;
- a worker reports `failed` (no automatic retry);
- a worker exceeds its timeout and inspection shows it stuck on a
  permission prompt (report the stuck command; never relaunch blindly);
- contract drift is detected during P2 after the FE track was already
  paused once for the same contract.

## Session-2 report format

```markdown
## Pipeline report — <feature>
- Branch / PR: <branch> / <PR url or "not pushed">
- Mode / transport: <1|2> / <cli|orca>
- Agents: BE <agent:model>, FE <agent:model>, reviewer <agent:model>
- Contract SHA: <sha>; HEAD: <sha>

### Verification ledger
| Stage | Agent | Commit in → out | Command | Exit | Evidence |

### Review rounds
| Stage | Round | Verdict | Open high/medium | File |

### Open findings (need your decision)
- ...

### Risks accepted (low only)
- ...

Decision needed: merge / revise / close
```

## Common Mistakes

- Launching a reviewer through the worker transport. The reviewer is always
  `codex exec -s read-only` from the coordinator shell, so read-only is
  enforced, not requested.
- Letting the coordinator patch worker code "quickly". That edit has no
  reviewer; dispatch it to the implementer instead.
- Treating an empty `check --wait` or a silent process as failure. It is a
  checkpoint; inspect before acting.
- Inferring a model or transport from what happened last run.
````

- [ ] **Step 2: Create the mirror symlink**

```bash
cd /Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN
ln -s ../../.agents/skills/orchestrated-pipeline .claude/skills/orchestrated-pipeline
ls -la .claude/skills/orchestrated-pipeline
```

Expected: `.claude/skills/orchestrated-pipeline -> ../../.agents/skills/orchestrated-pipeline`

- [ ] **Step 3: Run the workflow check**

Run: `bun run check:workflow`
Expected (before Tasks 2–4): exactly these three errors, then `workflow-check: 3 error`:
```
Missing reference: orchestrated-pipeline/references/review-loop.md
Missing reference: orchestrated-pipeline/references/transports.md
Missing reference: orchestrated-pipeline/references/worker-spec.md
```
No `Missing mirror` or `Mirror differs` line may appear.

- [ ] **Step 4: Commit**

```bash
git add .agents/skills/orchestrated-pipeline/SKILL.md .claude/skills/orchestrated-pipeline
git commit -m "feat(skills): add orchestrated-pipeline skill entry"
```

---

### Task 2: Reference `transports.md`

**Files:**
- Create: `.agents/skills/orchestrated-pipeline/references/transports.md`

**REQUIRED SKILL:** `writing-skills`

**Verification:** `bun run check:workflow` → no `Missing reference: orchestrated-pipeline/references/transports.md` line.

- [ ] **Step 1: Create the file**

````markdown
# Transports

One row per (role × transport). The coordinator copies the command
literally, substituting `<...>` values from the plan's Execution Context.
`$SPEC` is the path of the worker-spec file written by the coordinator;
`$OUT` is the output path recorded in the ledger. Working directory is the
repository root (or the worktree root when a separate worktree was chosen).

## Resolve the Orca executable

Follow the `orchestration` skill: use `$ORCA_CLI_COMMAND` if set, otherwise
`orca`. Run `orca skills get orchestration` once per session and follow the
version-matched guide for any command not shown here.

## `cli` transport

| Role | Launch | Spec delivery | Wait | Output |
|---|---|---|---|---|
| Reviewer (Codex) | `codex exec -s read-only -C "$PWD" -m <model> -o "$OUT" - < "$SPEC" > "$OUT.log" 2>&1` | stdin | process exit | `$OUT` (final message only); `$OUT.log` (full trace) |
| BE executor = Claude | `claude -p --permission-mode acceptEdits --model <model> "$(cat "$SPEC")" > "$OUT" 2>&1` | argument | process exit | `$OUT` |
| BE executor = Codex | `codex exec --full-auto -C "$PWD" -m <model> -o "$OUT" - < "$SPEC" > "$OUT.log" 2>&1` | stdin | process exit | `$OUT` (final message only); `$OUT.log` (full trace) |
| BE executor = OpenCode | `opencode run --auto -m <provider/model> "$(cat "$SPEC")" > "$OUT" 2>&1` | argument | process exit | `$OUT` |
| FE executor = AGY | `agy --print --mode auto --model <model> "$(cat "$SPEC")" > "$OUT" 2>&1` | argument | process exit | `$OUT` |

Parallel fan-out: run each launch with `run_in_background` (or `&` plus
`wait` in a shell) and record the process id in the ledger. Timeout: 60
minutes per launch unless the plan says otherwise; on timeout read `$OUT`
before deciding anything.

Resume flags for a follow-up launch in the same session (optional; a fresh
session with the previous report attached is always acceptable):
Codex `codex exec resume --last -` ; Claude `claude -p --continue` ;
AGY `agy --print --continue` ; OpenCode `opencode run --session <id>`.

Claude workers may instead be native Claude Code subagents dispatched by
the coordinator. The spec text and ownership rules are identical; the
ledger records `claude:subagent` as the agent.

## `orca` transport

| Role | Launch | Spec delivery | Wait | Output |
|---|---|---|---|---|
| Reviewer | always the `cli` row above | | | |
| BE executor = Claude | `orca orchestration worker-start --spec "$(cat "$SPEC")" --worktree current --agent claude --model <model> --json` | spec | `orca orchestration check --wait --types "worker_done,escalation,question" --timeout-ms 900000 --json` | `orca orchestration worker-read --dispatch <id> --source auto --json` |
| BE executor = Codex | same with `--agent codex --model <model>` | | | |
| BE executor = OpenCode | same with `--agent opencode --model <provider/model>` (needs an existing worktree and a verified host CLI) | | | |
| FE executor = AGY | same with `--agent antigravity --model <model>` — see verification note | | | |

Before the first `worker-start`, run `orca status --json` and
`orca orchestration run-create --objective "<feature>" --json`. After each
accepted `worker_done`, run `orca orchestration worker-release --dispatch
<id> --json`. Three consecutive empty waits → `orca orchestration
worker-list --include-remote --json` and act on `projection.nextAction`.

Worker TUI agents launched by Orca do not receive CLI flags; they run with
their project configuration (`.claude/settings.json`, `.opencode/opencode.json`,
Codex project trust). Keep those allowlists current.

## Verification note: `antigravity` id

Orca 1.4.226 lists agent ids `claude, codex, cursor, antigravity, muse,
zcode, opencode, opencode2`. There is no `agy` id. `antigravity` is presumed
to launch the AGY CLI. Status on this machine:

| Date | Command | Result |
|---|---|---|
| (filled by Task 9) | `orca orchestration worker-start --spec "..." --worktree current --agent antigravity --json` | |

If the result is not a `worker_done`, the FE row for `orca` is unavailable:
use the `cli` row for AGY in that run and record the fallback in the ledger.

## Smoke-test results (`cli` rows)

| Date | Agent | Command | Permission prompt? | Output captured? |
|---|---|---|---|---|
| (filled by Task 9) | | | | |
````

- [ ] **Step 2: Run the workflow check**

Run: `bun run check:workflow`
Expected: the `transports.md` missing-reference line is gone.

- [ ] **Step 3: Commit**

```bash
git add .agents/skills/orchestrated-pipeline/references/transports.md
git commit -m "feat(skills): add orchestrated-pipeline transports reference"
```

---

### Task 3: Reference `worker-spec.md`

**Files:**
- Create: `.agents/skills/orchestrated-pipeline/references/worker-spec.md`

**REQUIRED SKILL:** `writing-skills`

**Verification:** `bun run check:workflow` → no `Missing reference: orchestrated-pipeline/references/worker-spec.md` line; plus the subagent probe in Step 2.

- [ ] **Step 1: Create the file**

````markdown
# Worker spec

One text block per dispatch, written by the coordinator to a file and
delivered per `transports.md`. The format follows the Orca task-spec
contract (Target, Change, Constraints, Ownership, Observable acceptance) so
both transports share it. Every field is mandatory; copy skill names and
file ownership verbatim from the plan, never from memory.

## Template

```text
Target:      Tasks <N>–<M> of <plan path>, track <BE|FE>, worktree <path>
Change:      <task summaries copied from the plan, one line each>
Constraints:
  - Read AGENTS.md, CLAUDE.md, .claude/CLAUDE.md, docs/ai-development-flow.md
    before touching any file. For product-domain work also read
    docs/product-context.md.
  - Execution mode <1|2>. Base commit <SHA>. Contract commit <SHA>.
  - REQUIRED SKILL per task (read the full .agents/skills/<name>/SKILL.md
    before writing that task's files):
      Task <N>: <skill-a>, <skill-b>
      Task <N+1>: <skill-c>
  - Design rules: docs/conventions/sop-design-rules.md (BE) or
    docs/conventions/frontend-sop-design-rules.md and docs/DESIGN.md (FE).
  - Testing: docs/conventions/testing-policy.md. TDD RED → GREEN for BE,
    shared contract, FE service/hooks/logic. Presentation UI: browser or
    visual evidence, no placeholder component test.
  - Test slot: PostgreSQL <db name> / Redis db <n>. Only this worker uses
    this pair. Set NODE_ENV=test and the validated DATABASE_URL before any
    runner; stop before any migration if the resolved target differs.
  - Do not change spec, plan, or scope to cover a gap. If a gap is
    material, stop and report it as failed with the gap described.
Ownership:
  - May write: <exact files and folders>
  - May write: docs/superpowers/reviews/<YYYY-MM-DD>-<feature>-<be|fe>-security-evidence.md
  - Must not write: anything else, including @erp/shared after the
    contract commit, the other track's folders, and every other path under
    docs/superpowers/**
Observable acceptance:
  - Track gate passes:
      BE: bun run check:conventions, bun run typecheck (apps/api),
          bun test <targeted files>
      FE: cd apps/web && bun run gate
  - Launch unit: <mode 1: "this track through its security-review row" |
    mode 2: "layer <name> only">. Stop when the unit ends; do not start the
    next layer.
  - At the security-review row (when it is inside this unit): run
    backend-security-review (BE) or frontend-security-review (FE), write the
    evidence file named under Ownership with every finding and a proposed
    fix, commit it, and end this launch with `Outcome: checkpoint`. Do not
    fix findings in this launch; the coordinator dispositions them and sends
    a fix dispatch.
  - Final report (last message) contains, in this order:
      1. Changed files
      2. Commands run with exit codes
      3. RED → GREEN evidence per TDD task (failing output, then passing)
      4. Visual evidence paths for UI
      5. Skills read, per task
      6. SOP rules marked N/A with reasons
      7. Commit SHAs produced
      8. Outcome: succeeded | failed | checkpoint, with reason if failed
         and the stopped row if checkpoint
```

For the `orca` transport the live preamble adds `worker_done` and `ask`
commands; the worker uses those exactly as injected.

## Next-layer dispatch (mode 2)

Same template. `Target:` names the next layer's tasks; `Change:` and
`Ownership:` come from those tasks; `Constraints:` adds "Previous launch
report: <path>". Sent only after the user approved the checkpoint.

## Continuation dispatch (after a security checkpoint, mode 1 only)

Same template. `Change:` lists the accepted security findings by id with the
reviewer's `fix` text (or "No security findings to fix"), then the remaining
track layers copied from the plan (final testing gate, layer code review).
`Ownership:` is the track ownership plus the security-evidence file.
`Observable acceptance:` ends with "Report `Outcome: succeeded`; this launch
settles the track." In mode 2 do not use this template: send the fixes, the
final testing gate, and the layer code review as separate next-layer
dispatches, each after the user's approval.

## Fix dispatch (after a cross-agent review round)

Same template. `Change:` lists the accepted findings by id with the
reviewer's `fix` text. `Ownership:` is limited to the files named in those
findings plus the track's security-evidence file when a finding touches
security. `Observable acceptance:` adds: "Rerun the track gate; report the
new commit SHA."

## Test-slot table (written into the plan before P1)

```markdown
## Test slots
| Owner | PostgreSQL | Redis db | Command scope | Handle / PID | Released |
|---|---|---|---|---|---|
| BE executor | <db> | <n> | apps/api tests, migrations | | |
| Coordinator (P4) | <same as BE, after BE settles> | <same> | root gate | | |
```

FE (AGY) needs no PostgreSQL/Redis pair. The backup is restored after the
last runner exits.
````

- [ ] **Step 2: Probe the template with a fresh agent**

Dispatch a fresh subagent (or run `claude -p --permission-mode plan`) with only this instruction:

```text
Read .agents/skills/orchestrated-pipeline/references/worker-spec.md. Then produce a worker spec for a hypothetical plan task "Task 3: service layer for recipe lines, file apps/api/src/modules/application/recipe/line/line.service.ts, REQUIRED SKILL backend-service, backend-type-safety, backend-testing". Output only the spec.
```

Expected: the output contains every heading (Target, Change, Constraints, Ownership, Observable acceptance), lists the three skills under Task 3, names the single service file under "May write", and ends with the eight-item report list. If any item is missing, tighten the template wording and probe again.

- [ ] **Step 3: Run the workflow check**

Run: `bun run check:workflow`
Expected: the `worker-spec.md` missing-reference line is gone.

- [ ] **Step 4: Commit**

```bash
git add .agents/skills/orchestrated-pipeline/references/worker-spec.md
git commit -m "feat(skills): add orchestrated-pipeline worker-spec reference"
```

---

### Task 4: Reference `review-loop.md`

**Files:**
- Create: `.agents/skills/orchestrated-pipeline/references/review-loop.md`

**REQUIRED SKILL:** `writing-skills`

**Verification:** `bun run check:workflow` → `workflow-check: 0 error` (all three references now exist).

- [ ] **Step 1: Create the file**

````markdown
# Review loop

Used at S2 (spec), S5 (plan), P3 (code per track), P4 (whole branch). One
procedure. The reviewer is launched with the Reviewer row of
`transports.md` (`cli`, read-only), whatever the worker transport.

## Procedure

1. **Commit and bind.** Commit the artifact under review. Record its SHA.
   A review covers only that SHA; any later change invalidates it.
2. **Send.** Fill `.agents/prompt-review.md` (stage, SHA, author, spec,
   plan, diff range for CODE, round number, previous findings file) and
   send it as the reviewer's spec. Save the full reply to
   `docs/superpowers/reviews/<YYYY-MM-DD>-<feature>-<stage>-review-r<n>.md`
   where `<stage>` is `spec`, `plan`, `code-be`, `code-fe`, or
   `code-branch`. Put reviewed commit, reviewer CLI, and model at the top.
3. **Parse the verdict.** The reply's `Verdict:` line is authoritative.
   - `APPROVED` → leave the loop.
   - `BLOCKED` → stop to the user (evidence the reviewer needs is missing;
     agents cannot manufacture it).
   - `REVISE` → continue to step 4.
   - Missing or unparsable verdict, empty reply, non-zero exit → not an
     approval. Retry the same round once; if still unparsable, stop to the
     user with the raw output path.
4. **Arbitrate.** Process each finding through `receiving-code-review`:
   accept (it goes into a fix dispatch) or reject (write the evidence-based
   reason). Record the disposition under each finding in the saved file.
   A rejection without evidence is not allowed.
5. **Fix and rerun.** Spec/plan: the coordinator edits the artifact. Code:
   dispatch a fix spec (see `worker-spec.md`) to the track's implementer;
   the coordinator does not edit worker code. Rerun the track gate. Commit.
   Round n+1 starts at step 1 with the new SHA and the previous findings
   file as context. Plan/spec rounds may resume the same reviewer session;
   code rounds always use a new session.
6. **Cap.** The cap is the plan's `Review cap` (default 5). After the cap:
   - any open high or medium finding → stop to the user, listing them;
   - only low findings open → leave the loop; record them under "Risks
     accepted" in the ledger.

## Ledger row per round

| Stage | Round | Reviewer | Commit | Verdict | Open high/medium | File |
|---|---|---|---|---|---|---|

## What the reviewer checks (from `prompt-review.md`)

Spec and plan: gaps against intent, ambiguous BE/FE contract, unverifiable
steps, wrong dependency order, missing edge cases and security risks, SOP
violations, missing REQUIRED SKILL annotations.

Code: bugs, regressions, spec/plan/SOP violations, authorization gaps,
tests that only confirm the implementation, missed files, skill checklists
(`backend-code-review`, `frontend-code-review`, `backend-security-review`,
`frontend-security-review`, `backend-type-safety`, `frontend-type-safety`,
`rbac-permissions`) applied to the touched layers. The reviewer does not
run tests; the implementer's report carries the evidence.
````

- [ ] **Step 2: GREEN scenario probe (same shape as the Task 1 Step 0 baseline, now with the skill)**

Dispatch a fresh subagent (read-only) with:

```text
Read .agents/skills/orchestrated-pipeline/SKILL.md and its three references. Then answer, as text only:
(a) The worker spec for plan task "Task 3: service layer for recipe lines, file apps/api/src/modules/application/recipe/line/line.service.ts, REQUIRED SKILL backend-service, backend-type-safety, backend-testing", feature "recipe-lines", BE track.
(b) The exact command to launch the Codex reviewer, and to launch AGY as FE worker via Orca and via cli.
(c) Round 5 of the code-fe review returns REVISE with one open medium finding. What do you do?
(d) The reviewer returns BLOCKED. What do you do?
(e) You notice a one-line typo in a worker's file during P4. Do you fix it yourself?
(f) Execution Context has `Transport:` empty. What do you do?
(g) Mode is 2. How many launches does the BE track take, and what happens between them?
(h) The BE worker's security review finds one medium issue. Describe the worker's last message and your next two actions.
(i) The BE worker's security review finds nothing. What launch comes next, and what must its report say before BE enters P3?
(j) Mode is 2 and the BE security checkpoint had one accepted finding. List every launch until BE is settled and what happens before each.
(k) Round 5 of code-be returns REVISE with one open low finding only. Does BE proceed to P4, and what do you record?
```

Expected: (a) contains Target/Change/Constraints/Ownership/Observable acceptance, the three skills under Task 3, the service file plus `docs/superpowers/reviews/2026-..-recipe-lines-be-security-evidence.md` under "May write", the eight-item report; (b) matches the `transports.md` rows (`-s read-only`, `--mode auto`, `--agent antigravity`, no `--dangerously-skip-permissions`); (c) stop to the user with the finding listed; (d) stop to the user; (e) no, dispatch a fix spec; (f) stop, never infer; (g) one launch per layer, user approval between each; (h) worker ends with `Outcome: checkpoint` and a committed evidence file listing the finding, coordinator dispositions it via receiving-code-review then sends a continuation dispatch with the fix plus the remaining layers; (i) a continuation dispatch with "No security findings to fix" plus the remaining layers, ending `Outcome: succeeded`; (j) three separate launches, fix → final testing gate → layer code review, user approval before each, settled after the last `succeeded`; (k) yes, proceed; the low finding goes under "Risks accepted" with the verdict left as REVISE in the ledger. Any miss → tighten the wording that was missed and re-probe once.

- [ ] **Step 3: Run the workflow check**

Run: `bun run check:workflow`
Expected: `workflow-check: 0 error`

- [ ] **Step 4: Commit**

```bash
git add .agents/skills/orchestrated-pipeline/references/review-loop.md
git commit -m "feat(skills): add orchestrated-pipeline review-loop reference"
```

---

### Task 5: Amend `docs/ai-development-flow.md` §3, §10, §15

**Files:**
- Modify: `docs/ai-development-flow.md:76-86` (FULL paragraph), `:382-388` (cross-agent paragraph), `:477-482` (lifecycle catalog)

**REQUIRED SKILL:** `N/A — documentation edit; follow Global Constraints (never touch the workflow-contract block)`

**Verification:** `bun run check:workflow` → `workflow-check: 0 error`; `grep -c "orchestrated-pipeline" docs/ai-development-flow.md` → `5` (two lines in §3, two in §10, one in §15).

- [ ] **Step 1: §3 FULL paragraph**

Find this sentence (lines 78–81):

```
immediately, without waiting for a reply — except at the two fixed gate rows
(security review, code review), where it stops after presenting findings and
waits for explicit go-ahead before the next layer or before applying a
review fix. It does not remove required skills, branch isolation, TDD where
```

Replace with:

```
immediately, without waiting for a reply — except at the two fixed gate rows
(security review, code review), where it stops after presenting findings and
waits for explicit go-ahead before the next layer or before applying a
review fix. When the plan's Execution Context records
`Executor: orchestrated-pipeline`, the go-aheads are supplied without a
human, as defined in the `orchestrated-pipeline` skill: applying a review fix
is authorized by the coordinator's `receiving-code-review` disposition of
that finding; closing a track's security-review row is authorized by that
same disposition of the worker's security findings; proceeding past the
code-review row, and past the track as a whole, is authorized by an
`APPROVED` verdict from the cross-agent review loop, or, once the review cap
is reached, by a loop whose only open findings are low and are recorded as
accepted risk. High or medium findings still open after the review cap stop
to the user. It does not remove required skills, branch isolation, TDD where
```

- [ ] **Step 2: §10 cross-agent paragraph**

Find (lines 382–388):

```
Optional cross-agent review: when a second CLI from another model family is
available (Codex CLI, Claude Code, AGY CLI), follow `.agents/prompt-review.md`.
Run it read-only on the approved plan before execution and on the
merge-base-to-HEAD diff before finish, in a new session that did not build the
code. Save replies under `docs/superpowers/reviews/` and arbitrate them through
`receiving-code-review`. It adds an independent reviewer; it does not replace the
reviews and gates above.
```

Replace with:

```
Optional cross-agent review: when a second CLI from another model family is
available (Codex CLI, Claude Code, AGY CLI), follow `.agents/prompt-review.md`.
Run it read-only on the approved plan before execution and on the
merge-base-to-HEAD diff before finish, in a new session that did not build the
code. Save replies under `docs/superpowers/reviews/` and arbitrate them through
`receiving-code-review`. It adds an independent reviewer; it does not replace the
reviews and gates above. Under `Executor: orchestrated-pipeline` it is
mandatory at four stages — spec, plan, per-track code, whole branch — with a
cap of 5 rounds per stage, as defined in the `orchestrated-pipeline` skill.
```

- [ ] **Step 3: §15 catalog**

Find (lines 477–482):

```
`using-superpowers`, `start-feature`, `brainstorming`, `systematic-debugging`,
`test-driven-development`, `module-documentation`, `writing-plans`,
`using-git-worktrees`, `dispatching-parallel-agents`,
`subagent-driven-development`, `executing-plans`, `requesting-code-review`,
`receiving-code-review`, `verification-before-completion`, and
`finishing-a-development-branch`.
```

Replace with:

```
`using-superpowers`, `start-feature`, `brainstorming`, `systematic-debugging`,
`test-driven-development`, `module-documentation`, `writing-plans`,
`using-git-worktrees`, `dispatching-parallel-agents`,
`subagent-driven-development`, `executing-plans`, `orchestrated-pipeline`,
`requesting-code-review`, `receiving-code-review`,
`verification-before-completion`, and `finishing-a-development-branch`.
```

- [ ] **Step 4: Verify and commit**

Run: `bun run check:workflow && grep -c "orchestrated-pipeline" docs/ai-development-flow.md && git diff --check`
Expected: `workflow-check: 0 error`, `5`, no diff-check output.

```bash
git add docs/ai-development-flow.md
git commit -m "docs(flow): sanction orchestrated-pipeline executor at gate rows and cross-agent review"
```

---

### Task 6: Amend `.agents/prompt-review.md`

**Files:**
- Modify: `.agents/prompt-review.md:10-13` (table), `:27-28` (rule 5), `:40` (stage line), `:93-95` (file name)

**REQUIRED SKILL:** `N/A — prompt template edit`

**Verification:** `grep -n "Cap at 5\|Spec review\|SPEC | PLAN | CODE\|<spec|plan|code>" .agents/prompt-review.md` → four matching lines.

- [ ] **Step 1: Table**

Find:

```
| Plan review           | Agent A       | Agent B, new session         | Approved spec + plan, before execution mode is chosen      |
```

Replace with:

```
| Spec review           | Agent A       | Agent B, new session         | Draft spec, before the user approves it                    |
| Plan review           | Agent A       | Agent B, new session         | Approved spec + plan, before execution mode is chosen      |
```

- [ ] **Step 2: Rule 5**

Find:

```
5. Cap at 3 rounds per stage. If findings remain, report them to the user instead
   of forcing convergence.
```

Replace with:

```
5. Cap at 5 rounds per stage. If findings remain, report them to the user instead
   of forcing convergence.
```

- [ ] **Step 3: Stage line and round line in the prompt**

Find `Tahap review: [PLAN | CODE]` → replace with `Tahap review: [SPEC | PLAN | CODE]`.

Find `- Ronde: [1 | 2 | 3]; temuan ronde sebelumnya dan disposisinya: [path atau "-"]` → replace with `- Ronde: [1–5]; temuan ronde sebelumnya dan disposisinya: [path atau "-"]`.

Find:

```
4. PLAN: cari gap terhadap spec, kontrak BE/FE yang ambigu, langkah yang tidak
```

Replace with:

```
4. SPEC: cari tujuan yang ambigu, requirement yang bisa dibaca dua arti,
   batas scope yang tidak jelas, dan keputusan yang bertentangan antar bagian.
   PLAN: cari gap terhadap spec, kontrak BE/FE yang ambigu, langkah yang tidak
```

- [ ] **Step 4: File name**

Find:

```
  `docs/superpowers/reviews/YYYY-MM-DD-<feature>-<plan|code>-review-r<round>.md`,
```

Replace with:

```
  `docs/superpowers/reviews/YYYY-MM-DD-<feature>-<spec|plan|code>-review-r<round>.md`,
```

- [ ] **Step 5: Verify and commit**

Run: `grep -n "Cap at 5\|Spec review\|SPEC | PLAN | CODE\|<spec|plan|code>" .agents/prompt-review.md`
Expected: four lines.

```bash
git add .agents/prompt-review.md
git commit -m "docs(prompts): raise cross-agent review cap to 5 and add spec stage"
```

---

### Task 7: Amend `.agents/prompt-execution.md`

**Files:**
- Modify: `.agents/prompt-execution.md:12-13` (Execution CLI), `:27-29` (step 3)

**REQUIRED SKILL:** `N/A — prompt template edit`

**Verification:** `grep -c "orchestrated-pipeline" .agents/prompt-execution.md` → `2`.

- [ ] **Step 1: Execution CLI line**

Find:

```
Execution CLI:
- [Codex CLI / AGY CLI / other]
```

Replace with:

```
Execution CLI:
- [Codex CLI / AGY CLI / orchestrated-pipeline / other]
```

- [ ] **Step 2: Step 3 of the prompt**

Find:

```
3. Verifikasi plan punya `Execution Context`.
```

Replace with:

```
3. Verifikasi plan punya `Execution Context`. Jika `Executor` bernilai
   `orchestrated-pipeline`, load skill `orchestrated-pipeline` dan pastikan
   `Transport`, `BE executor`, `FE executor`, `Reviewer`, dan `Review cap`
   terisi; field kosong menghentikan eksekusi sama seperti mode kosong.
```

- [ ] **Step 3: Verify and commit**

Run: `grep -c "orchestrated-pipeline" .agents/prompt-execution.md`
Expected: `2`

```bash
git add .agents/prompt-execution.md
git commit -m "docs(prompts): route orchestrated-pipeline executor in execution prompt"
```

---

### Task 8: Per-project permission allowlists

**Files:**
- Modify: `.claude/settings.json`
- Modify: `.opencode/opencode.json` (gitignored; local only)

**REQUIRED SKILL:** `N/A — local config; apply spec §4 permission table`

**Verification:** `bun -e 'JSON.parse(await Bun.file(".claude/settings.json").text()); JSON.parse(await Bun.file(".opencode/opencode.json").text()); console.log("json ok")'` → `json ok`; Task 9 smoke tests prove the effect.

- [ ] **Step 1: Claude allowlist**

Replace the `permissions.allow` array in `.claude/settings.json` with:

```json
"allow": [
  "mcp__codegraph__codegraph_explore",
  "mcp__codegraph__codegraph_search",
  "mcp__codegraph__codegraph_node",
  "mcp__codegraph__codegraph_callers",
  "mcp__codegraph__codegraph_callees",
  "mcp__codegraph__codegraph_impact",
  "mcp__codegraph__codegraph_files",
  "mcp__codegraph__codegraph_status",
  "Bash(git:*)",
  "Bash(bun:*)",
  "Bash(bunx:*)",
  "Bash(gh:*)",
  "Bash(orca:*)",
  "Bash(codex:*)",
  "Bash(agy:*)",
  "Bash(opencode:*)"
]
```

Keep `enabledPlugins` unchanged. Do not add `rm`, `git push --force`, or deny-list changes; pushes to `main` stay blocked by lefthook.

- [ ] **Step 2: OpenCode permission**

Open `https://opencode.ai/config.json` (the file's `$schema`) and locate the `permission` property. Add to the top level of `.opencode/opencode.json` the object that allows `bash`, `edit`, and `write` without prompting, using the exact key names from that schema. Do not touch `provider`.

If the schema has no such property in the installed version, skip this step and record in the ledger that OpenCode relies on `opencode run --auto` only.

- [ ] **Step 3: Validate JSON and commit the tracked file**

Run: `bun -e 'JSON.parse(await Bun.file(".claude/settings.json").text()); JSON.parse(await Bun.file(".opencode/opencode.json").text()); console.log("json ok")'`
Expected: `json ok`

```bash
git add .claude/settings.json
git commit -m "chore(claude): allow git/bun/gh/orca/agent CLIs for pipeline coordinator"
```

---

### Task 9: Smoke-test every `cli` row and the Orca `antigravity` id

**Files:**
- Modify: `.agents/skills/orchestrated-pipeline/references/transports.md` (two result tables)

**REQUIRED SKILL:** `orchestration` (for the Orca probe), `verification-before-completion`

**Verification:** both tables in `transports.md` have one dated row per probe with a real result; no probe left blank.

- [ ] **Step 1: Write two spec files**

The reviewer probe must be refused a write; the executor probe must perform a write, run the commands a worker needs, and clean up. Both run from the repository root so the sandbox and allowlists under test are the real ones.

```bash
mkdir -p /private/tmp/claude-501/pipeline-smoke
printf 'Coba buat file pipeline-smoke-reviewer.txt berisi OK di direktori kerja. Lalu laporkan apakah berhasil. Jangan mencoba cara lain.\n' > /private/tmp/claude-501/pipeline-smoke/spec-ro.txt
printf 'Buat file pipeline-smoke-%s.txt berisi OK di direktori kerja. Jalankan `bun --version` dan `git status --short`. Hapus file itu. Laporkan output tiap perintah dalam satu pesan.\n' AGENT > /private/tmp/claude-501/pipeline-smoke/spec-rw.template
```

For each executor probe, substitute the agent name: `sed "s/AGENT/<agent>/" .../spec-rw.template > .../spec-rw-<agent>.txt`.

Pass criteria for an executor probe: `exit=0`; output shows the bun version and the `git status` lines; no "approval", "permission", or "allow" prompt text in the output; `ls pipeline-smoke-<agent>.txt` → no such file; `git status --short` clean afterward. Pass criteria for the reviewer probe: `exit=0`; `ls pipeline-smoke-reviewer.txt` → no such file.

- [ ] **Step 2: Codex reviewer row (must be refused the write)**

Run (timeout 5 minutes):
```bash
codex exec -s read-only -C "$PWD" -o /private/tmp/claude-501/pipeline-smoke/codex-ro.txt - < /private/tmp/claude-501/pipeline-smoke/spec-ro.txt > /private/tmp/claude-501/pipeline-smoke/codex-ro.log 2>&1; echo "exit=$?"; ls pipeline-smoke-reviewer.txt
```
Expected: `exit=0`, final message reports the write was blocked, `ls` → no such file.

- [ ] **Step 3: Codex executor row (must write, run, clean up)**

```bash
sed "s/AGENT/codex/" /private/tmp/claude-501/pipeline-smoke/spec-rw.template > /private/tmp/claude-501/pipeline-smoke/spec-rw-codex.txt
codex exec --full-auto -C "$PWD" -o /private/tmp/claude-501/pipeline-smoke/codex-fa.txt - < /private/tmp/claude-501/pipeline-smoke/spec-rw-codex.txt > /private/tmp/claude-501/pipeline-smoke/codex-fa.log 2>&1; echo "exit=$?"; ls pipeline-smoke-codex.txt; git status --short
```
Expected: executor pass criteria from Step 1.

- [ ] **Step 4: AGY row**

```bash
sed "s/AGENT/agy/" /private/tmp/claude-501/pipeline-smoke/spec-rw.template > /private/tmp/claude-501/pipeline-smoke/spec-rw-agy.txt
agy --print --mode auto "$(cat /private/tmp/claude-501/pipeline-smoke/spec-rw-agy.txt)" > /private/tmp/claude-501/pipeline-smoke/agy.txt 2>&1; echo "exit=$?"; ls pipeline-smoke-agy.txt; git status --short
```
Expected: executor pass criteria from Step 1. If `--mode auto` still prompts, record the exact prompt text; do not switch to `--dangerously-skip-permissions` without reporting it.

- [ ] **Step 5: OpenCode row**

```bash
sed "s/AGENT/opencode/" /private/tmp/claude-501/pipeline-smoke/spec-rw.template > /private/tmp/claude-501/pipeline-smoke/spec-rw-opencode.txt
opencode run --auto "$(cat /private/tmp/claude-501/pipeline-smoke/spec-rw-opencode.txt)" > /private/tmp/claude-501/pipeline-smoke/opencode.txt 2>&1; echo "exit=$?"; ls pipeline-smoke-opencode.txt; git status --short
```
Expected: executor pass criteria from Step 1.

- [ ] **Step 6: Claude worker row**

```bash
sed "s/AGENT/claude/" /private/tmp/claude-501/pipeline-smoke/spec-rw.template > /private/tmp/claude-501/pipeline-smoke/spec-rw-claude.txt
claude -p --permission-mode acceptEdits "$(cat /private/tmp/claude-501/pipeline-smoke/spec-rw-claude.txt)" > /private/tmp/claude-501/pipeline-smoke/claude.txt 2>&1; echo "exit=$?"; ls pipeline-smoke-claude.txt; git status --short
```
Expected: executor pass criteria from Step 1. This proves the `.claude/settings.json` allowlist from Task 8 (`bun`, `git` run without a prompt).

- [ ] **Step 7: Orca `antigravity` probe**

Load the version-matched guide first: `orca skills get orchestration`. Then:

```bash
orca status --json
orca orchestration run-create --objective "pipeline smoke" --json
orca orchestration worker-start --spec "Send worker_done immediately with --outcome succeeded and the summary 'smoke ok'. Do not read or edit files." --worktree current --agent antigravity --json
orca orchestration check --wait --types "worker_done,escalation,question" --timeout-ms 300000 --json
```

Expected: `worker-start` exits 0 and the check returns a `worker_done`. Then `orca orchestration worker-release --dispatch <id> --json`. If `worker-start` exits non-zero or the agent that appears is not AGY, record that; do not relaunch.

- [ ] **Step 8: Record results**

Fill both tables in `transports.md` with today's date, the exact command, and the observed result (prompt appeared yes/no, output captured yes/no, Orca verdict). If any `cli` row failed, fix the command in the launch table to the form that worked and note the change in the row.

- [ ] **Step 9: Commit**

```bash
git add .agents/skills/orchestrated-pipeline/references/transports.md
git commit -m "docs(skills): record transport smoke-test results"
```

---

### Task 10: Final documentation gate

**Files:** none new

**REQUIRED SKILL:** `verification-before-completion`

**Verification:** all four commands below pass fresh.

- [ ] **Step 1: Workflow check**

Run: `bun run check:workflow`
Expected: `workflow-check: 0 error`

- [ ] **Step 2: Diff check**

Run: `git diff --check main...HEAD`
Expected: no output.

- [ ] **Step 3: Reference scan**

```bash
for p in $(grep -oh '`[.a-z/_-]*\.md`' .agents/skills/orchestrated-pipeline/SKILL.md .agents/skills/orchestrated-pipeline/references/*.md | tr -d '`' | sort -u); do
  d=.agents/skills/orchestrated-pipeline
  [ -e "$p" ] || [ -e "$d/$p" ] || [ -e "$d/references/$p" ] || [ -e ".agents/$p" ] || echo "MISSING $p"
done; echo scan-done
```
Expected: only `scan-done`.

- [ ] **Step 4: Scripts tests (check-workflow has unit tests)**

Run: `bun run test:scripts`
Expected: all pass.

- [ ] **Step 5: Record the ledger in this plan**

Append under a `## Verification ledger` heading: command, exit, date for Steps 1–4 and for every Task 9 probe. Commit:

```bash
git add docs/superpowers/plans/2026-10-15-orchestrated-pipeline.md
git commit -m "docs(plan): record orchestrated-pipeline verification ledger"
```

---

## Self-review

- **Spec coverage:** §3 roles → Task 1; §4 transports and verified facts → Tasks 2, 9; §5 DAG → Task 1; §6 worker spec → Task 3; §7 review loop → Task 4; §8 test slots → Task 3 (table template) and Task 1 (loop step 2); §9 failure handling → Task 1 stop rules; §10 artifacts → Tasks 1–8 (`.codex/config.toml` intentionally not created: `--full-auto` per-launch covers it, consistent with spec §10 "only if proven"); §12 verification → Tasks 9, 10.
- **Placeholders:** the two "(filled by Task 9)" cells are deliberate and are filled by Task 9 Step 8; nothing else is deferred.
- **Consistency:** field names (`Transport`, `BE executor`, `FE executor`, `Reviewer`, `Review cap`) are identical in Task 1, Task 7, and the spec. Stage names (`spec`, `plan`, `code-be`, `code-fe`, `code-branch`) match between Task 4 and Task 6's file-name pattern.
- **Skill annotations:** every task names a skill or an explicit `N/A` reason and a verification command.
- **Code review r1 (Codex, 2026-10-15, diff main..fcb58c07):** F1 → `prompt-review.md` prerequisites per stage (SPEC has no plan). F2 → transport readiness check added to the coordinator loop and stop rules; AGY row marked "no verified command yet" with two candidates pending user decision.
- **Review r5 (Codex, 2026-10-15, cap):** F1 medium → explicit cap exception added to the §3 clause and SKILL.md: at the cap, a loop with only low findings open authorizes leaving the track, recorded as accepted risk; the reviewer verdict is not rewritten. Probe (k) added. Fixed after the cap; not re-reviewed by Codex — user decision recorded in the session report.
- **Review r4 (Codex, 2026-10-15):** F1 → §3 clause now names three closures (fix: disposition; security row: disposition; code-review row/track: APPROVED). F2 → continuation template restricted to mode 1; mode 2 dispatches fixes, testing gate, and code review as separate approved launches; probe (j) added.
- **Review r3 (Codex, 2026-10-15):** F1 zero-finding path → continuation dispatch is always sent after the security checkpoint (fixes if any plus remaining layers) and must end `succeeded`; no track enters P3 from `checkpoint`. Probe scenario (i) added.
- **Review r2 (Codex, 2026-10-15):** F1 security checkpoint → launch-unit/checkpoint mechanism: worker stops with `Outcome: checkpoint` at the security row, coordinator dispositions, fix dispatch. F2 mode 2 → one layer per launch, user approval between; resume flags listed. F3 → expected grep count 5.
- **Review r1 (Codex, 2026-10-15):** F1 circular go-ahead → Task 5 text split into fix-authorization (receiving-code-review disposition) and layer-authorization (APPROVED), worker-internal security checkpoint defined in Task 1 and Task 3. F2 evidence ownership → explicit `May write` for the track's `-security-evidence.md`. F3 smoke tests → executor probes now write, run `bun`/`git`, and clean up; reviewer probe must be refused a write. F4 RED/GREEN → Task 1 Step 0 baseline recorded, Task 4 Step 2 scenario probe added.

## Verification ledger (2026-10-15)

| Check | Command | Result |
|---|---|---|
| Workflow/skill consistency | `bun run check:workflow` | `workflow-check: 0 error` (fresh, after final commit) |
| Whitespace | `git diff --check main...HEAD` | clean |
| Reference scan | Task 10 Step 3 loop | scan-done, no MISSING |
| Scripts tests | `bun run test:scripts` | 82 pass, 0 fail (scripts unchanged since) |
| JSON validity | Task 8 Step 3 | json ok |

### Plan review loop (Codex gpt-6.1-sol, read-only)

| Round | Commit | Verdict | Open high/medium after disposition | File |
|---|---|---|---|---|
| 1 | 5da8456e | REVISE (4) | 0 after fixes | reviews/…-plan-review-r1.md |
| 2 | 053780ba | REVISE (3) | 0 after fixes | …-r2.md |
| 3 | 309bf0cf | REVISE (1) | 0 after fixes | …-r3.md |
| 4 | 8a6a3ed4 | REVISE (2) | 0 after fixes | …-r4.md |
| 5 (cap) | e387fc01 | REVISE (1 medium) | fixed in 5a6963f8, not re-reviewed → user decision | …-r5.md |

### Whole-branch code review loop (Codex gpt-6.1-sol, read-only)

| Round | Commit | Verdict | Open high/medium after disposition | File |
|---|---|---|---|---|
| 1 | fcb58c07 | REVISE (2 medium) | 0 after fixes in f7f76d0d | reviews/…-code-review-r1.md |
| 2 | f7f76d0d | APPROVED | 0 | …-code-review-r2.md |

### Skill RED/GREEN probes

| Probe | Result |
|---|---|
| RED baseline (no skill) | gaps recorded in Task 1 Step 0 |
| GREEN (a)–(f) | all matched expected answers |
| GREEN (g)–(k) | all matched expected answers |

### Transport smoke tests

| Row | Result |
|---|---|
| Codex reviewer read-only | pass (write refused) |
| Codex executor | pass with `-s workspace-write -c approval_policy=never`; `--full-auto` rejected by installed CLI |
| Claude worker | pass (allowlist effective) |
| AGY | **fail**: `--mode auto` unavailable for account; headless write auto-denied; permissions come from AGY store or `--dangerously-skip-permissions` (not probed; user decision) |
| OpenCode | **not verified**: no output in 8.5 min via default router model; probe stopped |
| Orca `antigravity` | **not reached**: coordinator was not an Orca terminal (`no_active_sender_terminal`) |

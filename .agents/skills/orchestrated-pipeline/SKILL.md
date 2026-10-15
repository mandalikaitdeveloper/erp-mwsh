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
2. **Readiness.** Still in session 1, after Execution Context is filled:
   for every agent row the context selects, confirm `references/transports.md`
   records a passing smoke test for that exact command on this machine (and,
   for `orca`, that this session is an Orca terminal). A row without a
   passing probe, or whose probe failed, stops here: report it in the
   session-2 format and let the user choose a verified alternative or
   explicitly approve a broader permission flag, recorded in the plan.
   Then write the test-slot table from `references/worker-spec.md` into the
   plan.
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
- a selected transport row has no passing smoke test on this machine;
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

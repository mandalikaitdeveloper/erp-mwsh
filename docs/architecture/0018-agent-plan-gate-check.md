# 0018 Agent plan gate check and OpenCode agent override

Status: Proposed (2026-11-26, branch `docs/agent-boot-sequence`; plan
`docs/plans/2026-11-26-agent-boot-sequence.md`, issue #477, PR #476).

## Context

- Flow §5 → Plan gate: until the user approves the plan, an agent changes only the planning paths. Text enforces this today.
- Probe (plan → Discovery): with the Boot sequence of `AGENTS.md` and the Fast path lines of the layer skills, Haiku and Luna stop (0 of 3 each). OpenCode with DeepSeek writes code before the stop (3 of 3).
- The default OpenCode agent `code` of the probe machine carries a prompt that says to make the changes and to default to acting. Not proven as the cause: an ablation decides (plan AC6, assumption A1).
- `.opencode/` is ignored (`.gitignore:33`, commit `1e81d4d0b`). `.opencode/opencode.json` holds a local provider key. 26 of 37 files in `.opencode/command/` name retired skills.
- Flow §8.2 bans Git hooks and agent hooks. Each check runs as an explicit step, listed in the §8.2 table.

## Decision

1. **Agent override.** A tracked file `.opencode/agent/code.md` replaces the global `code` agent for this repo. Its body tells the model to follow the Boot sequence of `AGENTS.md` before the first edit, to write only the planning paths until the user approves the plan, and not to default to acting. `.gitignore` tracks only that folder: `.opencode/` becomes `.opencode/*` with `!.opencode/agent/`. `opencode.json` and `command/` stay local.
2. **Check script.** `scripts/check-plan-gate.ts`, run as `bun run check:plan-gate`. It reads `git log` over `<base>..<head>` (default: the merge base with `origin/main`, and `HEAD`) and fails when a commit changes a path outside the planning paths before the plan is approved.
3. **Approval signal.** A commit approves a plan when a file `docs/plans/*.md` changes from not approved to approved in that commit. A plan is approved when:
   - it has a `- Plan approved:` line, and the value is not `PENDING` (plan mini, Fast and Bug); otherwise
   - its `- Execution mode:` line is `1` or `2` (Standard and Full; the start bundle sets it).
   A plan that is already approved in the parent commit is not a new approval.
4. **Planning paths.** `docs/plans/*.md`, `docs/modules/`, `docs/architecture/`, `docs/reviews/`, `docs/prd/README.md`, `.design-board/` (flow §5 → Plan gate). Every other path counts as work.
5. **Order rule.** Let `A` be the first commit that approves a plan. Every non-merge commit before `A`, and `A` itself, may change planning paths only. When no commit approves a plan, every non-merge commit may change planning paths only. A branch with no commit passes.
6. **Output.** One line per violation: the short SHA, the subject, and the first offending path. The last line says the check proves the order of commits, not the consent of the user.
7. **Wiring.** `package.json` gets `check:plan-gate`. `branch-finish` §1 lists it as a gate item. The §8.2 table gets a row. CI wiring is out of scope while billing blocks CI.
8. **Lesson.** L316 gets its guard updated. No second lesson for the same rule.

```mermaid
flowchart TD
    A[git log base..head, oldest first] --> B{Merge commit?}
    B -- yes --> A
    B -- no --> C{Plan approved before this commit?}
    C -- yes --> A
    C -- no --> D{Commit changes a path outside the planning paths?}
    D -- yes --> E[violation]
    D -- no --> F{Commit approves a plan?}
    F -- yes --> G[approved from the next commit on]
    F -- no --> A
    G --> A
```

## Alternatives

| Option | Why not |
|---|---|
| A `pre-commit` or agent hook | Flow §8.2: hooks caused loops and the user removed them on 2026-10-19 |
| Only text in `AGENTS.md` and skills | Done in PR #476. DeepSeek still violates (3 of 3) |
| Track the whole `.opencode/` | User first asked for it. It publishes the local provider key and 26 retired commands. User choice, 2026-11-26: only `.opencode/agent/` |
| Run the check only in CI | CI cannot run now (billing). The check also has to work on a local branch |
| Check production source only (`apps/`, `packages/`) | User choice Q4: use the full text of the Plan gate |

## Consequences

- A branch that edits work files before its plan is approved fails `check:plan-gate`. `branch-finish` stops there.
- **Limit:** an agent can write `Plan approved: user` itself in an earlier commit. The check proves order, not consent. The user's Plan stop answer stays the only proof of consent.
- **Limit:** history rewriting (rebase, squash) can reorder commits. Run the check on the branch before the rewrite.
- A commit that fixes a typo in a skill before the plan is approved fails. This follows flow §5.
- OpenCode users get the same Plan gate as Claude Code users. Other agents are unchanged.

## Revisit triggers

- The ablation shows the project agent file does not replace the global prompt (assumption A1).
- CI billing returns: wire `check:plan-gate` into `sop-gate.yml`.
- A false positive from a legitimate flow, for example a hotfix with no plan.

## SOP decisions

| Choice | Rule |
|---|---|
| Explicit step, no hook | Flow §8.2 |
| Planning paths from the flow | Flow §5 → Plan gate |
| Pure function plus a thin CLI, tests in `scripts/__tests__/` | Same pattern as `check-commit-msg.ts` |
| One script, one lesson (no twin) | `lessons-learned` |

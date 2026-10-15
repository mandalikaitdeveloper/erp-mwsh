# Orchestrated Pipeline — Design Spec

Date: 2026-10-15
Branch: `feature/orchestrated-pipeline`
Scope: skills, prompts, workflow docs, local agent config. No `apps/api` or
`apps/web` source. SOP Compliance sections do not apply (root `CLAUDE.md`
exempts docs/skills/tooling work).

## 1. Goal

Run the existing development flow (`docs/ai-development-flow.md`) from one
prompt with two human sessions: one at the start (design, spec, plan, mode),
one at the end (report, merge decision). Everything between is automated:
contract lock, parallel BE/FE execution by different agents, cross-agent
review loops, gates, push, PR.

Orca is one transport, not a dependency. The same pipeline runs through
direct CLI launches from the coordinator's shell.

## 2. Decisions already made

| Decision | Choice |
|---|---|
| Automation depth | Two sessions. Brainstorming, spec approval, plan approval, mode choice stay human. |
| Review round cap | 5 per stage (was 3). After cap: open high/medium → stop to human; low only → continue, logged as risk. |
| Permission policy | Per-project allowlists and per-launch flags only. No global `~` config changes. |
| Approach | Skill + references, no code. |
| Agents | Claude (coordinator, brainstorming, spec/plan, push/PR), Codex (reviewer, read-only), AGY (FE executor), BE executor chosen per run from Claude / Codex / OpenCode. Gemini is not used; AGY is the local Gemini/Antigravity CLI. |

## 3. Roles and run configuration

Fixed roles:

| Role | Agent | Launch mode |
|---|---|---|
| Coordinator, brainstorming, spec, plan, integration, push, PR | Claude (the user's session) | interactive in session 1, autonomous in between |
| Reviewer (spec, plan, code per track, whole branch) | Codex, new session per stage | `codex exec -s read-only` |
| FE implementer | AGY | `agy --print --mode auto` |
| Contract lock (database + `@erp/shared`) | same agent as BE executor | write |

Per-run roles are chosen by the user in session 1 and recorded in the plan's
`## Execution Context`, extending the existing block:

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

Model ids are opaque strings passed to `--model`; the skill does not validate
them. `Execution mode` keeps its existing semantics and is never inferred.

## 4. Transports

A transport is one column of a reference table, not a logic branch. Each row
(role × transport) states the literal launch command, how the worker spec is
delivered, how completion is awaited, and where output is read.

- `cli`: the coordinator launches binaries from Bash with non-interactive
  flags and per-launch permission flags; output is captured to a file.
  Parallel fan-out = several background processes. Claude workers may be
  native Claude Code subagents; that is an implementation detail of the
  `cli` row for the Claude role, not a third transport.
- `orca`: `orca orchestration run-create` → `worker-start --spec --agent <id>
  [--model]` → `check --wait --types worker_done,escalation,question` →
  `reply` / `worker-release`, per the version-matched `orca skills get
  orchestration` guide. `worker-start` accepts no CLI flags, so TUI agents
  run with their project config defaults.
- Reviewer is always `cli`, whatever the worker transport, because
  `codex exec -s read-only` enforces read-only from outside rather than by
  instruction.

Verified facts (Orca 1.4.226, this machine):

- `--agent` accepts `claude, codex, cursor, antigravity, muse, zcode,
  opencode, opencode2`. There is no `agy` id. `antigravity` is presumed to be
  AGY and must be verified once on this machine before the `orca` row for FE
  is used. If it fails, FE for that run falls back to `cli` and the ledger
  records it.
- Per-agent permission mechanisms:

| Agent | Non-interactive | Permission relaxation | Per-project |
|---|---|---|---|
| Claude worker | `claude -p` | `.claude/settings.json` `permissions.allow` + `--permission-mode acceptEdits` | yes, file exists |
| Codex | `codex exec` | `--full-auto` / `-s workspace-write`, `-c` overrides | per-launch flags; `.codex/` already gitignored; project-level config file support unverified |
| AGY | `agy --print` | `--mode auto` | per-launch flag |
| OpenCode | `opencode run` | `--auto` + `.opencode/opencode.json` permissions | yes, file exists (gitignored) |
| Any reviewer | read-only | `codex -s read-only`, `agy --mode plan`, Claude plan mode | not needed |

## 5. DAG and human touchpoints

```
SESSION 1 (interactive)
  S1  start-feature → brainstorming → draft spec
  S2  spec review loop (Codex ↔ Claude, cap 5)          automated
  S3  user approves spec
  S4  writing-plans → draft plan
  S5  plan review loop (Codex ↔ Claude, cap 5)          automated
  S6  user approves plan, chooses mode, fills Execution Context

ZERO-TOUCH (mode FULL)
  P1  contract lock: BE executor does database + @erp/shared,
      commits, reports contract SHA
  P2  fan-out: BE executor (rest of BE track) ‖ AGY (full FE track)
  P3  per track on completion: code review loop (Codex ↔ implementer)
  P4  integration: coordinator runs root gates,
      whole-branch review loop (Codex ↔ coordinator)
  P5  push, PR, CI status check

SESSION 2 (interactive)
  S7  report: summary, verification ledger, open findings, PR link
      → user decides merge / revise / close
```

Scheduled human touchpoints: S3, S6, S7. Unscheduled stops are the existing
§3 FULL stops (material ambiguity, failed baseline, destructive action,
unresolved external blocker) plus the pipeline-specific cases in §9. Every
stop uses the S7 report format and halts until the user answers.

STEP-BY-STEP: same DAG; the coordinator additionally stops to the user before
P1, before each layer in P2 per track, before P4, and before P5.

P2 inherits §5/§6 of the flow document unchanged: FE waits only for the
contract SHA, never for BE service/controller or a running API; two writers
never touch the same file; ownership comes from the plan. Default is one
worktree with disjoint ownership; separate worktrees only when the user asks
in session 1.

## 6. Worker spec

One text block per dispatch, generated by the coordinator from the plan.
Format follows the Orca task-spec contract so both transports share it:

```
Target:      Tasks N–M of <plan path>, track BE|FE, worktree <path>
Change:      <task summary from plan>
Constraints:
  - Read AGENTS.md, CLAUDE.md, .claude/CLAUDE.md, docs/ai-development-flow.md
  - Execution mode <1|2>, contract commit <SHA>, base <SHA>
  - REQUIRED SKILL per task: read .agents/skills/<name>/SKILL.md in full
    before writing that task's files (exact list copied from the plan)
  - Design rules: docs/conventions/sop-design-rules.md (BE) or
    docs/conventions/frontend-sop-design-rules.md + docs/DESIGN.md (FE)
  - Testing: docs/conventions/testing-policy.md; TDD RED→GREEN for BE,
    shared, FE service/hooks/logic
  - Test slot: Postgres <db> / Redis <n>, owned by this worker only
Ownership:   files/folders this worker may write; everything else forbidden
Observable acceptance:
  - track gate passes: BE = bun run check:conventions + typecheck +
    targeted bun test; FE = cd apps/web && bun run gate
  - report: changed files, commands + exit codes, RED/GREEN evidence,
    visual evidence for UI, skills read per task, SOP N/A with reasons
```

Non-Claude workers load skills the way §1 of the flow document already
allows: read `SKILL.md` through file tools. AGY reads `.agents/skills` via
`.gemini/settings.json`; Codex and OpenCode reach it through `AGENTS.md`. The
coordinator does not trust "skill read" claims; the reviewer checks results
against the skill checklists.

A fix dispatch after review uses the same template with Ownership limited to
the files named in the accepted findings.

## 7. Review loop

Used at S2, S5, P3, P4. One procedure:

1. Coordinator commits the artifact under review and records the SHA.
2. Sends the filled `.agents/prompt-review.md` to `codex exec -s read-only`;
   output saved to
   `docs/superpowers/reviews/<date>-<feature>-<spec|plan|code-be|code-fe|code-branch>-review-r<n>.md`
   with reviewed commit, reviewer CLI and model at the top.
3. Parse `Verdict:`. APPROVED → exit loop. BLOCKED → stop to human. REVISE →
   continue.
4. Arbitrate each finding through `receiving-code-review`: accept (dispatch a
   fix to the implementer) or reject with evidence. Record the disposition
   under the finding in the same file.
5. Implementer finishes → track gate reruns → new commit → round n+1, up to
   the cap.
6. After the cap: open high/medium → stop to human; low only → continue,
   logged as risk in the ledger.

For spec and plan the implementer is the coordinator. For code the
implementer is the track executor; the coordinator does not edit worker code
(a coordinator edit would need its own review, `prompt-review.md` rule 1).

Gates run by the coordinator at P4, not by workers: `bun run check:workflow`
when skills/docs changed, root `bun run gate`, `bun run check:security`
(requires the `backend-security-review` / `frontend-security-review` evidence
produced by workers as terminal track layers in P2), `bun run check:parity`.
Results go to the plan's verification ledger per §11.

## 8. Test slots

No new rule; `.claude/CLAUDE.md` "Shared test resources" applies. Before P1
the coordinator writes a slot table in the plan (owner, DB/Redis pair,
command, worker handle). BE executor owns the primary slot; AGY needs no
Postgres/Redis; the coordinator uses the BE slot at P4 only after the BE
worker settles. The backup is restored after the last runner exits.

## 9. Failure handling

Existing §13 rows apply. Pipeline-specific additions:

| Event | Response |
|---|---|
| Worker does not finish within timeout (`cli`: process; `orca`: three empty waits then `worker-list`) | inspect output; if stuck on a permission prompt → stop to human with the stuck command; never relaunch blindly |
| Worker reports `failed` | no automatic retry; stop to human with the worker report |
| Contract drift during P2 (BE worker changes `@erp/shared`) | pause FE, review the new contract, send the new SHA to AGY (§13 contract drift) |

## 10. Artifacts

| Path | Action | Content |
|---|---|---|
| `.agents/skills/orchestrated-pipeline/SKILL.md` | new | roles, Execution Context, DAG, coordinator loop, stop rules |
| `.agents/skills/orchestrated-pipeline/references/transports.md` | new | (role × transport) table with literal commands; `antigravity` verification note |
| `.agents/skills/orchestrated-pipeline/references/worker-spec.md` | new | §6 template + fix-dispatch template |
| `.agents/skills/orchestrated-pipeline/references/review-loop.md` | new | §7 procedure, file naming, verdict parsing |
| `.claude/skills/orchestrated-pipeline` | new symlink | mirror, like the other skills |
| `docs/ai-development-flow.md` | edit §3, §10, §15 | orchestrated gate-row sentence; cross-agent review mandatory under this executor, cap 5, spec stage; catalog entry |
| `.agents/prompt-review.md` | edit | rule 5 cap 5; `Spec review` row; `spec` file-name variant |
| `.agents/prompt-execution.md` | edit | `Execution CLI` accepts `orchestrated-pipeline`; new Execution Context fields |
| `.claude/settings.json` | edit | allow `git`, `bun`, `gh`, `orca`, `codex`, `agy`, `opencode` for Claude as coordinator/worker |
| `.opencode/opencode.json` | edit (gitignored) | permission allow for `git`, `bun` |
| `.codex/config.toml` | new (gitignored), only if Codex is proven to read it | otherwise `--full-auto` in transports.md suffices and the file is not created |

The six-line `workflow-contract` block is untouched; `scripts/check-workflow.ts`
needs no change. AGY needs no config file. No `~` config is touched.

## 11. Out of scope

Automatic model fallback, automatic worker retry, additional agents, a
dispatch script (may be added later if the coordinator proves unreliable at
typing launch flags), amending brainstorming to multi-question turns, and the
end-to-end dry run on a real feature (chosen in session 2 after the skill
exists).

## 12. Verification of this change

Documentation/skill gates per §11 of the flow document:

1. `bun run check:workflow` passes (mirror byte parity, contract block intact).
2. `git diff --check` clean.
3. Smoke test each `cli` row in `transports.md`: launch each agent with a
   trivial read-only prompt; no permission prompt appears; output is captured.
   For `orca`: one `worker-start --agent antigravity` to prove or strike AGY
   via Orca, recorded in `transports.md`.
4. Reference scan: every path named in the new skill exists.

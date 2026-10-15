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
  - May write: <exact files and folders, including every test file the
    task's TDD step creates or edits>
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

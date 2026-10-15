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

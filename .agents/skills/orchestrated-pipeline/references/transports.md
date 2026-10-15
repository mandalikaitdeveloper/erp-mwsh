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
| BE executor = Codex | `codex exec -s workspace-write -c approval_policy=never -C "$PWD" -m <model> -o "$OUT" - < "$SPEC" > "$OUT.log" 2>&1` | stdin | process exit | `$OUT` (final message only); `$OUT.log` (full trace). `--full-auto` is rejected by the installed Codex; this form was verified. |
| BE executor = OpenCode | `opencode run --auto -m <provider/model> "$(cat "$SPEC")" > "$OUT" 2>&1` | argument | process exit | `$OUT`. Not yet verified on this machine (see smoke-test table). |
| FE executor = AGY | **no verified command yet** — candidate `agy --model <model> --print "$(cat "$SPEC")" > "$OUT" 2>&1` after AGY project grants are configured, or `agy --dangerously-skip-permissions --model <model> --print "..."` with the user's explicit approval recorded in the plan (`--print` must be the last flag: it consumes the next argument as the prompt) | argument | process exit | `$OUT`. The readiness check in `SKILL.md` stops session 1 until one candidate has a passing smoke-test row below. |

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

## AGY permission note (verified 2026-10-15)

`agy --print` in headless mode auto-denies any tool that needs a permission
prompt. `--mode auto` was reported "not available for this account". AGY's
log shows it reads permissions from `~/.gemini/config/config.json`
("shared config permissions") and from AGY project grants, not from the
repository's `.gemini/settings.json`. Options, in order of preference:

1. Grant `write_file`, `edit_file`, `command` for this workspace in AGY's
   own permission store (project grants), then re-run the smoke probe.
2. Per-launch `agy --dangerously-skip-permissions --print "..."` (AGY's own
   suggested fallback). Broad: approves every tool for that launch. Use only
   with the user's explicit decision recorded in the plan.

Until one of these is done the AGY `cli` row is not usable for writes.

## Orca coordinator prerequisite (verified 2026-10-15)

`orca orchestration run-create` fails with `no_active_sender_terminal` when
the coordinator is not running inside an Orca-managed terminal
(`ORCA_TERMINAL_HANDLE` unset). The `orca` transport therefore requires the
coordinator session itself to be launched from Orca; passing another pane's
`--from` handle is not allowed. A coordinator started from a plain terminal
uses the `cli` transport.

## Verification note: `antigravity` id

Orca 1.4.226 lists agent ids `claude, codex, cursor, antigravity, muse,
zcode, opencode, opencode2`. There is no `agy` id. `antigravity` is presumed
to launch the AGY CLI. Status on this machine:

| Date | Command | Result |
|---|---|---|
| 2026-10-15 | `orca orchestration run-create --objective "..." --json` (prerequisite) | `no_active_sender_terminal`: coordinator session was not an Orca terminal, so `worker-start --agent antigravity` was not reached. Re-run from an Orca-launched coordinator. |

If the result is not a `worker_done`, the FE row for `orca` is unavailable:
use the `cli` row for AGY in that run and record the fallback in the ledger.

## Smoke-test results (`cli` rows)

| Date | Agent | Command | Permission prompt? | Output captured? |
|---|---|---|---|---|
| 2026-10-15 | Codex reviewer | `codex exec -s read-only -C "$PWD" -o $OUT - < spec-ro.txt` | no | yes; write attempt refused ("operation not permitted"), no file created, exit 0 |
| 2026-10-15 | Codex executor | `codex exec --full-auto ...` | n/a | **failed**: `unexpected argument '--full-auto'`, exit 2 |
| 2026-10-15 | Codex executor | `codex exec -s workspace-write -c approval_policy=never -C "$PWD" -o $OUT - < spec-rw-codex.txt` | no | yes; file created, `bun --version` 1.3.14, `git status` shown, file removed, tree clean, exit 0 |
| 2026-10-15 | AGY | `agy --print --mode auto "..."` | n/a | **failed**: `--print` consumed `--mode` as the prompt, exit 2 |
| 2026-10-15 | AGY | `agy --mode auto --print "..."` | headless auto-deny | **failed**: `--mode auto` not available for this account; `write_file` auto-denied, no file created, exit 0 |
| 2026-10-15 | Claude worker | `claude -p --permission-mode acceptEdits "..."` | no | yes; file created, `bun --version` 1.3.14, `git status` shown, file removed, tree clean, exit 0 |
| 2026-10-15 | OpenCode | `opencode run --auto "..."` (default model `sumopod/deepseek-v4-pro` via local 9router) | unknown | **not verified**: no output for 8.5 min except the session header printed four times; probe stopped by the coordinator; working tree stayed clean. Re-probe with a model known to answer, e.g. `opencode run --auto -m <provider/model> ...`. |

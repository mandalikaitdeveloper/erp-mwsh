# L088 — Use a runner script for parallel CLI launches on macOS

Date: 2026-11-06 · Area: shell · Source: execution · Status: active
Keywords: xargs, macOS, parallel, codex, launch, runner

## Symptom

`xargs -P 5 -I{} sh -c '<codex exec ... long command>'` exited at once with "xargs: command line cannot be assembled, too long". No review slice ran.

## Cause

BSD `xargs -I` on macOS limits the replacement command line (255 bytes by default). The inline `codex exec` command with paths was longer.

## Rule

For parallel launches with xargs, call a runner script with -n 1; macOS xargs -I fails on a long command.

## Guard

`.agents/skills/orchestrator/references/transports.md` now shows a runner script that takes the slice id, called through `xargs -P <n> -n 1 <script>`.

## Evidence

Whole-branch CODE review launch for `feature/prodev-new-launching` (2026-11-06), `/tmp/prodev-new-launching/run-w.sh`.

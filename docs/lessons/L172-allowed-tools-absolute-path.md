# L172 — Absolute Edit rules need //

Date: 2026-11-16 · Area: tooling · Source: execution · Status: active
Keywords: allowedTools, Edit, permission, absolute, path, denied, claude, worker

## Symptom

The follow-ups executor (`claude:sonnet`, 2026-11-16) reported "Tool Edit ditolak izin tulis" for every edit. Its rules were `Edit(/<absolute path of the worktree>/<file>)`. No file changed.

## Cause

In a Claude Code permission rule, a path that starts with one `/` is relative to the project root. An absolute path starts with `//`. `transports.md` told the orchestrator to write `Edit(/tmp/<topic>/**)`.

## Rule

In claude --allowedTools, write an absolute path rule with //; a single / is project-relative.

## Guard

`.agents/skills/orchestrator/references/transports.md` → `cli` transport, the `Edit(//tmp/<topic>/**)` line and the `//` bullet after it; section "4. Smoke tests", row 2026-11-16.

## Evidence

Probe 2026-11-16, Claude CLI 2.1.311, `claude -p --permission-mode default`, model `sonnet`. `Edit(/tmp/retention-follow-ups/p1.txt)` was denied. `Edit(//tmp/retention-follow-ups/p2.txt)` was allowed and the file changed. Ledger row "T1–T3 run 1" of `docs/plans/2026-11-16-retention-follow-ups.md`.

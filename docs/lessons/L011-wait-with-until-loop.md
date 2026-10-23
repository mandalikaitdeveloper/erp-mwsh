# L011 — Wait for a background job with an until loop

Date: 2026-10-20 · Area: shell · Source: execution · Status: active
Keywords: sleep, blocked, until, background, wait, codex

## Symptom

A chain of `sleep` calls to wait for a reviewer was blocked by the agent harness.

## Cause

The harness blocks long foreground sleeps. A poll loop in the foreground wastes turns.

## Rule

To wait for a file or a process, run one background command with an until loop; never chain sleep calls.

## Guard

For review waits: `.agents/skills/lessons-learned/references/review-lessons.md` → The reviewer process ends. For other waits: none yet. The pattern: `until [ -s FILE ] || ! pgrep -f codex >/dev/null; do sleep 5; done` in one background command.

## Evidence

Commit a3f5bf11 (2026-10-20) added this lesson. The source incident came from an earlier project; its records are not in this repo.

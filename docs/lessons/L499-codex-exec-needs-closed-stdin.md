# L499 — A codex exec reviewer in a backgrounded shell waited on stdin

Date: 2026-12-06 · Area: review · Source: user · Status: active
Keywords: codex, exec, stdin, dev/null, background, reviewer, hang, timeout

## Symptom

Two `codex exec -s read-only` reviewers of PR #753 ran in one Bash call.
The call started them with `&` and `wait`. The call passed its 600-second timeout and moved to the background. Each output
file held only "Reading additional input from stdin...". The session did not read the files for
about 25 minutes, until the user asked. The user objected to the stall ("bisa bisanya macet gila kamu").

## Cause

`codex exec` reads stdin when stdin stays open, even with the prompt as an argument. The
backgrounded shell kept stdin open. Round 1 ran the same command in the foreground and finished.

## Rule

Start every `codex exec` with `</dev/null`, and read its output file within two minutes.

## Guard

None yet. Follow-up for `ARC`: add `</dev/null` to the Codex reviewer row of
`.agents/skills/orchestrator/references/transports.md` §2.

## Evidence

`/tmp/review-qc-sampling/t45/r2r2.out` and `r4r2.out` held 39 bytes after 24 minutes.
The rerun with `</dev/null` answered `APPROVED` for both slices in a few minutes.

# L519 — Give a no-match grep gate a positive control

Date: 2026-12-09 · Area: tooling · Source: verify · Status: active
Keywords: rg, grep, exit 1, no match, rtk, rewrite, positive control, gate, verification

## Symptom

In T21, the gate `rg -n -e 'sampling-standard:manage' ...` must find nothing (exit 1). It printed "rtk: search failed: Failed to execute command: No such file or directory (os error 2)" and exited 1. The exit code looked like a pass.

## Cause

In that shell, `rg` is a shell function, and no `rg` binary is on the PATH. The rtk hook rewrote the command, and rtk could not start `rg`. A failure to run and a clean search both exit 1.

## Rule

Give a no-match grep gate a positive control; a missing binary or failed rewrite also exits 1.

## Guard

None yet. Follow-up: in each plan Verification with an expected exit 1, add one search that must match, and read the output.

## Evidence

T21 of `docs/plans/2026-12-09-qc-sampling-standard-simplify.md`: `which rg` exit 1, `type rg` shows a function. The rerun through `eval` exited 1 with no output; the control search for `sampling-standard:read` exited 0 with matches.

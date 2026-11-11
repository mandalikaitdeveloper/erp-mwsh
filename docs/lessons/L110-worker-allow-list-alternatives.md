# L110 — Name the allowed alternative

Date: 2026-11-11 · Area: tooling · Source: execution · Status: active
Keywords: worker, allowedTools, blocked, sed -i, git checkout, psql, shasum, pipe, env prefix, git apply

## Symptom

Workers lost calls to blocked commands: `psql`, `shasum`, `git checkout -- <path>`, `sed -i`, a pipe to `grep`, and an `env` prefix on the gate. One worker piped a test run and reported the exit code of the pipe.

## Cause

The spec listed what is allowed, not what replaces the common blocked commands. A checksum check needs `psql` and `shasum`, which a worker cannot run.

## Rule

In a worker spec, name the replacement for each blocked command, such as Edit for `sed -i`.

## Guard

none yet (fold into `orchestrator/references/worker-spec.md` → Constraints, and move the checksum compare of O4 to the orchestrator).

## Evidence

Worker reports of T1, T4–T8, and the fix launches in the plan ledger of `docs/plans/2026-11-10-po-discount-deduction.md`.

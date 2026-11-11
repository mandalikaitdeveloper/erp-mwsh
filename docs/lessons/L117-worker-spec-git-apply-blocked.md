# L117 — git apply -R is blocked for workers

Date: 2026-11-11 · Area: tooling · Source: execution · Status: active
Keywords: git

## Symptom

Two workers reported "`git apply -R` needs approval" during a break check and used Edit instead.

## Cause

`worker-spec.md` tells workers "Use `git apply -R`, not `git checkout`", but `CLAUDE_WORKER_TOOLS` in `transports.md` has no `git apply` rule, so a headless worker cannot run it.

## Rule

In a worker spec, name Edit for a revert; git apply -R is not on CLAUDE_WORKER_TOOLS.

## Guard

none yet. Follow-up: align `worker-spec.md` and `CLAUDE_WORKER_TOOLS` in the next lessons fold (L110 owner).

## Evidence

`/tmp/supplier-material-currency/be.out` section 6 and `/tmp/supplier-material-currency/fe.out` section 2 (worker reports, 2026-11-11).

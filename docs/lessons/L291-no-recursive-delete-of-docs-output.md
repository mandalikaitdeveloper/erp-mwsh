# L291 — Overwrite generated docs output; never delete it recursively

Date: 2026-11-25 · Area: tooling · Source: blocked command · Status: active
Keywords: rm -rf, recursive delete, docs, benchmarks, generated report, permission

## Symptom

The orchestrator ran `rm -rf docs/benchmarks` to clear an uncommitted report before a rerun. The permission layer denied the command.

## Cause

`AGENTS.md` rule 8 forbids a recursive delete on `apps/`, `packages/`, `docs/`, or `.agents/`. The orchestrator treated the uncommitted report as scratch, but it lived under `docs/`.

## Rule

To replace a generated report under `docs/`, let the generator overwrite the same paths, or write the new run with `--out /tmp/<topic>/`; never delete the folder.

## Guard

The permission deny on recursive deletes (this incident) and `AGENTS.md` rule 8. `bench:large --out <dir>` keeps trial runs out of the repo.

## Evidence

Plan `docs/plans/2026-11-25-large-data-benchmark.md`, T12; the denied command in this session before merge `8600bed99`.

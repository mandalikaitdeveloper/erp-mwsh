# L443 — Retry a stopped Orca task

Date: 2026-12-05 · Area: tooling · Source: execution · Status: active
Keywords: usage limit, orca, retry-of, worker-start, quota, codex, agy

## Symptom

Codex and AGY workers stopped with "hit its usage limit". The retry `orca orchestration worker-start --task <id> --retry-of <dispatch> --spec-file <f>` failed: "--task and --spec are mutually exclusive".

## Cause

The retry reuses the stored task spec. The orchestrator assumed the spec had to be passed again.

## Rule

Retry a worker stopped at a usage limit with worker-start --task --retry-of, without --spec.

## Guard

`orchestrator/references/transports.md` §3 already names `--task <id> --retry-of <dispatch>`; this lesson adds the no-spec detail. Guard: none yet beyond this entry.

## Evidence

Plan ledger rows "review CODE be r1" and DESIGN r4 (`docs/plans/2026-12-05-forecast-percentage-settings.md`); retries ctx_a19da5395224, ctx_a5dcdcd92d1d, ctx_5663ae58ff76.

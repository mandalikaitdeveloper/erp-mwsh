# L220 — Check a follow-up send receipt

Date: 2026-11-21 · Area: tooling · Source: execution · Status: active
Keywords: orca, send, follow-up, agent_not_in_foreground, reopened, retry-of, worker-release, fresh session

## Symptom

`orca orchestration send --to dispatch:ctx_cbdc14129009` printed `delivery=reopened … state=failed`. The escalation said: "it never started: agent_not_in_foreground". No worker ran the fix.

## Cause

The worker of the earlier dispatch had finished, and Orca had closed its agent terminal. A follow-up to a closed worker reopens a terminal, and that start can fail. The retried worker is a new session without the earlier context.

## Rule

After an Orca follow-up send, read the receipt state; on failed, release and retry the same task.

## Guard

None yet. Candidate line for `orchestrator/references/transports.md` §3 at the next fold: read the `state` of a follow-up receipt. On `failed`, retry with `worker-start --task <id> --retry-of <dispatch>`. Send the constraints again.

## Evidence

Plan `docs/plans/2026-11-20-warehouse-access-scope.md`, ledger row `fe | fix r1`: dispatch `ctx_11ad6339914d` failed, retry `ctx_d8a5ba34b10e` succeeded with commit `251392683`.

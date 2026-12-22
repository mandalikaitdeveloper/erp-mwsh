# L645 — check:plan-gate failed on a branch with sub-plans and a deferred plan

Date: 2026-12-22 · Area: process · Source: verify · Status: active
Keywords: check:plan-gate, sub-plan, master-plan, deferred, execution-mode, branch-finish

## Symptom

`bun run check:plan-gate` at branch-finish listed 11 commits as "changed before the plan is approved". The master plan approval `2f100779a` came before the first code commit `eb40f8825`.

## Cause

The gate needs every plan file of the branch approved. Sub-plans b, c, and d recorded their approval only in the master plan, so they had no `- Execution mode:` line. Plan a (S12d migration) stays `PENDING` by design until the release 1 sign-off.

## Rule

Give each sub-plan its own Execution mode line at approval; keep a deferred plan off the branch until approved.

## Guard

None yet. The gate reads the plan content per commit, so a later edit cannot fix old commits. A `feature-plan` line for sub-plans is a follow-up for the next lessons fold. CI does not run this gate.

## Evidence

Output in `/tmp/item-s12d-followups/finish/plangate.txt`; ledger row `branch-finish` of `docs/plans/2026-12-22-item-s12d-followups.md`.

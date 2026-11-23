# L265 — A needed dependency bump was denied as out of scope

Date: 2026-11-23 · Area: tooling · Source: execution · Status: active
Keywords: audit, advisory, dependency, transitive, deny, scope, bun-pm-why, googleapis

## Symptom

The orchestrator denied a worker command that bumped googleapis ^173 → ^190 during the `bun audit` follow-up (FU2 of `qc-count-decision-ux`), because googleapis was not named in the advisory list. The worker later showed that the remaining glob and minimatch advisories come through googleapis → gaxios → rimraf.

## Cause

The advisory list named only the vulnerable packages, not their parents. The orchestrator judged scope by the package name instead of by the dependency path, and did not run `bun pm why` before the denial.

## Rule

Before you deny a dependency bump as out of scope, trace each advisory with bun pm why.

## Guard

none yet: this lesson; an audit spec lists the parent path of each advisory from `bun pm why`.

## Evidence

Plan ledger rows "FU2 permission" and "FU2 report" in `docs/plans/2026-11-23-qc-count-decision-ux.md`; worker report of dispatch `ctx_b0ad8a97e30a`.

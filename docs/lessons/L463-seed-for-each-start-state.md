# L463 — A seed names its result for each start state

Date: 2026-12-04 · Area: database · Source: review · Status: active
Keywords: seed, bootstrap, draft, partial unique, parallel, table lock, idempotent, historical date, design

## Symptom

The DESIGN reviewer found F20 (medium). The seed rule said "insert when no published version exists". A database with only a draft fails on the partial unique index. A parallel publish could pass the first check. The seed date was in the past for the service date rule.

## Cause

The author wrote the seed for an empty database only. The other start states and the path of the seed (API or database transition) were not named.

## Rule

Define a seed for each start state: empty, partial, complete, a parallel seed, and a parallel user write.

## Guard

None yet. Follow-up for the next lessons fold: add the line to `.agents/skills/backend-database/SKILL.md`, in the seed section. A skill edit needs its own `docs/` branch and review (flow §2.0).

## Evidence

Review `docs/reviews/2026-12-04-qc-sampling-standard-design-r2.md` finding F20. The fix is the seed table of `docs/modules/qc/sampling-standard/data.md` → Data rules. Round 3 (F20) found the residue: a create read its copy source before the seed committed. The create now takes the table lock of the seed.

2026-12-04: the PLAN reviewer of the QC sampling standard found F3. The plan tested four of the six start states, and no test held the lock. Put the step where its owner can keep permanent tests, and give each state row a case (`docs/reviews/2026-12-04-qc-sampling-standard-plan-r1.md`).

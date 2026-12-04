# L438 — Only a global test reset truncates

Date: 2026-12-04 · Area: backend · Source: review · Status: active
Keywords: TRUNCATE, fixture, cleanup, scope, tracking, Restrict, frozen trigger, test reset, design

## Symptom

The DESIGN reviewer found F7 (medium). The design told every fixture that deletes `qc_decisions` to truncate five tables. `cleanupTracking` removes only the rows of its own POs, so the truncate would remove the data of other tests.

## Cause

A frozen trigger and a `Restrict` FK block a row delete, so the author chose `TRUNCATE` for each cleanup. The author did not read the scope of each cleanup first (`tracking.fixture.ts:42-75`).

## Rule

Truncate tables only in a global test reset; a scoped fixture cleanup removes only its own rows.

## Guard

None yet. Follow-up for the next lessons fold: add the line to `.agents/skills/backend-testing/SKILL.md`, beside L133. A skill edit needs its own `docs/` branch and review (flow §2.0).

## Evidence

Review `docs/reviews/2026-12-04-qc-sampling-standard-design-r2.md` finding F7. The fix is the last rules of `docs/modules/qc/sampling-standard/data.md` → Data rules.

2026-12-04, PLAN review r2: finding F20. A reset test that sees only the good result does not prove that the truncate is inside the transaction. Force a failure after the truncate and check that every row is still there (plan case T9.15). Name the test file that proves a cleanup precondition (T9.16, T15.18).

2026-12-04, PLAN review r3: finding F5. A cleanup case must use the whole helper of the suite, not two of its steps. The first cleanup removes the fixture, so a second variant needs its own fixture. Check the unit of the seed: the Tracking seed uses KG.

2026-12-04, PLAN review r4: finding F2. Before a fixture case names its rows, read the required relations of each table. A QC lot needs a receipt item.

2026-12-04, PLAN review r5: finding F5. When a case changes the order of two cleanups, check what the second one can still find. Assert that each fixture row is gone.

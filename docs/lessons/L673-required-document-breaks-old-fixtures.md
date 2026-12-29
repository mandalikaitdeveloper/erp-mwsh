# L673 — A new required document breaks old test fixtures

Date: 2026-12-28 · Area: backend · Source: verify · Status: active
Keywords: required document, fixture, packing list, full suite, BR10, contract lock, unique key, CHECK, partial unique

## Symptom

The PU4 O7 baseline API suite had 13 real failures. Old QC incoming and tracking tests saved a shipment arrival without a Packing List, or deleted the last one.

PU2 (2026-12-29): after the contract lock, the full API suite of T13 gave 15216 pass and 5 fail. Four old tests built two
Recommendation allocations on one line, which the new partial unique `po_work_order_allocations_line_recommendation_key` refuses.

## Cause

PU4 BR10 and BR11 made the Packing List required. The track runs tested only their own files, so the old fixtures in other folders were not run.

PU2: the contract lock added a unique key and ran only `test:migration`. Fixtures in other folders that write the table were not grepped or run.

## Rule

When a change adds a required document, unique key, or CHECK, grep its fixtures and run the full suite first.

## Guard

This lesson. The full suite of the O7 baseline also catches it, but late. Fold candidate: the contract lock task of
`feature-plan`. It greps every fixture that writes the changed table. It runs the full API suite before the lock commit.

## Evidence

Fix commits d63b7caad7, 0743bf235c, ea03dc9dc2, c875f8e378; merge 321433c8de; logs in the PU4 plan ledger (O7 baseline row).

PU2: plan ledger `docs/plans/2026-12-29-purchase-draft-flexibility.md`. Row "launch T12 follow-ups, T13" shows the 5 fails.
Row "decision T13" names `po.detail-recommendation.test.ts` and `amend.recommendation.test.ts`. Row "launch T13 completion"
shows the fix `9c61df70f3` and a full suite of 15222 pass, 0 fail.

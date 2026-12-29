# L692 — QA seed ids match the wire format

Date: 2026-12-30 · Area: process · Source: execution · Status: active
Keywords: qa, seed, rehearsal, uuid, guid, schema, live qa, false failure

## Symptom

Live QA round 1 of the Estimasi Pembelian job showed "Rekomendasi tidak dapat dimuat" on two units (BB-06, BB-09). The API answered 200, and the web parse failed.

## Cause

The rehearsal seed wrote sign-off ids such as `rehso-1-APPROVER` and a projection id `reh-prodev-1`. The shared response schema checks these ids as guid. Production ids come from `@default(uuid())`, so the failure was a seed artifact, not a product defect.

## Rule

Seed QA rows with ids in the production format (uuid) when a shared schema checks the id format.

## Guard

None yet. A QA seed uses `gen_random_uuid()` for every id column that the wire schema checks. A live QA failure with an HTTP 200 first checks the seed ids.

## Evidence

Plan `docs/plans/2026-12-29-ppic-purchase-estimate.md`, ledger row `qa (live r1)`; QA report `docs/qa/2026-12-29-ppic-purchase-estimate.md`, note on BB-06 and BB-09.

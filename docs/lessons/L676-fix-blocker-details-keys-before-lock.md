# L676 — Fix blocker details keys before lock

Date: 2026-12-29 · Area: process · Source: execution · Status: active
Keywords: blocker, details, keys, contract lock, api.md, ARC, fixture, rework, PO_ACTION_BLOCKED

## Symptom

After the PU2 contract lock, the action tracks found that the blocker `details` object had no keys and the merge
`differences[].field` had no values. ARC defined them late in api.md (`1ee2deaf8a`, then `79784c7650`). Four tracks reworked
their fixtures, and the web pages first guessed aliases.

## Cause

The design named `details` as "an object or null" without a key table. The contract lock accepted a free object, so each track
chose its own keys until ARC decided.

## Rule

Fix the details keys of every blocker cause in the api.md table before the contract lock.

## Guard

None yet. Fold candidate: `feature-design` (an open object in a wire contract gets a key table per variant before the lock).

## Evidence

Plan ledger `docs/plans/2026-12-29-purchase-draft-flexibility.md`, row "decision contract" (api.md `1ee2deaf8a`, `79784c7650`
sent to every action track) and row "launch T45 follow-up, T46" ("ARC keys read; old guessed aliases replaced").

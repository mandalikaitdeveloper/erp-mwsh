# L228 — A check without a lock is a filter, not a guarantee

Date: 2026-11-22 · Area: docs · Source: review · Status: active
Keywords: precheck, lock, storage, race, revision, D12, D14, api.md, guarantee

## Symptom

Rework review r1 of `arrival-sj-document` (F1): `api.md` said a stale request stores nothing. The shipment check ran before the storage, without a lock.

## Cause

The design gave an unlocked read the wording of a guarantee. A change after the read still reached the storage.

## Rule

When a design names a check before a side effect, state its lock. Without a lock, write the cleanup and its test.

## Guard

T26 Verification names the race test. Candidate line for `feature-design` at the next fold.

## Evidence

`docs/reviews/2026-11-20-arrival-sj-document-rework-r1.md`.

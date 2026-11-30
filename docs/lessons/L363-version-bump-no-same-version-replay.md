# L363 — A per-write version bump leaves no same-version replay

Date: 2026-11-30 · Area: docs · Source: review · Status: active
Keywords: replay, version, idempotency, S11, STALE_VERSION, SOP, D12

## Symptom

DESIGN review r1 A-F1 of production recipe S3a-1 found it on 2026-11-30. The S11 SOP row said a replay with an old version answers 409. It also said a replay of the same version rewrites the same lines. BR33 bumps the item version on every save, so both claims cannot hold.

## Cause

The author mixed two mechanisms. A conditional write on `version` (D12) refuses any request that carries a version the last commit already bumped. Idempotency needs a stored key (S11). The SOP row gave the version check an idempotency role that it cannot have.

## Rule

When a write bumps a version, document its replay as stale 409; claim idempotency only through a stored key.

## Guard

The line in `docs/conventions/discovery.md` §1 item 3, next to L245, makes the discovery step check it. The design fix removed the claim. A replay after a committed save answers 409 `STALE_VERSION`. The import stays idempotent by `import_id` (BR20). A plan task that adds a replay test must expect 409 for a save.

## Evidence

`docs/reviews/2026-11-30-production-recipe-design-r1.md` (A-F1); fix in the commit `docs(production): design recipe review r1 fixes`. Related: L232 (replay check order in an S11 endpoint) and L245.

# L464 — An optional request field keeps the old hash shape

Date: 2026-12-04 · Area: backend · Source: review · Status: active
Keywords: idempotency, request_hash, optional field, deploy, replay, qcRequestHash, undefined, null, H06, S11

## Symptom

The DESIGN reviewer found F25 (medium). A new optional field of the decision request was not in the request hash rule. In the hash, an absent value and null are equal (`qc.shared.ts:148-159`), so a retry from before the deploy would get another hash.

## Cause

The design added the field to the contract and did not follow it into the idempotency record. `qcRequestHash` writes each property of its payload, an undefined one too.

## Rule

When a request gains an optional field, keep the idempotency hash of a request without it unchanged.

## Guard

A test compares the stored `request_hash` with the hash of a hand-written pre-change payload, never through the changed helper
(`apps/api/src/test/qc/incoming/incoming.routes.test.ts`, test AC18/N2). None yet in a skill. Follow-up for the next lessons fold: add the line to `.agents/skills/backend-endpoint/SKILL.md`, beside L232. A skill edit needs its own `docs/` branch and review (flow §2.0).

## Evidence

Review `docs/reviews/2026-12-04-qc-sampling-standard-design-r2.md` finding F25. The fix is `docs/modules/qc/sampling-standard/flow.md` → Main flow (request hash of the decision) and AB15 of the README.

Repeat 2026-12-21: CODE review BE r1 F1 (`docs/reviews/2026-12-21-qc-receive-quantity-difference-code-be-r1.md`). The N2 test
replayed through the changed hash helper, so a changed hash still passed. The fix compares the stored `request_hash` with an independent pre-T10 hash.

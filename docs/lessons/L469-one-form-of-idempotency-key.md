# L469 — One form of an idempotency key

Date: 2026-12-04 · Area: backend · Source: review · Status: active
Keywords: idempotency, uuid, case, lower, advisory lock, hashtext, request_hash, replay, S11, T08

## Symptom

The DESIGN reviewer found F32 (medium). The key lock used the text of the key. A UUID column reads upper and lower case as one value. So two spellings of one key took two locks, and both passed the replay read.

## Cause

The design named the lock on "scope and key" and not the form of the key. The neighbor code lower-cases its key before the lock (`stock-document.service.ts:151-152`); the author cited the line and did not copy that step. The hash also held the key itself.

## Rule

Use one canonical form of an idempotency key for the lock, the lookup, the stored row, and the hash.

## Guard

None yet. Follow-up for the next lessons fold: add the line to `.agents/skills/backend-endpoint/SKILL.md`, beside L232. A skill edit needs its own `docs/` branch and review (flow §2.0).

## Evidence

Review `docs/reviews/2026-12-04-qc-sampling-standard-design-r3.md` finding F32. The fix is `docs/modules/qc/sampling-standard/flow.md` → Idempotency (key form, request hash).

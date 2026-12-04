# L451 — Held-lock tests for a check after a lock

Date: 2026-12-04 · Area: process · Source: review · Status: active
Keywords: held-lock, race, advisory lock, replay, idempotency, decision, pg_locks, T07, T08, L381, plan

## Symptom

The PLAN reviewer found F2 (high) and F7 (medium). The decision write checks the plan after its locks, and the standard writes read the replay after a key lock. The plan tested both in sequence or with `Promise.all`. Such a test passes when the check runs before the lock.

## Cause

L381 asks for one held-lock test per write path with a mode gate. The author counted only the two state gates. A check that depends on the order "lock, then read" is the same kind of gate.

## Rule

Plan a held-lock test for each check that must run after a lock, and for each idempotency key lock.

## Guard

None yet. Follow-up for the next lessons fold: add the line to `.agents/skills/feature-plan/SKILL.md`. A skill edit needs its own `docs/` branch and review (flow §2.0). It widens the L381 line.

## Evidence

Review `docs/reviews/2026-12-04-qc-sampling-standard-plan-r1.md` findings F2 and F7. The fix is plan note N3 and cases T11.16, T12.9, T15.11, T15.12.

2026-12-04, PLAN review r2: findings F3 and F17. Read the real lock order before you name the lock of a test. A second send cannot reach a lock that the first send blocks behind. A check after the lot locks needs a held lot lock, not a held parent lock. A step that runs "meanwhile" must not need the held lock.

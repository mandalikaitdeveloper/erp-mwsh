# L443 — A guard trigger enforces its isolation level and never waits

Date: 2026-12-04 · Area: database · Source: review · Status: active
Keywords: trigger, isolation, REPEATABLE READ, read committed, NOWAIT, deadlock, FOR SHARE, snapshot, publish guard, D14

## Symptom

The DESIGN reviewer found F2 (medium) and F24 (high). A matrix trigger waited for its parent row while it held a child row lock: a deadlock with a save. The publish guard read the matrix from a `REPEATABLE READ` snapshot and passed a matrix with six cells.

## Cause

The design named the lock of the trigger and not its two conditions. PostgreSQL locks the target row before a row trigger runs, so a wait inside the trigger holds a lock. A guard query sees committed rows only at `read committed`.

## Rule

For a trigger that reads other rows, enforce its isolation level and never wait while a row lock is held.

## Guard

None yet. Follow-up for the next lessons fold: add the line to `.agents/skills/backend-database/SKILL.md`, in the trigger section, beside L440. A skill edit needs its own `docs/` branch and review (flow §2.0).

## Evidence

Review `docs/reviews/2026-12-04-qc-sampling-standard-design-r2.md` findings F2 and F24. The fix is `docs/modules/qc/sampling-standard/data.md` → Data rules (`FOR SHARE NOWAIT`, the isolation rule).

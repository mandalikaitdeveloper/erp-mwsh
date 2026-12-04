# L444 — A child guard allows a missing parent only on delete

Date: 2026-12-04 · Area: database · Source: review · Status: active
Keywords: trigger, parent, visible, cascade, insert, FK, snapshot, publish, uncommitted, D13, D14

## Symptom

The DESIGN reviewer found F30 (high). The matrix guard allowed every statement when it saw no parent row. A range insert could pass the guard while another transaction created and published the standard. The FK check then saw the committed parent.

## Cause

The exception was written for the cascade of a draft delete. It also covered an insert and an update. A guard and the FK check of one statement can read two snapshots at `read committed`.

## Rule

In a child guard trigger, allow a missing parent only for a delete; an insert or update needs one.

## Guard

None yet. Follow-up for the next lessons fold: add the line to `.agents/skills/backend-database/SKILL.md`, in the trigger section, beside L433 and L436. A skill edit needs its own `docs/` branch and review (flow §2.0).

## Evidence

Review `docs/reviews/2026-12-04-qc-sampling-standard-design-r3.md` finding F30. The fix is `docs/modules/qc/sampling-standard/data.md` → Data rules (matrix guard).

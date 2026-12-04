# L440 — A guard trigger locks the row it reads

Date: 2026-12-04 · Area: database · Source: review · Status: active
Keywords: trigger, FOR SHARE, parent, status, MVCC, publish guard, insert guard, D13, D14, immutable, matrix

## Symptom

The DESIGN reviewer found F2 and F3 (high): triggers on the matrix rows read the status of the parent standard without a lock, and nothing in the database checked the matrix at publication.

## Cause

The author copied the pattern of a trigger that guards its own row (`20261128090000_item_type_immutable`). A trigger that reads another row sees the last committed status, so a write can pass while a publication is in progress. A guard on the published state alone also lets a direct write create that state.

## Rule

When a trigger reads the status of another row, lock that row first and guard the status transition itself.

## Guard

None yet. Follow-up for the next lessons fold: add the line to `.agents/skills/backend-database/SKILL.md`, in the trigger section. A skill edit needs its own `docs/` branch and review (flow §2.0).

## Evidence

Review `docs/reviews/2026-12-04-qc-sampling-standard-design-r1.md` findings F2 and F3. The fix is `docs/modules/qc/sampling-standard/data.md` → Data rules (insert guard, publish guard, lock protocol).

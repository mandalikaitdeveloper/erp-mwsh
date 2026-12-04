# L433 — A replayed answer does not choose the page mode

Date: 2026-12-04 · Area: frontend · Source: review · Status: active
Keywords: replay, first result, stale answer, page mode, draft, published, deleted, DS-M07, FS12, create

## Symptom

The DESIGN reviewer found F28 (medium). A resend of "Buat Versi Baru" returns the first answer, with status `DRAFT`. Another session can publish or delete that draft first. The page opened edit mode from the stored answer.

## Cause

The author treated the replayed answer as the current state. A replay proves that the attempt landed. It does not describe the record now.

## Rule

After a replayed answer, load the current record before the page chooses its mode.

## Guard

None yet. Follow-up for the next lessons fold: add the line to `.agents/skills/frontend-api-client/SKILL.md`, beside L305. A skill edit needs its own `docs/` branch and review (flow §2.0).

## Evidence

Review `docs/reviews/2026-12-04-qc-sampling-standard-design-r2.md` finding F28. The fix is `docs/modules/qc/sampling-standard/ui.md` → States ("Buat Versi Baru" answered by a replay) and AC29.

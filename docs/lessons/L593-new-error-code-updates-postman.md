# L593 — A new error code updates the Postman description

Date: 2026-12-19 · Area: docs · Source: review · Status: active
Keywords: postman, error, code, description, endpoint, api9, inventory, docs

## Symptom

Finding S1-05 (low) of `docs/reviews/2026-12-19-qc-ba-number-photos-code-branch-r1.md`: the Postman description of POST decisions named neither `QC_HOLD_PHOTO_REQUIRED` nor
`QC_DEFECT_PHOTO_LIMIT`, and it still read 0–30 photos.

## Cause

The task that added the codes updated `api.md` and added the new GET item. The descriptions of the changed items stayed old.

## Rule

Add each new error code of an endpoint to its Postman description in the task that adds the code.

## Guard

None yet: `postman:validate` checks the JSON, not the error list. The two descriptions and the HOLD example are updated.

## Evidence

The fix commit of CODE branch r1.

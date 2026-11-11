# L130 — Blank text CHECK with btrim

Date: 2026-11-11 · Area: database · Source: execution · Status: active
Keywords: btrim, check, blank, whitespace, newline, migration

## Symptom

The first migration test of `20261111160000_rm_planning_notes` inserted a note `" \n\t "`. The
CHECK `char_length(btrim("note")) > 0` accepted it, so a blank note could reach the table.

## Cause

Postgres `btrim(text)` without a second argument removes only the space character, not newline
or tab. The service trims with JavaScript `trim()`, which removes all whitespace. So the DB guard
was weaker than the service rule. The same test showed that `ON DELETE RESTRICT` raises SQLSTATE
`23001` (`restrict_violation`), not `23503`.

## Rule

In a CHECK that refuses blank text, use note ~ '[^[:space:]]'; btrim() alone trims only spaces.

## Guard

`apps/api/src/test/migration/rm-planning-notes.test.ts` inserts `" \n\t "` and `""` and expects
`rm_planning_notes_note_check`. Follow-up: a `backend-database` checklist line for blank-text
CHECKs (a skill edit runs on a `docs/` branch with a reviewer).

## Evidence

Branch `feature/rm-recommendation-notes`, task T1 of `docs/plans/2026-11-11-rm-notes.md`. The
migration was not committed yet. It was rolled back on the local `erp_v1` and `flamboyan_test`
databases. Then it was redeployed with the fixed CHECK.

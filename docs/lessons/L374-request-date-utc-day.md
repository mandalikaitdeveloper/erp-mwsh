# L374 — A request timestamp compared with a date column by milliseconds

Date: 2026-12-02 · Area: backend · Source: review · Status: active
Keywords: zDate, db.Date, UTC, timestamp, sameDay, date-compare, amend, po_date

## Symptom

CODE be r1 finding BC-1 (medium): the amend compared `po_date` from the request with the stored `@db.Date` value by milliseconds.
A timestamp on the same day, such as `2026-12-03T10:30:00Z`, counted as a date move.
The PO got a new number and its old number was retired, which cannot be undone.

## Cause

`zDate` accepts a date-only string and an ISO timestamp. Postgres keeps only the UTC day of a `@db.Date` value.
The old `sameDay` helper compared `getTime()`; before this branch the slip only rewrote the date, so nobody saw it.

CODE be r2 finding R2B-1 then showed the second half: `Date.UTC` maps years 0 to 99 to the 1900s.
With `setUTCHours` the year stayed, but the change row failed to parse back through `zDate`: a 500 after the write.
The amend now refuses a day that `zDate` rejects, with 422 on the field (`c79393bfa`).

## Rule

Read a zDate request value as its UTC day; check that day with zDate before any write.

## Guard

Tests in `amend.number.test.ts`, describe "a timestamp on the stored UTC day is the same date (BC-1)".
A line in `backend-endpoint` next to the `zDate` rule is a fold candidate.

## Evidence

`docs/reviews/2026-12-02-po-number-format-code-be-r1-c.md` (BC-1) and `-code-be-r2.md` (R2B-1); fix commits `84abf2552` and `c79393bfa` on `feature/po-number-format-be`.

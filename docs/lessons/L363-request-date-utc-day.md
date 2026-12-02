# L363 — A request timestamp compared with a date column by milliseconds

Date: 2026-12-02 · Area: backend · Source: review · Status: active
Keywords: zDate, db.Date, UTC, timestamp, sameDay, date-compare, amend, po_date

## Symptom

CODE be r1 finding BC-1 (medium): the amend compared `po_date` from the request with the stored `@db.Date` value by milliseconds.
A timestamp on the same day, such as `2026-12-03T10:30:00Z`, counted as a date move.
The PO got a new number and its old number was retired, which cannot be undone.

## Cause

`zDate` accepts a date-only string and an ISO timestamp. Postgres keeps only the UTC day of a `@db.Date` value.
The old `sameDay` helper compared `getTime()`; before this branch the slip only rewrote the date, so nobody saw it.

## Rule

Read a zDate request value as its UTC day before you compare it with a @db.Date column.

## Guard

Tests in `amend.number.test.ts`, describe "a timestamp on the stored UTC day is the same date (BC-1)".
A line in `backend-endpoint` next to the `zDate` rule is a fold candidate.

## Evidence

`docs/reviews/2026-12-02-po-number-format-code-be-r1-c.md` (BC-1); fix commit `84abf2552` on `feature/po-number-format-be`.

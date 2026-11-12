# L139 — Sanitize every activity log line of a touched controller

Date: 2026-11-12 · Area: security · Source: review · Status: active
Keywords: S26, activity, log, control, character, injection, controller

## Symptom

CODE review be r1 of the FG pair-at-create plan (F1, medium, S26): the FG delete log put the FG code and the RM barcode into the activity log without removing control characters. The pair route of the same feature already removed them.

## Cause

The earlier change sanitized only the log line it added (`paired-rm.controller.ts`). The older delete and restore lines in `fg.controller.ts` kept raw values, and the new release text reused their label helper.

## Rule

When a change adds a user value to one activity log, strip control characters in every log of that controller.

## Guard

A route test asserts a delete log without control characters (`fg.pair-create-delete.routes.test.ts`). No lint yet; follow-up for the next fold: a `backend-security-review` checklist line for S26 on every log string of the touched controller.

## Evidence

`docs/reviews/2026-11-12-fg-pair-create-delete-code-be-r1.md` F1; test `the delete log keeps no control character from the FG code or the RM barcode (S26)`.

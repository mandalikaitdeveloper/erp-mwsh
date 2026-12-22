# L640 — A table CHECK violation has no constraint field under adapter-pg

Date: 2026-12-22 · Area: database · Source: review · Status: active
Keywords: prisma, check, 23514, adapter-pg, constraint, locale

## Symptom

The whole-branch CODE review (BR-S1-F1, medium) found that `isPrismaCheckViolationOn` in `apps/api/src/lib/prisma-errors.ts` did not match a table CHECK. The item service kept a local matcher on the English message text.

## Cause

Under `@prisma/adapter-pg`, a 23514 error carries no constraint field. The Postgres message text follows `lc_messages`, so a text match fails on a server with another locale.

## Rule

Match a CHECK violation by its constraint name as a whole word, never by a localized message text.

## Guard

`apps/api/src/test/lib/prisma-errors.test.ts` cases for a table CHECK matched by constraint name as a whole word; the local matcher in `item.service.ts` is removed.

## Evidence

Fix `2656beb4d` (merged in `5826829fa`); review record `docs/reviews/2026-12-22-item-s12d-followups-code-branch.md` (BR-S1-F1).

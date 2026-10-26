# L049 — Prisma drops a filter whose value is undefined

Date: 2026-10-26 · Area: backend · Source: execution · Status: active
Keywords: prisma, undefined, where, findFirst, filter, rename

## Symptom

The contract renamed `location.slug` to `location.code`. Before the service changed, 36 of 41 stock-document tests still passed. The service ran `outlet.findFirst({ where: { slug: body.location.slug, deleted_at: null } })` with `slug` undefined.

## Cause

Prisma treats an `undefined` field in `where` as absent, so the query returned the first outlet not in trash. TypeScript did not stop it until the old field left the DTO type.

## Rule

Never pass a request field straight into a Prisma where; an undefined value drops the filter and matches any row.

## Guard

None yet. Typecheck catches it once the old field leaves the DTO type. After a contract rename, read every `where` that takes a request field.

## Evidence

PR #171 review fix: `stock-document.service.ts` `resolveClientOutletId`, run of `src/test/integration/stock-document` before the service change.

# L075 — Resolve symbols in convention rules

Date: 2026-11-05 · Area: tooling · Source: review · Status: active
Keywords: ts-morph, check-conventions, R011, alias, type checker, TransactionClient, symbol

## Symptom

The Codex review r1 of `chore/tx-guard-di-adr` found F1 (medium): R011 matched `TransactionClient`
and the global `prisma` by source text. So `type Tx = Prisma.TransactionClient` and
`const client = prisma` passed the check inside a `$transaction` callback.

## Cause

The author assumed the code base spells the type and the client one way only. A regex on the
node text sees the spelling, not the symbol. Every alias, import rename, or wrapper type escapes it.

## Rule

In a ts-morph convention rule, resolve types and symbols through the type checker, never by source text.

## Guard

`docs/conventions/check-conventions.md` → "Add a rule" line (L075). The R011 test
`follows a type alias of TransactionClient and a local alias of the global client`.

## Evidence

`docs/reviews/2026-11-05-tx-guard-di-adr-design-r1.md` (F1); fix commit 7534b496.

# L252 — Strip removed search keys

Date: 2026-11-23 · Area: frontend · Source: browser · Status: active
Keywords: validateSearch, stripSearchParams, search, URL, page, take, default, redirect, FD04

## Symptom

A browser check of the PO list showed `/purchase/po/import?page=1&take=100` landing on `/purchase/po?page=1&take=100&…`. A plain load also gained `page=1&take=25`. Unit tests of the redirect and patch helpers were green.

## Cause

Two wrong assumptions. First, that stripping keys in redirects and patches is enough. Second, that a schema which drops a key also removes it from the URL. TanStack Router writes keys that `validateSearch` adds (schema defaults) into the URL, but it keeps keys that `validateSearch` drops.

## Rule

Remove dropped URL keys with stripSearchParams; validateSearch adds defaults to the URL but never removes keys.

## Guard

`apps/web/src/test/purchase/po/po-list-url.test.ts` (router-level: direct load and both legacy redirects end without `page` and `take`); route `search.middlewares: [stripSearchParams(["page", "take"])]` in `apps/web/src/app/(application)/purchase/po/index.tsx`. Fold target: the FD04 row of `frontend-dev-flow/references/rules.md`.

## Evidence

Fix `f5012b3b7`; earlier partial fixes `bfad3f45f` and `ede6976a6`; live QA in `docs/plans/2026-11-23-po-list-infinite-autoload.md`.

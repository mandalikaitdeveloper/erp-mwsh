# L324 — Return every search key

Date: 2026-11-27 · Area: frontend · Source: browser · Status: active
Keywords: validateSearch, parent, merge, search, undefined, FD04, router, 422

## Symptom

Live QA case A16 opened `/item/fg?page=abc&size=abc` and saw "Produk tidak dapat dimuat". The API log showed
`GET /api/app/item/fg?view=main&page=1&take=25&sortBy=updated_at&sortOrder=desc&size=abc` → 422. The T13 unit test of the
validator passed.

## Cause

The `(application)` layout route has no `validateSearch`, so TanStack Router passes the raw search down and merges the
child result over it. The item validator dropped the invalid `size`, so the raw `size: "abc"` survived the merge. The
`page` value was fixed only because the validator returned `page: 1`. A unit test of the function cannot see the merge.

## Rule

Return every known key from validateSearch, undefined when invalid; a parent route merges the raw search.

## Guard

`apps/web/src/test/item/item-list-route.test.ts` loads the real route tree with a memory history and asserts the search
and the service request. Owner line to update at the next fold: FD04 in
`.agents/skills/frontend-dev-flow/references/rules.md` (next to L254).

## Evidence

QA result `/tmp/items-fg-rm/qa/results-A2.json` case A16; fix `6be4c189d` (T21); rerun R1 PASS; CODE review
`docs/reviews/2026-11-28-item-n10-code-r3.md`.

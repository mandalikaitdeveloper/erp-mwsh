# Backend security review: purchase draft flexibility, track be-supplier (T25)

Plan: `docs/plans/2026-12-29-purchase-draft-flexibility.md`, task T25 (self-review BE). Branch `feature/purchase-draft-flexibility-be-supplier`.
Scan range: `d98af10130..HEAD` (T22, T23, the T23 follow-up, T24, and the T25 fixes).
The reviewer is the builder (self-review, BE holder). A self-review never closes the CODE gate.

Scope: apps/api/src/modules/application/purchase/po/supplier-change, apps/api/src/modules/application/purchase/po/po.route.ts
Skill: backend-security-review

## Routes reviewed: 3

- `GET /:slug/supplier-options` — `requireAnyPerm(fragrance, import, local :write)`, `validate("param")`, `validate("query")`.
- `POST /:slug/supplier-change/preview` — same keys, `validate("param")`, `validate("json")`. Dry run: no write, no key row, no activity log (D16).
- `POST /:slug/supplier-change` — same keys, `validate("param")`, `validate("json")`, `logActivity` after the commit, only when `replayed` is false.

The route file mounts under `po.route.ts` (2 lines). No sibling route changed. The service checks `:write` of the draft category
and of the new supplier category (BR6, S05).

## Findings

Two findings, both fixed test-first. Neither is high.

1. **F-1 (medium, S05, BR6, AB4): the preview did not check the `:write` key of the new supplier category.** A buyer with only
   `purchase:po:local:write` could preview a change to an IMPORT supplier. The preview then listed the drafts of that supplier
   (label, version, `blocked_cause`) and, with `target.kind = EXISTING`, read any draft by slug and returned its label, version, and
   `total_before`. The write refused with 403, so the preview was a read path around the category scope.
   Fix: the preview asserts `:write` of the new supplier (403, as the write). An EXISTING target whose supplier category the actor
   cannot write answers 404, as a missing draft (`TargetFacts.supplier_category`).
   Tests first (RED: 200, 200, 200): `supplier-change.routes.test.ts` → "the preview to a supplier of a category without the :write
   key answers 403" and "an EXISTING target draft of a category without the :write key answers 404 on the preview".
2. **F-2 (low, S05, S03): the options listed suppliers of categories the actor cannot write.** Supplier name, currency, and link
   price of an IMPORT or FRAGRANCE supplier reached a LOCAL-only buyer who could never use it.
   Fix: the options query filters the suppliers with `supplierCategoryWhere(purchaseOrderCategoriesForAction(actor, "write"))`.
   Test first (RED): "the options list only suppliers of the categories that the token may write".

Notes weighed and closed:

- **N-1 (accepted, by design):** the write answers 403 (not 404) for a draft or supplier of a category without the key (AB3). The
  basis lock helper owns the draft case (`assertCategoryPermissionBeforeLocks`).
- **N-2 (no change):** `supplier_slug` enters the activity log text. The write reaches the log only after the service found a supplier
  with that slug, so the value is a stored slug. `facts.oldSupplierSlug` is a stored slug too (S26).
- **N-3 (no change):** the preview runs a fixed number of queries. The candidate list has `take: 50` and one grouped line read
  (`loadLinesOf`); the options have `take: 500`; the request lists have `.max(100)` (S22, D09).
- **N-4 (known integration items, not findings):** `lockDraftsOrStale` lift, `recomputeDraft` on one connection, the version reset
  of a new draft, and the batch join writer belong to the basis integration.

## Coverage (owasp.md)

- Idempotency: found, no gap. The write goes through `runPoAction` with `poActionRequestKey` (action, actor, key, request hash) and a unique key row in the action transaction. Tests: replay returns the first result with no second log row; the same key with another body answers 409 `IDEMPOTENCY_CONFLICT`; a parallel race test exists (`supplier-change.races.test.ts`). The preview and the options are read only.
- Race conditions: not found. The write takes the basis lock steps 1–7 (shared domain lock, unit locks, supplier rows, PO rows, items, WOs, allocations again) and the stale version answers 409. `assertWorkOrderSumsUnchanged` closes the write. Held-lock and parallel tests in `supplier-change.races.test.ts`.
- N+1: not found. Hand review: `loadLinesOf`, `loadLinks`, `loadTargets` read in one statement per kind; the line move batches with `updateMany`, `deleteMany`, `createMany`, and one raw `UPDATE … FROM (VALUES …)` per kind (T23 follow-up). No `await` in a loop over rows (the only loop awaits are none).
- A01 Access control / API1 / API5 / API7: found F-1 and F-2, fixed. Every route has `requireAnyPerm` with the three `:write` keys; the service checks the draft category and the new supplier category; the write checks every named draft under the lock. Tenant isolation: n/a (S09). SSRF: n/a, no outbound call.
- A02 Misconfiguration / API8: not found. No new CORS, header, or debug route; bodies go through `validate` with strict schemas.
- A03 Supply chain: n/a, no dependency change.
- A04 Cryptography: n/a, no secret, token, or password handling.
- A05 Injection: not found. Raw SQL uses `Prisma.sql` tagged templates with `Prisma.join` only; no `$queryRawUnsafe`; sort is a code constant; user values reach the log as part of a stored slug.
- A06 Insecure design / API6: not found. The server computes prices (link price or 0), totals, version, and status; the request carries slugs, versions, the note, and the key. The note is required (BR21) and stored in the history row. No self-approval path: the change adds no approval.
- A07 Authentication / API2: n/a, the routes sit under `/api/app/*` with the PASETO access token; no auth code changed.
- A08 Data integrity: not found. The write logs the activity once after the commit, writes a `SUPPLIER_CHANGED` history row per touched draft, and the unit events; no update or delete path on posted records (status must be DRAFT).
- A09 Logging and alerting: not found. The log text holds slugs and counts, no secret. Alerting: no rule, none added.
- A10 Exceptional conditions: not found. The service throws `AppError` subclasses; Prisma conflicts of the allocation key map to 409 `RECOMMENDATION_ALLOCATION_LOCKED`.
- API3 Object properties: not found. Strict request schemas refuse forged allocation, Priority, price, and total columns (AB2 route test); responses are mapped DTOs.
- API4 Resource consumption: not found. `line_slugs` is 1–100 unique; options `take: 500`; candidates `take: 50`; the result of a line move is capped at 100 lines (`RESULT_OVER_LIMIT`). Gap: no database `statement_timeout` (S22, known).
- API9 Inventory: n/a, no public or integration route.
- API10 Third-party APIs: n/a, the master exchange rate is read from the database (`findMasterRate`); no outbound call.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| GET /:slug/supplier-options | n/a | n/a | ok (403; F-2 fixed) | ok (filtered to writable categories) | n/a | n/a | n/a |
| POST /:slug/supplier-change/preview | ok (strict schema, AB2) | n/a | ok (403; F-1 fixed) | ok (404 for a target of an unwritable category; F-1 fixed) | n/a | ok (422 when not a draft) | n/a |
| POST /:slug/supplier-change | ok (strict schema, AB2) | ok (S11 replay, 409 on another body) | ok (403, AB3, AC9) | ok (403 by design) | ok (the new total is bounded; 422 above the bound) | ok (422 when not a draft; 409 on a stale version) | n/a |

## Result

Affected tests: `bun run --cwd apps/api test ./src/test/purchase/po` → 2076 pass, 0 fail (150 files).
`bun run --cwd apps/api check:arch` → 131 pass, 0 fail. `bun run --cwd apps/api typecheck:heap` → exit 0.

Findings: F-1 (medium) and F-2 (low) fixed. N-1 to N-4 closed with a reason.
Remediation: F-1 and F-2 test first (RED, then GREEN) and fixed in `supplier-change.service.ts`; tests in `supplier-change.routes.test.ts`.
Re-review: `bun run check:security -- --base a26f39deb5 --head HEAD` on commit `4192ec1dfa`: `security-quality: PASS (126 changed files, 2 security scope(s))`.
Status: PASS

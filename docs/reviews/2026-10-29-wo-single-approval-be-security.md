# Security review — wo-single-approval, be track

Scope: apps/api (purchase/po: approval, amend, candidates bulk, settings, draft create/replace/financials, detail read path; forecast/rm rm-work-order.shared; suppliers and inventory SUPPLIER_CATEGORY writers; lib/locks; config/env)
Skill: backend-security-review
Diff: `origin/main...feature/wo-single-approval-be` at `15c09909` (T1–T10 and the draft lock fix `d76404e3`); re-checked at `11f0324c` (see Re-check 2026-10-29 below)
Findings: F1 low (S02): the bulk approve activity entry lists the approved WO ids in a 255-character column, so a call with many rows is truncated; every approved WO still has its own `APPROVED` change row.
Remediation: none needed for the gate. F1 is accepted as low: the per-WO change rows are the audit record.
Re-review: routes and gates re-read at `15c09909`; `check:security` run after this file was committed. Re-checked after the CODE review fixes at `11f0324c`: one production file changed (lock order only), no new finding.
Status: PASS

## Routes reviewed (12)

| Route | Gate | 401/403 test |
|---|---|---|
| POST `/po/:slug/submit` | `requireAnyPerm(*:order)`; flag off: service checks `*:publish` (BR16) | `po.decision.routes.test.ts` |
| POST `/po/:slug/approve` | `requireAnyPerm(*:approve)`; SoD and Position hierarchy in the service | `po.decision.routes.test.ts` |
| PATCH `/po/:slug/amend` | `requireAnyPerm(*:amend)` (BR7); service checks `amend` per category | `po.charge-choices.test.ts` (403 with `order` only, AB5) |
| POST `/po` | `requireAnyPerm(*:write)` | `po.charge-choices.test.ts` |
| PUT `/po/:slug` | `requireAnyPerm(*:write)` | `po.charge-choices.test.ts` |
| PATCH `/po/:slug/financials` | `requireAnyPerm(*:write)` | `po.charge-choices.test.ts` |
| GET `/po`, `/po/:slug`, `/po/approvals` | read keys, approve keys | `po.detail-extras.test.ts` |
| GET `/po/settings` | `requireAnyPerm(*:read)` | `settings.routes.test.ts` |
| POST `/po/candidates/{fragrance,general/local,general/import}/work-order/approve-bulk` | `requirePerm(<category>:candidate-approve)` | `candidates.bulk-approve.test.ts` |

## Coverage

- Idempotency (S11): submit and approve store scope `po:<id>:<action>:<actor id>` + key + request hash in the decision transaction, unique index; replay returns the stored first response with no second activity log; another payload is 409; another actor with the same key is a new request (T08 tests in `po.flag-off-publish.test.ts`). The route requires the key; the shared schema makes it required in T18.
- Race conditions (D12, D14, T07): submit and approve lock the PO row, then a conditional update with a count check. Bulk uses a guarded `UPDATE … WHERE status = DRAFT AND version = expected`. Race tests: AC37, AC41, AC42, AC43, AC44. AC43 found a create–replace deadlock on `main`; fixed in `d76404e3`.
- N+1 (D09): bulk approve is set-based (no query per row); the detail reads the reserved quantity in one query (query count equal for 1 and 3 lines).
- A01 Broken access control / API1 BOLA / API5 function level: every route gated; category checked again in the service; a WO of another category is `NOT_FOUND` like a missing id (S05, AB1).
- A02 / API8 misconfiguration: `PURCHASE_PO_APPROVAL_ENABLED` validated in `env.ts` (default true), in `.env.example`. No CORS or header change.
- A03 Injection: all raw SQL is tagged templates or `Prisma.sql`; `unnest` arrays are bound parameters.
- A04 Insecure design: flag-off self-publish (AB6) is an accepted risk, recorded by the user in the design (README).
- A05 / API4 resource consumption: bulk rows `.max(100)`, duplicate id 400 (AB2); no new list without `take` limit.
- A07 / API2 authentication: no change.
- A08 integrity: server computes totals, status, PO number, actor, timestamps (S10); BR11 has a deferred database trigger as backstop (D13).
- A09 logging: submit, approve, amend, create, replace, financials, and bulk write an activity entry on a new effect only. F1.
- A10 / API7 SSRF: no outbound call added.
- API3 property-level: the new response fields hold no secret; `viewer_can_decide` and `completeness_missing` are computed for the caller.
- API6 sensitive business flows: bulk is capped at 100 and gated by the candidate-approve key.
- API9 inventory: three new bulk paths and `/po/settings` are in `api.md`.
- API10 third-party: none.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST submit | ok: status, totals, number server-side | ok: key + replay (AB7) | ok: 403; flag off needs publish | ok: category check | n/a | ok: status guard 409 | n/a |
| POST approve | ok | ok: key + replay | ok: 403, SoD, hierarchy | ok | n/a | ok | n/a |
| PATCH amend | ok: flags resolved server-side, BR11 422 | ok: version 409 | ok: 403 with `order` only (AB5) | ok | ok: existing bounds | ok: ORDERED/PARTIALLY_RECEIVED only | n/a |
| POST, PUT, PATCH financials | ok | ok: version 409 | ok: 403 | ok | ok: existing bounds | ok: DRAFT only | n/a |
| POST approve-bulk ×3 | ok: month, year, status from the row | ok: guarded update, one change row (AC37) | ok: 403 per category key | ok: NOT_FOUND (AB1) | ok: 1–100 rows (AB2) | ok: NOT_DRAFT | n/a |

## Re-check 2026-10-29 at `11f0324c` (after CODE be r1–r4)

Production diff `15c09909..11f0324c` outside tests: `apps/api/src/modules/application/purchase/po/po.service.ts` only
(8 lines added, 3 removed). No route, schema, permission key, migration, raw SQL text, or response field changed.

| Change | Security check | Result |
|---|---|---|
| `createDraft`: destination warehouse lock and an id-ordered `lockWorkOrders` move before the candidate hook (`c02baef1`, `c7174f80`) | Locks before `assertPurchaseOrderPermission`: the route gate `requireAnyPerm(*:write)` still runs first; on `main` `lockDraftResources` (supplier and RM `FOR UPDATE`) already ran before this check (`origin/main` po.service.ts:1394 before :1399), so the order class is unchanged. The WO ids come from the validated body, bounded by `items.max(100)` × `allocations.max(100)` (shared schema), and `lockWorkOrders` is one id-ordered query, not a query per WO (D09, S22) | no finding |
| `replaceDraft`: `lockAllocatedWorkOrders` moves before the candidate hook (`c02baef1`) | Runs after `lockPurchaseOrder` and the category check on the locked PO (`assertPurchaseOrderPermission(actor, supplierFromLockedPo(po), "write")` at the start of the transaction, unchanged); same bounded id list; one query | no finding |
| Lock order (D14) | supplier → RM → warehouse → WO in create and replace; race tests RED on each old order (`40P01`), GREEN with the fix (CODE be r2–r4 records) | integrity improved: two deadlocks (DoS of draft writes under concurrency) closed |

Abuse-case walk for the changed paths (POST /po, PUT /po/:slug, candidate add-to-draft): tamper, repeat, low-priv, other
scope, amount, posted, and file answers are unchanged from the table above; a 403 caller (no write key) still never reaches
the service (route gate). Test-only changes (`src/test/**`) add no route, secret, or fixture credential.

Status after the re-check: PASS (no new high, medium, or low finding; F1 low stays accepted).

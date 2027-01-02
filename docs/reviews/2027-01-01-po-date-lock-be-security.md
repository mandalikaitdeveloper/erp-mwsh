# Backend security review: PO date lock (T9)

Plan: `docs/plans/2027-01-01-po-date-lock.md`. Self-review by the builder (BE). It never closes the CODE gate.

Scope: apps/api/src/modules/application/purchase, packages/shared/src/purchase/po, range d284b821c..47d3d6650
Skill: backend-security-review
Findings: 1 low (accepted)
Remediation: none; the low finding is accepted (orchestrator decision, 2027-01-02)
Re-review: no code fixes were needed
Status: PASS

## Low: a draft create retry that crosses the deploy can answer 409 (S11, L464), accepted

`createDraftHandler` drops `po_date` before `createManualDraft` computes the idempotency hash (plan N2).
A request that sent `po_date` before the deploy has a stored hash with that field.
A retry after the deploy, with the same key and the same body, has a hash without it.
The server answers 409 `IDEMPOTENCY_CONFLICT` instead of a replay. It creates no second PO.
The window is only a retry that crosses the deploy.

Proposed fix, not applied: drop `po_date` inside `createManualDraft`, after the hash.
Decision: accepted.

## Routes reviewed

No route file changed. No permission key changed. Each route below keeps `requireAnyPerm` and `validate`.

- `po.route.ts`: `GET /`, `GET /approvals`, `GET /lines`, `GET /:slug`, `POST /`, `PUT /:slug`, `PATCH /:slug/financials`, `PATCH /:slug/cancel`
- `approval.route.ts`: bulk submit, submit, approve, approval preview, request correction, approval progress
- `amend.route.ts`: `PATCH /:slug/amend`
- `split.route.ts`, `merge.route.ts`: preview and write
- `supplier-change.route.ts`: supplier options, preview, write
- `recommendation-approval.route.ts`: its two POST routes

## Business rules and tests

| Rule | Test |
|---|---|
| BR1 | `po.routes.test.ts` AC4; `po.date-rule.test.ts` AC3; `recommendation-approval.approve.test.ts` AC1, AC2 |
| BR2 | `po.routes.test.ts` AC5, AC13 |
| BR3 | `amend/amend.number.test.ts` AC8 |
| BR4 | `po.date-rule.test.ts`, `merge/merge.service.test.ts`, `split/split.service.test.ts`, `supplier-change/supplier-change.move.test.ts` |
| BR5 | `amend/amend.number.test.ts` AC9 |
| BR6 | Frontend track |
| BR7 | `po.routes.test.ts` AC13; `po.date-rule.test.ts` (legacy later-month draft submits and approves) |
| BR8 | `split/split.service.test.ts` AC14 |

## Abuse cases (module table)

- AB1 Backdated draft: both draft handlers send `po_date: undefined`. Tests: AC4, AC5 in `po.routes.test.ts`.
- AB2 Date change without trace: a draft save, submit, approve, split, merge, and move do not write a client date. A split, move, or supplier change copies the origin date (BR8). Only `Ubah PO` changes a date, with a reason and a history row. Tests: AC5, AC8.
- AB3 Cross-category read: the detail route and its scope check did not change. The existing route tests cover it.

## Accepted behavior change

Submit, approve, split, merge, move, and supplier change no longer refuse a PO date in a later month (BR4, BR5, A4).
No client can set that date: only a stored legacy date can be in a later month.
Such a PO gets a PO number with that later date, as before this change.

## Coverage (owasp.md)

- Idempotency: found: the low finding above; the manual create keeps its key, scope, and hash
- Race conditions: not found: no new write and no new lock; one clock value sets `created_at` and `po_date`; the merge, split, and move race tests pass
- N+1: not found: one query was removed from `Ubah PO` and one from supplier change; no query was added
- A01 Access control / API1 / API5 / API7: not found: no route, key, or scope change; no outbound URL
- A02 Misconfiguration / API8: n/a: no configuration change
- A03 Supply chain: n/a: no dependency change
- A04 Cryptography: n/a: no secret or token
- A05 Injection: n/a: no raw SQL change
- A06 Insecure design / API6: not found: the server sets the date of a new draft (S10); the only change path keeps its block rules and history (S02)
- A07 Authentication / API2: n/a: unchanged
- A08 Data integrity: not found: no migration; stored dates stay (BR7)
- A09 Logging and alerting: not found: the create and replace activity logs stay; `Ubah PO` keeps its history row
- A10 Exceptional conditions: not found: the remaining date refusal is a 422 `ValidationError` on `po_date`
- API3 Object properties: not found: `po_date` stays in the request schema, and the server ignores it; the response shape did not change
- API4 Resource consumption: n/a: no new list, body, or loop
- API9 Inventory: n/a: no new route
- API10 Third-party APIs: n/a: none

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST / | ok (date ignored) | ok (key, see the low finding) | ok | ok | unchanged | n/a | n/a |
| PUT /:slug | ok (date ignored) | ok (`expected_version`) | ok | ok | unchanged | ok (draft only) | n/a |
| submit, approve | ok (no date in the body) | unchanged | unchanged | unchanged | n/a | unchanged | unchanged |
| PATCH /:slug/amend | ok (later month refused) | unchanged | unchanged | unchanged | n/a | unchanged | n/a |
| split, merge, move, recommendation approve | ok (no date in the body) | unchanged | unchanged | unchanged | unchanged | ok (draft only) | n/a |

## Test results

- `bun run --cwd apps/api test src/test/purchase/po/ src/test/forecast/` on 47d3d6650: 4719 pass, 1 fail.
  The fail is `combined capability can create general, fragrance, and mixed drafts`: one create answered 500 under the full run, with no error detail. This change did not edit that test. The file passed alone on a rerun: 96 pass, 0 fail.
- `bun run --cwd apps/api gate`: exit 0 (1 R007 warning in `item-forecast.service.ts`, not in this change).
- `bun run check:parity`: exit 0.

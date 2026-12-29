# Security review — purchase transaction control, be-return-revise track (T24, T39–T45)

Plan: `docs/plans/2026-12-29-purchase-transaction-control.md`, task T46.
Diff: `git diff 8bed03f2a6..HEAD -- apps/api` (T24 migration amendment and T39–T45; the Fork SHA is `8bed03f2a6`).
Reviewer: claude:claude-sonnet-5-5 (building session, flow §7). The CODE review by another model family follows.

Scope: apps/api/src/modules/application/purchase/po (work-order-return route, controller, service; draft adjustment at the approve; deleted-draft ADJUST and RETURN modes; submit gate and draft replace in `po.service.ts`; blockers), apps/api/src/modules/application/forecast (recommendation reads and revise, WO writers), apps/api/src/modules/application/prodev/work-order, apps/api/src/modules/application/me/notification, apps/api/src/lib/notification.ts, apps/api/prisma (migration 20261231070200), tests under apps/api/src/test
Skill: backend-security-review
Findings: F1 nit (style): the `deleted-draft.route.ts` declaration lost a space (`deletedDraftRoute =new Hono`). F2 info (S05): a replay of a WO return answers before the permission check. F3 info (S09 data exposure): PO numbers reach the WO writers and the unit reads. F4 info (D09): the bells of a WO return run one fan-out per unit event. No high or medium finding.
Remediation: F1 fixed in commit `36356bafe8`. F2, F3, and F4 rejected, dispositions below.
Re-review: `bun run --cwd apps/api test`: 15641 pass, 3 fail, 15644 tests in 1013 files (parallel workers). The 3 failures are load timeouts in files that this track does not touch: `src/test/production/recipe/recipe.report.test.ts` ("no statement carries a bind parameter per Work Order", 55 s) and two cases "AB7, stale statistics" in `src/test/purchase/po/candidates/candidates.legacy-params.test.ts`. Both files alone: 25 pass, 0 fail. The 13 golden cases of `po.cancel-dialog.integration.test.ts` did not fail in this run. `bun run --cwd apps/api gate`: exit 0 (conventions 0 error, 1 old warn at `item-forecast.service.ts:227`; arch 131 pass, 0 fail; tsc clean). `bun run --cwd apps/api test:migration`: exit 0, 1719 pass, 0 fail. `bun scripts/check-parity.ts`: exit 0, 0 error, 0 warn. The last line of `bun run check:security -- --base 8bed03f2a6 --head HEAD`: `security-quality: PASS (63 changed files, 1 security scope(s))`.
Status: PASS

Routes reviewed: 2 new mutating routes (`POST /api/app/purchase/po/:slug/work-order-returns`, `POST /api/app/purchase/po/:slug/work-order-returns/preview`) and the changed routes and writers: `POST recommendation-approval/approve`, `PUT` draft replace, submit gate, `PATCH` WO priority, the Discontinue material save, the RM work order save, the Prodev work order save, `GET` notifications (list, unread count, mark read), `GET unit`, `GET unit/purchase-totals`, `POST unit/revise`. Each registration has `requireAnyPerm(...)` or `requirePerm(...)` first, then `validate(...)`.

## 🔴 Must fix

None.

## 🟡 Should fix

None.

## Info

1. **`deleted-draft.route.ts` — spacing (style).** Fixed in `36356bafe8`. No behavior change.
2. **WO return — replay before the permission check (S05, S11).**
   Disposition: no fix. `runPoAction` is the shared core of the PU2 actions and reads the stored result before `runReturn`. The scope holds the actor id, so only the same actor with the same key replays. The stored result holds slugs and ids only (L648). A replay writes no log row and no second effect.
3. **PO numbers in 409 `WORK_ORDER_LINKED_TO_PO` and in `linked_po_numbers` (S09, data exposure).**
   Disposition: no fix. BR13, BR14, and AC20 of the module docs require the PO numbers in the message and in the WO labels. The routes keep their forecast keys. The number is not a secret and the response holds no price or supplier.
4. **WO return — one bell fan-out per unit event (D09).**
   Disposition: no fix. A draft holds the allocations of a few units, so the loop runs a few times. Each fan-out is one recipient query and one `createMany`. The same shape is in the draft adjustment at the approve.

## Business rules and tests (checklist 0)

| Rule | Test |
|---|---|
| BR9, BR10 WO return and preview | `src/test/purchase/po/work-order-return/work-order-return.service.test.ts`, `work-order-return.routes.test.ts` |
| BR11, BR18 unit event and bells, reader rule | `work-order-return.service.test.ts`, `src/test/me/notification/notification.transaction-control.test.ts` |
| BR12 revise without an open-PO refusal | `recommendation.revise.transaction-control.test.ts`, `recommendation.revise.routes.test.ts` |
| BR13 WO writers refuse a linked WO | `recommendation.revise.transaction-control.test.ts`, `rm-forecast.work-order-guards.test.ts`, `material-work-order.guards.test.ts`, `work-order.guards.test.ts` |
| BR14 `po_state`, `revise_impact` | `recommendation.reads.transaction-control.test.ts` |
| BR15 submit gate and draft replace | `submit-revision-gate.test.ts`, `submit-revision-gate.races.test.ts`, `recommendation-cross-track.draft-flows.test.ts` |
| BR16 to BR18, BR27 draft adjustment at the approve | `recommendation-approval.draft-adjust.test.ts`, `…draft-adjust.races.test.ts`, `recommendation-approval.approve.route.test.ts` |
| Idempotency of the WO return (S11) | `work-order-return.service.test.ts` (replay, conflict), `work-order-return.routes.test.ts` |
| Races (T07) | `work-order-return.races.test.ts`, `recommendation-cross-track.revise-races.test.ts` (M75-4, M75-4b) |
| Migration 20261231070200 | `bun run --cwd apps/api test:migration` |

## Coverage (owasp.md)

- Idempotency: not found — the WO return stores scope `po-wo-return:<actor id>`, key, and the hash of `{ slug, expected_version, sorted work_order_ids, reason }` in the same transaction. Replay returns the first result with `replayed: true` and logs nothing. Another body gives 409 `IDEMPOTENCY_CONFLICT`. The approve keeps its own key scope. The preview writes nothing.
- Race conditions: not found — the WO return takes the N6 locks (shared domain lock, unit locks, supplier, draft PO rows, items, periods, WOs) and ends with `assertWorkOrderSumsUnchanged`. The draft adjustment takes the draft PO rows after the suppliers and before the items. Every WO writer reads the linked POs after its WO row locks, so a submit that committed first counts (AB6). Held-lock race tests exist for both paths.
- N+1: not found — one statement for the new line quantities, one `createMany` for the WO change rows, one read per kind in the unit reads (`po_state`, `revise_impact`, notification units). The bell loop is bounded by the units of one draft (F4).
- A01 Access control / API1 / API5: not found — `requireAnyPerm` with the three `:delete` keys first on both new routes; the service then needs the `:delete` key and the `:write` key of the category (preview and write answer the same 403). The ADJUST mode of the draft removal skips the category check only inside the approve service, which holds `forecast:rm:approve`. The actor comes from the token. A `RECOMMENDATION_WO_RETURNED` row shows only to a reader with `forecast:rm:submit`; every other type keeps its category scope.
- A02 Misconfiguration / API8: not found — no CORS, header, or env change.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: not found — only a sha256 request hash for equality.
- A05 Injection: not found — tagged templates only (`Prisma.sql`, `Prisma.join`); ids and decimal strings are bound. No `$queryRawUnsafe`.
- A06 Insecure design / API6: not found — abuse-case walk below.
- A07 Authentication / API2: n/a — no auth change.
- A08 Data integrity: not found — one transaction per request. The migration adds a nullable column, drops one NOT NULL, and widens `notifications_source_check` with the old branches unchanged plus `po_id IS NOT NULL` and `unit_event_id IS NULL`, so every stored row passes. FK RESTRICT, a unique key on `(account_id, unit_event_id)`.
- A09 Logging and alerting: not found — the WO return logs ids and the cleaned slug (`withoutControlText`). The approve log row names PO slugs only. A replay logs nothing.
- A10 Exceptional conditions: not found — refusals are `AppError` subclasses with fixed texts (`WORK_ORDER_RETURN_INVALID_STATUS`, `WORK_ORDER_LINKED_TO_PO`, 400 on `work_order_ids`). No Prisma text leaks. The defect guard of the adjustment answers 409 `RECOMMENDATION_WO_ALLOCATION_EXCEEDED`.
- API3 Object properties: not found — strict schemas; `work_order_ids` has `.min(1)`, `.max(100)`, no duplicates; `reason` has the shared revision bound; `idempotency_key` is a UUID.
- API4 Resource consumption: not found — bounded inputs; every new read is grouped, no per-row query.
- API7 SSRF / API10 Third-party APIs: n/a — no outbound call.
- API9 Inventory: not found — two new paths under the PO resource, both in the module docs.

## ✅ Checked, no issue

- Authorization: 2 new routes with 401 and 403 tests; the changed routes keep their keys.
- SQL: raw SQL only as tagged templates; the lock and update statements bind ids.
- Input: `validate("param"|"json", …, 400)` on both routes.
- Data exposure: the response holds slugs, ids, decimal strings, and the unit label. The notification list returns a unit label and the PO copy of the unit event. No account email except the display name of the actor of a returned WO.
- Fraud and integrity: the client sends WO ids, a reason, a version, and the key. The server computes quantities, totals, status, actor, and time.
- Lock order: the WO return and the adjustment follow the N6 order; the draft PO rows lock after the suppliers.
- Bells: the reader rule matches the fan-out (`forecast:rm:submit` for a return; the category order key plus the creator for an adjustment); the actor and the act-as target are excluded; an account that is both a key holder and the creator receives once.
- Migration: data-preserving; `test:migration` is green.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST /:slug/work-order-returns | ok — strict schema, actor from token, quantities from the server | ok — replay returns the first result; another body 409 | ok — 403 without the `:delete` or the `:write` key of the category | ok — 404 for an unknown slug; a WO without a Recommendation allocation on the draft is 400 | ok — ids positive, 1 to 100, no duplicates | ok — a non-draft PO answers 409 `WORK_ORDER_RETURN_INVALID_STATUS`; stale version 409 | n/a |
| POST /:slug/work-order-returns/preview | ok | n/a — writes nothing | ok — the same 403 as the write | ok | ok | ok — 409 | n/a |
| POST recommendation-approval/approve (adjustment) | ok — the server computes the target quantity | ok — replay lookup before state checks | ok — 403 without `forecast:rm:approve` | ok | ok — exact conversion or `SKIPPED`; the guard 409 | ok — only Draft allocations change; linked ones stay | n/a |
| WO writers (priority, quantity) | ok | ok | ok — their own keys | ok | ok — below the non-draft floor 422 | ok — a linked WO 409 | n/a |

## Scan output

`bun run check:security -- --base 8bed03f2a6 --head HEAD`: `security-quality: PASS (63 changed files, 1 security scope(s))`. BSEC findings: 0.

Refreshed after CODE review r1: `51fe6f23b0` (t1-s4-F1: a `PO_ALLOCATED` row with the same timestamp as `PO_RETURNED` ends the RETURNED state; the change row id is a uuid, so a tie counts as allocated; test RED then GREEN, `recommendation.reads.transaction-control.test.ts` 12 pass, 0 fail) and `69f4e77b15` (t1-s5a-F1, test only: M75-4 and M75-4b compare the allocation sign-off id with the approver row of the fixture). `bun run --cwd apps/api test ./src/test/forecast/recommendation`: 367 pass, 0 fail. `typecheck:heap` exit 0. `check:conventions`: 0 error, 1 old warn. The last line of `bun run check:security -- --base 8bed03f2a6 --head HEAD`: `security-quality: PASS (63 changed files, 1 security scope(s))`.

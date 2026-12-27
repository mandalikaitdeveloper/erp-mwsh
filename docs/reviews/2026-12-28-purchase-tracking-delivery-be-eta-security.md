# Security review: be-eta track of purchase tracking delivery (T25 of PU4)

Date: 2026-12-28
Branch: feature/purchase-tracking-delivery-be-eta
Diff: `d293fa81dc..HEAD` (T11, T12, T12 follow-up, T13 of docs/plans/2026-12-28-purchase-tracking-delivery.md)
Position: BE
Checkpoint: T25

Scope: be-eta track: PO ETA migration, approval/amend ETA write, PUT /:poSlug/eta, GET /:poSlug/eta-history (T11-T13). Paths: `apps/api/src/modules/application/purchase/internal/purchase-order-eta.shared.ts`, `po/approval/approval.service.ts` (one hunk), `po/amend/amend.service.ts` (one hunk), `tracking/tracking.service.ts` (PO ETA region), `tracking/tracking-eta-history.shared.ts`, `tracking/tracking.controller.ts`, `tracking/tracking.route.ts`, and their tests.
Skill: backend-security-review
Findings: 1 found, Low (F1, no upper bound on the ETA date). Severity count: High 0, Medium 0, Low 1.
Remediation: F1 rejected with evidence (see Findings). No code change in this launch.
Re-review: `bun run check:security -- --base d293fa81dc --head HEAD` on commit 3620144192 printed `security-quality: PASS (53 changed files, 1 security scope(s))`, exit 0.
Status: PASS

## Business rules without a test (checklist 0)

Every rule of this track names a test: BR7 and BR8 (`tracking.po-eta.test.ts` AC11, `tracking.eta-history.test.ts`), BR19 (first set, approval insert in `po.approval.test.ts`), BR20 (AC25, AB7), BR21 (`amend.eta-row.test.ts`, AC26 and AC28 in the history test), BR22 (AC27, AC13). The database rules (frozen first ETA, version CHECK, target CHECK, FK RESTRICT) have 23 cases in `tracking-po-eta.migration.test.ts`. No gap.

## Routes reviewed: 2 added, 14 existing siblings checked

Section result: PASS. All 16 registrations of `tracking.route.ts` start with `requirePerm`. The inventory test (`tracking.routes.limits.test.ts`, 17 routes after this track) pins the order read key, write key, `limitBody()`, then validators.

- `GET /:poSlug/eta-history`: `requirePerm(trackingRead)`, `validate("param")`, `validate("query")` (`withListWindow`: `take` max 500, page × take at most 10,000). The service reads the PO with `findScopedPo`, so category scope applies and an out-of-scope slug gives 404.
- `PUT /:poSlug/eta`: `requirePerm(trackingRead)`, `requirePerm(trackingWrite)`, `limitBody()` (256 KiB), `validate("param")`, `validate("json")` (strict object).
- Not routes, but writers of the same row: `publishLockedPurchaseOrder` (approval) and `amendPurchaseOrder` call `insertInitialPoEta` and `upsertPoEta` inside their own existing transaction and PO lock. The two hunks add no route and no permission.

## Findings

### 🔴 Must fix

None.

### 🟡 Should fix

F1. `eta_date` has no upper bound (`RequestPurchaseTrackingPoEtaSchema` uses `StockBusinessDateSchema`: format and calendar check only). A caller with the write key can set an ETA such as `9999-12-31`. Rule: S12 (range on values). Risk: wrong data in the ETA column and in delay days; the effect is reversible by another revision and every change stays in the journal (BR8). Proposed fix: ARC adds a business bound in the contract (for example, not later than the PO date plus a number of years) and the service answers 422 at `eta_date`. Disposition: rejected for this track with evidence. The module docs (README BR8, BR22; api.md → PUT) define no maximum, the contract is locked at SHA 2c9e8040fb, and BE may not change `packages/shared/`. The risk is data quality only: no money, no stock, no status, no printed PO value moves (BR20). Section result: PASS with F1 recorded for ARC.

## Checked, no issue

- Authorization (S01, S05): two new routes gated by key; the actor comes from the token (`identity.email`), never from the body (S10). Tests cover 401, 403 (read key only), 404 out of scope, 404 for a draft and a pending-approval PO.
- SQL (D04, D05, D09): the history is one tagged-template statement (`Prisma.sql`) with bound `poId`, `take`, and `skip`; no `$queryRawUnsafe`, no dynamic `orderBy`. The ETA writers use tagged `$executeRaw`. `loadUnshippedQty` runs two grouped queries for the whole PO, not one per row. The history runs one page query and one count query over four journal sources of one PO. Indexes exist: `purchase_tracking_changes (po_id, created_at, id)` and `purchase_order_changes (po_id, created_at)`.
- Input (H02, H03): body through `validate("json")` with a strict schema (unknown keys, `tracking_status`, `initial_eta_date`, counts all give 400); `reason` is trimmed, 1 to 500 characters; `idempotency_key` bounded; `expected_version` is an integer of 0 or more; the date is `YYYY-MM-DD` with a calendar check; no `z.coerce`.
- Data exposure (H04, E04): the response is the mapped ETA block or history DTO. `actor_email` of a history entry is the same field the existing change journal already returns under the same read key. Errors use `ConflictError` and the `ValidationError` helper with fixed Indonesian text; no Prisma text or stack.
- Logs (S02, S03, S26): the controller calls `logActivity` once per real write and none on replay. The description holds only the PO slug, which `StockSlugSchema` restricts. Dates and reason stay in the journal row, not in the activity text.
- Integrity (S10, S11, S13, S14, D12, D13, D14): see the abuse-case walk. The journal row and the ETA row are written in one `executeCommand` transaction under the PO row lock. The ETA row has no delete path; `purchase_tracking_po_etas.initial_eta_date` is frozen by a trigger and `version` has a CHECK (T11, 23 cases). The FK to the PO is RESTRICT.
- Jobs, integrations, outbound calls (S21, S23): none added.
- Organization scope (S09): no tenant boundary added; the category scope is the existing one.
- Configuration and dependencies (S04, S07, S08): no env variable, no dependency, no `.env` change; `check:audit` is not needed.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| PUT /:poSlug/eta | ok: strict body, no status, count, or first-ETA key; actor from token (S10, AB3) | ok: `executeCommand` replay by `(po_id, actor_id, idempotency_key)`; same key and other body gives 409 `IDEMPOTENCY_CONFLICT`; parallel double submit gives one write (AB2, S11) | ok: 403 without the write key; the write key alone cannot pass `trackingRead` (S01) | ok: out-of-scope, draft, and pending PO give 404 (AB4, S05) | ok: date before the PO date, the same date, and a missing reason on a revision give 422 with no state change; F1 notes the missing upper bound | ok: a cancelled PO, a received PO, and a PO with nothing left to ship give 409 `ETA_NOT_REVISABLE`; the first ETA never changes and the journal is append-only (AB1, S13, S17); `expected_delivery_date` stays untouched (AB7, BR20) | n/a: no file or CSV input |
| GET /:poSlug/eta-history | n/a (read) | n/a (read) | ok: 403 without the read key | ok: out-of-scope PO gives 404 | ok: `take=501` and `page=0` give 400 | n/a | n/a |
| Approval writer (insertInitialPoEta) | ok: value comes from the PO row, not the request | ok: `ON CONFLICT DO NOTHING` keeps one row on replay | n/a: inside the existing approval action and its key | n/a | ok: a null ETA writes nothing | ok: runs in the approval transaction after the status guard | n/a |
| Amend writer (upsertPoEta) | ok: value comes from the amend body already validated by the amend contract | ok: one atomic `ON CONFLICT DO UPDATE` (version + 1); the amend replay returns before the write | n/a: inside the existing amend action and its key | n/a | ok: a null ETA writes nothing | ok: runs only on a changed ETA, under the PO lock, and the trigger refuses a change of `initial_eta_date` | n/a |

Race tests: parallel double submit with one key (T07, T08); a stale `expected_version` gives 409 `STALE_VERSION`; the `updateMany` count guard backs the version check.

## Coverage (owasp.md)

- Idempotency: not found. `PUT /:poSlug/eta` stores key, scope (PO and actor), and `request_hash` on the journal row with a unique constraint in the same transaction. Replay, conflict, replay after a state change, and parallel submit have tests. The approval and amend writers sit inside actions that already carry a key.
- Race conditions: not found. The PO row lock serializes the tracking write, the approval, and the amend. `updateMany` with a version guard and a count check backs it. The first set relies on the primary key `po_id`. Tests: parallel double submit, stale version.
- N+1: not found. Checked by hand (no statement-count helper, T09): the history runs two queries per request, the unshipped quantity two, the writers one statement each. No `await` in a loop over rows.
- A01 Access control / API1 / API5 / API7: not found. Key per route, scope 404, actor from the token; no URL input, so API7 is n/a. Tenant isolation: n/a (S09).
- A02 Misconfiguration / API8: not found. Body limit 256 KiB on the PUT; no CORS, header, debug, or documentation route change.
- A03 Supply chain: n/a. No dependency change.
- A04 Cryptography: n/a. No secret, token, or password code touched.
- A05 Injection: not found. Tagged-template SQL only; no dynamic sort; no user text in a log message string except the validated PO slug in an activity description.
- A06 Insecure design / API6: found F1 (Low, no upper bound on the date), rejected with evidence. The abuse-case walk is done; AB1, AB2, AB3, AB4, AB7 are covered by this track. AB5 and AB6 belong to the shipment track. A script flow on this route changes one ETA row per request and every write is journaled, so a rate limit is not needed.
- A07 Authentication / API2: n/a. No login, refresh, or credential change; routes keep the PASETO group.
- A08 Data integrity: not found. Activity log per write; the history journal is append-only; the ETA row has no delete path; the first ETA is frozen by a trigger.
- A09 Logging and alerting: not found. One activity row per real write, none on replay; no secret in logs. Alerting has no rule in this repo.
- A10 Exceptional conditions: not found. Errors are `AppError` subclasses; no raw 500 is thrown; no fire-and-forget work.
- API3 Object properties: not found. Strict request body; mapped response DTOs with no credential field; the server computes the status, the first ETA, the version, and the delay days.
- API4 Resource consumption: not found. `take` max 500, list window at most 10,000, `reason` at most 500 characters, body at most 256 KiB, the history query bounded to one PO and indexed. Gap noted by the repo: no database `statement_timeout` (S22).
- API9 Inventory: n/a. Both routes are internal `/api/app/*` routes, not public and not integration routes.
- API10 Third-party APIs: n/a. No outbound call.

# Security review: purchase order tracking (track be)

Date: 2026-11-18 · Branch: `feature/purchase-order-tracking-be` · Reviewed: `git diff 317b3a7e0..b00d8cad7`
Plan: [2026-11-18-purchase-order-tracking](../plans/2026-11-18-purchase-order-tracking.md), task T10
Module docs: [tracking README](../modules/purchase/tracking/README.md) (BR1–BR30, AC1–AC42, AB1–AB7)

Scope: apps/api (modules/application/purchase/tracking, purchase.route.ts mount, tests under src/test/purchase/tracking and src/test/migration/purchase-tracking.test.ts, src/test/setup.ts)
Skill: backend-security-review
Findings: no 🔴 finding. One scanner finding, fixed: F0 (BSEC001 on all eight routes: the guards used shared constants, not a literal `requirePerm` call). One coordinator finding, fixed: C1 (a first production record on a completed PO was accepted; BR20 allows correction of existing tracking only). Six 🟡 findings with dispositions: F1 kept, F2 fixed, F3 kept (verified), F4 pending QA, F5 confirmed by ARC, F6 kept (verified). Details below.
Remediation: F0 fixed in `cce01a194` (each route names `requirePerm(PERMISSIONS.purchase.trackingRead)` and, on writes, `trackingWrite` inline). C1 fixed in `3ebc10b75` (RED: a RECEIVED PO with no production record answered `ValidationError REASON_REQUIRED` instead of 409; now `setProduction` answers 409 `PO_NOT_EDITABLE` before the reason and revision checks; correction with a reason, active creation and committed replay keep their tests). F2 fixed in `b00d8cad7` (RED: the service still called `purchaseTrackingShipment.findMany` for open shipments; now one `groupBy` per page returns the earliest open ETA and the count of open shipments without an ETA).
Re-review: track checks on `b00d8cad7` before this file. `bun run --cwd apps/api test src/test/purchase/tracking/` (serial, no pipe): exit 0, 98 pass, 0 fail (read 34, write 44, routes 20). `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`: exit 0, conventions 0 error and 1 warn (R007 in `forecast/settings/settings.service.ts:171`, outside this diff), arch 31 pass, 0 fail, `tsc` no output. `bun run check:parity`: exit 0, 0 error, 0 warn. Migration tests not rerun: the continuation changes no migration, schema or `setup.ts` (last run on `d0effffd2`: 267 pass, 3 skip, 0 fail). `bun run check:security -- --base 732cf3aaf3b8db8b1825cd242435b81e2aa7edf0 --head HEAD` on `b00d8cad7`: exit 0, `security-quality: PASS (33 changed files, 1 security scope(s))`; the earlier run on `cce01a194` printed the same line after the BSEC001 fix (its first run exit 1, 8 BSEC001 findings).
Status: PASS

`Status: PASS` follows the skill rule "PASS only when no 🔴 finding remains".

## Routes reviewed

Eight routes in `tracking.route.ts`, mounted at `/tracking` in `purchase.route.ts`.

| Route | Middleware order | Validation |
|---|---|---|
| `GET /` | `requirePerm(purchase:tracking:read)` | query 400 |
| `GET /:poSlug` | tracking read | param 400 |
| `GET /:poSlug/shipments` | tracking read | param and query 400 |
| `GET /:poSlug/shipments/:shipmentSlug` | tracking read | param 400 |
| `GET /:poSlug/changes` | tracking read | param and query 400 |
| `PUT /:poSlug/items/:poItemSlug/production` | tracking read, then tracking write | param 400, body 422 |
| `POST /:poSlug/shipments` | tracking read, then tracking write | param 400, body 422 |
| `PATCH /:poSlug/shipments/:shipmentSlug` | tracking read, then tracking write | param 400, body 422 |

The diff adds no permission key (T4 registered them) and no change to `@erp/shared`. The sibling `/po` routes are untouched. The service repeats the grant check (`assertWriteAccess`, category scope) so a controller reuse cannot skip it.

## Business rule coverage (checklist 0)

| Rule | Test (file → name part) |
|---|---|
| BR1, BR18, BR19, BR25 | read → status tabs, AC1, AC27 and AC36, AC39 |
| BR2, BR3, BR28 | read → AC3, AC4 and AC40; write → AC3 and AC11 |
| BR4, BR7, BR8 | read → AC5, AC14, QC count corrections, AC9, AC10 |
| BR5 | read → AC31, Jakarta calendar days, AC6, arrived shipment |
| BR6, BR12 | read → AC7 and AC20; routes → AC15, AC7 and AB4, AC17 and AB5 |
| BR9, BR10 | write → AC11, AC12, AC13 |
| BR11 | write → AC8; routes → AC8 |
| BR13–BR15 | write → AC18 and AC21, AC22 |
| BR16, BR17 | write → AC23 and AC24, confirmed total, AB3; read → AC25 |
| BR20, BR21 | write → AC28 and AC30 |
| BR22, BR30 | write → AC32, AC33, AC42 |
| BR23, BR27 | write → AC34 and AB7, AC38; routes → AC34 |
| BR24 | routes → AC35 (no export route) |
| BR26 | read → AC37, AC27 and AC36 |
| BR29 | write → AC41 |
| AB1 | write → repeated confirmation, racing identical creates, production replay |
| AB2 | write → stale revision, two writers with one revision |
| AB3 | write → reduced ordered quantity after shipment |
| AB4, AB5 | routes → AC7 and AB4, AC17 and AB5 |
| AB6 | read → AC39 (see F4) |
| AB7 | write → held PO lock, cancellation commits first |

No rule lacks a test. AC16 is a frontend screen case and stays with the FE track.

## Dispositions

| ID | Disposition | Evidence |
|---|---|---|
| F1 | Kept. Bounded, category-scoped Purchase search; no semantics change. | Same behavior as the existing PO list. |
| F2 | Fixed in `b00d8cad7`. | Read test "F2: open shipments reduce to one grouped result per PO" covers open, arrived, missing ETA, no-ETA-only, all-arrived and history POs; a structure assertion on `loadFacts` requires the `groupBy` and forbids `purchaseTrackingShipment.findMany`. Jakarta-day overdue math, earliest ETA and history behavior are unchanged (the older AC31, boundary and next-ETA tests still pass). |
| F3 | Kept; verified. | `Account.email` is `VARCHAR(100)` (`schema.prisma:204`), the auth schema caps the email at 100 characters (`packages/shared/src/auth/auth.schema.ts:4`), and `actor_id` holds the account UUID (36 characters). The tracking columns match these widths. |
| F4 | Pending QA. | The read test reopens coverage through a QC count correction. That is not proof of a posted receipt reversal. QA must cover a real posted receipt reversal for AB6 and AC39 (T20). |
| F5 | Confirmed by ARC; documented here for O7 T18 (API docs). | Totals use net ordered quantity. `missing_eta` is active-only. A production or shipment record makes tracking available in history. PUT production replaces the record. An unknown or foreign child answers 404. A write to an untracked lifecycle state (draft, pending approval, cancelled) answers 409 `PO_NOT_EDITABLE`. |
| F6 | Kept; verified. | The activity event holds the PO slug, the item or shipment slug and the production stage only. It is written after a successful write, so the slugs exist in the database; the shipment slug is `trk-` plus a server UUID. No notes, references, dates or reasons reach the event (route tests assert this). |
| C1 | Fixed in `3ebc10b75`. | Write test "C1 (BR20)" and the route assertion on a RECEIVED PO. |

Coverage still pending QA: a posted receipt reversal for AB6 and AC39 (F4); the black-box cases AC1–AC42 against the running application; AC16 (menu hidden) on the FE track.

## 🟡 Findings

1. **F1 — `search` treats `%` and `_` as wildcards (S06, S22).** Prisma `contains` binds the value but builds `ILIKE '%' || $1 || '%'`, so a user can widen the match. The effect stays inside the actor's PO category scope and the 100-character bound, and the existing PO list behaves the same. Proposed fix: none needed for security; if the product wants literal search, escape the two characters in the service. [Likely]
2. **F2 — the open-shipment read has no row bound (D10, S22).** `loadFacts` loads every shipment with no arrival date for the POs of one page. A page holds at most 100 POs, so the cost is bounded by the shipments of those POs. Proposed fix: replace it with a grouped query (`min(eta_date)`, count of open shipments without an ETA, `max(overdue)`), which keeps the result at one row per PO.
3. **F3 — identity columns have fixed widths (D13).** `created_by`, `updated_by` and `act_as_target_email` are `VarChar(100)` and `actor_id` is `VarChar(36)`. A longer account email would end as a 500 from the database. Account emails are bounded below that by the Account schema today. Proposed fix: none now; add a length assertion with the next identity change.
4. **F4 — AB6 is proven with a QC count correction, not a receipt reversal row (T11).** The read test reopens coverage through `seedCountCorrection` and recalculates the status. The reversal fixture does not exist outside the receipt suites. Proposed fix: QA covers a real receipt reversal in black box (AC39, T20).
5. **F5 — three read contracts need the ARC reading confirmed (H06), and two write readings (S10).** Writes: PUT production replaces the whole record (omitted optional fields become empty); a write to a draft or pending PO answers 409 `PO_NOT_EDITABLE`, while reads answer 404; a body item outside the PO answers 404. Totals `ordered_qty` is the net ordered quantity (so shipped plus remaining equals it). `missing_eta` is false on a history PO. `tracking_available` is true for an active PO or any PO with a tracking row. The shared schema is silent on all three. Proposed fix: ARC confirms or corrects the readings before FE builds on them; the code and tests follow the readings above.
6. **F6 — the activity event carries the URL slugs (S26, L139).** The event stores the PO, item and shipment slugs. The service answers 404 for an unknown slug before the event is written, so only stored slugs reach the log; PO and shipment slugs are server generated. Proposed fix: none needed; strip control characters if a controller ever logs a free-text value.

## Coverage (owasp.md)

Integrity classes:
- Idempotency: found, handled. Every write carries `idempotency_key`. The change row stores `po_id`, effective actor and key under a unique constraint, plus a SHA-256 of the action, target and normalized body. A replay returns the first result with 200 and writes no second row or activity event. Another body answers 409 `IDEMPOTENCY_CONFLICT`. Two racing identical creates produce one row (test).
- Race conditions: found, handled. Every write takes the Purchase PO lock first, then checks scope, replay, lifecycle, ownership, revision and quantities in the same transaction. Held-lock test: a write that waits sees the committed cancellation and answers 409. Two writers with one revision give one 200 and one 409.
- N+1: not found. Reads use a fixed number of queries per page (PO page, coverage, shipped sum, shipment count, open shipments, production). Writes loop over no rows with `await`.

OWASP Top 10:2025 and API Top 10:2023:
- Broken access control, BOLA, BFLA (A01, API1, API5): found, handled. Tracking read on every route, tracking write on the three writes, PO category scope per PO, 404 outside the scope, 403 without grants. Tests: 401 on eight routes, 403 for PO-only and empty tokens, reader on writes, local reader on an import PO.
- Cryptographic failures, security misconfiguration (A02, A05, API8): not found; no secret, config or env change.
- Injection (A03): not found. No raw SQL written; the coverage helper is the existing tagged template. Search binds its value.
- Insecure design, business flow abuse (A04, API6): found, handled by BR16, BR20, BR23 and the AB1–AB7 tests.
- Vulnerable components, supply chain (A06, A08): n/a. No dependency change; `bun audit` not run.
- Authentication failures (A07, API2): n/a. No token or session code changed; 401 tests pass.
- Logging and monitoring (A09): found, handled. One minimal activity event after the first write; notes, references and values stay in the change journal (test checks the event has no note or date).
- Mishandling of exceptions (A10): not found. Errors are `AppError` classes with fixed Indonesian messages.
- Excessive data exposure, property level authorization (API3): found, handled. Responses are mapped DTOs; the change list omits `response` and `request_hash`. Standard PO list and detail carry no tracking field (test with tracking rows present).
- Unrestricted resource consumption (API4): found, see F2. `take` max 100, shipment items max 100, strings bounded, transaction timeout 15 s under the 60 s request timeout.
- Unrestricted access to sensitive business flows (API6): found, handled; repeated and racing writes give one effect.
- SSRF (API7): n/a. No outbound call.
- Improper inventory management (API9): n/a. Eight documented routes, no debug route; the export-route test finds none.
- Unsafe consumption of APIs (API10): n/a.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| PUT production | ok: server owns revision, actor, timestamps (S10) | ok: replay once (S11) | ok: 403 reader, 403 PO-only | ok: 404 other category and foreign item (S05) | n/a | ok: cancelled 409, completed needs reason (S13) | n/a |
| POST shipment | ok: strict body, slug and status computed by the server | ok: one row, one journal row | ok | ok: 404 | ok: 422 outside 0.01–1,000,000,000, reason above net, CHECK in the table | ok: draft, cancelled and completed 409 | n/a |
| PATCH shipment | ok: strict body, revision from the stored row | ok: replay after a revision increment | ok | ok: foreign shipment and item 404 | ok: same checks on confirmed totals | ok: cancelled 409, completed needs a reason, previous values kept in the journal | n/a |

## Checked, no issue

- Authorization: 8 routes gated with 401 and 403 tests; the 403 tokens have `is_system: false`.
- SQL: no `Unsafe` raw query; coverage SQL is the shared tagged template; the only dynamic order is fixed in code.
- Fraud and integrity: server-computed overdue, status, revision, actor and slugs; Decimal arithmetic; CHECK constraints (migration test, 12 cases); the journal has no update or delete path in the service; composite foreign keys keep shipments and items inside one PO.
- Locks: PO row first, then tracking rows; matches the Purchase and QC order.
- Organization scope: no tenant boundary added.

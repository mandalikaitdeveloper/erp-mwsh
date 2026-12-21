# Security review: be track of the QC Incoming item names (T7)

Date: 2026-12-21
Branch: feature/qc-incoming-item-be
Plan: docs/plans/2026-12-21-qc-incoming-item.md (T7, security row T8)
Position: BE (security launch of the worker; the BE holder's session writes the `self-review BE` row)
Diff: `865e139a7..5110027e9` (T7 `5110027e9`) on the contract `865e139a7` (T5)

Scope: apps/api (qc/incoming: the list read `GET /api/app/qc/incoming` in `incoming.service.ts` and `internal/incoming-read.shared.ts`; tests in `src/test/qc/incoming/`)
Skill: backend-security-review
Findings: 1 found, 1 low accepted, 0 open. Severity count: High 0, Medium 0, Low 1. BE-SEC-01 (low, S22, API4): the worst-case list response grows with the item count of each Incoming. Accepted as a low residual risk, see the finding.
Remediation: no code change. The coordinator accepted BE-SEC-01 as a low residual risk at the O6 security checkpoint. The list keeps every item preview per row (BR4). T14 records the bound and the measured payload cost in `docs/modules/qc/incoming-item/api.md`.
Re-review: checks of the security launch on `5110027e9`: `bun run --cwd apps/api test:serial src/test/qc/incoming/incoming.service.test.ts src/test/qc/incoming/incoming.routes.test.ts` exit 0 (41 pass, 0 fail); `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` exit 0; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` exit 0 (conventions 0 error 0 warn, arch 74 pass, tsc). Continuation on `ca5152c88` (same code as `5110027e9`): `bun run --cwd apps/api test src/test/qc/` exit 0 (1359 pass, 0 fail, 68 files); `bun run check:parity` exit 0. `bun run check:security` is the orchestrator's step (O7).
Status: PASS

`Status: PASS` follows the worker spec of a security launch (L240): no 🔴 finding is open. BE-SEC-01 is low and accepted by the coordinator; no finding is open.

## Routes reviewed

15 routes of `qc/incoming` (`incoming.route.ts`, `incoming.decision.route.ts`, mounted at `incomingRoute.route("/", incomingDecisionRoute)`). Changed in behavior: `GET /` (rows add `item_previews`). No route, validator, or permission key changed.
Unchanged and re-checked for their first middleware: `POST /`, `GET /destination-warehouses`, `GET /:slug`, `PATCH /:slug`, `POST /:slug/cancel`, `POST /:slug/receive`, `PATCH /:slug/supplier-batches`, `POST /:slug/counts`, `POST /:slug/corrections`, `GET /:slug/sampling-plans`, `GET /:slug/defect-photos/:photoSlug`, `GET /:slug/decisions/:decisionSlug/defect-photos`, `POST /:slug/decisions`, and `POST /:slug/final-decisions`. Each has `requirePerm` or `requireAnyPerm` first (BSEC001).

## Business rules and tests (checklist 0)

- BR1: `incoming.service.test.ts` → "AC1: a PO subset shows each arrived item once ...", "BR1: names follow the detail order ...", "AC2, N5: the PO snapshot wins ...", "equal names stay separate items ...", and the list-equals-detail test in "QC Incoming list rows (ADR 0026 §3 ...)".
- BR5: "AC10, AB4: a local-only reader ..." (break run below), "N1: a PO item without a resolved name is an internal error ...", and `incoming.routes.test.ts` → "qc/incoming-item AC11, AB1, AB2 ...".
- BR6: "AC12: a search for an item name matches nothing; AC13: a PO number prefix with a status ..." and the existing filter, search, sort, and take tests.
- BR2–BR4 are list UI rules of the fe track (T11). No gap on the API side.

## 🟢 Low

1. **BE-SEC-01 — `apps/api/src/modules/application/qc/incoming/internal/incoming-read.shared.ts:331-343` — the list answer grows with the items of each row (S22, API4)**
   Evidence: `mapIncomingListRow` returns every item name of a row, because the popover shows the full list (BR4). The page read already loaded every item and lot for the summary before T7. So the statement count does not grow. The response bytes grow with the item count.
   Bound: `take` ≤ 500 (`zListTake`). A shipment save, the only open way to create an Incoming, accepts at most 100 items (`packages/shared/src/purchase/tracking/tracking.schema.ts:261`). The PO has one line per RM (`@@unique([po_id, rm_id])`). So a page holds at most 50,000 names, and the name read binds one array of at most 50,000 ids (L132).
   Probe (isolated BE test database, 500 Incoming records, 4 items each): payload 560,642 → 755,642 bytes at take 500 (+35 %), 28,165 → 37,915 bytes at take 25. Worst case estimate: about 4.5 MB of names at 500 rows × 100 items with 90-byte entries [Guessing: the entry size depends on the slug and name lengths].
   Risk: a reader with `qc:incoming:read` and a category key can request large pages repeatedly. The read is authorized, bounded, read-only, and returns names that the detail already shows. The existing 60 s request timeout and the take cap stay.
   Proposed fix: accept the bound. Record the bound (take 500 × 100 items) in `docs/modules/qc/incoming-item/api.md` with T14. Alternative: cap `item_previews` per row and add a count field. That changes the approved contract (T5) and BR4, so it needs ARC and SA.
   Disposition: accepted as a low residual risk by the coordinator at the O6 security checkpoint (2026-12-21). No code change.
   Payload tradeoff: the list keeps every item preview per row, because the popover shows the full item list (BR4). The cost is the measured payload growth above (+35 % at take 500 with 4 items per row) and the estimated worst case. The statement count stays fixed. A per-row cap would save bytes but would change the T5 contract and BR4.
   Documentation: T14 records the bound (`take` ≤ 500, at most 100 items per Incoming) and the measured payload cost in `docs/modules/qc/incoming-item/api.md`.

## Pre-existing observation (outside T7)

- The Prisma nested reads of the list bind one parameter per parent id: 1,001 binds for the 500 page Incoming ids and one bind per page item for the lots (8,001 at 2,000 items in the probe). T7 does not add or change these statements. At 500 × 100 items, the lots read would bind about 50,000 values, under the Postgres limit of 65,535. This is no finding of this change; ARC may review it with ADR 0026 and L132.

## Coverage (owasp.md)

- Idempotency: n/a. The change is a read; no mutating endpoint or service function changed.
- Race conditions: n/a. No write, lock, or state transition changed. The list read runs outside a transaction, as before.
- N+1: not found. The page adds exactly one statement: `loadPoItemNames` with one `text[]` bind for all page PO item ids, skipped for an empty page. Test "N4, D09: one page runs the coverage and one name statement ..." counts 2 projection statements for 1 Incoming of 1 item and for 3 Incoming records of 3 items, and 0 for no rows. Probe: 13 → 14 statements at take 25 and at take 500, no per-row or per-item statement.
- A01 Access control / API1 / API5 / API7: not found. `requirePerm(qc:incoming:read)` stays first on `GET /`. The category predicate `supplierCategoryWhere(readablePurchaseCategories(actor))` still filters the page and the count. The names come only from PO item ids of the authorized page rows; no client id reaches the name read. AB4 test: a local-only reader filtering by an import PO gets no row and no name. Break run: removing the category predicate made that test fail (1 fail), then the code was restored from a copy. Route tests: 401 anonymous, 403 for a non-system token without the read key, 200 for a non-system token with the read key.
- A02 Misconfiguration / API8: not found. No CORS, header, env, or body limit change.
- A03 Supply chain: n/a, no dependency changed.
- A04 Cryptography: n/a, no secret, token, or credential.
- A05 Injection: not found. One new raw statement, a tagged template (`$queryRaw`) with one bound `::text[]` value. No `$queryRawUnsafe`, `$executeRawUnsafe`, or `Prisma.raw`. Search, filters, and sorts are unchanged; names are not searchable (AC12 test).
- A06 Insecure design / API6: not found. The name rule equals the detail rule (`rm_name_snapshot || rm.name`): `COALESCE(NULLIF(snapshot, ''), rm.name, '')`. A deleted RM still names its item, as in the detail. Both empty give `""` with the key present (N5 test).
- A07 Authentication / API2: n/a, no change to tokens or sessions.
- A08 Data integrity: n/a. The change writes nothing.
- A09 Logging and alerting: not found. No new log line. The missing-name invariant throws a plain `Error`; `errorHandler` logs it and answers a generic 500 without the message.
- A10 Exceptional conditions: not found. A missing name mapping fails the request (500) instead of skipping an item (N1 test with a partial and an empty map). The restricted keys `qc_incoming_items → purchase_order_items → raw_materials` make that state a defect, not user input.
- API3 Object properties: not found. Each preview holds exactly `slug` (the Incoming item slug, already in the detail) and `name`. Rows still omit `items`, `timeline`, `attachments`, PO item ids, RM ids, and lot fields. The route test parses a real 200 through `ResponseQCIncomingListSchema` and checks the preview keys.
- API4 Resource consumption: BE-SEC-01 (low, accepted), see above. `take` stays capped at 500 with `withListWindow`; statement count stays fixed.
- API9 Inventory: not found. No new route; the additive field is documented in `docs/modules/qc/incoming-item/api.md` (T14 updates the status).
- API10 Third-party APIs: n/a.

## ✅ Checked, no issue

- Authorization: 15 routes gated; `GET /` has T02 tests (401, 403, 200 with the exact key, 422 for `take=501` and `page=0`). No `me/` route and no global lookup list.
- SQL and N+1: one tagged statement with one array bind; no dynamic `orderBy`; no `contains` search; no `await` in a loop.
- Input: query schema unchanged (`QueryQCIncomingSchema`, `zListTake`, `withListWindow`).
- Data exposure: no credential field; generic 500 for the invariant; names only for readable rows.
- Configuration: no secret, env, or dependency change.
- Jobs: n/a, no queue.
- Organization scope (S09): no organization boundary added.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| GET /qc/incoming | n/a (read; no client id reaches the name read) | n/a (read) | ok: 403 without the read key (AB2 test) | ok: no row or name of an unreadable category (AB4 test) | ok: `take` capped at 500, `page × take` ≤ 10,000 | n/a (read) | n/a (no export) |

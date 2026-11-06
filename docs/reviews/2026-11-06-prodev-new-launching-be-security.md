# Security review: Prodev New Launching, be track (T3–T15)

Scope: apps/api (modules/application/prodev, forecast/recipe, inventory/fg, purchase/po candidates and prodev-source, forecast/rm, lib/planning) and packages/shared (purchase candidates schema), diff `d495e1df..HEAD`
Skill: backend-security-review
Findings: SEC-01 (medium, S01, S03), SEC-02 (medium, BR12, D12), SEC-03 (low, S03), SEC-04 (low, E04, FG import result), SEC-05 (low, Recipe import preview). No 🔴 finding.
Remediation: SEC-05 fixed in commit `990db83f` (`fix(prodev): SEC-05 mark OPEN Prodev members in the Recipe import preview`), test-first: the new preview test failed before the fix and passes after it. SEC-01 to SEC-04 need no code change (dispositions below).
Re-review: 2026-11-06, SEC-05 diff only (`import.service.ts` preview and `prodev-guard.test.ts`). The preview now reads the OPEN membership in one batched query and adds the same reason as execute to each row of the group. No new finding. `forecast/recipe` and `forecast/recipe/import` tests pass.
Status: PASS

Reviewer note: the author of T13–T15 ran this review in the building session (flow §5). The CODE review gate by another model family is separate and still open.

## Routes reviewed

New routes: 21 (20 under `/prodev`, 1 under `/purchase/po`). Changed routes: 3 candidate routes.

| Group | Routes | Key | Gate |
|---|---|---|---|
| Projection | `GET /prodev/projections`, `GET /:id`, `GET /:id/sales`, `GET /:id/bom` | `prodev:read` | `requirePerm` first |
| Projection | `POST /`, `PUT /:id`, `DELETE /:id` | `prodev:manage` | `requirePerm` first, `bodyLimit` 512 KiB on POST and PUT |
| Projection | `POST /:id/finish` | `prodev:finish` | own key (S14) |
| Forecast | `POST /:id/run`, `PATCH /:id/forecast` | `prodev:manage` | `requirePerm` first |
| Forecast | `GET /:id/forecast`, `GET /:id/recommendation` | `prodev:read` | `requirePerm` first |
| Recommendation | `PUT /:id/recommendation/corrections` | `prodev:manage` | `bodyLimit` 256 KiB |
| Work Order | `POST` and `DELETE /:id/work-orders` | `prodev:manage` | `bodyLimit` 256 KiB, `idempotency_key` on POST |
| Options | five `GET` lookups | `prodev:manage` | `requirePerm` first, paged |
| Purchase | `GET /purchase/po/prodev-sources` (new, T15) | any PO read key | `requireAnyPerm`, mounted before `/:slug` |
| Purchase | candidate list, approve, approve-bulk (changed, T15) | category keys (unchanged) | unchanged |

All routes sit under `appRoutes` with `authenticate` and `requireActive` (`app.routes.ts:19`).

## 🔴 Must fix

None.

## 🟡 Should fix

1. **SEC-01 `prodev/options/options.route.ts:30-35` — reference BOM readable without the Recipe read key (S01, S03).**
   Risk: a user with `prodev:manage` reads the BOM (RM, quantity) of any ACTIVE or FAVOURITE FG. `GET /forecast/recipe/*` needs `forecast:recipe:read` for the same data. A perfume formula is sensitive. Fix: add `forecast:recipe:read` to the dependencies of `prodev:manage` in `permission-dependencies.ts`, or record in `docs/modules/prodev/README.md` that `prodev:manage` includes BOM visibility of reference FG. The user decides.
   Disposition (2026-11-06): rejected by user decision. `prodev:manage` alone reads the reference FG BOM; the module README SOP decisions record it. No code change.
2. **SEC-02 `inventory/fg/fg.service.ts` `update` — `z_value`, `lead_time`, `distribution_percentage`, `safety_percentage` of an OPEN member stay editable (BR12, D12).**
   Risk: the Prodev run reads `z_value` and `lead_time` live (`prodev/forecast/forecast.service.ts:117-122`). A user with the FG update key changes the safety stock of an OPEN Projection between two runs. BR12 lists only status, Others, deletion, group, and role, so the code follows the rule. Fix: add these fields to BR12, or store them in the Projection at the run.
   Disposition (2026-11-06): rejected. `z_value`, `lead_time`, and the percentages are FG master data changed under their own key (`inventory:fg-forecast:write`). BR4 reads the latest values on purpose. No code change.
3. **SEC-03 `purchase/internal/prodev-projection.shared.ts` — Projection name and FG names reach every reader of the PO category (S03).**
   Risk: the names of unreleased FG show in the PO Candidate and in `prodev-sources`. BR11 asks for this label, so it is by design. Fix: none, unless the user wants a Prodev read key for the label.
   Disposition (2026-11-06): rejected. BR11 intends the label for PO readers.
4. **SEC-04 `inventory/fg/import/queue/import.worker.ts` — the skipped-row reason goes to `result.warnings` (E04).**
   `FGImportJobResult` has no row-error field, and T14 may not change `packages/shared` outside the candidates schema. The text "FG <code>: FG dipakai Proyeksi Prodev yang masih OPEN" is in the result, and `skipped` counts the row. Fix: add `row_errors` to the shared result in a contract task.
   Disposition (2026-11-06): accepted as is. The skip reason in the FG import `warnings` is visible. No contract change.
5. **SEC-05 `forecast/recipe/import` preview — an OPEN member row shows as valid in the preview.**
   The worker skips it with the reason (T13), and the BOM stays unchanged. The user sees the reason only in the result. Fix: add the membership check to the preview, as an extra row error.
   Disposition (2026-11-06): accepted. The Recipe import preview marks a row whose FG is an OPEN Projection member as an error, with the same reason as execute. Fixed in commit `990db83f`.

## Coverage (owasp.md)

- Idempotency: found, no gap. `POST /work-orders` stores scope, key, and `request_hash` (`work-order.service.ts:69-78,191-200`). Create and finish are safe to repeat: the second call returns 409. T13–T15 add no stock, money, or document POST. Bulk approve is a conditional `UPDATE` (`status = 'DRAFT'` and `version`).
- Race conditions: not found. FG writers lock the FG row, then read the membership (BR19). Tests: recipe held-lock test, AB12 parallel create vs status change (4 rounds), N2 held-lock test, and a mutation probe that gave `40P01 deadlock detected` when the order was wrong.
- N+1: not found, hand review (T09 helper missing). `findOpenProdevMemberFgIds` is one query per chunk. `prodev-sources` runs three reads for up to 100 lines. The candidate list adds one batched label read.
- A01 Access control / API1 / API5 / API7: not found. Every route has `requirePerm` or `requireAnyPerm` first. `prodev-sources` leaves out lines of unreadable categories, so it gives no existence oracle. Tests: 401, 403, scope. Single and bulk approve refuse the creator and the last updater (BR21, S14). No outbound URL (API7 n/a). Tenant isolation: n/a (S09).
- A02 Misconfiguration / API8: not found. Body limits on the large bodies. No new route outside `appRoutes`. CORS and headers unchanged.
- A03 Supply chain: n/a. No dependency changed in this diff.
- A04 Cryptography: n/a. No secret, token, or password code changed.
- A05 Injection: not found. All raw SQL uses `Prisma.sql` and `Prisma.join`. No `$queryRawUnsafe`. No dynamic sort in the new routes. `check:security` BSEC003 covers the diff.
- A06 Insecure design / API6: found. SEC-01 and SEC-02. Abuse-case walk below.
- A07 Authentication / API2: n/a. No auth or session code changed. One credential type per group is unchanged.
- A08 Data integrity: found, low. Activity log on every mutating Prodev handler (13 call sites in four controllers; the options controller has only `GET`). Work Order history rows are append-only. SEC-04 and SEC-05 are result and preview gaps.
- A09 Logging and alerting: not found. User values go to the activity log text only. No secret field is new. Alerting has no rule and is not part of this change.
- A10 Exceptional conditions: not found. Errors use `ConflictError`, `NotFoundError`, `BadRequestError`. The FG import guard filters and never throws (N11).
- API3 Object properties: not found. All bodies use `validate`. Responses are mapped DTOs. The server sets the actor, status, and versions. A client cannot send a price or status.
- API4 Resource consumption: not found. `po_item_slugs` has a maximum of 100 and 255 characters each. Lookups are paged. Projection body 512 KiB, 20 members, 200 BOM lines. Gap: no database `statement_timeout` (S22, existing).
- API9 Inventory: found, low. The Postman collection and `docs/modules/prodev` update belong to T23 and are not done in this track.
- API10 Third-party APIs: n/a. The change calls no third-party API.

## ✅ Checked, no issue

- Authorization: 21 new routes gated. 401 and 403 route tests exist for `prodev-sources`. T9 owns the other Prodev route tests (`src/test/prodev/prodev.routes.test.ts`).
- SQL and N+1: tagged templates only. `take` limits exist on every lookup. See Coverage.
- Fraud and integrity: the self-approval guard runs in the single path (T10, `rm-work-order.shared.ts:92-95`) and the bulk path (T15, code `SELF_APPROVAL`, checked last). The bulk guard reads `created_by` and `updated_by` from the locked row, not from the request (S14).
- Locks: Projection, then ForecastGroup, then FG, then RM, then Work Order (N2). FG writers in T13 and T14 lock the FG row before the membership read.
- Business rules to tests: BR11 (bucket source, `prodev-sources`), BR12 (FG and Recipe guards), BR15 (Recipe write), BR19 (lock before read), BR21 (single and bulk approval, `correction: null`), AC6, AC7, AC19, AB3, AB7, AB12, AB13, AB14 each have a named test. BR rules of T3–T12 were not walked again here; their tasks own those tests.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| `PUT /forecast/recipe/:fg_slug`, `DELETE` (OPEN member) | ok (409) | ok | ok (existing key) | n/a | n/a | n/a | n/a |
| `PATCH /inventory/fg/*`, `DELETE /inventory/fg/:slug` (OPEN member) | ok (409) | ok | ok (existing key) | n/a | n/a | n/a | n/a |
| FG import and Recipe import (OPEN member row) | ok (row skipped, BOM and flags unchanged) | ok | ok | n/a | n/a | n/a | not changed |
| `POST .../work-order/approve`, `approve-bulk` | ok (status and approver set by the server) | ok (conditional update) | ok (403, AB7) | ok (RM bucket check, 403) | n/a | ok (`NOT_DRAFT`) | n/a |
| `GET /purchase/po/prodev-sources` | ok (read only) | n/a | ok (401, 403) | ok (unreadable lines left out) | ok (422 over 100) | n/a | n/a |

# Backend security review — item S4-1 PO on items (be track)

Scope: apps/api/src/modules/application/purchase (po, po/item-options, po/candidates, po/amend, po/approval, po/suppliers, po/payment-term, tracking, internal), apps/api/src/modules/application/qc (legacy narrowing), apps/api/src/modules/application/forecast/rm/internal (Open PO, eligibility re-export), apps/api/src/modules/application/item (trash), apps/api/src/modules/integration (purchase order removal), apps/api/src/lib/{purchase-coverage/coverage.ts,integration-openapi.ts}, apps/api/src/middleware/integration-scope.ts (diff `429d3d0ad..a2f8933bc`)
Skill: backend-security-review
Findings: none
Remediation: none needed
Re-review: route grep of the changed route files (every candidates route keeps its category key, `forbidActAs` on approve, `validate("param")` with `item_id: z.guid()`; new `GET /po/item-options` has `requireAnyPerm` of the three read keys and `validate("query")` with take 1–50, category checked in the service with a 403 test); added-line grep for `$queryRawUnsafe`, `$executeRawUnsafe`, `c.req.json(`, `z.coerce`, `console.`, `as any`: no hit; the one `Prisma.raw("si")` is a code constant alias; no `await` inside a row loop; `bun run check:security` on the committed head (output in the plan ledger row `self-review BE`)
Status: PASS

## Routes reviewed

- Candidates (15 routes, path param `:item_id`), item options (1 new), PO draft create and replace, amend, approval and
  correction, suppliers compare, tracking reads and shipment save, Delivery lists, payments, item trash, integration
  purchase order (removed, 404 test).

## Checklist

| Area | Result |
|---|---|
| Business rules → tests | BR1–BR26 of S4-1 have tests in the be ledger rows (T8–T16, fixes); BR13, BR14, BR16 and the QC part are S4-2 |
| Authorization (S01, S05) | Keys unchanged (BR20); category scope in the services; old-row POs answer 404 on detail, amend, payment, shipment read, journal (BR3, N14 keeps the old-row shipment save as the legacy QC entry, no screen reaches it) |
| SQL (D04, D05, D09, D10) | Tagged templates; one query per item options request (statement count test); `take` max 50 |
| Input (H02, H03) | Shared schemas through `validate`; `item_id` is a GUID; quantities bounded (`PurchaseQuantitySchema`) |
| Data exposure (H04, E04) | Mapped DTOs; item rows send no RM fields (N8) |
| Configuration (S04, S07) | No new secret or env value; no new dependency |
| Jobs (J04) | No new job |
| Organization scope (S09) | No new boundary |
| Integrity (S10–S14, D12–D14) | Server computes the frozen ratio, totals, item-unit quantities; exact ratio math with 422 on a fraction (BR15, fix BE1-b5-F1); BR11 under `FOR UPDATE` of item rows in id order with a held-lock race test; BR24 under the PO row lock with a race test against a shipment save; unique `(po_id, item_id, unit_id)` + 409 on P2002; existing idempotency keys unchanged on every write; the BR22 409 runs before any object is stored |
| Surface (S20–S26) | Integration purchase order routes removed (404) and gone from `docs/integration/openapi.v1.json`; no new public route |

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST/PUT /po (draft lines) | ok: ratio, totals, snapshots from the server | ok: existing key; BR7 unique | ok 403 (AC21) | ok: category scope; old row 404 | ok 422 fraction (BR15) | ok: draft only | n/a |
| PATCH /po/:slug/amend | ok | ok: existing key | ok 403 | ok 404 old row | ok 422 (BR15, cut precision) | ok: BR24 409 after shipment | n/a |
| Candidates add-to-draft, approve, correction | ok | ok: existing locks and race test (AB3) | ok 403 | ok 403/404 unknown item | ok | n/a | n/a |
| Tracking shipment save | ok | ok: existing key | ok | ok | ok | ok | ok: BR22 409 before storage |
| GET /po/item-options | n/a | n/a | ok 403 | ok category 403 | ok take ≤ 50 | n/a | n/a |
| Item trash delete, clean | ok | ok | ok | ok | n/a | ok: 409 `ITEM_HAS_PURCHASE`, clean skips | n/a |

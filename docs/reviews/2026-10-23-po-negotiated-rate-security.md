# Security evidence — PO negotiated exchange rate (feature/po-negotiated-rate)

Skill: backend-security-review, frontend-security-review
Scope: apps/api/src/modules/application/purchase/po (po.service approve and preview, amend/amend.service, suppliers/suppliers.service, candidates/candidates.service), apps/web/src/features/purchase/po (draft editor rate, approve dialog, amend rate field, Add To PO rate input, timeline), packages/shared/src/purchase (approval, amend, candidates schemas); diff from main 0653b9bd.
Findings: none high or medium. Low, accepted by the user (D2, 2026-10-23): the rate is a negotiated business input, so a buyer can enter a rate above master with no reason field. Controls that stay: creator or submitter cannot approve (S14, `approvePurchaseOrder`), the approve dialog shows the negotiated rate, the master rate, and the IDR difference, the amend requires a reason, and the AMENDED change row records the rate before and after.
Remediation: not needed for high or medium. The low item is a recorded product decision (PRD §18).
Re-review: the checklist below on the branch head; `bun run check:security` → `security-quality: PASS (51 changed files, 2 security scope(s))`. Re-review after CODE r1 fixes (commits eb2d9a6c, 6d470d12, 954eb110): Add To PO is now idempotent (S11) — `idempotency_key` (UUID) is required; the key row (`purchase_candidate_draft_requests`, unique `(idempotency_scope, idempotency_key)`, scope = operation + category + actor id, `request_hash` sha256 of the payload) is written in the same transaction as the draft create or replace; a replay returns the first draft (no qty change, no second activity log); another payload is 409 `IDEMPOTENCY_CONFLICT`; parallel identical requests apply the qty once (tests in `buckets.routes.test.ts`). The frontend sends one key per dialog open, reuses it for a retried payload, and renews it after success or a payload change (FS10, `use.candidates.test.tsx`). A rate amend re-splits stored terms at the new rate (integrity, `amend.service.test.ts`). The merge-draft lookup returns one row per supplier (DISTINCT ON, S22).

## Routes reviewed

7 routes, all unchanged in gating:
- `GET /purchase/po/:slug/approval-preview`, `POST /purchase/po/:slug/approve`: `requireAnyPerm(...approvePermissions)`, service `assertPurchaseOrderPermission(actor, supplier, "approve")`; 401/403 in `po.routes.test.ts` and `po.correction.test.ts` ("preview route requires the approve key").
- `PATCH /purchase/po/:slug/amend`: `requireAnyPerm(...orderPermissions)`, service checks the category `order` key; activity log in `amend.controller.ts`.
- `GET|POST /purchase/po/candidates/{fragrance|general/local|general/import}/:rm_slug/{suppliers,add-to-draft}`: `requirePerm` per category; 401/403 in `buckets.routes.test.ts`.

## Backend checklist

- Authorization (S01, S05, S14): no route or key change. SoD on approve unchanged and tested (`po.approval.test.ts` separation of duties).
- Input (H02, S12): `exchange_rate` uses `PurchaseExchangeRateSchema` (0 < rate ≤ 1.000.000, max 6 decimals) on draft, amend, and Add To PO; amend IDR rate other than 1 → 422; approve body is `.strict()`.
- Server-computed fields (S10): all IDR amounts, line snapshots, charges, terms, and totals are recomputed on the server from the stored rate (`computeLockedAmounts`, amend `calculatePurchaseOrderTotals`). The client rate is a user input by design (D1–D4). A merge in Add To PO ignores the client rate and keeps the draft rate (`findMergeDrafts`, test "a merge keeps its rate").
- Integrity and races (D12, D14, T07): approve and amend lock the PO row (`lockPurchaseOrder`) and write with a version guard. New race test: rate-only amend vs pay on the same version → exactly one succeeds; rate, line/charge/term IDR, version, and change rows stay consistent (`amend.service.test.ts`). Rate change refused while a term is PAID (`AMEND_RATE_PAID_TERM_EXISTS`).
- SQL and N+1 (D04, D09): no new raw SQL. `findMergeDrafts` reads drafts of all listed suppliers in one query and picks in memory; the supplier list stays capped at 500.
- Data exposure (H04): `merge_draft` exposes only the draft slug and rate to a caller who already holds the category read key for that RM's suppliers. The approve preview keeps its strict shape.
- Errors (E04): new error `AMEND_RATE_PAID_TERM_EXISTS` (400) with an Indonesian message; no internal text.
- Config, jobs, uploads, exports, outbound calls: not touched.

## Frontend checklist

- Authorization (FS01): no new screen or route; write controls stay inside the existing gated dialogs and drawers.
- Tokens (FS02): no Web Storage, no server-side store writes. Grep of added lines: no `localStorage`, `sessionStorage`, `dangerouslySetInnerHTML`, `window.location`, `navigate(`, `import.meta.env`, or `console.`.
- Transport (FA02): all calls go through existing services and `apiFetch`; the approve dialog reads master rates through the existing `exchangeRateQueries.rates()`.
- Client trust (FD09, FS09): browser IDR estimates are display only; the response is the saved value. The approve body no longer carries the snapshot id.
- Rendering (FS03): no HTML rendering; `po-print.ts` unchanged.
- Dependencies: none added.

## Coverage (owasp.md)

- Idempotency: found and fixed — Add To PO had no idempotency key (pre-existing, Codex CODE r1 A-F3); now keyed with replay, conflict, and race tests. Approve and amend keep version-guarded conditional writes.
- Race conditions: not found — new rate-only amend vs pay race test; approve and amend lock the PO row.
- N+1: not found — merge drafts loaded in one query; no API call per row in the dialog.
- A01 Broken Access Control / API1 / API5: not found — gates and SoD unchanged; category scope checked in services.
- A02 Security Misconfiguration / API8: n/a — no config, CORS, or header change.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptographic Failures: n/a — no secrets or crypto touched.
- A05 Injection: not found — no new raw SQL; numbers validated by shared schemas.
- A06 Insecure Design / API6: low, accepted (D2) — see Findings.
- A07 Authentication Failures / API2: n/a — no auth change.
- A08 Software and Data Integrity: not found — server recomputes every amount; audit rows hold rate before and after.
- A09 Logging and Alerting: not found — amend activity log and AMENDED change row include the rate.
- A10 Exceptional Conditions: not found — missing master rate no longer blocks approve; amend IDR and PAID cases return 4xx.
- API3 Object Property Level: not found — new response field `merge_draft` limited to slug and rate.
- API4 Resource Consumption: found and fixed — merge-draft lookup loaded every draft (Codex CODE r1 A-F2); now DISTINCT ON, one row per supplier; supplier cap 500.
- API7 SSRF: n/a — no outbound call.
- API9 Inventory: not found — PRD §18, API docs, and Postman updated.
- API10 Unsafe API consumption: n/a — the BI rate is read from stored snapshots only.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST /:slug/approve | ok: body has version only; rate comes from the stored draft | ok: version guard, one ORDERED | ok: 403 without key; creator/submitter refused | ok: category check | n/a | n/a | n/a |
| PATCH /:slug/amend (rate) | rate is a user input (D2); amounts server-computed | ok: version guard; race test | ok: 403 without order key | ok: category check | ok: schema bounds; IDR ≠ 1 → 422 | ok: PAID term → 400 | n/a |
| POST candidates add-to-draft | merge ignores body rate (D4) | ok: idempotency_key replay returns first draft; supplier advisory lock; parallel test | ok: 403 | ok: scope check | ok: schema bounds | n/a | n/a |

Status: PASS

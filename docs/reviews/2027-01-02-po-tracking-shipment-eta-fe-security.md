# Frontend security review: PO Tracking shipment ETA lists and PO ETA as days (T17)

Plan: `docs/plans/2027-01-02-po-tracking-shipment-eta.md`, track `fe`. Self-review by the builder (FE). It never closes the CODE gate.

Scope: apps/web/src/features/purchase/tracking, range 34dd3e04c..7b7732892
Skill: frontend-security-review
Findings: none
Remediation: none needed
Re-review: first pass, no security fix; integration scan on f09a5fae0: security-quality: PASS (49 changed files, 2 security scope(s))
Status: PASS

## Entry points reviewed: 5

- `/purchase/tracking` → `TrackingOpenList` → `useTrackingOpenFeed` → `GET /api/app/purchase/tracking` (`purchase:tracking:read` + category read in the service)
- `/purchase/tracking?tab=history` → `TrackingHistoryList` → `useTrackingHistoryFeed` → same route
- `/purchase/delivery` → `TrackingDeliveryList` → `useTrackingDeliveryFeed` → `GET /api/app/purchase/tracking/deliveries` (`trackingRead`)
- `+n lainnya` → `Link` to `/purchase/delivery/$poSlug` (route guard `requireTrackingAccess`; no request from the list)
- `Ubah ETA` → `TrackingEtaSheet` → `useFormTrackingPoEta` → `revisePoEta` → `PUT /api/app/purchase/tracking/:poSlug/eta` (`trackingRead` + `trackingWrite`)

Verify after merge: the route still validates `RequestPurchaseTrackingPoEtaSchema` on this branch. The `be` track switches it to `RequestPurchaseTrackingPoEtaDaysSchema`.

### Coverage (owasp.md)
- Idempotency: not found: one `idempotency_key` per attempt through `useCommandAttemptSlot`, unchanged; the uncertain state keeps the key and payload (sheet tests, FS12)
- Race conditions: not found: the request keeps `expected_version`; a submit ref blocks a double submit; the backend is the authority
- N+1: not found: the lists read their values from the list response; no request per row; the service test asserts the exact `apiFetch` calls
- A01 Access control / API1 / API5 / API7: not found: route guards, `<Can perm={TRACKING_WRITE}>` and the sidebar entry are unchanged; the new link goes to a guarded route; no URL from user input
- A02 Misconfiguration / API8: n/a: no environment or header change
- A03 Supply chain: n/a: no dependency change
- A04 Cryptography: n/a: no token or secret
- A05 Injection: not found: React renders every text and `aria-label`; no `dangerouslySetInnerHTML`, no print builder change
- A06 Insecure design / API6: not found: the request carries days, never a date; the preview date is shown only (BR7)
- A07 Authentication / API2: n/a: session code is unchanged
- A08 Data integrity: not found: no owner, status, or total goes to the API; the server computes the stored ETA
- A09 Logging and alerting: n/a: no log call
- A10 Exceptional conditions: not found: absent fields of an old response show `-` or nothing; 409 and 422 stay in the panel
- API3 Object properties: not found: the body has `lead_time_days`, `expected_version`, `reason`, and the key only
- API4 Resource consumption: not found: the reason keeps its 500 limit; the days are bounded 0 to 365 by the wire schema
- API9 Inventory: n/a: no new route
- API10 Third-party APIs: n/a: none

## Checked, no issue

- Tokens and Web Storage (FS02): not touched.
- URL data (FS11): the new link holds the PO slug and the list category only.
- Redirects, uploads, exports, env values: not touched.

## Elements and states check (L230)

| `ui.md` row | Component | Result |
|---|---|---|
| PO Tracking list `ETA 1`–`ETA 3` | `tracking-open-list.tsx`, `tracking-shipment-eta-cell.tsx`, `tracking-shipment-eta.ts` | match (cell rules 1 to 6) |
| PO Tracking list `+n lainnya` | `tracking-shipment-eta-cell.tsx` | match (`/purchase/delivery/$poSlug`, accessible name) |
| PO Tracking `Riwayat` `ETA 1`–`ETA 3` | `tracking-history-list.tsx` | match; `ATA` stays |
| Phone card pairs | `TrackingShipmentEtaPairs` | match (`ETA 1` stays; an empty `ETA 2` or `ETA 3` is left out) |
| PO Delivery `Kirim n dari N` | `tracking-delivery-list.tsx` | match (second line, outside the link; card under the PO number) |
| Ubah ETA `Lead time (hari)` | `tracking-eta-sheet.tsx`, `tracking-eta-form.schema.ts` | match (label, `ETA saat ini`, `ETA PO baru`, `Alasan perubahan`, three field messages, one `Simpan`) |
| Permission: read ETA columns | route guard `requireTrackingAccess`, server category read | unchanged |
| Permission: open `+n lainnya` | same permission as the list | match (reader allowed) |
| Permission: save `Ubah ETA` | `can_revise`, `<Can perm={TRACKING_WRITE}>` on the button and on `Simpan` | unchanged; category check is server side |

Visual check on desktop and at 390 px: pending, it runs in the QA live check (T22).

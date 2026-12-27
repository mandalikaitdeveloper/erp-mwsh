# Security Review — Purchase tracking delivery, track fe-detail (PU4 T20, T21, T22)

Scope: fe-detail diff 4e5fca2f52..HEAD in apps/web/src/features/purchase/tracking (components, tracking-form.schema.ts, tracking-eta-form.schema.ts, tracking-document-address.ts) and its tests under apps/web/src/test/purchase/tracking
Skill: frontend-security-review
Findings: none
Remediation: none needed
Re-review: bun run check:security -- --base "$(git merge-base "$(bun scripts/base-branch.ts)" HEAD)" --head HEAD
Status: PASS

## Frontend Security Review — tracking detail (apps/web)

Entry points reviewed: 4.
- `TrackingEtaSheet` → `useCommandAttemptSlot` → ETA revise service → PO ETA route. The key `idempotency_key` and `expected_version` are added by the mutation hook, not by the form schema. Verify the route key after the merge.
- `TrackingShipmentFormBody` → create or update shipment → multipart `payload` + `packing_list_files`. The request holds no `sj_files`, `delivery_note_number`, or `delivery_note_date` (D4).
- `TrackingShipmentCard` and `TrackingShipmentDocuments` → read the stored document `url` from the response. They send no request.
- `TrackingDeliveryQcSection` and `TrackingEtaSection`: display only. The `Ubah ETA` button sits in `<Can perm={TRACKING_WRITE}>` (UX only; the backend `requirePerm` decides).

No findings.
- Rendering (FS03): no `dangerouslySetInnerHTML`, no `eval`. File names render as React text.
- Links (FS03): `trackingDocumentAddress` accepts https, or http on an http page. Other schemes (for example `javascript:`) return null and the link is not rendered. `target="_blank"` links carry `rel="noopener noreferrer"`.
- Tokens (FS02): no Web Storage, no `import.meta.env`, no `window.location` redirect in the diff.
- Integrity (FS09, FS10, FS12): no owner, status, or total is sent as authority. The ETA key lifecycle uses the shared outcome layer.
- URLs (FS11): no personal data in search params or paths.
- Errors (FS06): no `console.*`, no `error.stack` in the changed components.

### Coverage (owasp.md)
- Idempotency: not found — the ETA command keeps the key through the outcome layer; the shipment form uses the existing attempt slot.
- Race conditions: not found — a disabled button is not the guard; the backend version check is.
- N+1: not found — no API call per row or in a loop.
- A01 Access control / API1 / API5: not found — no guard or permission key changed.
- A03 Supply chain: n/a — no dependency change.
- A05 Injection / XSS: not found — see Rendering and Links.
- API3 Object properties: not found — the shipment request lost three fields and gained none.
- Other lines: n/a — no config, auth flow, or third-party call changed.

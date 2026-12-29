# Security Review — Purchase tracking delivery, track fe-detail (PU4 T20, T21, T22)

Scope: fe-detail diff 4e5fca2f52..HEAD in apps/web/src/features/purchase/tracking (components, tracking-form.schema.ts, tracking-eta-form.schema.ts, tracking-document-address.ts) and its tests under apps/web/src/test/purchase/tracking
Skill: frontend-security-review
Findings: none
Remediation: none needed
Re-review: bun run check:security -- --base "$(git merge-base "$(bun scripts/base-branch.ts)" HEAD)" --head HEAD. Re-reviewed after the DS-W03 fix in tracking-eta-section.tsx: the all-shipped message needs the tracking write key (UX only; the API stays the authority). No new finding.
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
- Idempotency: not found — the ETA command keeps the key through `useCommandAttemptSlot` (the form schema omits `idempotency_key`; the hook adds it). The shipment form uses the existing attempt slot with the DS-M07 resend.
- Race conditions: not found — a disabled button is not the guard. The ETA request sends `expected_version`; the backend version check decides. No client-side check-then-act was added.
- N+1: not found — the changed components make no API call per row or in a loop. The ETA history uses one paged query.
- A01 Access control / API1 / API5 / API7: not found — no route, guard, or permission key changed. `Ubah ETA` stays in `<Can perm={TRACKING_WRITE}>` (UX only). Document links come from the API response and carry no user-supplied fetch (API7: n/a, no fetch of a user URL). Tenant isolation: n/a (S09).
- A02 Misconfiguration / API8: not found — no `VITE_*`, CORS, or header change. Known gap (FS08): `apps/web` sets no CSP; this change does not alter it.
- A03 Supply chain: n/a — no dependency or lockfile change.
- A04 Cryptography: n/a — no secret, token, or credential handling in the diff. No Web Storage use.
- A05 Injection: not found — no `dangerouslySetInnerHTML`, no `eval`. File names and notes render as React text. `trackingDocumentAddress` returns null for any scheme except https (or http on an http page).
- A06 Insecure design / API6: not found — the web sends no status, owner, or total as authority. The three Surat Jalan fields leave the request (D4). No new flow that a script can abuse.
- A07 Authentication / API2: n/a — no login, refresh, session, or redirect code in the diff.
- A08 Data integrity: not found — the card reads legacy Surat Jalan files without a delete control; the last Packing List has no delete control. The backend owns the activity log and the immutable record. No job or callback in the diff.
- A09 Logging and alerting: not found — no `console.*` and no token or body logging in the diff. Alerting has no frontend rule.
- A10 Exceptional conditions: not found — no `error.stack` rendered. Errors map to field messages or the DS-M07 notice through the existing handlers.
- API3 Object properties: not found — the shipment request lost three fields and gained none. No owner, role, or price field is sent.
- API4 Resource consumption: not found — the form keeps the existing file count limit (`MAX_FILES_MESSAGE`). The ETA history pages with `take`. The backend owns size and type limits.
- API9 Inventory: n/a — the diff adds no route and no service endpoint. The PO ETA client was added in an earlier task (T9).
- API10 Third-party APIs: n/a — the diff adds no call to a third-party service.

# Frontend security review — PO draft editor

Scope: apps/web/src/features/purchase/po/components, apps/web/src/test/purchase/po/components
Skill: frontend-security-review
Findings: none
Remediation: none needed
Re-review: Checked the shared navigation, keyboard resize, create and edit access, form ownership and the discard path at 91b24e5de. security-quality: PASS (75 changed files, 1 security scope(s))
Status: PASS

The page checks the draft capability against the actual PO category. It rejects a non-draft before rendering the editor.
The editor keeps the order permission and act-as checks. Its mobile menu only exposes existing secondary actions.
The page never derives a supplier change from the displayed name. The backend requires write access and checks the locked supplier.
The POST and PUT routes keep their validated schemas in `po.route.ts:87,95`. The submit route checks order access and denies act-as in `approval.route.ts:30–32`.
The browser used a disposable local database. The runner blocked purchase mutations. Component tests used test doubles for writes.

### Coverage (owasp.md)

- Idempotency: unchanged. The same create and submit hooks own their keys and recovery. Only the save control submits the form.
- Race conditions: no finding. Resizing, focusing and section navigation do not trigger writes or replace form state.
- N+1: no finding. The layout uses existing supplier, item and charge data. No extra lookup per row.
- A01 Access control / API1 / API5 / API7: no finding. Category checks, act-as guards and action permissions remain in force.
- A02 Misconfiguration / API8: no finding. The development flag only reserves footer space for the local toolbar.
- A03 Supply chain: n/a. No dependency changes.
- A04 Cryptography: n/a. No changes to tokens or credentials.
- A05 Injection: no finding. React renders supplier labels and field errors as text. The existing preview handler owns print encoding.
- A06 Insecure design / API6: no finding. The back arrow and cancel action share the unsaved changes guard.
- A07 Authentication / API2: n/a. No session changes.
- A08 Data integrity: no finding. Existing schema, payload, version and server totals remain authoritative. The preview uses the existing calculation.
- A09 Logging and alerting: no finding. No added browser persistence, logging or sensitive URL data.
- A10 Exceptional conditions: no finding. Existing conflict handling and retry controls remain. The saved supplier has a fallback.
- API3 Object properties: no finding. The same DTO supplies display and preview data.
- API4 Resource consumption: no finding. Resize handlers clean up on unmount and do not fetch data.
- API9 Inventory: n/a. No endpoint changes.
- API10 Third-party APIs: n/a. No external service changes.

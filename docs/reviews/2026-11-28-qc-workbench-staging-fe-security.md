# Frontend security review of the staging QC workbench

Skill: frontend-security-review
Scope: Incoming list, detail route, count dialog, lot comparison and the handover editor's source selection in apps/web.
Findings: none in the changed paths.
Remediation: none required.
Re-review: verified the Incoming count, decision and handover grants against the staging handlers. The mixed-lot and read-only component tests confirm that the next-step heading follows the permitted action. The role-specific headings use the same guards as the buttons. `security-quality: PASS (14 changed files, 1 security scope(s))`.
Status: PASS

## Entry points

- The Incoming routes retain the Incoming read guard. Queue context passes through the existing list schema.
- Quantity entry uses the existing Incoming count hook and service. The page checks both the count and PO category receive grants. The API verifies the reference, versions and body.
- The SJ shortcut opens the existing attachment preview only for a user with PO category read access. Upload, download and delete use the existing owner-scoped attachment actions.
- Creating a handover from Incoming uses the existing handover editor and create service. The source picker starts on the displayed document. The handover route, approvals and warehouse receipt remain the authority for stock movement.

### Coverage (owasp.md)

- Idempotency: the existing QC mutation tracker reuses the key for an identical pending count payload and settles it on success. The redesign uses the existing creation and correction hooks.
- Race conditions: selection reconciles lot slugs on refresh. Count requests retain the document, lot and PO versions and the existing conflict handling.
- N+1: lot comparisons and progress use the loaded Incoming projection. The handover picker shares the Incoming detail cache.
- A01 Access control / API1 / API5 / API7: checked the read guard, action permissions and owner-scoped preview. Navigation targets are internal route literals.
- A02 Misconfiguration / API8: environment and deployment settings are outside this diff.
- A03 Supply chain: no dependency changes.
- A04 Cryptography: no cryptographic changes.
- A05 Injection: React renders document, material, batch and supplier text as text.
- A06 Insecure design / API6: a count posts only selected lots. Handover creates a draft with separate approvals.
- A07 Authentication / API2: existing authenticated client and route guards.
- A08 Data integrity: shared request validation checks actual quantities. The signed comparison is display-only.
- A09 Logging and alerting: existing mutation and audit behavior.
- A10 Exceptional conditions: validation messages, version conflict refresh, empty states and correction history remain accessible.
- API3 Object properties: count requests select supported fields explicitly. No role, computed balance or status is submitted.
- API4 Resource consumption: validated list window and page size. No bulk-fetch change.
- API9 Inventory: unchanged endpoint inventory.
- API10 Third-party APIs: no new integration.

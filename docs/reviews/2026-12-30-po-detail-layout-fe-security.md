# Frontend security review — PO detail

Scope: apps/web/src/features/purchase/po, apps/web/src/test/purchase/po
Skill: frontend-security-review
Findings: none
Remediation: none needed
Re-review: Checked the action matrix, focused links, document access and cancellation refresh at d4f63b148. security-quality: PASS (60 changed files, 1 security scope(s))
Status: PASS

The detail and edit routes require a purchase order capability. The detail page checks the supplier category.
The API checks the read grant in `po.route.ts` and calls `assertPurchaseOrderPermission` in `po.service.ts`.
Draft links require edit access. The editor still validates access. The existing flow handles decisions and act-as restrictions.
The browser checks used a disposable local copy. They submitted no purchase commands.

### Coverage (owasp.md)

- Idempotency: unchanged. The existing command slot and confirmation dialogs own writes.
- Race conditions: no new writes. Tests cover cancellation during a detail refresh and approval settings loading.
- N+1: no per-row requests. The active item view batches Prodev sources.
- A01 Access control / API1 / API5 / API7: no finding. Existing category and action checks remain. No tenant boundary changed.
- A02 Misconfiguration / API8: n/a. No runtime configuration changes.
- A03 Supply chain: n/a. Dependencies did not change.
- A04 Cryptography: n/a. Token handling did not change.
- A05 Injection: no finding. React renders text. Hash navigation checks known section IDs. Edit links use typed routes.
- A06 Insecure design / API6: no finding. Blockers still disable submission. Navigation cannot perform a business action.
- A07 Authentication / API2: n/a. Session handling did not change.
- A08 Data integrity: no finding. The detail displays server totals, currency and line quantities. Local controls only change presentation.
- A09 Logging and alerting: no finding. No new logging or persistent browser storage.
- A10 Exceptional conditions: no finding. Existing retry paths, stale version handling and approval setting checks remain.
- API3 Object properties: no finding. The page uses the same validated DTO and document access controls.
- API4 Resource consumption: no finding. The compact and expanded views mount one item table at a time.
- API9 Inventory: n/a. No new endpoint.
- API10 Third-party APIs: n/a. No new external service.

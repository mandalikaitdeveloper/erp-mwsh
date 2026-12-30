# Frontend security review — PO draft actions and history

Scope: apps/web/src/features/purchase/po, apps/web/src/test/purchase/po
Skill: frontend-security-review
Findings: Slow policy reads allowed two create calls. Draft reset could overwrite new input. The editor ignored the publication policy.
Remediation: Lock both submit paths before validation. Disable the fieldset during writes. Use the existing publication dialog and category grants.
Re-review: One intercepted create request on double click. A changed policy stopped before the write. A missing publish grant hid the action.
Status: PASS

## Entry points

- Create and replace use useFormPurchaseOrder and po.service.ts. The existing PO routes require category write access.
- Submission uses useActionPurchaseOrderCommand. The submit route requires order access and refuses act-as.
- Direct publication uses SubmitDialog. The server checks the policy revision, publish permission and signed document before publication.
- The history guard checks path and search for Back and Forward. The approval filter changes only the search prompt.

### Coverage (owasp.md)

- Idempotency — Existing create keys and decision keys remain unchanged. An uncertain decision keeps its payload for retry.
- Race conditions — A synchronous lock covers validation, policy lookup, saving and submission. A slow response cannot replace new input.
- N+1 — The form reads one policy per query. No per-item reads were added.
- A01 Access control / API1 / API5 / API7 — Existing guards, sidebar permissions, command identity and server grants still apply.
- A02 Misconfiguration / API8 — No deployment or environment changes.
- A03 Supply chain — No dependencies changed.
- A04 Cryptography — No credential or token changes.
- A05 Injection — React renders the search prompt and feedback as text.
- A06 Insecure design / API6 — Enter only saves. Publication needs confirmation and a signed document.
- A07 Authentication / API2 — The existing API client owns the session and refresh.
- A08 Data integrity — Submission uses the saved version. A policy mode change requires a new user action.
- A09 Logging and alerting — No new logs, personal data in URLs or persistent client storage.
- A10 Exceptional conditions — A failed save unlocks the original inputs. A failed policy read allows retry and blocks submission.
- API3 Object properties — Existing shared DTOs and payload builders handle the same properties.
- API4 Resource consumption — The existing upload component and server validate the document.
- API9 Inventory — No new endpoints.
- API10 Third-party APIs — No new integration.

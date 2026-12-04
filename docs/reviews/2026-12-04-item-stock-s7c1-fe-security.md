# Frontend security evidence — item stock S7c1

Skill: frontend-security-review
Scope: apps/web (feature/item-stock-s7c-v2-fe, 9688d6b34..HEAD)
Findings:
1. High — `apps/web/src/features/warehouse/transfer/use.transfer.ts:110` (FS10, FS12): create, edit, prepare, and reduction replace the key when the payload changes after an uncertain response. The reduction dialog can close and reopen, discarding the pending key. A committed command can be repeated under a new key. Fix: use an identity-bound outcome slot, freeze the payload and form while uncertain, and replay the same key until a permitted resolution.
2. Medium — `apps/web/src/features/warehouse/transfer/components/transfer-reduce-dialog.tsx:33` (FS06): unknown `Error.message` is rendered directly. The same pattern occurs in `transfer-form.tsx:149` and `transfer-prepare.tsx:66`. Fix: show a generic Indonesian message for unknown errors and only expose safe API messages.
Remediation: Both findings are open. Proposed fixes are recorded above for the implementation owner. No source changes were made in this review.
Re-review:
- `bun run --cwd apps/web test:logic src/test/warehouse/transfer`: exit 0; 7 files and 75 tests passed.
- `bun run --cwd apps/web typecheck`: exit 0; tsc --noEmit passed.
- The orchestrator runs the committed-ref security scan after integration.

### Checklist

- Authorization: new and edit routes require `transferWrite`; the form wraps write controls in `<Can>` with that key. Prepare requires `transferPrepare` and wraps its write controls with that key. The detail route accepts transfer permissions; reduction is wrapped in `<Can transferWrite>` and checks source scope for display. The transfer sidebar uses the read permission.
- Backend authority: verify after merge `POST /` and `PUT /:slug` with `warehouse:transfer:write`; `POST /:slug/reservation-reductions` with `warehouse:transfer:write` and source scope; and `POST /:slug/prepare` and `POST /:slug/request-send` with `warehouse:transfer:prepare`. UI guards are not authorization.
- Idempotency: identical payloads reuse a key until success; changed payloads get a new key. Reduction resets on reopen. Uncertain outcomes are not locked or identity-bound; see finding 1.
- Integrity: available and reserved quantities and status are displayed from server data. Reduction sends the requested target and version; the backend must validate both. Create and edit send user inputs, not displayed available quantity or status.
- Errors: unknown errors can expose messages; see finding 2. Backend validation and safe error responses require verification after merge.
- Tokens and URLs: the diff adds no Web Storage, token persistence, or personal data to URLs. Existing API services use the authenticated client.
- Rendering: `transfer-print.ts` passes document data to `renderDocumentPrintHtml`, which escapes values. No dangerous HTML was added.

### Coverage (owasp.md)

- Idempotency and race conditions: uncertain replay is open; see finding 1. Backend enforcement requires verification after merge.
- N+1: no new request per displayed row was identified; service tests cover requests.
- A01 / API1 / API5 / API7: UI permission layers checked; backend scope and permissions await merge.
- A02 / API8: no configuration change identified.
- A03: no dependency change identified.
- A04: no cryptography or token storage change identified.
- A05: print data uses the shared escaping renderer.
- A06 / API6: server validation and concurrency remain authoritative.
- A07 / API2: existing authenticated client is used.
- A08: uncertain command identity is open; see finding 1.
- A09: no new logging identified.
- A10: unknown error rendering is open; see finding 2.
- API3: no owner, role, status, or calculated stock value is sent as authority.
- API4: server resource limits require verification after merge.
- API9: backend route inventory requires verification after merge.
- API10: no third-party API added.

Status: FAIL

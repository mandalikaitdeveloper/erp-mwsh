# Frontend security evidence — item stock S7c1

Skill: frontend-security-review
Scope: apps/web (feature/item-stock-s7c-v2-fe, 9688d6b34..HEAD)
Findings:
1. High — `apps/web/src/features/warehouse/transfer/use.transfer.ts:110` (FS10, FS12): create, edit, prepare, and reduction replace the key when the payload changes after an uncertain response. The reduction dialog can close and reopen, discarding the pending key. A committed command can be repeated under a new key. Fix: use an identity-bound outcome slot, freeze the payload and form while uncertain, and replay the same key until a permitted resolution.
   Disposition: Accepted for create, edit, and reservation reduction. Transfer remains backlog row B5 for other actions, including prepare. Fix commits: `eac260e23`, `95ac88d61`, `f5585085f`, `7f3cfad63`, `71ec76f28`, `6576bf31b`.
2. Medium — `apps/web/src/features/warehouse/transfer/components/transfer-reduce-dialog.tsx:33` (FS06): unknown `Error.message` is rendered directly. The same pattern occurs in `transfer-form.tsx:149` and `transfer-prepare.tsx:66`. Fix: show a generic Indonesian message for unknown errors and only expose safe API messages.
   Disposition: Accepted. Unknown errors now show a generic message. Fix commit: `ccb5bd4e5`.
Remediation: Accepted findings are fixed within the orchestrator disposition. The other transfer actions remain in backlog row B5.
Re-review:
- `bun run --cwd apps/web test:logic src/test/warehouse/transfer`: exit 0; 7 files and 104 tests passed.
- `bun run --cwd apps/web test:ui src/test/warehouse/transfer`: exit 0; 10 files and 154 tests passed.
- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`: previous run exited 2 on the edit test fixture type. Commit `4d07c23a9` fixes the fixture; final run exited 0 with 553 files and 5,296 logic tests passed. Conventions reported 0 errors and 1 existing warning.
- Browser verification: skipped — not requested.
- The orchestrator runs the committed-ref security scan after integration.

### Checklist

- Authorization: new and edit routes require `transferWrite`; the form wraps write controls in `<Can>` with that key. Prepare requires `transferPrepare` and wraps its write controls with that key. The detail route accepts transfer permissions; reduction is wrapped in `<Can transferWrite>` and checks source scope for display. The transfer sidebar uses the read permission.
- Backend authority: verify after merge `POST /` and `PUT /:slug` with `warehouse:transfer:write`; `POST /:slug/reservation-reductions` with `warehouse:transfer:write` and source scope; and `POST /:slug/prepare` and `POST /:slug/request-send` with `warehouse:transfer:prepare`. UI guards are not authorization.
- Idempotency: create, edit, and reduction retain an identity-bound attempt during uncertainty. Resends reuse the key and payload. The detail page retains a reduction attempt when its dialog closes. Other actions remain in backlog row B5.
- Integrity: available and reserved quantities and status are displayed from server data. Reduction sends the requested target and version; the backend must validate both. Create and edit send user inputs, not displayed available quantity or status.
- Errors: unknown errors show a generic message. Backend validation and safe error responses require verification after merge.
- Tokens and URLs: the diff adds no Web Storage, token persistence, or personal data to URLs. Existing API services use the authenticated client.
- Rendering: `transfer-print.ts` passes document data to `renderDocumentPrintHtml`, which escapes values. No dangerous HTML was added.

### Coverage (owasp.md)

- Idempotency and race conditions: the three changed commands retain the attempt and identity during uncertain replay. Backend enforcement requires verification after merge.
- N+1: no new request per displayed row was identified; service tests cover requests.
- A01 / API1 / API5 / API7: UI permission layers checked; backend scope and permissions await merge.
- A02 / API8: no configuration change identified.
- A03: no dependency change identified.
- A04: no cryptography or token storage change identified.
- A05: print data uses the shared escaping renderer.
- A06 / API6: server validation and concurrency remain authoritative.
- A07 / API2: existing authenticated client is used.
- A08: the three changed commands check identity before each send.
- A09: no new logging identified.
- A10: unknown errors use generic text in the reviewed components.
- API3: no owner, role, status, or calculated stock value is sent as authority.
- API4: server resource limits require verification after merge.
- API9: backend route inventory requires verification after merge.
- API10: no third-party API added.

Status: PASS

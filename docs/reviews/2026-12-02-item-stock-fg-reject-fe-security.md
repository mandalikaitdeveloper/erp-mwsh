# Frontend security evidence — item stock FG reject

Skill: frontend-security-review
Scope: apps/web (feature/item-stock-fg-reject-fe, fab9ca600..HEAD)
Findings: Low — `apps/web/src/features/warehouse/item-stock/stock/components/stock-list-screen.tsx:138` (FS12): an uncertain upload shows a failure message and releases its in-memory attempt on navigation.
Remediation: Accepted by design; no code change. AC97 and Q2 require the saved document to open after an upload failure. The document page has no upload action. A stored attachment appears in its Lampiran section. There is no resend path that can duplicate the upload. The message can still describe an uncertain outcome as a failure.
Re-review: Reviewed the route, action, service, download, and upload paths. Web typecheck exited 0. Item stock logic tests passed 339 tests; UI tests passed 267 tests. Both test commands exited 0. The orchestrator runs the committed-ref security scan after integration.

### Checklist

- [x] Authorization: both routes require read and reject keys (`apps/web/src/app/(application)/warehouse/item-stock/fg/reject/index.tsx:9`, `apps/web/src/app/(application)/warehouse/item-stock/fg/reject/$slug.tsx:8`). The stock action checks reject (`apps/web/src/features/warehouse/item-stock/stock/components/stock-daftar.tsx:53`). Reverse checks its key (`apps/web/src/features/warehouse/item-stock/reject/components/reject-detail-screen.tsx:28`). The sidebar checks read (`apps/web/src/components/layout/sidebar.config.ts:163`).
- [x] Backend authority: planned keys match `docs/modules/warehouse/item-stock/api.md:40`. The backend routes are absent on this FE track. Verify their `requirePerm`, ownership, and upload validation after merge.
- [x] Download: the blank tab opens in the click (`apps/web/src/features/warehouse/item-stock/reject/components/reject-attachment-list.tsx:14`). Its opener is cleared before navigation (`apps/web/src/features/warehouse/item-stock/reject/use.reject.ts:65`). The URL permits HTTPS, or HTTP on an HTTP page (`apps/web/src/features/warehouse/item-stock/reject/reject-view.ts:2`).
- [x] Idempotency: reject, reverse, and upload use identity-bound command slots (`apps/web/src/features/warehouse/item-stock/reject/use.reject.ts:46`). Reject and reverse retain the payload and key for uncertain resends (`apps/web/src/hooks/use-command-outcome.ts:202`). Upload has no resend path; see the accepted low finding.
- [x] Upload: the file input checks empty files, size, and MIME against shared constants (`apps/web/src/features/warehouse/item-stock/reject/components/reject-file-field.tsx:16`). Multipart data uses the service (`apps/web/src/features/warehouse/item-stock/reject/reject.service.ts:10`). Server checks remain authoritative.
- [x] Tokens and storage: the changed feature adds no token or storage key to URLs or logs, and no Web Storage or token persistence (`apps/web/src/features/warehouse/item-stock/reject/reject.service.ts:1`).
- [x] Rendering and errors: user content renders as React text; download errors show generic text (`apps/web/src/features/warehouse/item-stock/reject/components/reject-attachment-list.tsx:12`). No dangerous HTML or new environment variable appears in the diff.

### Coverage (owasp.md)

- Idempotency: reject and reverse retain their key for resend; upload has no resend path. See the low finding.
- Race conditions: the shared slot blocks concurrent sends; server enforcement awaits merge.
- N+1: no request per displayed row; service tests assert the request calls.
- A01 Access control / API1 / API5 / API7: UI guards match documented permissions; verify backend after merge. Tenant isolation is n/a.
- A02 Misconfiguration / API8: n/a; no configuration change.
- A03 Supply chain: n/a; no dependency change.
- A04 Cryptography: n/a; no cryptographic change or token persistence.
- A05 Injection: no dangerous HTML or print builder in the changed feature.
- A06 Insecure design / API6: client checks file limits for UX; backend checks await merge.
- A07 Authentication / API2: requests use the existing authenticated API client.
- A08 Data integrity: command slots retain reject and reverse payloads; backend enforcement awaits merge.
- A09 Logging and alerting: no new logging or alerting.
- A10 Exceptional conditions: the upload uncertainty message is the accepted low finding above.
- API3 Object properties: requests do not send owner, role, or permission as authority.
- API4 Resource consumption: client checks upload size; server limits await merge.
- API9 Inventory: n/a; no backend route inventory change in this track.
- API10 Third-party APIs: n/a; no third-party API added.

Status: PASS

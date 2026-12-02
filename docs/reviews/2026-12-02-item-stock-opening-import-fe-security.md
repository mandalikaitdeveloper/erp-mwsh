# Frontend security evidence — item stock opening import

Skill: frontend-security-review
Scope: apps/web/src/features/warehouse/item-stock, apps/web/src/app/(application)/warehouse/item-stock, apps/web/src/components/import/csv-rules-alert.tsx; diff e29d616db..2a6f84f2f and T32 325d9839f..HEAD
Findings: none.
Remediation: not needed.
Re-review: Reviewed the changed routes, components, hooks, services, shared authentication, documented API contract, and T32 delta. At commit 8a61671fb, UI tests passed (67 tests); web gate and typecheck exited 0. The orchestrator runs the committed-ref security scan after integration.

The FG and RM routes require their respective write keys. Both list entry points check the same keys. The existing sidebar entries require the corresponding read keys. There is no separate import sidebar entry. The documented five import endpoints require the corresponding write key. The backend import routes are absent in this worktree; verify their permissions, ownership, file limits, and idempotency after merge.

The search schema validates `import_id` as a UUID. The URL contains no personal data. Upload uses FormData; the file picker accepts CSV, and server validation is authoritative. The template uses an authenticated Blob request and a fixed filename. Error handling shows generic text for unknown and server errors. Polling stops on 401, 403, 404, and 429. The diff adds no HTML injection, Web Storage, tokens in URLs, or VITE variables.

### Coverage (owasp.md)

- Idempotency: not found: execute reuses the server-issued import ID; verify server enforcement after merge.
- Race conditions: not found: pending state limits repeat UI actions; verify server concurrency enforcement after merge.
- N+1: not found: no request per row; service tests assert calls.
- A01 Access control / API1 / API5 / API7: not found: guards and entry permissions match the documented keys; server checks await merge. Tenant isolation is n/a (S09).
- A02 Misconfiguration / API8: n/a: no configuration change.
- A03 Supply chain: n/a: no dependency change.
- A04 Cryptography: n/a: no cryptographic change or token persistence.
- A05 Injection: not found: React text rendering; no dangerous HTML or print builder.
- A06 Insecure design / API6: not found: client sends location and import ID; server validation and limits await merge.
- A07 Authentication / API2: not found: existing authenticated API client is used.
- A08 Data integrity: not found: execute uses the documented import ID; server enforcement awaits merge.
- A09 Logging and alerting: n/a: no logging or alerting change.
- A10 Exceptional conditions: not found: no stack rendering; server errors use generic text.
- API3 Object properties: not found: requests do not send owner or status.
- API4 Resource consumption: not found: terminal errors stop polling; server limits await merge.
- API9 Inventory: n/a: no backend route inventory change in this worktree.
- API10 Third-party APIs: n/a: no third-party API added.

### ADR 0024 delta

The CSV rules contain static React text. They add no HTML injection or request.
The XLSX refusal uses the existing 4xx server-message path. Server upload checks await merge.
T32 UI tests passed (65 tests, exit 0). The web gate and typecheck passed (exit 0).

Status: PASS

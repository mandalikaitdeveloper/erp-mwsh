# Frontend security evidence — stock summary period (T5–T7)

Skill: frontend-security-review (gate for apps/web change on track fe, plan `docs/plans/2026-10-26-stock-summary-period.md`)
Scope: apps/web/src/shared/period-month-options.ts, apps/web/src/features/inventory/rm/stock/stock.service.ts, apps/web/src/features/inventory/fg/stock/stock.service.ts, apps/web/src/features/inventory/rm/stock/components/summary-table/columns.tsx, apps/web/src/features/inventory/fg/stock/components/summary-table/columns.tsx, apps/web/src/features/inventory/rm/stock/components/stock-summary.tsx, apps/web/src/features/inventory/fg/stock/components/stock-summary.tsx
Findings: none
Remediation: not needed
Re-review: verified on bugfix/stock-summary-period-fe across git diff bcb2fbe6..HEAD; all logic tests in src/test/inventory passed (45 files, 284 passed, exit 0); apps/web gate passed (check:conventions 0 error 1 warn, check:arch 9 passed, tsc exit 0, test:logic 251 files 1793 passed, exit 0); test:ui in rm and fg stock passed (8 files, 26 passed, exit 0); check:parity passed (0 error, 0 warn, exit 0).

Checked:
- Authorization (FS01): existing route guards and permission keys (inventory:rm-stock:read|write, inventory:fg-stock:read|write) unchanged. No new endpoints, routes, or permissions added.
- Tokens and session (FS02, FA07): no tokens, session, or cookies modified. No localStorage or sessionStorage access introduced.
- Transport & auth errors (FS07, FS08, FD03): API calls stay routed through apiFetch. list, summary, and adjust services now strictly validate responses with safeParse against shared schemas (Response{RM,FG}Stock{List,SummaryList,Adjust}Schema) and reject invalid payloads with ApiClientError(502, ...).
- Env & bundle (FS05): no VITE_* environment variables added or accessed.
- Rendering untrusted content (FS03): no dangerouslySetInnerHTML. Month header strings are formatted using formatPeriodMonthLabel. Numeric cells are formatted using formatQuantity and formatNumber from @/lib/utils.
- Client-trust & integrity: summary query forwards period_month and period_month_to as filters; backend validates constraints (12-month max range). Idempotency keys on adjust requests remain preserved.
- Dependencies: no new dependencies or packages added.

### Coverage (owasp.md)
- Idempotency: preserved — stock adjust mutations retain UUID idempotency keys.
- Race conditions: n/a — frontend UI/service changes only.
- N+1: n/a — no new queries or sequential API calls per row.
- A01 Access control / API1 / API5 / API7: n/a — existing permission keys and route guards unchanged.
- A02 Misconfiguration / API8: not found — transport and build setup unchanged.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: n/a — no token or secret handling modified.
- A05 Injection: not found — no HTML sinks, labels strictly derived from period month strings.
- A06 Insecure design / API6: not found — month arithmetic centralized in shared Asia/Jakarta helper.
- A07 Authentication / API2: n/a — auth flow untouched.
- A08 Data integrity: verified — response validation via Zod schemas protects client state from corrupted payloads.
- A09 Logging and alerting: n/a — no logging changes.
- A10 Exceptional conditions: verified — schema parse failures raise 502 ApiClientError, preventing runtime crashes.
- API3 Object properties: verified — strict response parsing with safeParse.
- API4 Resource consumption: verified — bounds enforced by backend range cap.
- API9 Inventory: n/a — no new endpoint.
- API10 Third-party APIs: n/a — no third-party APIs used.

Status: PASS

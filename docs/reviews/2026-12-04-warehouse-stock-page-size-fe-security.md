# Frontend security evidence — warehouse stock page size (#694)

Skill: frontend-security-review
Scope: apps/web
Findings: none. The diff changes `apps/web/src/app/(application)/warehouse/$slug/index.tsx` (stock search fallback) and `apps/web/src/features/warehouse/stock/components/stock-section.tsx` (page-size choices 10 to 100).
Remediation: none needed.
Re-review: `bun run --cwd apps/web vitest run src/test/warehouse/warehouse-detail-route.test.ts src/test/warehouse/stock/stock-section.test.tsx` exited 0 with 24 tests passed. `bun run --cwd apps/web typecheck` exited 0.
Scan: `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` → `security-quality: PASS (6 changed files, 1 security scope(s))`.
Status: PASS

## Security review

Entry point: `GET /api/app/warehouse/:slug/stock` with the stock query. The backend `validate("query", QueryWarehouseStockSchema)` stays the authority for `take` (max 100) and the other keys.

- The fallback only drops URL keys that fail the shared schema; it never widens a value past the schema. Each kept value passed `QueryWarehouseStockSchema`.
- The route guard (`requirePermission` with the scoped read key) is unchanged.
- No new HTML rendering, redirect, token handling, storage, dependency, or personal data in the URL.

### Coverage

- Idempotency: n/a — read only.
- Race conditions: n/a — no write.
- N+1: n/a — one list request per page, unchanged.
- A01 Access control / API1 / API5 / API7: not found — guard and backend permission unchanged.
- A02 Misconfiguration / API8: n/a — no configuration changed.
- A03 Supply chain: n/a — no dependency changed.
- A04 Cryptography: n/a.
- A05 Injection: not found — URL values pass the shared Zod schema; React renders text.
- A06 Insecure design / API6: not found — the client sends no authority field.
- A07 Authentication / API2: n/a — auth transport unchanged.
- A08 Data integrity: n/a — read only.
- A09 Logging and alerting: n/a.
- A10 Exceptional conditions: not found — an invalid URL value now falls back to its default instead of the route error state.
- API3 Object properties: n/a — response handling unchanged.
- API4 Resource consumption: not found — page size stays at most 100, the backend cap.
- API9 Inventory: n/a — no route added.
- API10 Third-party APIs: n/a.

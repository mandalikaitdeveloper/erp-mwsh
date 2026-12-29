# Backend security review of the be-integration track (purchase estimate)

Scope: apps/api/src/lib/money.ts, apps/api/src/modules/application/purchase/internal/purchase-order.shared.ts, apps/api/src/test/forecast/recommendation/purchase-estimate.cross-track.test.ts, plus the integrated routes of apps/api/src/modules/application/forecast/recommendation
Skill: backend-security-review
Findings: none
Remediation: none needed
Re-review: Full API suite `bun run --cwd apps/api test` exit 0 (15451 pass, 0 fail, 1013 files). `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` exit 0 (conventions, arch 130 pass, typecheck). `bun run --cwd apps/api test:migration` exit 0 (1753 pass, 0 fail). The orchestrator runs `bun run check:security`.
Status: PASS

## Diff reviewed

- `4cc4891107`: `purchase-order.shared.ts` re-exports `round2` from `lib/money.ts`; adds `purchase-estimate.cross-track.test.ts`.
- `178b24c727`: comment-only change in `lib/money.ts`.
- The integrated branch state against the be-estimate and be-legacy evidence files (`-be-estimate-security.md`, `-be-legacy-security.md`).

## Routes reviewed

This track adds no route and changes no route. The integrated surface is:
- `GET /api/app/forecast/recommendation/unit/purchase-estimate`: `requirePerm(forecast:rm:purchase-estimate:read)` first, then `requireReleased`, then `validate("query")`. 401, 403, 503, 200 tests exist (be-estimate).
- The kept GET sign-off views: each keeps its read key first (be-legacy).
- The removed POST, PUT, and DELETE routes of the old sign-off, Work Order approve, correction, and Kandidat WO flows return 404. Tests: `legacy-endpoints-removed.routes.test.ts`, `candidates-removed.routes.test.ts`.

## Findings by rule

- S01, S05: no route gains or loses a key in this track. The six removed candidate keys appear in production code nowhere; only tests and migrations name them as literal strings (grep checked `apps/api/src`, `packages/shared/src`, `prisma/seed.ts`).
- S10, S12, D07: `round2` has one body in `lib/money.ts` (half-up, 2 decimals, `Prisma.Decimal`). The re-export keeps the purchase module behaviour unchanged. Purchase tests stay green.
- D04, D05: this track adds no SQL. The two existing `queryRawUnsafe` or `executeRawUnsafe` users (`tracking-monitor.shared.ts`, `production-items.shared.ts`) are outside the diff and not touched.
- A02 (layering): `forecast/` imports `lib/money.ts`, not `purchase/`. `check:arch` is green.
- S13, S17: the cross-track test writes only its own fixtures in year 2099 and cleans them. No product update or delete path is added.
- T07, T11: the cross-track test covers the legacy move, submit, approve, role save with a removed key, and the removed endpoints (README BR6, BR7, BR11, BR12, BR15; AC10, AC21; AB6).

Notes: no Must-fix or Should-fix finding. The known timing flake (`recommendation-cross-track.approve-races.test.ts`, M74-3) did not occur: the first full run passed.

## Coverage (owasp.md)
- Idempotency: n/a: this track adds no write endpoint. Existing submit and approve keep their keys (S11), exercised by the cross-track test.
- Race conditions: not found: checked that the track changes no write path; the race tests of the owner tracks stay green in the full suite.
- N+1: not found: no query added by this track.
- A01 Access control / API1 / API5 / API7: not found: checked the route list above; every kept route has its key first; removed routes are 404.
- A02 Misconfiguration / API8: not found: no config, CORS, or header change.
- A03 Supply chain: n/a: no dependency change.
- A04 Cryptography: n/a: no crypto code touched.
- A05 Injection: not found: no SQL added; the untouched Unsafe users are outside the diff.
- A06 Insecure design / API6: not found: the priced estimate stays behind its own key (AB1).
- A07 Authentication / API2: n/a: no auth code touched.
- A08 Data integrity: not found: one `round2` body; no history path changed.
- A09 Logging and alerting: not found: no log field added. Alerting has no rule.
- A10 Exceptional conditions: not found: no error path changed.
- API3 Object properties: not found: no DTO changed by this track.
- API4 Resource consumption: not found: no list or query added.
- API9 Inventory: not found: no route added; removed routes are documented in the be-legacy record.
- API10 Third-party APIs: n/a: no outbound call.

## Abuse-case walk

This track adds no mutating endpoint. The cross-track test walks the existing ones.

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| none added | n/a | n/a | n/a | n/a | n/a | n/a | n/a |

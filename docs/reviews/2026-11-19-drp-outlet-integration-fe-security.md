# Frontend security evidence — drp-outlet-integration, ERP web diff

Skill: frontend-security-review
Scope: apps/web/src/features/integration-client (`integration-client.labels.ts`, `integration-docs.samples.ts`, `components/integration-docs.tsx`), apps/web/src/test/integration-client, apps/web/src/test/rbac/permission-scopes.test.ts. Diff range `6e0440a06..HEAD`. Also read: `integration-client.service.ts`, the shared `INTEGRATION_SCOPES` and permission registry.
Reviewer: Claude Code (claude-sonnet-5-5), review session (self-review of the CODE review finding R1; the CODE review gate is another model family and belongs to the coordinator)
Findings: none. No high, medium, or low finding. One observation, O1, below.
Remediation: not needed. No source file changed in this launch.
Re-review: `bun run --cwd apps/web test:logic src/test/rbac` gave 16 files and 120 tests passed, exit 0. `bun run --cwd apps/web test:ui src/test/integration-client` gave 7 files and 35 tests passed, exit 0. `bun run --cwd apps/web typecheck:heap` exit 0 with no error output. The `bun run check:security -- --base 6e0440a06 --head HEAD` output is in the worker report of this launch.
Status: PASS

## Entry points reviewed

The diff adds no screen, route, form, mutation, or API call. It changes only one label, one tag-to-scope mapping, static cURL sample text, and tests.

| Change | Path |
|---|---|
| Scope label `integration:outlet:read` | `integration-client.labels.ts` → scope check boxes of the client form and the docs panel badge |
| Tag `outlet` → scope | `integration-docs.tsx` `TAG_SCOPES` → "Client ini belum punya izin" warning (UX hint) |
| cURL sample for outlet list and detail | `integration-docs.samples.ts` → docs panel code sample |
| Tests | docs panel, client form dialog, permission scopes |

## Checklist

1. Authorization (FS01): no new screen, so no new guard, `<Can>`, or sidebar entry is needed. The docs panel stays inside the existing integration client page. The warning for a missing scope is a UX hint. The backend `requireScope("integration:outlet:read")` decides (BE evidence). The key `drp:outlet:read` is in the shared registry, and the scope test covers its group (`drp`). Super-admin logic: none added.
2. Tokens and session (FS02, FA07): no change. No Web Storage, no token, no server-side store write.
3. Transport and errors (FS07, FS08, FD03): no new call. No new `fetch`. No change to refresh or 401, 403, 429 handling.
4. Env and bundle (FS05): no `VITE_*` value added. The sample uses `$ERP_API_KEY` as a shell placeholder, not a value. The base URL comes from `backendOrigin()` as before.
5. Rendering (FS03): the new sample is a static template string that React renders as text. Only `baseUrl` is interpolated, as before. No `dangerouslySetInnerHTML`. No `href` or `src` from data. No `eval` or `new Function`. The examples (`type=RETAIL`, `<code-outlet>`) hold no personal data.
6. Redirects (FS04): none added.
7. Errors (FS06): none added. No `console.*` call added.
8. Client trust (FF05, FS09, FS10, FS11): no mutation added, so there is no `idempotency_key` to check and no double submit path. Scope keys come from the shared `INTEGRATION_SCOPES`, and `Record<IntegrationScopeDTO, ...>` makes a missing label a type error. The form still sends scopes only as a list of enum values; the server validates them. The sample URL holds filters and a code placeholder only.
9. Uploads and downloads: none.
10. Dependencies: none added, so `bun audit` was not run.

## Coverage (owasp.md, frontend view)

- Idempotency: n/a. No mutation in the diff.
- Race conditions: n/a. No shared state or write.
- N+1 (HTTP): not found. The diff adds no API call.
- A01 Access control: not found. Backend scope check is the authority (BE evidence). UI hint only.
- A02 Misconfiguration: not found. No env or config change.
- A03 Supply chain: not found. No dependency change.
- A04 Cryptography: n/a.
- A05 Injection / XSS: not found. Static text only, no HTML sink.
- A06 Insecure design: not found. No new flow.
- A07 Authentication: n/a. No auth change.
- A08 Data integrity: n/a. No write.
- A09 Logging: n/a. No log line.
- A10 Exceptional conditions: n/a. No new error path.
- API1 to API10: n/a for the browser diff. The backend evidence covers them.

## Observations

O1 — information: `TAG_SCOPES` maps a tag to scopes by string key. A future tag with no mapping shows no scope badge and no warning. This is a UX gap, not a security gap, because the backend decides. No action in this branch.

## Checked, no issue

- Authorization: no new screen; scope warning is a UX hint; backend scope check is the boundary.
- Tokens: no Web Storage, no server-side store writes.
- Integrity: no authority field in any request; no mutation added.
- Rendering: no `dangerouslySetInnerHTML`; sample and copy are static text.

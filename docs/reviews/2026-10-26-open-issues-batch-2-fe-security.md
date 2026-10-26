# Frontend security evidence — open issues batch 2, Part A (#141, table height, #114)

Skill: frontend-security-review (gate for track fe, plan `docs/plans/2026-10-26-open-issues-batch-2.md`)
Scope: apps/web/src/components/route-pending.tsx, apps/web/src/router.tsx, apps/web/src/components/layout/topbar.tsx, apps/web/src/features/inventory/rm/stock/components/index.tsx, apps/web/src/features/inventory/fg/stock/components/index.tsx, apps/web/src/app/(application)/route.tsx, apps/web/src/components/ui/table/data.tsx, apps/web/src/components/ui/table/data-table-grid.tsx, apps/web/src/features/rbac/division/
Findings: none
Remediation: not needed
Re-review: verified on feature/open-issues-batch-2 across git diff a1d94e57..HEAD; `bun run --cwd apps/web test:logic src/test/rbac` 100 pass; `test:ui` src/test/rbac 9 pass, src/features/inventory 33 pass, src/test/components/table 27 pass, route-pending 3 pass; web typecheck exit 0; check:conventions 0 error 1 warn (baseline); check:arch 9 pass.
Status: PASS

## Frontend Security Review — open issues batch 2, Part A

Entry points reviewed: 4
- Router default pending view and topbar progress bar → no API call.
- RM and FG stock list error state → existing `useRMStockQuery` / `useFGStockQuery` → `GET /inventory/{rm,fg}/stock` (`requirePerm` read keys, unchanged).
- Org chart "Divisi tersembunyi" list → `useHiddenDivisions(canManage)` → `divisionService.list({ visibility: "hidden", take: 100 })` → `GET /rbac/divisions` (`requireAnyPerm(RBAC_READ_KEYS)` + service check for `system:division:manage`).
- "Tampilkan" action → `useActionDivision().show` → `PATCH /rbac/divisions/:id/visibility?action=show` (`requirePerm("system:division:manage")`).

### Checked, no issue
- Authorization (FS01): the hidden list renders only when `rbacAccess().canManageDivision` is true (same key as `<Can perm={PERMISSIONS.system.divisionManage}>` in the chart), and the query uses `skipToken` otherwise, so a user without the key sends no request. The settings route guard (`requirePermission(SYSTEM_ADMIN_PERMS)`) is unchanged. Backend `requirePerm` on PATCH and the service check on GET are the boundary.
- Tokens and session (FS02, FA07): no token, cookie, or Web Storage change; no server-side store write.
- Transport (FS07, FS08, FD03): calls stay in `division.service.ts` through `apiFetch`; responses parse with the shared schemas (`parseRbacResponse`).
- Env (FS05): no `VITE_*` change.
- Rendering (FS03, FS06): no `dangerouslySetInnerHTML`; Division names render as text; the stock error view passes a fixed Indonesian `Error` message into `RouteError`, never a stack.
- Redirects (FS04): none added.
- Integrity (FF08, FS09, FS10, FS11): "Tampilkan" goes through `ConfirmDialog` and an action hook; the request carries only the Division id from the list; no authority field; no personal data in URLs or query keys (key `["rbac.division", "hidden"]`). No idempotency key applies (visibility toggle has none in the shared schema, and a repeated show returns 409 from the backend).
- Uploads and downloads: none touched. Dependencies: none added.

### Coverage (owasp.md)
- Idempotency: n/a for the new mutation (no `idempotency_key` in the visibility contract); double submit is bounded by the backend 409 on a no-op show; `ConfirmDialog` disables its button while pending.
- Race conditions: n/a — UI only; the backend locks `DIVISION_TREE` and `RBAC_GRANT` for visibility changes.
- N+1: not found — one list request for hidden Divisions; no call per row (FQ07 exact call assertions in the hook and service tests).
- A01 Access control / API1 / API5 / API7: verified — UI gating mirrors the backend key; the backend enforces it.
- A02 Misconfiguration / API8: not found — no router, proxy, or build security change; `defaultPendingComponent` is presentation only.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: n/a — no token handling.
- A05 Injection: not found — text rendering only.
- A06 Insecure design / API6: not found — pending and error views show no data.
- A07 Authentication / API2: n/a — auth flow untouched.
- A08 Data integrity: verified — responses parsed with shared schemas.
- A09 Logging and alerting: n/a — no logging change.
- A10 Exceptional conditions: verified — loader and refetch failures show one `RouteError` view with retry.
- API3 Object properties: not found — no new field consumed beyond `deleted_at`, already in the DTO.
- API4 Resource consumption: not found — hidden list capped at `take: 100`.
- API9 Inventory: n/a — no new route file.
- API10 Third-party APIs: n/a.

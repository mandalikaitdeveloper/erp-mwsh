# Frontend security evidence — warehouse transfer scope and supply

Skill: frontend-security-review
Scope: apps/web (warehouse transfer, warehouse supply detail, warehouse RBAC editor; diff 9c195b666..HEAD, T13–T17 and T26)
Findings:
- Low, functional: `apps/web/src/features/warehouse/use.warehouse.ts` — warehouse update invalidates detail and transfer queries but not warehouse list queries. A name or type edit can leave list rows stale until another refresh. This is not an authorization or data exposure finding.
Remediation:
- Invalidate `['warehouses']` list queries after every warehouse update, alongside detail and transfer query invalidation. Keep finding open for the owning follow-up; no code fix in this security task.
Re-review: Reviewed committed diff `9c195b666..HEAD`; permission gates and shared `apiFetch` transport checked; role editor guards checked as UX only; print HTML escaping delegated to shared `renderDocumentPrintHtml`; no token, Web Storage, env, redirect, upload, or dependency changes. `bun run check:security -- --base 9c195b666 --head HEAD`: security-quality PASS (44 changed files, 1 security scope).
Status: PASS

## Review

- Warehouse routes retain `requirePermission`; transfer-side action controls and `<Can>` checks are UX only. Backend authorization remains authoritative.
- Transfer and warehouse services call `apiFetch` and use DTOs from `@erp/shared`. No local wire schemas or authority fields were added.
- Role editor controls transfer keys without granting `warehouse:read` implicitly. Backend RBAC remains authoritative.
- Error mapping is local to the warehouse feature. Raw transport errors are not rendered in transfer load states.
- Transfer print HTML uses shared `renderDocumentPrintHtml`; values pass through the shared escaping path. No direct `dangerouslySetInnerHTML` was added.
- No token storage, redirect, environment variable, upload, download, dependency, or shared-helper changes.
- `<Can>` and warehouse side access helpers provide UX only; backend scope checks decide access.

## Coverage

- Authorization and IDOR: role and route gates checked; backend scope enforcement not independently verified here and remains a BE track responsibility.
- Authentication and session: no changes.
- Transport and schema: shared DTOs through `apiFetch`; no direct fetch calls or local wire schemas.
- Injection and rendering: text labels and errors render as text; print uses shared HTML escaping.
- Integrity: transfer mutations send contract fields; client-side scope checks do not grant authority.
- Resource consumption, uploads, downloads, third-party APIs: no new surfaces.

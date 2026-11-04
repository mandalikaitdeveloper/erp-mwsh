# Frontend security evidence — RM fragrance supplier picker (fe track)

Skill: frontend-security-review
Scope: apps/web/src/features/inventory/rm, apps/web/src/test/inventory/rm
Tier: Bug, track `fe`, branch `bugfix/rm-fragrance-supplier-picker`, diff `main..HEAD`.

Entry points reviewed: 3
- `use.rm-supplier-options.ts`: new read hook. It calls `GET /suppliers` only when the account holds `supplier:read` and `GET /suppliers/fragrance` only when it holds `supplier:fragrance:read`, through the existing query factories and `apiFetch` services.
- `rm-supplier-table.tsx`: the RM form supplier picker now reads its options from that hook instead of the general master only.
- `components/index.tsx`: the RM list supplier filter reads the same options.

Findings: none

Checked, no issue:
- Authorization: the permission check in the hook is UX only. It avoids a 403 on a list the account cannot read. The backend `requirePerm("supplier:read")` and `requirePerm("supplier:fragrance:read")` stay the authority, and `rm.service.ts` still filters linked fragrance suppliers and rejects fragrance links by the actor's keys (`assertFragranceMaterialWrite`).
- Integrity: the hook sends no write. Supplier slugs selected in the form go to `POST/PUT /inventory/rm`, which the backend validates against the actor's supplier access.
- Rendering: supplier names render as React text nodes in `SupplierPicker`. No `dangerouslySetInnerHTML`, no `title` attribute.
- Tokens, session, redirects, env: no change. No Web Storage, `VITE_*`, `navigate`, or `window.location` use added.
- Transport: no new service. Both calls reuse `supplier.service.ts` and `fragrance.service.ts`.
- Dependencies: none added, so `bun audit` is not needed.
- Double submit and HTTP N+1: two list requests per screen at most (one per readable master), both cached by TanStack Query under distinct keys.

Remediation: not needed

Re-review: not needed, no findings.

Status: PASS

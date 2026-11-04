# Frontend security evidence — FG builder fragrance supplier picker (fe track)

Skill: frontend-security-review
Scope: apps/web/src/features/suppliers, apps/web/src/features/inventory/fg/builder, apps/web/src/features/inventory/rm, apps/web/src/test/suppliers, apps/web/src/test/inventory
Tier: Bug, track `fe`, branch `bugfix/fg-builder-fragrance-supplier`, diff `main..HEAD`.

Entry points reviewed: 3
- `features/suppliers/use.supplier-options.ts`: the permission-aware hook moves here from `inventory/rm` (two readers now). It calls `GET /suppliers` only with `supplier:read` and `GET /suppliers/fragrance` only with `supplier:fragrance:read`, through the existing query factories and `apiFetch` services, with an optional search term.
- FG builder `supplier-form-section.tsx`: the "Supplier tersedia" button and the existing-supplier select gate on `anyOf` the two read keys and read the hook.
- RM `rm-supplier-table.tsx` and `components/index.tsx`: import path change only.

Findings: none

Checked, no issue:
- Authorization: `<Can anyOf>` and the hook's key check are UX only. The backend `requirePerm` on both list endpoints and the per-supplier check in `builder.service.ts` stay the authority.
- Integrity: the hook sends no write. Selected slugs go to `POST /inventory/fg/builder`, which validates each against the actor's keys.
- Rendering: supplier names render through `SelectForm` option labels and React text nodes. No `dangerouslySetInnerHTML`, no `title` attribute.
- Tokens, session, redirects, env: no change.
- Transport: no new service. The search term goes through `apiFetch` `searchParams`, URL-encoded by the client.
- Dependencies: none added, so `bun audit` is not needed.
- Double submit and HTTP N+1: at most two list requests per picker, cached by TanStack Query under distinct keys that include the search term.

Remediation: not needed

Re-review: not needed, no findings.

Status: PASS

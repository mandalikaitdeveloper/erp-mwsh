# Frontend SOP Design Rules — Design-Time Checklist

Load this when brainstorming, or writing a spec/plan, for frontend work under
`apps/web/src/features/**`. The gate ID in each rule links to its commit-time
enforcer in [frontend-architecture-tests.md](./frontend-architecture-tests.md) /
[frontend-check-conventions.md](./frontend-check-conventions.md) — design rule
and commit gate are the same rule.

## Type safety (frontend-dev-flow Code Hygiene SOP §1)
- No explicit `any`. **(F001)**

## Hooks (frontend-query-hooks)
- Hooks that call `useMutation` are named `useForm*`/`useAction*` — not a bare `use[X]`. **(F002)**
- Every `useMutation` call has an explicit `<ResponseDTO, ApiClientError, RequestDTO>` generic. **(F004)**

## Components (component-refactoring)
- Component files stay ≤ 300 lines. **(F003, advisory — not yet blocking)**

## Schema (frontend-schema-dto)
- No local `Request/Response/Query/Param*Schema` re-declared with `z.object(...)` — import from `@erp/shared`. **(F005, advisory — tracked as SP4 migration, not yet blocking)**

## Cross-feature imports (frontend-dev-flow)
- No cross-feature `.service.ts` import. Cross-feature `.queries.ts`/hook/type import is fine (DRY-mandated reuse — see `frontend-query-hooks`). **(FS1)**

## Structure (frontend-dev-flow)
- Layer direction within a feature: `schema.ts` → `service.ts` → `queries.ts` → hooks → components (lower layers never import upper). **(FL1-FL3)**
- No dotted-compound sub-module filenames repeating an ancestor folder (e.g. `inventory.fg.schema.ts` inside `features/inventory/fg/`). **(FN1)**

---

## SOP Compliance (paste into a frontend spec if you want machine-checked coverage — not yet mandatory, see backend's equivalent section for the pattern)

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| No explicit any (F001) | | |
| Mutation-hook naming (F002) | | |
| Component ≤300 lines (F003, advisory) | | |
| useMutation explicit generic (F004) | | |
| No schema mirror (F005, advisory) | | |
| No cross-feature .service.ts import (FS1) | | |
| Layer direction (FL1-FL3) | | |
| Leaf-prefix naming (FN1) | | |

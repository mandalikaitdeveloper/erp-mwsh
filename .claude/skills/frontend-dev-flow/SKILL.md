---
name: frontend-dev-flow
description: Use when starting a new frontend feature or adding a route in ERP Mandalika (TanStack Start — TanStack Router file-based + TanStack Query + Vite + Bun). Orchestrator for directory structure, naming conventions, route entry pattern, and commit checklist. Delegates to per-layer skills.
---

# Frontend Dev Flow (SOP Orchestrator)

Stack: TanStack Start, file-based routes in `src/app/` (`routesDirectory: 'app'`), feature logic in `src/features/[module]/`, path alias `@/*` → `./src/*`. Backend = separate Hono API (`api/`), PASETO Bearer + httpOnly refresh-token cookie (no CSRF).

**Prerequisite:** Backend endpoints stable, `api/src/modules/application/[module]/[sub]/[sub].schema.ts` defined.

## Layer → Skill Map

| Layer | Skill |
|---|---|
| Zod schema/DTO (mirror backend 1:1) | `frontend-schema-dto` |
| Service (`apiFetch` SSR-safe + Bearer) | `frontend-service` |
| `queryOptions` factory + hooks (5-way split) | `frontend-query-hooks` |
| Table, list, form, dialog UI | `frontend-ui-design` |
| Tests (Vitest + RTL) | `frontend-testing` |
| Code review | `frontend-code-review` |

## Directory Structure

Frontend path MUST mirror backend path. Thin routes in `src/app/`; all feature logic in `src/features/[module]/`.

```
app/src/
├── app/(application)/[module]/
│   ├── index.tsx          # list route — loader + <[Module]List/>
│   ├── $id/index.tsx      # detail route (params via Route.useParams())
│   ├── $id/edit.tsx
│   ├── create.tsx
│   └── [sub]/index.tsx
└── features/[module]/
    ├── [module].schema.ts
    ├── [module].service.ts
    ├── [module].queries.ts
    ├── use.[module].ts
    ├── components/{index,detail,form/,table/columns}.tsx
    └── [sub]/
        ├── [sub].schema.ts   # leaf-prefix: folder-leaf name only
        ├── [sub].service.ts
        ├── [sub].queries.ts
        └── use.[sub].ts
```

**Naming:** leaf-prefix only — `[sub].schema.ts`, `use.[sub].ts`. No parent prefix. Mirror backend leaf name exactly.

## Step 5 — Route Entry

```tsx
import { createFileRoute } from "@tanstack/react-router";
import { [module]Queries } from "@/features/[module]/[module].queries";
import { [Module]List } from "@/features/[module]/components";

export const Route = createFileRoute("/(application)/[module]/")({
    loader: ({ context }) =>
        context.queryClient.ensureQueryData([module]Queries.list()),
    component: () => <[Module]List />,
    pendingComponent: () => <div>Loading...</div>,
});
```

- Loader + hook share same `queryOptions` factory — no duplicate queryKey/queryFn.
- No `"use client"`, no Suspense wrapper. Use `pendingComponent`/`errorComponent`.
- Filter params: `validateSearch` + `Route.useSearch()` via `use[Module]TableState` hook.

## Code Hygiene (all layers)

- **No `any`** — use DTO types. No `unknown` as final type — narrow via type guard or `.parse()`.
- **DRY** — reuse `@/lib/utils`, `@/shared/hooks`, `@/components/ui/*`. Extract shared hooks for patterns used ≥2×.
- **No dead code** — remove unused vars/imports/params. ESLint clean.
- **Components ≤ 300 lines**, single responsibility. Extract to custom hook if >3 `useState` or >2 `useEffect`.
- **No comments** unless WHY is non-obvious.

## Commit Checklist

- [ ] Feature path mirrors backend (`features/[module]/[sub]/` ↔ `api/modules/application/[module]/[sub]/`)
- [ ] Schema synced 1:1 with backend (`frontend-schema-dto`)
- [ ] Leaf-prefix file naming (`[sub].schema.ts`, `use.[sub].ts`)
- [ ] Service: exported functions, `apiFetch` only, no try/catch, explicit return types (`frontend-service`)
- [ ] `queryOptions` factory: single source for loader + hook — no inline re-declaration (`frontend-query-hooks`)
- [ ] Hooks: READ / WRITE / ACTION / TableState / QueryWrapper split (`frontend-query-hooks`)
- [ ] Route entry: `createFileRoute` + `ensureQueryData`, thin, no business logic
- [ ] No `next/navigation` — use `@tanstack/react-router`
- [ ] Env: `import.meta.env.VITE_API_*` (not `process.env.NEXT_PUBLIC_*`)
- [ ] Strict typing, DRY, no dead code, components ≤ 300 lines
- [ ] Tests written and passing (`frontend-testing`)
- [ ] Self code-review (`frontend-code-review`)

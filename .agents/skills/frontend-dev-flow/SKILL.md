---
name: frontend-dev-flow
description: "Use when starting a new frontend feature in TanStack Start (`apps/web/src/app/(application)/[module]/` for route files + `apps/web/src/features/[module]/` for feature logic) — ERP's end-to-end SOP for directory structure, naming conventions (leaf-prefix sub-modules), route entry (createFileRoute + loader), and the commit checklist. Orchestrator referencing the per-layer skills (frontend-schema-dto, frontend-service, frontend-query-hooks, frontend-ui-design, etc.)."
---

# ERP — Frontend Development Flow (SOP)

Canonical SOP for building new frontend modules on the **TanStack Start** stack (TanStack Router file-based routing + TanStack Query + Vite 8 + Bun). This skill is only an orchestrator; per-layer technical details live in the referenced skills.

**Stack summary:** file-based routes in `src/app/` (`routesDirectory: 'app'`), a hybrid React Query-centric data layer (route `loader` prefetch via `ensureQueryData` + component `useQuery`, sharing a `queryOptions` factory), hydration via `@tanstack/react-router-ssr-query`, and the `@/*` path alias → `./src/*`. Test stack = Vitest 4 + @testing-library/react + jsdom. Backend = a separate Hono API (`apps/api/`) on Bun, with PASETO Bearer access tokens + httpOnly refresh-token cookies (no CSRF).

**Prerequisite:** complete database verification (required migration/generation, or documented no-change result), then commit the tested shared contract in `packages/shared`. After that handoff frontend and backend consumers run in parallel; frontend does not wait for backend service/controller/route implementation or a running API. See `docs/ai-development-flow.md` §5–6.

## Testing scope

Follow `docs/conventions/testing-policy.md` before generic TDD rules. Shared
contracts, frontend services, query/hooks, and meaningful logic use RED → GREEN
→ REFACTOR. Presentation-only changes use browser/visual verification without
mandatory component TDD; existing tests and CI jobs remain required.

## Execution Mode

Before the first layer, record an explicit user choice: "Execution mode? 1 = Full execution, 2 = Step-by-step." A bare `1` selects **Full execution**; a bare `2` selects **Step-by-step**. A missing or `PENDING` mode stops execution until the user chooses; do not infer it from the CLI, executor, prior session, or silence.

- **Full execution** — before starting each table row below, announce one line: `Invoking <skill> for <Layer>.` (for the two gate rows, `<Layer>` uses the exact text from the Layer column, e.g. `Invoking frontend-security-review for Security gate.`). Proceed immediately without waiting for a reply. At the two **fixed gate** rows, run the review, present its findings, then stop and wait for the user's explicit approval before starting the next layer or applying any review fixes.
- **Step-by-step** — use the same announcement before EVERY table row, including gates, without exception. Stop and wait for the user's explicit approval before writing any file for that row, for every row rather than only the fixed gates. Full execution's immediate-proceed behavior does not apply in this mode. At each fixed gate, this means TWO separate pauses: immediately after the announcement before running the review, and again after presenting the review findings before continuing.

The **Checkpoint** column below marks each layer as `announce` (the behavior above) or **fixed gate — always pause** (stops in both modes without exception, with the timing described above).

**Per-layer canonical skill:**

| Layer | Canonical skill | Checkpoint |
|---|---|---|
| Zod schema/DTO (import directly from `@erp/shared`) | `frontend-schema-dto` | announce |
| Service `apiFetch` SSR-safe + API client + Bearer auth + error handling | `frontend-service` | announce |
| `queryOptions` factory + query/mutation hooks (5-way split) | `frontend-query-hooks` | announce |
| Route Entry (createFileRoute + loader ensureQueryData) | see "Step 5 — Route Entry" below | announce |
| Table columns, list layout, form wiring, dialog | `frontend-ui-design` | announce |
| Refactor complex components (> 400 lines) | `component-refactoring` | announce (skip if not triggered — component ≤ 400 lines) |
| Type safety (any/unknown/cast, all layers) | `frontend-type-safety` | announce |
| Permission behavior, route guard, sidebar, action visibility | `rbac-permissions` | announce when triggered |
| Security gate (token storage, redirect, XSS, env) | `frontend-security-review` | **fixed gate — always pause** |
| Test logic/hooks/services | `frontend-testing` + testing-policy RED/GREEN | announce |
| Presentation verification | `frontend-ui-design` + browser/visual evidence | announce |
| Code review checklist | `frontend-code-review` | **fixed gate — always pause** |

---

## SOP — Module Path & Naming Mirror Backend

**The frontend feature path MUST mirror the backend module path** so the end-to-end contract stays consistent and navigation remains predictable. Thin routes live in `src/app/`; all feature logic (schema, service, queries, hooks, components) lives in `src/features/[module]/`.

| Layer    | Backend                                            | Frontend                                                   |
| -------- | -------------------------------------------------- | ---------------------------------------------------------- |
| Route    | —                                                  | `apps/web/src/app/(application)/[module]/index.tsx`             |
| Feature  | `apps/api/src/modules/application/[module]/`             | `apps/web/src/features/[module]/`                               |
| Sub      | `apps/api/src/modules/application/[module]/[sub]/`       | `apps/web/src/features/[module]/[sub]/`                         |
| Component| —                                                  | `apps/web/src/features/[module]/components/`                    |

**Aturan tambahan:**

- Standalone sub-modules (with their own endpoints/CRUD) MUST have their own `[sub]/` folder inside `features/[module]/`.
- Import schemas, DTOs, and enums directly from `@erp/shared/<path>/[feature].schema` + `@erp/shared` — one source, no mirror/copy.
- **FE schema file (`[module].schema.ts`):** only for FE-only extensions. Do not create a file solely to re-export shared definitions.
- **Param schemas stay in shared only** — FE services/hooks use raw `string`/`number` for ID params. Do not re-export `ParamFeatureSchema`/`ParamFeatureDTO`.
- **Inline derivative DTOs in function signatures** — `Partial<Omit<RequestDTO, "status">>` in service/hook params, not as named exports in schema/service files.
- Follow the backend's pluralization and singularization.

---

## Arsitektur Direktori

Thin routes live in `src/app/`; feature logic is centralized in `src/features/[module]/`.

```
apps/web/src/
├── app/                                  # ROUTES (file-based, thin). routesDirectory:'app'
│   └── (application)/                     # pathless group = authed shell layout
│       └── [module]/
│           ├── index.tsx                  # list route — loader ensureQueryData(queries.list) + <[Module]List/>
│           ├── $id/index.tsx              # detail route ([id] → $id; params via Route.useParams())
│           ├── $id/edit.tsx
│           ├── create.tsx                 # create route (when not using a dialog)
│           └── [sub]/index.tsx            # sub-module route — mirror backend
├── features/[module]/                     # FEATURE LOGIC — mirror apps/api/src/modules/application/[module]
│   ├── [module].schema.ts                 # optional — FE-only extension (import from @erp/shared) — see frontend-schema-dto
│   ├── [module].service.ts               # apiFetch service (exported functions, derivative inline in signature) — see frontend-service
│   ├── [module].queries.ts                # queryOptions factory (shared by loader + hook) — see frontend-query-hooks
│   ├── use.[module].ts                    # React Query hooks (5-way split) — see frontend-query-hooks
│   ├── components/
│   │   ├── index.tsx                      # List component — see frontend-ui-design
│   │   ├── detail.tsx
│   │   ├── form/
│   │   │   ├── create.tsx                 # Form body — see frontend-ui-design
│   │   │   ├── edit.tsx
│   │   │   └── dialog.tsx
│   │   └── table/columns.tsx              # ColumnDef — see frontend-ui-design
│   └── [sub]/                             # Sub-module — mirror backend api/.../[module]/[sub]/
│       ├── [sub].schema.ts                 # Leaf-prefix naming (see rules)
│       ├── [sub].service.ts
│       ├── [sub].queries.ts
│       ├── use.[sub].ts
│       └── components/{index,table/columns,form}.tsx
├── components/ui/                         # shadcn primitives
├── lib/{api,utils/error}                  # apiFetch (SSR-safe fetch wrapper) + ApiClientError/handleApiFormError
├── shared/{hooks,store,types}             # useDebounce, jotai store (errorAtom/notificationAtom), STATUS enum
└── router.tsx, routeTree.gen.ts
```

**Sub-module file-naming rules:**

- Leaf-prefix: file names start with **the leaf folder name only** — `[sub].(schema|service|queries).ts`, `use.[sub].ts`. Example sub-module `features/inventory/fg/`: `fg.schema.ts`, `fg.service.ts`, `fg.queries.ts`, `use.fg.ts`. **Do not** repeat the parent prefix.
- Mirror the backend 1:1: BE `[leaf].schema.ts` ↔ FE `[leaf].schema.ts` (direct correspondence).
- Service: exported functions (functional, not a class) — namespace import `import * as typeService from "./type.service"`.
- Hook: `use[Entity]`, `use[Entity]Detail`, `useForm[Entity]`, `useAction[Entity]`, `use[Entity]TableState`, `use[Entity]Query`.

---

## Step Overview

The technical Steps 1–9 below expand the "Per-layer canonical skill" table above. Each step uses the checkpoint from its corresponding layer row (including Step 5, which has its own "Route Entry" row), rather than relying on the step number.

| Step | Layer | Canonical skill |
|---|---|---|
| 1 | Zod Schema & DTO | `frontend-schema-dto` |
| 2 | Service Layer (`apiFetch` + Authorization Bearer, SSR cookie forwarding) | `frontend-service` |
| 3 | `queryOptions` factory (`[module].queries.ts`) | `frontend-query-hooks` |
| 4 | Query & Mutation Hooks (READ/WRITE/ACTION/TableState/QueryWrapper) | `frontend-query-hooks` |
| 5 | Route Entry (createFileRoute + loader ensureQueryData) | **Below — Step 5** |
| 6 | Table Columns | `frontend-ui-design` (§8.1) |
| 7 | List Component layout | `frontend-ui-design` (§8.2) |
| 8 | Form Component wiring | `frontend-ui-design` (§8.3) |
| 9 | Dialog Wrapper | `frontend-ui-design` (§8.4) |
| — | API Client & Error Handling | `frontend-service` |

Every row must record the loaded skill, input gate, output/evidence, and
verification result in the plan or task report. A skill name without observed
loading or evidence is not proof that the skill was applied.

---

## Code Hygiene SOP

### 1. Strict Typing — Tidak Ada `any` / `unknown`

Full rules, the replacement table, and accepted exceptions: **REQUIRED SKILL:** `frontend-type-safety`. Summary: no `any`/unchecked casts in any layer, `useMutation` generics MUST be explicit, and service methods MUST have explicit return types.

### 2. DRY — Tidak Ada Redundant Code

- Before writing a new function/component, search for existing equivalents in `@/lib/utils`, `@/shared/hooks`, and `@/components/ui/*`.
- A pattern appearing **≥ 2 times** MUST become a shared utility/hook/component.
- Do not duplicate `queryKey` + `queryFn` in the loader and hook — both MUST consume the same `queryOptions` factory from `[module].queries.ts`.

### 3. Minimal Comments — 4. No Dead Code — 5. Components ≤ 400 Lines

The full standard is in `frontend-code-review`.

---

## Step 5 — Route Entry

Checkpoint (from the Execution Mode above): the "Route Entry" row in the "Per-layer canonical skill" table — `announce`.

```tsx
import { createFileRoute } from "@tanstack/react-router";
import { [module]Queries } from "@/features/[module]/[module].queries";
import { [Module]List } from "@/features/[module]/components";

export const Route = createFileRoute("/(application)/[module]/")({
    loader: ({ context }) =>
        context.queryClient.ensureQueryData([module]Queries.list()),
    component: [Module]ListPage,
    pendingComponent: () => <div>Loading data...</div>,
});

function [Module]ListPage() {
    return <[Module]List />;
}
```

- The `loader` and component hook **share the same `queryOptions` factory** from `[module].queries.ts`.
- Detail route: `app/.../[module]/$id/index.tsx`; read params via `Route.useParams()`.
- List filters (page/search/status) use `validateSearch` + `Route.useSearch()` through `use[Module]TableState`.

---

## Checklist Sebelum Commit

- [ ] **Schema from `@erp/shared`** — FE imports directly; no mirror (details: `frontend-schema-dto`)
- [ ] **No `z.coerce.*`** — strict contract; FE forms convert string→number/boolean before `apiFetch`; do not use `z.coerce` in FE-only schemas (details: `backend-schema-dto`, "Strict Schemas — NO `z.coerce()`")
- [ ] **No Param re-export** — FE services/hooks use raw `string`/`number`; params remain in shared
- [ ] **No named derivative DTO** — `Partial<Omit<RequestDTO, ...>>` inline in function signatures, not `export type RequestUpdateDTO`
- [ ] **FE-only form schema** — `.extend()` only on `RequestSchema` (stricter validation); services import the unextended `RequestDTO` from shared
- [ ] Service: exported one-line `apiFetch` functions (without try/catch); list returns `PaginatedResponse` (`frontend-service`)
- [ ] `queryOptions` factory: single source `queryKey` + `queryFn`; used by both loader AND hook
- [ ] Hooks: separate READ / WRITE / ACTION / TableState / Query-wrapper concerns
- [ ] Route entry: `createFileRoute` + `loader` `ensureQueryData`, thin
- [ ] Type safety clean — `frontend-type-safety`; verify with `bun run typecheck`
- [ ] Security gate — `frontend-security-review` (token storage, redirects, XSS, `VITE_*` env) before `frontend-testing` — fixed gate; see the "Per-layer canonical skill" table
- [ ] Applicable TDD follows `docs/conventions/testing-policy.md`; existing tests remain required
- [ ] SOP Gate: conventions + architecture + typecheck + `test:logic`; separate CI `frontend-ui` runs `test:ui`; all must pass
- [ ] Self code review (`frontend-code-review`) — fixed gate; see the "Per-layer canonical skill" table

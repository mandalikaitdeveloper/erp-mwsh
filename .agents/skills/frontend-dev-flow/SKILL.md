---
name: frontend-dev-flow
description: Use when memulai fitur frontend baru di TanStack Start (`apps/web/src/app/(application)/[module]/` untuk route file + `apps/web/src/features/[module]/` untuk feature logic) — SOP end-to-end ERP Flamboyan untuk directory structure, naming convention (leaf-prefix sub-module), route entry (createFileRoute + loader), dan checklist commit. Orchestrator yang merujuk ke skill per-layer (frontend-schema-dto, frontend-service, frontend-query-hooks, frontend-ui-design, dst).
---

# ERP Flamboyan — Frontend Development Flow (SOP)

SOP canonical untuk membangun modul frontend baru di stack **TanStack Start** (TanStack Router file-based routing + TanStack Query + Vite 8 + Bun). Skill ini hanya orchestrator — detail teknis per layer ada di skill terkait.

**Stack singkat:** routes file-based di `src/app/` (`routesDirectory: 'app'`), data layer hybrid react-query-centric (route `loader` prefetch via `ensureQueryData` + component `useQuery`, share `queryOptions` factory), hidrasi via `@tanstack/react-router-ssr-query`, path alias `@/*` → `./src/*`. Test stack = Vitest 4 + @testing-library/react + jsdom. Backend = Hono API terpisah (`apps/api/`) di atas Bun, PASETO Bearer access token + httpOnly refresh-token cookie (tanpa CSRF).

**Prasyarat:** shared contract sudah ada — `packages/shared/src/<path>/[feature].schema.ts` (Layer A+B `backend-dev-flow` selesai & di-commit). FE **tidak** menunggu backend selesai; FE jalan paralel begitu schema di `@erp/shared` ada, karena kedua sisi impor artefak yang sama.

**Per-layer canonical skill:**

| Layer | Canonical skill |
|---|---|
| Zod schema/DTO (import langsung dari `@erp/shared`) | `frontend-schema-dto` |
| Service `apiFetch` SSR-safe + API client + Bearer auth + error handling | `frontend-service` |
| `queryOptions` factory + query/mutation hooks (5-way split) | `frontend-query-hooks` |
| Table columns, list layout, form wiring, dialog | `frontend-ui-design` |
| Refactor komponen kompleks (> 400 lines) | `component-refactoring` |
| Type safety (any/unknown/cast, semua layer) | `frontend-type-safety` |
| Security gate (token storage, redirect, XSS, env) | `frontend-security-review` |
| Test Vitest + RTL | `frontend-testing` |
| Code review checklist | `frontend-code-review` |

---

## SOP — Module Path & Naming Mirror Backend

**Frontend feature path WAJIB cermin backend module path** supaya kontrak end-to-end konsisten dan navigasi cepat. Route tipis (thin) hidup di `src/app/`; seluruh feature logic (schema, service, queries, hooks, components) hidup di `src/features/[module]/`.

| Layer    | Backend                                            | Frontend                                                   |
| -------- | -------------------------------------------------- | ---------------------------------------------------------- |
| Route    | —                                                  | `apps/web/src/app/(application)/[module]/index.tsx`             |
| Feature  | `apps/api/src/modules/application/[module]/`             | `apps/web/src/features/[module]/`                               |
| Sub      | `apps/api/src/modules/application/[module]/[sub]/`       | `apps/web/src/features/[module]/[sub]/`                         |
| Component| —                                                  | `apps/web/src/features/[module]/components/`                    |

**Aturan tambahan:**

- Sub-module yang berdiri sendiri (punya endpoint/CRUD sendiri) WAJIB punya folder `[sub]/` sendiri di dalam `features/[module]/`.
- Schema, DTO, dan enum di-impor langsung dari `@erp/shared/<path>/[feature].schema` + `@erp/shared` — satu sumber, tidak ada mirror/salin.
- **FE schema file (`[module].schema.ts`):** hanya untuk FE-only extensions. Jangan buat file hanya untuk re-export shared.
- **Param schemas stay in shared only** — FE service/hooks pakai raw `string`/`number` untuk ID params. Jangan re-export `ParamFeatureSchema`/`ParamFeatureDTO`.
- **Derivative DTOs inline in function signature** — `Partial<Omit<RequestDTO, "status">>` di service/hook param, bukan named export di schema/service file.
- Plural/singular ikut backend.

---

## Arsitektur Direktori

Routes tipis di `src/app/`; feature logic terpusat di `src/features/[module]/`.

```
apps/web/src/
├── app/                                  # ROUTES (file-based, thin). routesDirectory:'app'
│   └── (application)/                     # pathless group = authed shell layout
│       └── [module]/
│           ├── index.tsx                  # list route — loader ensureQueryData(queries.list) + <[Module]List/>
│           ├── $id/index.tsx              # detail route ([id] → $id; params via Route.useParams())
│           ├── $id/edit.tsx
│           ├── create.tsx                 # create route (jika tidak pakai dialog)
│           └── [sub]/index.tsx            # sub-module route — mirror backend
├── features/[module]/                     # FEATURE LOGIC — mirror apps/api/src/modules/application/[module]
│   ├── [module].schema.ts                 # optional — FE-only extend (import dari @erp/shared) — lihat frontend-schema-dto
│   ├── [module].service.ts               # service apiFetch (fungsi terekspor, derivative inlined in signature) — lihat frontend-service
│   ├── [module].queries.ts                # queryOptions factory (share loader + hook) — lihat frontend-query-hooks
│   ├── use.[module].ts                    # react-query hooks (5-way split) — lihat frontend-query-hooks
│   ├── components/
│   │   ├── index.tsx                      # List component — lihat frontend-ui-design
│   │   ├── detail.tsx
│   │   ├── form/
│   │   │   ├── create.tsx                 # Form body — lihat frontend-ui-design
│   │   │   ├── edit.tsx
│   │   │   └── dialog.tsx
│   │   └── table/columns.tsx              # ColumnDef — lihat frontend-ui-design
│   └── [sub]/                             # Sub-module — mirror backend api/.../[module]/[sub]/
│       ├── [sub].schema.ts                 # Leaf-prefix naming (lihat aturan)
│       ├── [sub].service.ts
│       ├── [sub].queries.ts
│       ├── use.[sub].ts
│       └── components/{index,table/columns,form}.tsx
├── components/ui/                         # shadcn primitives
├── lib/{api,utils/error}                  # apiFetch (SSR-safe fetch wrapper) + ApiClientError/handleApiFormError
├── shared/{hooks,store,types}             # useDebounce, jotai store (errorAtom/notificationAtom), STATUS enum
└── router.tsx, routeTree.gen.ts
```

**Aturan naming file sub-module:**

- Leaf-prefix: nama file diawali **nama folder daun saja** — `[sub].(schema|service|queries).ts`, `use.[sub].ts`. Contoh sub-module `features/inventory/fg/`: `fg.schema.ts`, `fg.service.ts`, `fg.queries.ts`, `use.fg.ts`. **Tidak** mengulang prefix parent.
- Mirror backend 1:1: file BE `[leaf].schema.ts` ↔ file FE `[leaf].schema.ts` (korespondensi langsung).
- Service: fungsi terekspor (functional, bukan class) — namespace import `import * as typeService from "./type.service"`.
- Hook: `use[Entity]`, `use[Entity]Detail`, `useForm[Entity]`, `useAction[Entity]`, `use[Entity]TableState`, `use[Entity]Query`.

---

## Step Overview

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

---

## Code Hygiene SOP

### 1. Strict Typing — Tidak Ada `any` / `unknown`

Full rules, replacement table, dan accepted exceptions: **REQUIRED SKILL:** `frontend-type-safety`. Ringkas: no `any`/unchecked cast di semua layer, `useMutation` generic WAJIB explicit, service method WAJIB explicit return type.

### 2. DRY — Tidak Ada Redundant Code

- Sebelum nulis fungsi/komponen baru, cari yang sudah ada di `@/lib/utils`, `@/shared/hooks`, `@/components/ui/*`.
- Pattern yang muncul **≥ 2x** harus jadi shared util/hook/komponen.
- `queryKey` + `queryFn` jangan diduplikasi di loader dan hook — keduanya WAJIB konsumsi `queryOptions` factory yang sama dari `[module].queries.ts`.

### 3. Komentar Minimal — 4. No Dead Code — 5. Komponen ≤ 400 baris

Standar penuh ada di `frontend-code-review`.

---

## Step 5 — Route Entry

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

- `loader` & component hook **share `queryOptions` factory** yang sama dari `[module].queries.ts`.
- Detail route: `app/.../[module]/$id/index.tsx`, baca params via `Route.useParams()`.
- Filter list (page/search/status) lewat `validateSearch` + `Route.useSearch()` — via hook `use[Module]TableState`.

---

## Checklist Sebelum Commit

- [ ] **Schema dari `@erp/shared`** — FE import langsung, tidak ada mirror (detail: `frontend-schema-dto`)
- [ ] **No `z.coerce.*`** — kontrak strict; FE form konversi string→number/boolean sebelum `apiFetch`; jangan pakai `z.coerce` di schema FE-only (detail: `backend-schema-dto` "Strict Schemas — NO `z.coerce()`")
- [ ] **No Param re-export** — FE service/hooks pakai raw `string`/`number`; Param tetap di shared
- [ ] **No named derivative DTO** — `Partial<Omit<RequestDTO, ...>>` inline di function signature, bukan `export type RequestUpdateDTO`
- [ ] **FE-only form schema** — `.extend()` hanya pada `RequestSchema` (stricter validation), service import un-extended `RequestDTO` dari shared
- [ ] Service: fungsi terekspor one-liner `apiFetch` (tanpa try/catch); list return `PaginatedResponse` (`frontend-service`)
- [ ] `queryOptions` factory: single source `queryKey` + `queryFn`; dipakai loader DAN hook
- [ ] Hooks: pisah READ / WRITE / ACTION / TableState / Query-wrapper
- [ ] Route entry: `createFileRoute` + `loader` `ensureQueryData`, thin
- [ ] Type safety clean — `frontend-type-safety`, verify `bun run typecheck`
- [ ] Security gate — `frontend-security-review` (token storage, redirect, XSS, `VITE_*` env) sebelum `frontend-testing`
- [ ] Test ditulis & lulus — `bun run test`
- [ ] Self code-review (`frontend-code-review`)

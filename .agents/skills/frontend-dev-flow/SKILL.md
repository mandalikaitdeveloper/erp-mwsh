---
name: frontend-dev-flow
description: Use when memulai fitur frontend baru di TanStack Start (`apps/web/src/app/(application)/[module]/` untuk route file + `apps/web/src/features/[module]/` untuk feature logic) — SOP end-to-end ERP Mandalika untuk directory structure, naming convention (leaf-prefix sub-module), route entry (createFileRoute + loader), dan checklist commit. Orchestrator yang merujuk ke skill per-layer (frontend-schema-dto, frontend-service, frontend-query-hooks, frontend-ui-design, dst).
---

# ERP Mandalika — Frontend Development Flow (SOP)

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
| Refactor komponen kompleks (> 300 lines) | `component-refactoring` |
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
- Schema, DTO, dan enum di-impor langsung dari `@erp/shared/<path>/[feature].schema` + `@erp/shared` — satu sumber, tidak ada mirror/salin. Directory-path FE tetap cermin BE (navigasi), tapi kontrak tipe = shared.
- Plural/singular ikut backend. Backend `product` → kalau frontend folder sudah `products`, sub-module tetap mengikuti backend (`product/stock` → `products/stocks` boleh, tapi nama file tetap leaf-prefix nama folder daun — lihat aturan naming di bawah).
- Route group `(application)` adalah pathless group folder TanStack (authed shell layout) — tidak masuk URL path.

> **Transisi (sampai SP4):** modul FE lama masih punya schema mirror lokal. Biarkan — jangan migrasi saat mengerjakan hal lain. Migrasi FE penuh dilacak sebagai SP4.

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
│   ├── [module].service.ts               # service apiFetch (fungsi terekspor) — lihat frontend-service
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

- Leaf-prefix: nama file diawali **nama folder daun saja** — `[sub].(schema|service|queries).ts`, `use.[sub].ts`. Contoh sub-module `features/inventory/fg/`: `fg.schema.ts`, `fg.service.ts`, `fg.queries.ts`, `use.fg.ts`; sub-modul `features/inventory/fg/type/`: `type.schema.ts`, `use.type.ts`. **Tidak** mengulang prefix parent (bukan `inventory.fg.schema.ts`).
- Mirror backend 1:1: file BE `[leaf].schema.ts` ↔ file FE `[leaf].schema.ts` (korespondensi langsung). Disambiguasi cukup lewat folder (foldering nested sudah lengkap) — global search (`Cmd+P`) tetap ketemu via path folder.
- Service: fungsi terekspor (functional, bukan class) — namespace import `import * as typeService from "./type.service"`.
- Hook: `use[Entity]`, `use[Entity]Detail`, `useForm[Entity]`, `useAction[Entity]`, `use[Entity]TableState`, `use[Entity]Query` (nama fungsi ikut entitas, file = `use.[sub].ts`).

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

Aturan kualitas code yang berlaku **di seluruh layer frontend** (schema, service, queries, hook, komponen, util). Pelanggaran auto-block di code review (`frontend-code-review`).

### 1. Strict Typing — Tidak Ada `any` / `unknown`

- **Dilarang `any`** — pakai type spesifik dari Zod schema atau DTO. Tidak ada escape hatch tanpa diskusi maintainer.
- **Dilarang `unknown` sebagai final type** — kalau muncul dari library (mis. `catch (e)`, response generic), narrow dengan type guard / `instanceof ApiClientError` atau `Schema.parse(value)`.
- `useMutation` generic WAJIB explicit pakai DTO (lihat `frontend-query-hooks` §Step 4). `useMutation<unknown, ...>` adalah anti-pattern.
- Service method WAJIB explicit return type `Promise<Response[Feature]DTO>` atau `Promise<void>` — bukan inferred.
- Drop event handler args yang tidak terpakai daripada cast ke `any`.

### 2. DRY — Tidak Ada Redundant Code

- Sebelum nulis fungsi/komponen baru, cari yang sudah ada di `@/lib/utils`, `@/shared/hooks`, `@/components/ui/*`.
- Pattern yang muncul **≥ 2x** harus jadi shared util/hook/komponen — jangan copy-paste antar fitur.
- Dua hook 80% logic sama → extract ke shared hook di `@/shared/hooks` atau `features/[module]/`.
- Konstanta yang muncul lebih dari sekali → centralize ke `constants.ts`.
- `queryKey` + `queryFn` jangan diduplikasi di loader dan hook — keduanya WAJIB konsumsi `queryOptions` factory yang sama dari `[module].queries.ts`.

### 3. Komentar Minimal

- **Default: tidak ada komentar.** Nama fungsi/variabel/type yang baik sudah menjelaskan WHAT.
- Komentar HANYA untuk WHY non-obvious: workaround library bug, hidden invariant, business rule yang tidak terdokumentasi.
- Hapus `// TODO`, `// FIXME`, `// removed`, `// old code` sebelum commit.
- Jangan tulis docstring panjang per fungsi. Type signature + nama yang baik sudah cukup.

### 4. No Dead Code

- **Hapus variabel/import/fungsi/komponen yang tidak terpakai.** ESLint akan flag — jangan suppress dengan `// eslint-disable`.
- Hapus param fungsi yang tidak dipakai (kecuali wajib untuk signature contract — kasih prefix `_`).
- Hapus komponen yang tidak di-mount di route tree manapun.
- Hapus dependency dari `useEffect` / `useMemo` / `useCallback` yang tidak benar-benar dipakai di body.

### 5. Komponen Pendek & Fokus

- Target **≤ 300 baris per file komponen**. Lebih dari itu, **WAJIB split** (lihat `component-refactoring`).
- Setiap komponen punya **satu tanggung jawab jelas**:
  - Route file → loader prefetch + render feature component (thin, tanpa business logic)
  - List component → orchestrator (state + composition)
  - Form body → form fields + submit
  - Dialog wrapper → dialog shell saja
  - Table columns → ColumnDef array saja
- Logic kompleks (state, side effect) → extract ke custom hook di `features/[module]/use.[module].ts`.
- JSX repetitif dalam satu komponen → extract sub-komponen di folder yang sama.
- Lookup table / config besar → file terpisah (`columns.tsx`, `constants.ts`, `helpers.ts`).
- Kalau satu komponen punya > 3 `useState` atau > 2 `useEffect`, evaluasi: bisa pindah ke custom hook?

---

## Step 5 — Route Entry

`apps/web/src/app/(application)/[module]/index.tsx`

Route tipis: `loader` prefetch via `ensureQueryData` (SSR + instant nav, terhidrasi ke client lewat `@tanstack/react-router-ssr-query`), `component` render feature component. Tidak ada `"use client"`, tidak ada Suspense wrapper — pakai `pendingComponent` / `errorComponent` di level route.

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

- `loader` & component hook **share `queryOptions` factory** yang sama dari `[module].queries.ts` → satu sumber `queryKey` + `queryFn` (lihat `frontend-query-hooks` §Step 3).
- Detail route: `app/.../[module]/$id/index.tsx`, baca params via `Route.useParams()` (`[id]` → `$id`).
- Filter list (page/search/status) lewat `validateSearch` + `Route.useSearch()` — diakses komponen via hook `use[Module]TableState` (lihat aturan `useQueryParams` di bawah).

---

## Checklist Sebelum Commit

- [ ] **Feature path mirror backend** — `features/[module]/[sub]/` ↔ `api/modules/application/[module]/[sub]/`; route di `app/(application)/[module]/`
- [ ] **Schema dari `@erp/shared`** — field, enum, default value dari shared schema; FE import langsung, tidak ada mirror/salin (detail: `frontend-schema-dto`)
- [ ] File naming sub-module: leaf-prefix (`[sub].schema.ts`, `[sub].queries.ts`, `use.[sub].ts`) — nama folder daun saja, tanpa prefix parent
- [ ] Schema: Request/Response/Query DTOs lengkap, diekspor (`frontend-schema-dto`)
- [ ] Service: fungsi terekspor one-liner `apiFetch` (tanpa try/catch — apiFetch lempar `ApiClientError`); SSR cookie forwarding & Bearer diurus apiFetch (`frontend-service`)
- [ ] Service: auth Bearer (`Authorization: Bearer`, 401-refresh otomatis) — tanpa CSRF/axios (`frontend-service`)
- [ ] `queryOptions` factory: satu sumber `queryKey` + `queryFn`, dipakai loader (`ensureQueryData`) DAN hook (`useQuery`) — tidak ada duplikasi (`frontend-query-hooks`)
- [ ] Hooks: pisah READ / WRITE / ACTION / TableState / Query-wrapper (`frontend-query-hooks`)
- [ ] Hooks: `useDebounce` & `useQueryParams` import dari `@/shared/hooks` (`useQueryParams` di atas `useSearch` + `navigate({search})`)
- [ ] Hooks: queryKey konsisten, `invalidateQueries({ type: "all" })` post-mutasi
- [ ] Hooks: mutation error handler (`frontend-query-hooks`)
- [ ] Route entry: `createFileRoute` + `loader` `ensureQueryData`, thin (tanpa business logic), tanpa `"use client"`, tanpa Suspense wrapper; pakai `pendingComponent`/`errorComponent`
- [ ] Navigasi import dari `@tanstack/react-router` (`useNavigate`, `Link`, `useRouterState`) — bukan `next/navigation`
- [ ] Env pakai `import.meta.env.VITE_API` — bukan `process.env.NEXT_PUBLIC_*` (tidak ada `VITE_XSRF_*`; auth Bearer)
- [ ] Form: `<Form methods={form}>` dari `@/components/ui/form/main.tsx` — bukan `<form>` HTML; field pakai komponen di `@/components/ui/form/*` (`frontend-ui-design`)
- [ ] Bulk: trash mode → Restore, normal → Delete (`frontend-ui-design`)
- [ ] Reset filter: tampil hanya saat `hasActiveFilters` (`frontend-ui-design`)
- [ ] UI: Gold/Zinc design, flat `rounded-md` card tanpa shadow (`frontend-ui-design`)
- [ ] Layout: main content **full-width** (tanpa `max-w-*`+`mx-auto`), **mobile-first** responsive, sidebar desktop kolom + mobile Sheet drawer (`frontend-ui-design` §9)
- [ ] **Strict typing** — tidak ada `any`; `unknown` di-narrow / di-parse, tidak jadi final type (Code Hygiene SOP §1)
- [ ] **DRY** — tidak ada duplikasi logic; pattern berulang sudah jadi shared util/hook (Code Hygiene SOP §2)
- [ ] **Komentar minimal** — hanya untuk WHY non-obvious; TODO/FIXME/dead code comment dihapus (Code Hygiene SOP §3)
- [ ] **No dead code** — variabel/import/fungsi/param yang tidak terpakai sudah dihapus, ESLint clean (Code Hygiene SOP §4)
- [ ] **Komponen ≤ 300 baris & single-responsibility** — kalau lebih, sudah di-split (Code Hygiene SOP §5, `component-refactoring`)
- [ ] Test ditulis & lulus — `bun run test` (Vitest 4 + RTL + jsdom), atau `bunx vitest run <path>` untuk satu file (`frontend-testing`)
- [ ] Self code-review (`frontend-code-review`)
- [ ] Thin client: tidak ada business logic di frontend

---

## Cross-References

- `frontend-schema-dto` — Step 1: Zod schema & DTO (import langsung dari `@erp/shared`) (data layer)
- `frontend-service` — Step 2: service `apiFetch` SSR-safe + API client + Bearer auth + error handling (data layer)
- `frontend-query-hooks` — Step 3-4: `queryOptions` factory + query/mutation hooks (data layer)
- `frontend-ui-design` — Step 6-9 + design tokens (UI canonical)
- `component-refactoring` — pattern split komponen high-complexity
- `frontend-testing` — Vitest + RTL pattern (`bun run test` / `bunx vitest run`)
- `frontend-code-review` — review checklist

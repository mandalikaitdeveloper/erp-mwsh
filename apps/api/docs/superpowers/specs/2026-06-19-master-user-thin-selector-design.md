# Master / User — Thin User Selector (Design Spec)

**Date:** 2026-06-19
**Status:** Design approved — docs/contract cycle
**Scope:** Documentation + contract only. Backend/frontend implementation is a separate cycle (`backend-dev-flow` → `frontend-dev-flow`).
**Author:** brainstorming + `module-documentation`

---

## 1. Problem

The only user list today is `GET /api/app/users` (module `user`). It is wrong for a generic "pick a user" form selector for two reasons:

1. **Authorization too narrow** — guarded by `requireSystem` (`role === "developer"` OR `is_system === true`). Regular feature operators cannot load it.
2. **Over-fetch** — returns heavy `ResponseUserDTO`: `position` object, full `profile` (photo/phone/whatsapp), `status`, `is_restricted`, timestamps. A user-picker only needs a label + id.

Consumers that need a user-picker (first concrete one: RBAC **position-assign**, `position.controller.ts:71` `assignPositionToAccount` — handler exists, route not yet wired) currently have no light, broadly-accessible source.

## 2. Goal

Add a **master-data thin user list**: a single, searchable, paginated, read-only endpoint returning exactly `{ id, email, first_name, last_name }`, usable as the canonical user-selector across the app (form select / typeahead / combobox). Deliver as a documented BE→FE contract (no code this cycle).

### Out of scope

- Backend/frontend implementation (next cycle).
- Mutations (create/update/delete user) → stays in `user` module.
- Hydration-by-id (`?ids=`) and status override params — YAGNI; revisit if a consumer needs them.
- Self-service profile → `me` module.

## 3. Decisions (locked)

| Decision      | Choice                                                                                                 | Rationale                                                                                          |
| ------------- | ------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| Access policy | `authenticate → requireActive → requirePerm('master:user:read')`                                       | Permission-gated. New key `master:user:read` granted to any Position that operates a user-picker.  |
| List filter   | `status = ACTIVE` AND non-restricted (`position.is_system = false` AND `position.slug != 'developer'`) | Selector only offers valid, selectable users.                                                      |
| Cycle scope   | Docs/contract only                                                                                     | Implementation deferred to `backend-dev-flow`.                                                     |
| Entity naming | `MasterUser` (`ResponseMasterUserSchema`/`DTO`, `QueryMasterUserSchema`/`DTO`)                         | Avoid DTO name collision with heavy `user` module when a form imports both selector + admin types. |

## 4. Architecture & Placement

New sub-module under existing `master` module, mirroring `exchange-rate`.

```
docs/application/master/
├── README.md               ← NEW (module index)
├── frontend-integration.md ← NEW (module-level thin FE doc, ≤200 lines)
├── exchange-rate/          (existing)
└── user/                   ← NEW
    ├── README.md                (BE scope contract)
    └── frontend-integration.md  (BE→FE contract)
```

Future BE code (separate cycle):
`src/modules/application/master/user/user.{schema,service,controller,route}.ts`,
mounted in `src/modules/application/master/master.route.ts`:

```ts
masterRoute.route("/users", masterUserRoute);
```

Layer flow: `route → controller → service → schema → prisma (Account ⋈ User ⋈ Position)`.

## 5. Contract

### 5.1 Endpoint

| Method | Path                    | Middleware                                                       | Query                | Response (status)                                                      | Error         |
| ------ | ----------------------- | ---------------------------------------------------------------- | -------------------- | ---------------------------------------------------------------------- | ------------- |
| GET    | `/api/app/master/users` | `authenticate → requireActive → requirePerm('master:user:read')` | `QueryMasterUserDTO` | `{ items: Array<ResponseMasterUserDTO>; total; page; take }` (**200**) | 401, 403, 422 |

Read-only single endpoint. No `:id` detail, no body — so **no** `Request*`/`Param*` schema.

### 5.2 Schema (Zod — SSOT)

```ts
import { z } from "zod";

// ─── Query ────────────────────────────────────────────────────────
export const QueryMasterUserSchema = z.object({
    search: z.string({ message: "Pencarian harus berupa teks" }).optional(), // ILIKE pada first_name, last_name, email
    page: z.coerce
        .number({ message: "Halaman harus berupa angka" })
        .int("Halaman harus berupa angka bulat")
        .min(1, "Halaman minimal 1")
        .default(1)
        .optional(),
    take: z.coerce
        .number({ message: "Jumlah data harus berupa angka" })
        .int("Jumlah data harus berupa angka bulat")
        .min(1, "Jumlah data minimal 1")
        .max(100, "Jumlah data maksimal 100")
        .default(20)
        .optional(),
});
export type QueryMasterUserDTO = z.input<typeof QueryMasterUserSchema>;

// ─── Response (thin) ──────────────────────────────────────────────
export const ResponseMasterUserSchema = z.object({
    id: z.string().guid(),
    email: z.string(),
    first_name: z.string(),
    last_name: z.string().nullable(),
});
export type ResponseMasterUserDTO = z.infer<typeof ResponseMasterUserSchema>;
```

List shape at consumer: `{ items: Array<ResponseMasterUserDTO>; total: number; page: number; take: number }` — no separate list schema (SOP: list = `Array<Response*DTO>` at consumer).

### 5.3 Field table

| Field        | Type           | Source            | Notes                           |
| ------------ | -------------- | ----------------- | ------------------------------- |
| `id`         | uuid           | `Account.id`      | selector value                  |
| `email`      | string         | `Account.email`   | secondary label / disambiguator |
| `first_name` | string         | `User.first_name` | primary label                   |
| `last_name`  | string \| null | `User.last_name`  | `null` allowed                  |

## 6. Service logic (intent for impl cycle)

Single `list(query)` function (functional export, only layer touching prisma):

```sql
-- conceptual
SELECT a.id, a.email, u.first_name, u.last_name
FROM account a
JOIN "user" u  ON u.account_id = a.id
JOIN position p ON p.id = a.position_id
WHERE a.deleted_at IS NULL
  AND a.status = 'ACTIVE'
  AND p.is_system = false
  AND p.slug != 'developer'
  AND (:search IS NULL OR
       u.first_name ILIKE %:search% OR
       u.last_name  ILIKE %:search% OR
       a.email      ILIKE %:search%)
ORDER BY u.first_name ASC
LIMIT :take OFFSET (:page - 1) * :take;
```

Implemented via Prisma query builder (`where` + `include`/`select` on relations) — **no `$queryRaw`**. Returns `{ items, total, page, take }` (`total` via parallel `count` with same `where`).

### 6.1 Database / indexes

Reuses existing models `Account`, `User`, `Position`. Columns in `where`/`orderBy`/join: `account.deleted_at`, `account.status`, `account.position_id`, `position.is_system`, `position.slug`, `user.first_name`, `user.last_name`, `account.email`.

Existing indexes cover them: `Account [email, status]`, `[position_id]`, `[deleted_at]`; `User [first_name]`, `[first_name, last_name]`; `Position.slug @unique`. **No new migration.**

### 6.2 Permission key

Add `master:user:read` to `src/lib/permissions.ts` (catalog) at implementation time. Grant to any Position that operates a user-picker (e.g. RBAC-admin positions).

## 7. Error catalog

| HTTP | Code               | Trigger                             |
| ---- | ------------------ | ----------------------------------- |
| 401  | `UNAUTHORIZED`     | No/invalid token                    |
| 403  | `FORBIDDEN`        | Missing `master:user:read`          |
| 422  | `VALIDATION_ERROR` | Bad query param (e.g. `take > 100`) |

## 8. Testing plan (impl cycle)

- **Service unit** (`src/test/master/user/service.test.ts`): default paginate; `search` by name; `search` by email; excludes SUSPENDED/PENDING; excludes `is_system`/`developer`; `total` matches `where`.
- **Route integration** (`src/test/master/user/route.test.ts`, `app.request()`): 200 happy path + thin shape; 401 no token; 403 missing perm; 422 invalid `take`.

## 9. Doc deliverables (this cycle)

### NEW

| File                                                   | Content                                                                                                                                                                                                                                     |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `docs/application/master/README.md`                    | Module index: sub-module table (`exchange-rate`, `user`), module conventions, cross-links.                                                                                                                                                  |
| `docs/application/master/frontend-integration.md`      | Module-level thin FE doc (≤200 lines): path mirror, queryKey naming `["master.user", …]`, per-scope index, auth Bearer note. No Zod/service/hook full code.                                                                                 |
| `docs/application/master/user/README.md`               | BE scope contract §0–9 (meta, scope→endpoint, Mermaid flow, Zod verbatim, routing 200, DB/index no-migration, error catalog, testing, checklist, cross-refs).                                                                               |
| `docs/application/master/user/frontend-integration.md` | BE→FE contract: schema mirror (diff vs BE = empty), endpoint table, **service full code** (`list()` only), queryOptions factory + route loader, READ + TableState hooks. WRITE/ACTION = `N/A (read-only)`. Mermaid select flow, edge cases. |

### UPDATE

| File                                                     | Change                                                                                                                                                                               |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `docs/application/rbac/frontend-integration.md`          | Convention note: user-picker (position-assign) → `master/user` selector, NOT `GET /api/app/users`. Cross-link.                                                                       |
| `docs/application/rbac/position/README.md`               | Note assign-position user-select sources thin `master/user` list; assign handler exists (`position.controller.ts:71`), route not yet wired.                                          |
| `docs/application/rbac/position/frontend-integration.md` | Same cross-link in FE context — user-picker for assign sources `master/user` selector.                                                                                               |
| `docs/application/user/README.md`                        | Boundary note: `/api/app/users` = admin-only heavy list (`requireSystem`), NOT for generic form selection → `master/user`.                                                           |
| `docs/application/user/frontend-integration.md`          | Same boundary note + cross-link.                                                                                                                                                     |
| `docs/postman/erp-mandalika.postman_collection.json`     | Upsert `Master` folder → `User` → `List` item: `GET {{base_url}}/api/app/master/users?search=`, header `Authorization: Bearer {{access_token}}`. Validate JSON, do not rewrite root. |

## 10. SOP Compliance

| Rule (ID)                                                        | Applies?         | How the design satisfies it                                                                                                                                                                             |
| ---------------------------------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Schema 4-pair + Iron Law (R005)                                  | partial          | Read-only list → `Query`+`Response` pair only. `Request*`/`Param*` = N/A (no body, no `:id`). No derived `RequestCreate*`/`RequestUpdate*` exports.                                                     |
| Mutation handler logActivity (R002)                              | N/A              | GET only — no mutations.                                                                                                                                                                                |
| ≥2 mutations → $transaction (R003)                               | N/A              | Read-only.                                                                                                                                                                                              |
| Single mutation try/catch (R007)                                 | N/A              | Read-only.                                                                                                                                                                                              |
| ApiResponse not c.json (R004)                                    | yes              | Controller returns `ApiResponse.sendSuccess(c, data, 200)`.                                                                                                                                             |
| Route default export (R006)                                      | yes              | `user.route.ts` → `export default` Hono instance; mounted in `master.route.ts`.                                                                                                                         |
| DB-isolation — only service touches prisma (D1)                  | yes              | Only `user.service.ts` imports `config/prisma`.                                                                                                                                                         |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | yes              | route→controller→service→schema; approved suffixes; no repository layer; no cross-feature service import; `master:user:read` lives in `lib/permissions.ts` (business-agnostic, no `modules/**` import). |
| Index design (backend-database)                                  | yes              | Reuses existing indexes; spec names the columns; no new migration.                                                                                                                                      |
| Raw SQL safety (backend-service §B)                              | N/A              | Prisma query builder (`where` + relation `select`), no `$queryRaw`.                                                                                                                                     |
| HTTP status codes (backend-controller-routes)                    | yes              | 200 read only.                                                                                                                                                                                          |
| Type safety — no any (backend-type-safety)                       | yes              | DTOs from Zod; Prisma generated types for join; no `any`/`unknown`.                                                                                                                                     |
| Testing — unit + integration (backend-testing)                   | yes (documented) | §8 names service unit (filter/search/paginate) + route integration (200/401/403/422); impl in BE cycle.                                                                                                 |
| Import pipeline (backend-import-pipeline)                        | N/A              | No import.                                                                                                                                                                                              |
| Export CSV (backend-export-csv)                                  | N/A              | No export.                                                                                                                                                                                              |

## 11. Open questions

None. Naming (`MasterUser`), access (`master:user:read`), filter (ACTIVE + non-restricted), and scope (docs only) are locked.

## 12. Cross-references

- `docs/application/master/exchange-rate/README.md` — sibling scope (master pattern reference).
- `docs/application/user/README.md` — heavy admin list (boundary).
- `docs/application/rbac/position/README.md` — first consumer (position-assign).
- `docs/CONVENTIONS.md`, `docs/ERROR_HANDLING.md`, `docs/AUTH.md` — global contracts.
- `docs/conventions/sop-design-rules.md` — SOP gate source.

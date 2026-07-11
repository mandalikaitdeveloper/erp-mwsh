# RBAC Module

Module manajemen RBAC berbasis `Division + Position`. Permission keys dikontrol developer via `src/lib/permissions.ts`; admin assign keys ke Position; token PASETO embed `perms: string[]` dari `position.permissions` saat login — zero DB query di runtime.

**Base path**: `/api/app/rbac`
**Source**: `src/modules/application/rbac/`
**Routes aggregator**: `rbac.routes.ts` (mengelompokkan sub-modul di bawah `/api/app/rbac`)
**Frontend integration**: [frontend-integration.md](./frontend-integration.md) — schema mirror, service, hooks, component map untuk seluruh sub-modul `rbac`.

---

## Sub-modul

| Sub  | Mount path                       | Source                                          | Status      | Dok                              |
| :--- | :------------------------------- | :---------------------------------------------- | :---------- | :------------------------------- |
| Division | `/api/app/rbac/divisions`   | `src/modules/application/rbac/division`       | 🚧 WIP    | [division/README.md](./division/README.md) |
| Position | `/api/app/rbac/positions`   | `src/modules/application/rbac/position`       | 🚧 WIP    | [position/README.md](./position/README.md) |
| Permission | `/api/app/rbac/permissions` | `src/modules/application/rbac/permission`     | 🚧 WIP    | [permission/README.md](./permission/README.md) |

---

## Konvensi modul rbac

- **Layer SOP**: schema (Zod) → service (Prisma + transaksi) → controller (Hono Context) → routes (Hono). Lihat [CONVENTIONS.md](../../CONVENTIONS.md).
- **Type safety**: tidak boleh ada `any`/`unknown` implisit. Cast `as` hanya untuk principal token `c.get("user")` (di-set authMiddleware) / payload tervalidasi `getValidated<DTO>(c, ...)`.
- **Cache**: Tidak ada caching external; permission list di-load in-memory dari file TypeScript.
- **Error handling**: lempar `AppError(status, message)`. Tangkap `Prisma.PrismaClientKnownRequestError` kode `P2002` / `P2003` / `P2025` dan kembalikan 400 Bad Request untuk duplikasi (P2002).
- **Soft delete**: Ya, menggunakan `deleted_at` dengan check referential data anak di dalam database transaction sebelum update.
- **Export**: N/A.

---

## Frontend integration (singkat)

Frontend modul `RBAC` mirror struktur backend:

- Module folder: `app/src/app/(application)/rbac/`
- Components: `app/src/components/pages/rbac/`
- Schema/Service/Hooks: di folder `features/` masing-masing sub-module (leaf-prefix naming).

**Detail lengkap** (path mirror, schema mirror per scope, service registry, hooks registry, component map, end-to-end flow): lihat [frontend-integration.md](./frontend-integration.md). SOP canonical FE: [frontend-dev-flow](../../../../../.claude/skills/frontend-dev-flow/SKILL.md).

---

## Cross-link

- Frontend integration: [./frontend-integration.md](./frontend-integration.md)
- Postman collection: [`api/docs/postman/erp-mandalika.postman_collection.json`](../../postman/erp-mandalika.postman_collection.json) — folder `RBAC`.
- Arsitektur: [ARCHITECTURE.md](../../ARCHITECTURE.md)
- Database schema: [DATABASE.md](../../DATABASE.md)

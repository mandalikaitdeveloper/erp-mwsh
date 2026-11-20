import type { Prisma } from "@prisma/client";
import { WAREHOUSE_READ_BASE, parseWarehouseReadKey } from "@erp/shared/rbac/scoped-keys";
import type { RequestUser } from "../../../types/index.js";

// Row scope of the Warehouse feature (docs/modules/warehouse/access-scope, BR1-BR3, BR13).
// `all`: a system position or a holder of `warehouse:read`. Otherwise only the slugs of the actor's
// `warehouse:read:<slug>` keys. A malformed key such as `warehouse:read:*` yields no slug (AC22).
export type WarehouseScope = { all: true } | { all: false; slugs: string[] };

// Default of the write functions `update`, `softDelete`, `restore`: other tracks' tests call them without a scope.
// The controller always passes the actor's scope; the route tests prove it (AC7). `list` and `detail` have no default.
export const ALL_WAREHOUSES: WarehouseScope = { all: true };

export const resolveWarehouseScope = (user: Pick<RequestUser, "is_system" | "perms">): WarehouseScope => {
    if (user.is_system || user.perms.includes(WAREHOUSE_READ_BASE)) return { all: true };
    const slugs = new Set<string>();
    for (const key of user.perms) {
        const slug = parseWarehouseReadKey(key);
        if (slug) slugs.add(slug);
    }
    return { all: false, slugs: [...slugs] };
};

/** The `where` part that limits a Warehouse query to the scope. Combine it with `AND`, never by spread: it uses the `slug` key. */
export const warehouseScopeWhere = (scope: WarehouseScope): Prisma.WarehouseWhereInput =>
    scope.all ? {} : { slug: { in: scope.slugs } };

/** One Warehouse by slug, only when it is in the scope. */
export const scopedSlugWhere = (slug: string, scope: WarehouseScope): Prisma.WarehouseWhereInput =>
    ({ AND: [{ slug }, warehouseScopeWhere(scope)] });

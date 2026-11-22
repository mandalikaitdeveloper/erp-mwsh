import type { Prisma } from "@prisma/client";
import { WAREHOUSE_READ_BASE, parseWarehouseReadKey } from "@erp/shared/rbac/scoped-keys";
import type { RequestUser } from "../../../types/index.js";

// Row scope of the Warehouse feature (docs/modules/warehouse/access-scope, BR1-BR3, BR13).
// `all`: a system position or a holder of `warehouse:read`. Otherwise only the slugs of the actor's
// `warehouse:read:<slug>` keys. A malformed key such as `warehouse:read:*` yields no slug (AC22).
export type WarehouseScope = { all: true } | { all: false; slugs: string[] };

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

/**
 * The system Warehouse "Dalam Perjalanan" (stock_role IN_TRANSIT, ADR 0009) is invisible and read-only to users:
 * readers never return it, every write on it answers 404, and no write can create one.
 */
export const NOT_SYSTEM_WAREHOUSE = { stock_role: { not: "IN_TRANSIT" } } satisfies Prisma.WarehouseWhereInput;

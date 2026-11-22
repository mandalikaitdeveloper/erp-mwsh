import type { Prisma } from "@prisma/client";
import { warehouseScopeOf } from "@erp/shared/rbac/warehouse-access";
import type { RequestUser } from "../../../types/index.js";

// Row scope of the Warehouse feature (docs/modules/warehouse/access-scope, BR1-BR3, BR13).
// `all`: a system position or a holder of `warehouse:read`. Otherwise only the slugs of the actor's
// `warehouse:read:<slug>` keys. A malformed key such as `warehouse:read:*` yields no slug (AC22).
export type WarehouseScope = { all: true } | { all: false; slugs: string[] };

// The rule lives in @erp/shared so the transfer service and the Warehouse service share it (transfer N2, A02).
export const resolveWarehouseScope = (user: Pick<RequestUser, "is_system" | "perms">): WarehouseScope =>
    warehouseScopeOf(user.perms, user.is_system);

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

/** Slugs added and removed per side by one relation save (audit, S14). A side not in the request is absent. */
export type SupplyChange = { from?: { added: string[]; removed: string[] }; to?: { added: string[]; removed: string[] } };

// The activity logger cuts a description at 255 characters. The margin leaves room for its "[act-as <email>] " prefix.
const ACTIVITY_BUDGET = 255 - 80;

/**
 * The activity descriptions of one Warehouse update. A save with a relation field names every slug removed (-) before
 * every slug added (+), per side. When the text passes the budget, it goes on in further rows, so no slug is cut (S14).
 */
export const supplyActivityLines = (slug: string, name: string, change: SupplyChange): string[] => {
    const sides = [["dipasok dari", change.from], ["memasok", change.to]] as const;
    const present = sides.flatMap(([label, diff]) => diff ? [{ label, tokens: [...diff.removed.map((s) => `-${s}`), ...diff.added.map((s) => `+${s}`)] }] : []);
    const header = `Warehouse #${slug}: ${name}`;
    if (present.length === 0) return [header];

    // "XX/XX" stands for the counter, which is known after the packing; it is never longer than the real one for under 100 rows.
    const continuation = `Warehouse #${slug}: relasi pasokan (lanjutan XX/XX)`;
    const rows: string[] = [header];
    let tokensInRow = 0;
    const open = (): void => { rows.push(continuation); tokensInRow = 0; };
    for (const { label, tokens } of present) {
        const segment = `; ${label}`;
        rows[rows.length - 1] += segment;
        if (tokens.length === 0) rows[rows.length - 1] += " tanpa perubahan";
        for (const token of tokens) {
            const current = rows[rows.length - 1] ?? "";
            // A row that holds no token yet takes one even when it is long; only the header row may stay without tokens.
            if (current.length + 1 + token.length > ACTIVITY_BUDGET && (tokensInRow > 0 || rows.length === 1)) {
                if (tokensInRow === 0) rows[0] = header; // the header row keeps the name only
                open();
                rows[rows.length - 1] += segment;
            }
            rows[rows.length - 1] += ` ${token}`;
            tokensInRow += 1;
        }
    }
    return rows.map((row, index) => row.replace("XX/XX", `${index + 1}/${rows.length}`));
};

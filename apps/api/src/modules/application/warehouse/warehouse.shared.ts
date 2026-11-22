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
 * every slug added (+), per side. When a row would pass the budget, the text goes on in a further row, so no slug is cut
 * and no row passes the budget (S14). A row is checked before it is changed; a side label never stands alone.
 */
export const supplyActivityLines = (slug: string, name: string, change: SupplyChange): string[] => {
    const header = `Warehouse #${slug}: ${name}`;
    const sides = ([["dipasok dari", change.from], ["memasok", change.to]] as const).flatMap(([label, diff]) =>
        diff ? [{ label, parts: diff.removed.length + diff.added.length === 0 ? ["tanpa perubahan"] : [...diff.removed.map((s) => `-${s}`), ...diff.added.map((s) => `+${s}`)] }] : []);
    if (sides.length === 0) return [header];

    // The counter of a continuation row is known after the packing. The packing counts its longest form, so a row never
    // grows; rows hold their body apart from the prefix, so the Warehouse name is never searched for a placeholder.
    const continuation = (index: number, total: number): string => `Warehouse #${slug}: relasi pasokan (lanjutan ${index}/${total})`;
    const widest = continuation(99, 99);
    type Row = { prefix: string; body: string; labelOpen: boolean };
    const rows: Row[] = [{ prefix: header, body: "", labelOpen: false }];
    for (const { label, parts } of sides) {
        (rows[rows.length - 1] as Row).labelOpen = false;
        for (const part of parts) {
            let row = rows[rows.length - 1] as Row;
            const addition = (r: Row) => `${r.labelOpen ? "" : `; ${label}`} ${part}`;
            // A continuation row with no content takes the part even when it is long: it cannot be made shorter.
            const canClose = row.body !== "" || row === rows[0];
            if (row.prefix.length + row.body.length + addition(row).length > ACTIVITY_BUDGET && canClose) {
                row = { prefix: widest, body: "", labelOpen: false };
                rows.push(row);
            }
            row.body += addition(row);
            row.labelOpen = true;
        }
    }
    return rows.map((row, index) => (index === 0 ? header : continuation(index + 1, rows.length)) + row.body);
};

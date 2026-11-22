import { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { NotFoundError, ValidationError } from "../../../../lib/errors.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import { NOT_SYSTEM_WAREHOUSE, scopedSlugWhere, type WarehouseScope } from "../warehouse.shared.js";
import type { QueryWarehouseStockDTO, ResponseWarehouseStockDTO, WarehouseStockItemType } from "./stock.schema.js";
import { formatPeriodMonth, likePattern, resolvePeriodMonth } from "./stock.utils.js";

// Stock of one Warehouse for one exact period month (access-scope BR8, BR9). Read only.
// The sums run in the database as numeric and come back as text (S12): FG qty is an integer and RM qty has
// two decimals. `toSafeNumber` converts them and fails loudly when a double cannot hold the value exactly.
type ItemRow = Pick<ResponseWarehouseStockDTO["items"][number], "code" | "name" | "updated_at"> & {
    good_txt: string; hold_txt: string; reject_txt: string; total_txt: string;
};
type TotalsRow = { total_good: string; total_hold: string; total_reject: string; total: number };

// A double holds at most 15 significant decimal digits exactly, so more digits could lose cents.
const MAX_EXACT_DIGITS = 15;
function toSafeNumber(text: string): number {
    if (text.replace(/[-.]/g, "").length > MAX_EXACT_DIGITS) {
        throw new Error("Total qty melebihi batas angka aman");
    }
    return Number(text);
}

const ITEM_TYPE_OF_WAREHOUSE = { FINISH_GOODS: "FG", RAW_MATERIAL: "RM" } as const;

// Table, join, and the item columns per item type. Fixed fragments: no user text reaches them.
const SOURCE: Record<WarehouseStockItemType, { from: Prisma.Sql; item: Prisma.Sql; code: Prisma.Sql; name: Prisma.Sql }> = {
    FG: {
        from: Prisma.sql`fg_stocks s JOIN finish_goods i ON i.id = s.fg_id AND i.deleted_at IS NULL`,
        item: Prisma.sql`i.id`,
        code: Prisma.sql`i.code`,
        name: Prisma.sql`i.name`,
    },
    RM: {
        from: Prisma.sql`rm_stocks s JOIN raw_materials i ON i.id = s.rm_id AND i.deleted_at IS NULL`,
        item: Prisma.sql`i.id`,
        // `barcode` is optional on an RM; the slug is the stable fallback code.
        code: Prisma.sql`COALESCE(i.barcode, i.slug)`,
        name: Prisma.sql`i.name`,
    },
};

// D05: sort keys map to fixed columns of the `per_item` CTE.
const SORT: Record<QueryWarehouseStockDTO["sortBy"], Prisma.Sql> = {
    code: Prisma.sql`code`,
    name: Prisma.sql`name`,
    good_qty: Prisma.sql`good_qty`,
    hold_qty: Prisma.sql`hold_qty`,
    reject_qty: Prisma.sql`reject_qty`,
    total_qty: Prisma.sql`total_qty`,
    updated_at: Prisma.sql`updated_at`,
};

const direction = (order: "asc" | "desc") => (order === "desc" ? Prisma.sql`DESC` : Prisma.sql`ASC`);

const defaultItemType = (types: readonly (keyof typeof ITEM_TYPE_OF_WAREHOUSE)[]): WarehouseStockItemType | undefined => {
    const first = types[0];
    return first ? ITEM_TYPE_OF_WAREHOUSE[first] : undefined;
};

export const read = async (
    slug: string,
    query: QueryWarehouseStockDTO,
    scope: WarehouseScope,
): Promise<ResponseWarehouseStockDTO> => {
    // BR4: a Warehouse outside the scope answers like a missing one. A trashed Warehouse has no stock view.
    const warehouse = await prisma.warehouse.findFirst({
        where: { AND: [scopedSlugWhere(slug, scope), { deleted_at: null }, NOT_SYSTEM_WAREHOUSE] },
        select: { id: true, slug: true, name: true, type: true },
    });
    if (!warehouse) throw new NotFoundError("Gudang tidak ditemukan");

    const types = warehouse.type.map((t) => ITEM_TYPE_OF_WAREHOUSE[t]);
    const itemType = query.item_type ?? defaultItemType(warehouse.type);
    if (!itemType || !types.includes(itemType)) {
        throw new ValidationError("Tipe item tidak sesuai dengan tipe gudang", [{ path: ["item_type"], message: "Tipe item tidak sesuai dengan tipe gudang" }]);
    }

    const { skip, take } = GetPagination(query.page, query.take);
    const period = resolvePeriodMonth(query.period_month);
    const source = SOURCE[itemType];

    const conditions: Prisma.Sql[] = [Prisma.sql`s.location_id = ${warehouse.id}`, Prisma.sql`s.period_month = ${period}`];
    if (query.search) {
        const pattern = likePattern(query.search);
        conditions.push(Prisma.sql`(${source.code} ILIKE ${pattern} OR ${source.name} ILIKE ${pattern})`);
    }
    // BR19 (stock documents): hide only zero rows; a negative balance stays visible.
    const having = query.include_zero ? Prisma.empty : Prisma.sql`HAVING SUM(s.qty) <> 0`;
    const perItem = Prisma.sql`
        per_item AS (
            SELECT ${source.item} AS item_id, ${source.code} AS code, ${source.name} AS name,
                   COALESCE(SUM(s.qty) FILTER (WHERE s.stock_condition = 'GOOD'), 0)::numeric AS good_qty,
                   COALESCE(SUM(s.qty) FILTER (WHERE s.stock_condition = 'HOLD'), 0)::numeric AS hold_qty,
                   COALESCE(SUM(s.qty) FILTER (WHERE s.stock_condition = 'REJECT'), 0)::numeric AS reject_qty,
                   COALESCE(SUM(s.qty), 0)::numeric AS total_qty,
                   MAX(s.updated_at) AS updated_at
            FROM ${source.from}
            WHERE ${Prisma.join(conditions, " AND ")}
            GROUP BY ${source.item}, ${source.code}, ${source.name}
            ${having}
        )`;

    const [items, totals] = await Promise.all([
        prisma.$queryRaw<ItemRow[]>`
            WITH ${perItem}
            SELECT code, name, good_qty::text AS good_txt, hold_qty::text AS hold_txt, reject_qty::text AS reject_txt,
                   total_qty::text AS total_txt, updated_at
            FROM per_item
            ORDER BY ${SORT[query.sortBy]} ${direction(query.sortOrder)}, code ASC, item_id ASC
            LIMIT ${take} OFFSET ${skip}
        `,
        prisma.$queryRaw<TotalsRow[]>`
            WITH ${perItem}
            SELECT COALESCE(SUM(good_qty), 0)::text AS total_good,
                   COALESCE(SUM(hold_qty), 0)::text AS total_hold,
                   COALESCE(SUM(reject_qty), 0)::text AS total_reject,
                   COUNT(*)::int AS total
            FROM per_item
        `,
    ]);

    const summary = totals[0];
    const isRm = itemType === "RM";
    return {
        warehouse: { slug: warehouse.slug, name: warehouse.name, type: warehouse.type },
        item_type: itemType,
        period_month: formatPeriodMonth(period),
        totals: {
            total_good: toSafeNumber(summary?.total_good ?? "0"),
            // Only RM has the HOLD condition (BR9).
            total_hold: isRm ? toSafeNumber(summary?.total_hold ?? "0") : null,
            total_reject: toSafeNumber(summary?.total_reject ?? "0"),
        },
        items: items.map((row) => ({
            code: row.code,
            name: row.name,
            good_qty: toSafeNumber(row.good_txt),
            hold_qty: isRm ? toSafeNumber(row.hold_txt) : null,
            reject_qty: toSafeNumber(row.reject_txt),
            total_qty: toSafeNumber(row.total_txt),
            updated_at: row.updated_at,
        })),
        total: summary?.total ?? 0,
        page: query.page,
        take,
    };
};

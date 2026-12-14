import { Prisma } from "@prisma/client";
import type { PurchaseOrderCategoryDTO } from "@erp/shared/enums";
import { escapeLike } from "../../../../lib/sql-like.js";
import { lineItemIdentity } from "../internal/purchase-order.shared.js";
import { PURCHASE_TRACKING_ACTIVE_STATUS } from "./tracking.schema.js";
import { toQty } from "./tracking.shared.js";

// PO Tracking (Production) list query (termin-tracking flow.md → PO Tracking list query, BR22–BR24).
// One CTE of the outstanding PO items, read by two tagged-template statements inside one read snapshot:
// A = the page rows with the production row, B = the totals over every filtered row.
// Only static text and bound parameters: no `$queryRawUnsafe`, no interpolated identifiers.

type Db = Prisma.TransactionClient;

export type ProductionItemFilter = { categories: readonly PurchaseOrderCategoryDTO[]; search: string | undefined };

export type ProductionItemSqlRow = {
    po_slug: string;
    po_number: string | null;
    po_date: Date;
    supplier_slug: string;
    supplier_name: string;
    supplier_source: "LOCAL" | "IMPORT";
    supplier_is_fragrance: boolean;
    item_slug: string;
    // BR26: the item of the line and the line unit with its frozen ratio. The SKU and the name come from the line snapshot.
    catalog_item_id: string;
    item_sku: string;
    item_name: string;
    item_type: "FG" | "RM";
    item_unit_id: number;
    item_unit_name: string;
    line_unit_id: number;
    ratio_n: string;
    ratio_d: string;
    unit: string | null;
    po_status: string;
    net_qty: string;
    shipped_qty: string;
    outstanding_qty: string;
    prod_stage: "WAITING" | "IN_PRODUCTION" | "READY_TO_SHIP" | null;
    prod_planned_start_date: Date | null;
    prod_planned_finish_date: Date | null;
    prod_actual_start_date: Date | null;
    prod_actual_finish_date: Date | null;
    prod_days: number | null;
    prod_check_required: boolean | null;
    prod_blocker_note: string | null;
    prod_revision: number | null;
    prod_updated_by: string | null;
    prod_updated_at: Date | null;
};

export type ProductionItemTotalsRow = {
    item_count: number;
    po_count: number;
    supplier_count: number;
    by_unit: Array<{ unit: string | null; qty: string }> | null;
};

// The category literals are fixed text, never user input: the closed enum picks one of three fragments.
const categorySql = (category: PurchaseOrderCategoryDTO): Prisma.Sql =>
    category === "FRAGRANCE"
        ? Prisma.sql`sup.is_fragrance = true`
        : category === "IMPORT"
            ? Prisma.sql`(sup.is_fragrance = false AND sup.source = 'IMPORT')`
            : Prisma.sql`(sup.is_fragrance = false AND sup.source = 'LOCAL')`;

const outstandingItems = (filter: ProductionItemFilter): Prisma.Sql => {
    const scope = Prisma.join(filter.categories.map(categorySql), " OR ");
    const pattern = filter.search ? `%${escapeLike(filter.search)}%` : null;
    const search = pattern === null
        ? Prisma.empty
        : Prisma.sql`AND (po.po_number ILIKE ${pattern} OR it.rm_code_snapshot ILIKE ${pattern} OR it.rm_name_snapshot ILIKE ${pattern} OR itm.sku ILIKE ${pattern} OR itm.name ILIKE ${pattern})`;
    return Prisma.sql`
        outstanding AS (
            SELECT po.id AS po_id, po.slug AS po_slug, po.po_number, po.po_date, po.status::text AS po_status,
                   sup.id AS supplier_id, sup.slug AS supplier_slug, sup.name AS supplier_name,
                   sup.source::text AS supplier_source, sup.is_fragrance AS supplier_is_fragrance,
                   it.id AS item_id, it.slug AS item_slug, it.created_at AS item_created_at,
                   itm.id AS catalog_item_id, COALESCE(it.rm_code_snapshot, itm.sku) AS item_sku, it.rm_name_snapshot AS item_name,
                   itm.type::text AS item_type, iu.id AS item_unit_id, iu.name AS item_unit_name, lu.id AS line_unit_id,
                   it.item_unit_ratio_n::text AS ratio_n, it.item_unit_ratio_d::text AS ratio_d,
                   COALESCE(it.rm_uom_snapshot, lu.name) AS unit,
                   (it.ordered_qty - it.cancelled_qty) AS net_qty,
                   COALESCE(sh.qty, 0) AS shipped_qty,
                   COALESCE(sh.qty, 0) - (it.ordered_qty - it.cancelled_qty) AS outstanding_qty
            FROM purchase_orders po
            JOIN suppliers sup ON sup.id = po.supplier_id
            JOIN purchase_order_items it ON it.po_id = po.id AND it.item_id IS NOT NULL
            JOIN items itm ON itm.id = it.item_id
            JOIN units lu ON lu.id = it.unit_id
            JOIN units iu ON iu.id = itm.unit_id
            LEFT JOIN LATERAL (
                SELECT SUM(si.quantity) AS qty
                FROM purchase_tracking_shipment_items si
                JOIN purchase_tracking_shipments s ON s.id = si.shipment_id
                WHERE si.po_item_id = it.id AND s.shipped_on IS NOT NULL
            ) sh ON true
            WHERE po.status::text = ANY(${[...PURCHASE_TRACKING_ACTIVE_STATUS]})
              AND (${scope})
              -- BR3: a PO with one old line (no item) never shows, with or without item lines beside it.
              AND NOT EXISTS (SELECT 1 FROM purchase_order_items old_line WHERE old_line.po_id = po.id AND old_line.item_id IS NULL)
              ${search}
              AND COALESCE(sh.qty, 0) < (it.ordered_qty - it.cancelled_qty)
        )`;
};

/** BR26: the item fields of one Delivery production row. The quantity of the item unit follows the net quantity of the line unit. */
export const productionRowItemFields = (row: ProductionItemSqlRow) => {
    const identity = lineItemIdentity(
        { id: row.catalog_item_id, sku: row.item_sku, name: row.item_name, type: row.item_type, unit: { id: row.item_unit_id, name: row.item_unit_name } },
        { id: row.line_unit_id, name: row.unit ?? "" },
        { n: row.ratio_n, d: row.ratio_d },
        new Prisma.Decimal(row.net_qty),
    );
    return {
        item: identity.item,
        unit_id: identity.unit.id,
        item_unit_ratio: identity.item_unit_ratio,
        item_unit: identity.item_unit,
        item_unit_qty: toQty(identity.item_unit_qty),
    };
};

/** Statement A: one page of outstanding items, ordered by PO date, PO id, then the PO item order (BR23). */
export const readProductionItemPage = (db: Db, filter: ProductionItemFilter, window: { skip: number; take: number }): Promise<ProductionItemSqlRow[]> =>
    db.$queryRaw<ProductionItemSqlRow[]>(Prisma.sql`
        WITH ${outstandingItems(filter)}
        SELECT o.po_slug, o.po_number, o.po_date, o.po_status, o.supplier_slug, o.supplier_name, o.supplier_source,
               o.supplier_is_fragrance, o.item_slug, o.catalog_item_id, o.item_sku, o.item_name, o.item_type, o.item_unit_id,
               o.item_unit_name, o.line_unit_id, o.ratio_n, o.ratio_d, o.unit,
               o.net_qty::text AS net_qty, o.shipped_qty::text AS shipped_qty, o.outstanding_qty::text AS outstanding_qty,
               pr.stage::text AS prod_stage, pr.planned_start_date AS prod_planned_start_date,
               pr.planned_finish_date AS prod_planned_finish_date, pr.actual_start_date AS prod_actual_start_date,
               pr.actual_finish_date AS prod_actual_finish_date, pr.production_days AS prod_days,
               pr.check_required AS prod_check_required, pr.blocker_note AS prod_blocker_note,
               pr.revision AS prod_revision, pr.updated_by AS prod_updated_by, pr.updated_at AS prod_updated_at
        FROM outstanding o
        LEFT JOIN purchase_tracking_productions pr ON pr.po_item_id = o.item_id
        ORDER BY o.po_date ASC, o.po_id ASC, o.item_created_at ASC, o.item_slug ASC
        LIMIT ${window.take} OFFSET ${window.skip}`);

/** Statement B: counts and the absolute outstanding per unit over every filtered row (BR24). */
export const readProductionItemTotals = async (db: Db, filter: ProductionItemFilter): Promise<ProductionItemTotalsRow> => {
    const [row] = await db.$queryRaw<ProductionItemTotalsRow[]>(Prisma.sql`
        WITH ${outstandingItems(filter)}
        SELECT (SELECT COUNT(*) FROM outstanding)::int AS item_count,
               (SELECT COUNT(DISTINCT po_id) FROM outstanding)::int AS po_count,
               (SELECT COUNT(DISTINCT supplier_id) FROM outstanding)::int AS supplier_count,
               (SELECT json_agg(json_build_object('unit', t.unit, 'qty', t.qty) ORDER BY t.unit ASC NULLS LAST)
                FROM (SELECT unit, (-SUM(outstanding_qty))::text AS qty FROM outstanding GROUP BY unit) t) AS by_unit`);
    return row ?? { item_count: 0, po_count: 0, supplier_count: 0, by_unit: null };
};

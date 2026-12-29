import { Prisma } from "@prisma/client";
import type { ResponseRecommendationPurchaseTotalsDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";

/**
 * The read behind `GET unit/purchase-totals` (purchase draft-po-management api.md → Purchase totals, BR18, AC33). The caller passes a
 * read-only transaction and the ids of the WOs that the unit holds now (the snapshot state of be-basis). The WO set rule is the one
 * of the Kandidat WO totals (plan N9): an item WO that is APPROVED or holds an allocation of any PO status, also a DRAFT WO of a
 * revision (recommendation BR21, A19). `forecast/` may not import the Purchase code (A02), so the rule is written here.
 * Two statements run for a page, whatever the number of rows (D09): the summary and the page. The ids travel as ONE array parameter.
 */

type Db = Prisma.TransactionClient;

type TotalsRow = {
    work_order_id: number;
    item_id: string;
    sku: string;
    name: string;
    status: string;
    quantity: Prisma.Decimal;
    allocated_qty: Prisma.Decimal;
    remaining_qty: Prisma.Decimal;
    unit_name: string;
};

type SummaryRow = { wo_count: number; fully_allocated_count: number; open_count: number };

/**
 * The WOs of the unit in scope, with the sum of (allocated − cancelled) over every allocation row, any PO status, in the item unit
 * (A24). A WO whose item is deleted is out of scope, as in the Kandidat read.
 */
const scopeSql = (workOrderIds: readonly number[]): Prisma.Sql => Prisma.sql`
    SELECT wo.id AS work_order_id, item.id AS item_id, item.sku, item.name, wo.status::text AS status, wo.quantity,
           COALESCE(SUM(a.allocated_qty - a.cancelled_qty), 0) AS allocated_qty,
           GREATEST(wo.quantity - COALESCE(SUM(a.allocated_qty - a.cancelled_qty), 0), 0) AS remaining_qty,
           u.name AS unit_name
    FROM "rm_work_orders" wo
    JOIN "items" item ON item.id = wo.item_id AND item.deleted_at IS NULL
    JOIN "units" u ON u.id = item.unit_id
    LEFT JOIN "po_work_order_allocations" a ON a.work_order_id = wo.id
    WHERE wo.id = ANY(${[...workOrderIds]}::int[])
    GROUP BY wo.id, item.id, item.sku, item.name, u.name
    HAVING wo.status = 'APPROVED' OR COUNT(a.id) > 0`;

export const loadUnitPurchaseTotals = async (
    db: Db,
    workOrderIds: readonly number[],
    page: number,
    take: number,
): Promise<ResponseRecommendationPurchaseTotalsDTO> => {
    if (workOrderIds.length === 0) {
        return { items: [], total: 0, page, take, summary: { wo_count: 0, fully_allocated_count: 0, open_count: 0 } };
    }
    const scope = scopeSql(workOrderIds);
    const [summary] = await db.$queryRaw<SummaryRow[]>(Prisma.sql`
        SELECT COUNT(*)::int AS wo_count,
               (COUNT(*) FILTER (WHERE remaining_qty = 0))::int AS fully_allocated_count,
               (COUNT(*) FILTER (WHERE remaining_qty > 0))::int AS open_count
        FROM (${scope}) scope`);
    const rows = await db.$queryRaw<TotalsRow[]>(Prisma.sql`
        SELECT * FROM (${scope}) scope
        ORDER BY sku ASC, work_order_id ASC
        LIMIT ${take} OFFSET ${(page - 1) * take}`);
    return {
        items: rows.map((row) => ({
            work_order_id: row.work_order_id,
            item_id: row.item_id,
            sku: row.sku,
            name: row.name,
            status: row.status,
            quantity: new Prisma.Decimal(row.quantity).toNumber(),
            allocated_qty: new Prisma.Decimal(row.allocated_qty).toNumber(),
            remaining_qty: new Prisma.Decimal(row.remaining_qty).toNumber(),
            unit_name: row.unit_name,
        })),
        total: summary!.wo_count,
        page,
        take,
        summary: { wo_count: summary!.wo_count, fully_allocated_count: summary!.fully_allocated_count, open_count: summary!.open_count },
    };
};

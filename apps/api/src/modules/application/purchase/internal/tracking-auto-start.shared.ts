import { Prisma, type PurchaseTrackingProductionStage } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { hashRequest } from "../../../../lib/idempotency.js";
import { addDays, type LockedPurchaseOrderRow } from "./purchase-order.shared.js";

// BR15, BR16, BR30 (termin-tracking S2). The first active payment of an active PO starts production for each waiting PO
// item. It lives in `internal/` so the payment feature can call it without importing the tracking feature (A08, rule S1).

const STARTABLE_PO_STATUSES: readonly LockedPurchaseOrderRow["status"][] = ["ORDERED", "PARTIALLY_RECEIVED"];
const MIN_DAYS = 1;
const MAX_DAYS = 999;

type ProductionSnapshotRow = {
    stage: PurchaseTrackingProductionStage;
    planned_start_date: Date | null;
    planned_finish_date: Date | null;
    production_days: number | null;
    check_required: boolean;
    actual_start_date: Date | null;
    actual_finish_date: Date | null;
    blocker_note: string | null;
    revision: number;
};

const dayText = (value: Date | null): string | null => (value ? value.toISOString().slice(0, 10) : null);

/** Journal snapshot of a production record: calendar dates stay text so the journal never shifts a day. */
export const productionSnapshot = (row: ProductionSnapshotRow, poItemSlug: string): Record<string, string | number | boolean | null> => ({
    // The PO Item slug names the changed record in the read DTOs; older snapshots do not carry it.
    po_item_slug: poItemSlug,
    stage: row.stage,
    planned_start_date: dayText(row.planned_start_date),
    planned_finish_date: dayText(row.planned_finish_date),
    production_days: row.production_days,
    check_required: row.check_required,
    actual_start_date: dayText(row.actual_start_date),
    actual_finish_date: dayText(row.actual_finish_date),
    blocker_note: row.blocker_note,
    revision: row.revision,
});

/**
 * BR16, BR25: round_half_up(avg(actual finish − actual start)) per item for this supplier, over the earlier productions of
 * item lines of the same `item_id`. An old `rm_id` line is never read (BR3). One grouped query over the item ids.
 */
const historicalDaysByItem = async (tx: Prisma.TransactionClient, supplierId: number, itemIds: readonly string[]): Promise<Map<string, number>> => {
    const rows = await tx.$queryRaw<Array<{ item_id: string; days: number }>>(Prisma.sql`
        SELECT poi.item_id AS item_id, ROUND(AVG(tp.actual_finish_date - tp.actual_start_date))::int AS days
        FROM purchase_tracking_productions tp
        JOIN purchase_order_items poi ON poi.id = tp.po_item_id
        JOIN purchase_orders po ON po.id = tp.po_id
        WHERE po.supplier_id = ${supplierId}
          AND poi.item_id IN (${Prisma.join(itemIds)})
          AND tp.actual_start_date IS NOT NULL
          AND tp.actual_finish_date IS NOT NULL
        GROUP BY poi.item_id
    `);
    return new Map(rows.filter((row) => row.days >= MIN_DAYS && row.days <= MAX_DAYS).map((row) => [row.item_id, row.days]));
};

/**
 * Starts production for the waiting items of a PO. The caller runs it inside the payment transaction, under the PO row
 * lock, only for a new payment of a PO that had no ACTIVE payment before. It never throws a business error; a database
 * error rolls back the payment too. Returns the number of started rows.
 *
 * Reads: one query for the items with their production rows, one grouped query for the history. Writes: one `createMany`
 * for the new rows, one update per existing row, one `createMany` for the change rows (N3).
 */
export async function startProductionOnFirstPayment(
    tx: Prisma.TransactionClient,
    input: {
        po: Pick<LockedPurchaseOrderRow, "id" | "supplier_id" | "status">;
        payment: { slug: string; paid_on: Date };
        actor: { id: string; email: string };
    },
): Promise<number> {
    const { po, payment, actor } = input;
    if (!STARTABLE_PO_STATUSES.includes(po.status)) return 0;
    // BR25: item lines only; an old `rm_id` line is neither started nor read (BR3).
    const items = (await tx.purchaseOrderItem.findMany({
        where: { po_id: po.id, item_id: { not: null } },
        select: { id: true, slug: true, item_id: true, ordered_qty: true, cancelled_qty: true, tracking_production: true, tracking_production_batches: { orderBy: { batch_no: "asc" } } },
        orderBy: { id: "asc" },
    })).flatMap(({ item_id, ...line }) => (item_id === null ? [] : [{ ...line, item_id }]));
    // A18: net quantity above 0. BR15: no row, or a WAITING row with no actual start. A row that already has an actual
    // finish is not waiting: an actual start on the payment date could pass its finish and break the CHECK (D13).
    const candidates = items.filter((item) => {
        if (!item.ordered_qty.minus(item.cancelled_qty).greaterThan(0)) return false;
        // Production batches (PB-BR4): an item with two or more batches, or with a batch that already started, is left as it is.
        const [only, ...rest] = item.tracking_production_batches;
        if (rest.length > 0 || (only !== undefined && (only.stage !== "WAITING" || only.actual_start_date !== null || only.actual_finish_date !== null))) return false;
        const row = item.tracking_production;
        return row === null || (row.stage === "WAITING" && row.actual_start_date === null && row.actual_finish_date === null);
    });
    if (candidates.length === 0) return 0;
    const history = await historicalDaysByItem(tx, po.supplier_id, [...new Set(candidates.map((item) => item.item_id))]);

    const started = candidates.map((item) => {
        const days = history.get(item.item_id) ?? null;
        return {
            item,
            values: {
                stage: "IN_PRODUCTION" as const,
                planned_start_date: payment.paid_on,
                actual_start_date: payment.paid_on,
                production_days: days,
                planned_finish_date: days === null ? null : addDays(payment.paid_on, days),
                check_required: true,
                updated_by: actor.email,
            },
        };
    });
    const fresh = started.filter(({ item }) => item.tracking_production === null);
    const existing = started.filter(({ item }) => item.tracking_production !== null);
    const created = await tx.purchaseTrackingProduction.createManyAndReturn({
        data: fresh.map(({ item, values }) => ({ ...values, po_id: po.id, po_item_id: item.id, created_by: actor.email })),
    });
    const updated = await Promise.all(existing.map(({ item, values }) =>
        tx.purchaseTrackingProduction.update({ where: { id: item.tracking_production!.id }, data: { ...values, revision: { increment: 1 } } })));
    const rowByItem = new Map([...created, ...updated].map((row) => [row.po_item_id, row]));
    // PB-BR4: the first payment gives each started item batch 1 of the whole net quantity (a waiting batch 1 is started in place).
    const withBatch = started.filter(({ item }) => item.tracking_production_batches.length === 1);
    const withoutBatch = started.filter(({ item }) => item.tracking_production_batches.length === 0);
    await tx.purchaseTrackingProductionBatch.createMany({
        data: withoutBatch.map(({ item, values }) => ({
            ...values,
            slug: `pbt-${randomUUID()}`,
            po_id: po.id,
            po_item_id: item.id,
            batch_no: 1,
            quantity: item.ordered_qty.minus(item.cancelled_qty),
            created_by: actor.email,
        })),
    });
    await Promise.all(withBatch.map(({ item, values }) =>
        tx.purchaseTrackingProductionBatch.update({ where: { id: item.tracking_production_batches[0]!.id }, data: { ...values, revision: { increment: 1 } } })));
    await tx.purchaseTrackingChange.createMany({
        data: started.map(({ item }) => {
            const row = rowByItem.get(item.id)!;
            const after = productionSnapshot(row, item.slug);
            return {
                po_id: po.id,
                target: "PRODUCTION",
                target_id: row.id,
                operation: "AUTO_START",
                idempotency_key: randomUUID(),
                request_hash: hashRequest({ action: "AUTO_START", payment_slug: payment.slug, po_item_id: item.id }),
                actor_id: actor.id,
                created_by: actor.email,
                reason: null,
                before: item.tracking_production ? productionSnapshot(item.tracking_production, item.slug) : Prisma.DbNull,
                after,
                response: after,
            };
        }),
    });
    return started.length;
}

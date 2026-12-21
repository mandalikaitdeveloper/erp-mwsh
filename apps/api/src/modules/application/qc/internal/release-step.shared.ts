import { Prisma, type PrismaClient } from "@prisma/client";
import { AppError, BadRequestError } from "../../../../lib/errors.js";
import { lockItemStockWarehouse, readItemStockBalances } from "../../../../lib/item-stock-ledger.js";
import { assertWarehouseNotFrozen } from "../../../../lib/stock-lock.js";
import { directEntry, directTargets, itemQtyOfLine } from "./direct-stock.shared.js";
import { postQcLotStock } from "./qc-item-stock.shared.js";
import { lockItemLotsWithIncomings, qcItemLineSelect, stateInvalid, writeAuditEvents, type QCClient } from "./qc.shared.js";

// The release step of lot-release (flow.md -> Release step, BR5, BR22). It moves each received lot without an active decision
// from its destination to HOLD in Gudang QC, in the item ledger (back-merge BR2, AC12). The item of the lot decides the stock key
// (BR13: no FG pair). `scripts/release-qc-lots.ts` runs it by hand after the deploy, once per deployment.

/** MOVED and KEPT are final: an audit event stores them. A WAITING lot has no event, so a later run takes it. */
export type ReleaseResult = "MOVED" | "KEPT" | "WAITING";
export type ReleaseRow = { lot_id: string; lot_code: string; incoming_number: string; item_name: string; warehouse_name: string; qty: number; result: ReleaseResult; reason: string | null };

const KEPT_SHORT = "Stok gudang tujuan kurang dari jumlah lot";
const QC_ROLE_CHANGED = "Gudang QC lot bukan lagi gudang QC";

const ACTOR = { id: "release-qc-lots", email: "release-qc-lots" };
const TX_OPTIONS = { maxWait: 10_000, timeout: 30_000 };

/** A lot of BR5 that no earlier run ended. The move reads it again under the lot lock. A row without an item is not read (old RM key). */
const CANDIDATE = {
    stock_place: "DESTINATION",
    item_id: { not: null },
    receive_corrections: { none: {} },
    decisions: { none: { corrections: { none: {} } } },
    audit_events: { none: { event_type: "LOT_PLACE_DECIDED" } },
} satisfies Prisma.QCLotWhereInput;

const messageOf = (error: unknown): string => {
    if (error instanceof AppError) return error.message;
    throw error;
};

const stockKey = (itemId: string, warehouseId: string): string => `${itemId}|${warehouseId}`;

/** The refusal message per Warehouse with an active stock opname, in one read (D09). `assertWarehouseNotFrozen` of `lib/stock-lock.ts` has no map form. */
async function frozenWarehouses(db: Pick<PrismaClient, "$queryRaw">, warehouseIds: readonly string[]): Promise<Map<string, string>> {
    const ids = [...new Set(warehouseIds)].sort();
    if (ids.length === 0) return new Map();
    const rows = await db.$queryRaw<Array<{ warehouse_id: string; document_number: string; warehouse_name: string }>>`
        SELECT so.warehouse_id, so.document_number, w.name AS warehouse_name
        FROM stock_opnames so
        JOIN warehouses w ON w.id = so.warehouse_id
        WHERE so.warehouse_id IN (${Prisma.join(ids)})
          AND so.status IN ('COUNTING'::"StockOpnameStatus", 'COUNTED'::"StockOpnameStatus", 'WAITING_APPROVAL'::"StockOpnameStatus")
        ORDER BY so.document_number
    `;
    const messages = new Map<string, string>();
    for (const row of rows) {
        if (messages.has(row.warehouse_id)) continue;
        messages.set(row.warehouse_id, `${row.warehouse_name} sedang stock opname ${row.document_number}. Posting stok ditolak sampai opname diposting atau dibatalkan.`);
    }
    return messages;
}

/** The GOOD that a posting can take per item and destination: the live balance without its reservation (the ledger keeps qty above reserved_qty). */
async function freeGood(db: PrismaClient, keys: ReadonlyArray<{ item_id: string; warehouse_id: string }>): Promise<Map<string, Prisma.Decimal>> {
    const rows = await readItemStockBalances(db, keys.map((key) => ({ ...key, stock_condition: "GOOD" as const })));
    return new Map(rows.map((row) => [stockKey(row.item_id, row.warehouse_id ?? ""), Prisma.Decimal.max(new Prisma.Decimal(row.qty).minus(row.reserved_qty), 0)]));
}

/** What the step would do with each lot now, in the order of the step. It only reads. */
export async function planRelease(db: PrismaClient): Promise<ReleaseRow[]> {
    const lots = await db.qCLot.findMany({
        where: CANDIDATE,
        orderBy: [{ created_at: "asc" }, { id: "asc" }],
        select: {
            id: true, lot_code: true, item_id: true, hold_qty: true, destination_warehouse_id: true, qc_warehouse_id: true, incoming: { select: { incoming_number: true } },
            incoming_item: { select: { po_item: { select: qcItemLineSelect } } },
        },
    });
    const rows = lots.map((lot) => ({ lot, item_id: lot.item_id ?? "", location_id: lot.destination_warehouse_id ?? "" }));
    const warehouseIds = rows.flatMap((row) => [row.location_id, row.lot.qc_warehouse_id]);
    const [warehouses, frozen, free] = await Promise.all([
        db.warehouse.findMany({ where: { id: { in: warehouseIds } }, select: { id: true, name: true, stock_role: true } }),
        frozenWarehouses(db, warehouseIds),
        freeGood(db, rows.map((row) => ({ item_id: row.item_id, warehouse_id: row.location_id }))),
    ]);
    const warehouseById = new Map(warehouses.map((warehouse) => [warehouse.id, warehouse]));
    return rows.map(({ lot, ...place }): ReleaseRow => {
        const line = lot.incoming_item?.po_item;
        const key = stockKey(place.item_id, place.location_id);
        // The ledger takes the quantity in the item unit (lot quantity × the frozen line factor).
        const left = (free.get(key) ?? new Prisma.Decimal(0)).minus(line ? itemQtyOfLine(line, lot.hold_qty, []) : lot.hold_qty);
        const opname = frozen.get(place.location_id) ?? frozen.get(lot.qc_warehouse_id);
        // The refusals stand in the order of the move.
        const outcome = (): Pick<ReleaseRow, "result" | "reason"> => {
            if (warehouseById.get(lot.qc_warehouse_id)?.stock_role !== "QC_INCOMING") return { result: "WAITING", reason: QC_ROLE_CHANGED };
            if (opname) return { result: "WAITING", reason: opname };
            if (left.isNegative()) return { result: "KEPT", reason: KEPT_SHORT };
            // The next lot of the same item and warehouse finds only the rest.
            free.set(key, left);
            return { result: "MOVED", reason: null };
        };
        return {
            lot_id: lot.id, lot_code: lot.lot_code, incoming_number: lot.incoming.incoming_number, item_name: line?.item?.name ?? "-",
            warehouse_name: warehouseById.get(place.location_id)?.name ?? "-", qty: lot.hold_qty.toNumber(), ...outcome(),
        };
    });
}

type Outcome = Pick<ReleaseRow, "result" | "reason"> & { qty: number };

/** Decides one lot under the locks of a decision: Incoming, lot, then warehouses. Null when it is no longer a lot of BR5. */
async function releaseLot(tx: QCClient, lotId: string): Promise<Outcome | null> {
    const [lot] = await lockItemLotsWithIncomings(tx, [lotId]);
    if (!lot || await tx.qCLot.count({ where: { id: lotId, ...CANDIDATE } }) === 0) return null;
    const qty = lot.hold_qty;
    const target = directTargets([lot]).get(lot.id)!;
    const destinationId = target.warehouse_id;
    const roles = new Map<string, string | null>();
    for (const id of [destinationId, lot.qc_warehouse_id].sort()) roles.set(id, (await lockItemStockWarehouse(tx, id))?.stock_role ?? null);
    if (roles.get(lot.qc_warehouse_id) !== "QC_INCOMING") throw stateInvalid(QC_ROLE_CHANGED);
    // Before any final result: a lot in a warehouse under stock opname waits (flow.md, Release step 5).
    await assertWarehouseNotFrozen(tx, [destinationId, lot.qc_warehouse_id]);

    const finish = async (result: "MOVED" | "KEPT", reason: string | null, postingGroupId: string | null = null): Promise<Outcome> => {
        await writeAuditEvents(tx, [{
            event_type: "LOT_PLACE_DECIDED", owner: { incoming_id: lot.incoming_id }, actor: ACTOR, lot_id: lot.id, posting_group_id: postingGroupId,
            payload: { result, reason, qty: qty.toFixed(2) },
        }]);
        return { result, reason, qty: qty.toNumber() };
    };

    // A lot that was counted as 0 has no stock to move, only its place.
    let postingGroupId: string | null = null;
    if (!qty.isZero()) {
        try {
            const posting = await postQcLotStock(tx, [
                directEntry(lot.id, target, "GOOD", qty.negated()),
                directEntry(lot.id, { warehouse_id: lot.qc_warehouse_id }, "HOLD", qty),
            ], { actor: ACTOR.email, reason: `QC release ${lot.lot_code} ke Gudang QC` });
            postingGroupId = posting.posting_group_id;
        } catch (error) {
            // The ledger checks every balance before its first write, so this transaction can still store the result.
            if (error instanceof BadRequestError && error.code === "STOCK_INSUFFICIENT") return finish("KEPT", KEPT_SHORT);
            throw error;
        }
    }
    await tx.qCLot.update({ where: { id: lot.id }, data: { stock_place: "QC_WAREHOUSE", version: { increment: 1 } } });
    return finish("MOVED", null, postingGroupId);
}

/**
 * Runs the step for the lots of a plan, each in its own transaction, so a failure keeps the finished lots. It leaves out a lot
 * that QC decided after the plan. Any refusal of the application makes the lot WAITING. A second run is safe.
 */
export async function applyRelease(db: PrismaClient, plan: readonly ReleaseRow[]): Promise<ReleaseRow[]> {
    const done: ReleaseRow[] = [];
    for (const row of plan) {
        const outcome = await db.$transaction((tx) => releaseLot(tx, row.lot_id), TX_OPTIONS)
            .catch((error: unknown): Outcome => ({ result: "WAITING", reason: messageOf(error), qty: row.qty }));
        if (outcome) done.push({ ...row, ...outcome });
    }
    return done;
}

/** Old lots with GOOD in Gudang QC and no destination: a Penyerahan cannot take them (flow.md, Release step 1). */
export const listGoodWithoutDestination = (db: PrismaClient): Promise<Array<{ lot_code: string; good_qty: Prisma.Decimal }>> =>
    db.qCLot.findMany({
        where: { stock_place: "QC_WAREHOUSE", destination_warehouse_id: null, good_qty: { gt: 0 } },
        orderBy: { lot_code: "asc" }, select: { lot_code: true, good_qty: true },
    });

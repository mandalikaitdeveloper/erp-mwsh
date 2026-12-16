import { Prisma, type PrismaClient } from "@prisma/client";
import { AppError, BadRequestError } from "../../../../lib/errors.js";
import { assertWarehouseNotFrozen, lockStockWarehouse, postStockEntries } from "../../../../lib/stock-ledger.js";
import { directEntry, storedFgs } from "./direct-stock.shared.js";
import { LOT_FG_DELETED_MESSAGE } from "./fg-pair.shared.js";
import { destinationTargets, ledgerEntry } from "./goods-issue.shared.js";
import { lockLotsWithIncomings, serverBusinessDate, stateInvalid, writeAuditEvents, type QCClient } from "./qc.shared.js";

// The release step of lot-release (flow.md -> Release step, BR5, BR22). It moves each received lot without an active decision
// from its destination to HOLD in Gudang QC. `scripts/release-qc-lots.ts` runs it by hand after the deploy, once per deployment.

/** MOVED and KEPT are final: an audit event stores them. A WAITING lot has no event, so a later run takes it. */
export type ReleaseResult = "MOVED" | "KEPT" | "WAITING";
export type ReleaseRow = { lot_id: string; lot_code: string; incoming_number: string; item_name: string; warehouse_name: string; qty: number; result: ReleaseResult; reason: string | null };

const KEPT_SHORT = "Stok gudang tujuan kurang dari jumlah lot";
const KEPT_PAIR = "FG pasangan sekarang berbeda dari FG saat terima";

const ACTOR = { id: "release-qc-lots", email: "release-qc-lots" };
const TX_OPTIONS = { maxWait: 10_000, timeout: 30_000 };

/** A lot of BR5 that no earlier run ended. The move reads it again under the lot lock. */
const CANDIDATE = {
    stock_place: "DESTINATION",
    receive_corrections: { none: {} },
    decisions: { none: { corrections: { none: {} } } },
    audit_events: { none: { event_type: "LOT_PLACE_DECIDED" } },
} satisfies Prisma.QCLotWhereInput;

const messageOf = (error: unknown): string => {
    if (error instanceof AppError) return error.message;
    throw error;
};

/** The warehouses under a stock opname, with the message of the ledger. */
async function frozenWarehouses(db: PrismaClient, warehouseIds: readonly string[]): Promise<Map<string, string>> {
    const unique = [...new Set(warehouseIds)];
    const messages = await Promise.all(unique.map((id) => assertWarehouseNotFrozen(db, [id]).then(() => null, messageOf)));
    return new Map(unique.flatMap((id, index) => messages[index] ? [[id, messages[index]] as const] : []));
}

type StockKey = { entity_id: string; location_id: string };
const stockKey = ({ entity_id, location_id }: StockKey): string => `${entity_id}|${location_id}`;

/** The GOOD that a posting of this month can take per item and warehouse. The ledger keeps the later months above zero too. */
async function freeGood(db: PrismaClient, keys: { rm: readonly StockKey[]; fg: readonly StockKey[] }): Promise<Map<string, Prisma.Decimal>> {
    const { period } = serverBusinessDate();
    const query = (rows: readonly StockKey[]) => ({
        stock_condition: "GOOD" as const, location_id: { in: rows.map((row) => row.location_id) },
    });
    const orderBy = { period_month: "asc" } as const;
    const [rmRows, fgRows] = await Promise.all([
        db.rMStock.findMany({ where: { rm_id: { in: keys.rm.map((row) => row.entity_id) }, ...query(keys.rm) }, orderBy, select: { rm_id: true, location_id: true, period_month: true, qty: true } }),
        db.fGStock.findMany({ where: { fg_id: { in: keys.fg.map((row) => row.entity_id) }, ...query(keys.fg) }, orderBy, select: { fg_id: true, location_id: true, period_month: true, qty: true } }),
    ]);
    const free = new Map<string, Prisma.Decimal>();
    for (const row of [...rmRows.map(({ rm_id, ...rest }) => ({ entity_id: rm_id, ...rest })), ...fgRows.map(({ fg_id, ...rest }) => ({ entity_id: fg_id, ...rest }))]) {
        const key = stockKey(row);
        const qty = new Prisma.Decimal(row.qty);
        // Up to this month the newest row counts. After it, the lowest one does.
        const known = free.get(key);
        free.set(key, row.period_month <= period || known === undefined ? qty : Prisma.Decimal.min(known, qty));
    }
    return free;
}

/** What the step would do with each lot now, in the order of the step. It only reads. */
export async function planRelease(db: PrismaClient): Promise<ReleaseRow[]> {
    const lots = await db.qCLot.findMany({
        where: CANDIDATE,
        orderBy: [{ created_at: "asc" }, { id: "asc" }],
        select: {
            id: true, lot_code: true, rm_id: true, hold_qty: true, destination_warehouse_id: true, incoming: { select: { incoming_number: true } },
            receipt_item: { select: { stock_movement: { select: { entity_id: true } } } },
            incoming_item: { select: { destination_kind: true, po_item: { select: { rm: { select: { name: true, paired_fg_id: true } } } } } },
        },
    });
    const rows = lots.map((lot) => {
        const isFg = lot.incoming_item.destination_kind === "FG";
        return { lot, isFg, location_id: lot.destination_warehouse_id ?? "", entity_id: isFg ? lot.receipt_item.stock_movement?.entity_id ?? "" : lot.rm_id };
    });
    const fgRows = rows.filter((row) => row.isFg);
    const [warehouses, frozen, free, activeFgs] = await Promise.all([
        db.warehouse.findMany({ where: { id: { in: rows.map((row) => row.location_id) } }, select: { id: true, name: true } }),
        frozenWarehouses(db, rows.map((row) => row.location_id)),
        freeGood(db, { rm: rows.filter((row) => !row.isFg), fg: fgRows }),
        db.finishGood.findMany({ where: { id: { in: fgRows.map((row) => row.entity_id) }, deleted_at: null }, select: { id: true } }),
    ]);
    const warehouseNames = new Map(warehouses.map((warehouse) => [warehouse.id, warehouse.name]));
    const activeFgIds = new Set(activeFgs.map((fg) => fg.id));
    return rows.map(({ lot, isFg, ...place }): ReleaseRow => {
        const rm = lot.incoming_item.po_item.rm;
        const key = stockKey(place);
        const left = (free.get(key) ?? new Prisma.Decimal(0)).minus(lot.hold_qty);
        const opname = frozen.get(place.location_id);
        const outcome = (): Pick<ReleaseRow, "result" | "reason"> => {
            if (opname) return { result: "WAITING", reason: opname };
            if (isFg && !activeFgIds.has(place.entity_id)) return { result: "WAITING", reason: LOT_FG_DELETED_MESSAGE };
            if (isFg && rm?.paired_fg_id !== place.entity_id) return { result: "KEPT", reason: KEPT_PAIR };
            if (left.isNegative()) return { result: "KEPT", reason: KEPT_SHORT };
            // The next lot of the same item and warehouse finds only the rest.
            free.set(key, left);
            return { result: "MOVED", reason: null };
        };
        return {
            lot_id: lot.id, lot_code: lot.lot_code, incoming_number: lot.incoming.incoming_number, item_name: rm?.name ?? "-",
            warehouse_name: warehouseNames.get(place.location_id) ?? "-", qty: lot.hold_qty.toNumber(), ...outcome(),
        };
    });
}

type Outcome = Pick<ReleaseRow, "result" | "reason"> & { qty: number };

/** Decides one lot under the locks of a decision: Incoming, lot, then warehouses. Null when it is no longer a lot of BR5. */
async function releaseLot(tx: QCClient, lotId: string): Promise<Outcome | null> {
    const [lot] = await lockLotsWithIncomings(tx, [lotId]);
    if (!lot || await tx.qCLot.count({ where: { id: lotId, ...CANDIDATE } }) === 0) return null;
    const qty = lot.hold_qty;
    const target = (await destinationTargets(tx, [lot])).get(lot.id)!;
    const roles = new Map<string, string | null>();
    for (const id of [target.location_id, lot.qc_warehouse_id].sort()) roles.set(id, await lockStockWarehouse(tx, id));
    if (roles.get(lot.qc_warehouse_id) !== "QC_INCOMING") throw stateInvalid("Gudang QC lot bukan lagi gudang QC");
    // Before any final result: a lot in a warehouse under stock opname waits (flow.md, Release step 5).
    await assertWarehouseNotFrozen(tx, [target.location_id, lot.qc_warehouse_id]);

    const finish = async (result: "MOVED" | "KEPT", reason: string | null, postingGroupId: string | null = null): Promise<Outcome> => {
        await writeAuditEvents(tx, [{
            event_type: "LOT_PLACE_DECIDED", owner: { incoming_id: lot.incoming_id }, actor: ACTOR, lot_id: lot.id, posting_group_id: postingGroupId,
            payload: { result, reason, qty: qty.toFixed(2), ...(result === "MOVED" && storedFgs(new Map([[lot.id, target]]))) },
        }]);
        return { result, reason, qty: qty.toNumber() };
    };

    if (target.kind === "FG") {
        const rm = await tx.rawMaterial.findUniqueOrThrow({ where: { id: lot.rm_id }, select: { paired_fg_id: true } });
        if (rm.paired_fg_id !== target.entity_id) return finish("KEPT", KEPT_PAIR);
    }
    // A lot that was counted as 0 has no stock to move, only its place.
    const postingGroupId = qty.isZero() ? null : crypto.randomUUID();
    if (postingGroupId) {
        const { period } = serverBusinessDate();
        try {
            await postStockEntries(tx, [directEntry(target, "GOOD", period, qty.negated()), ledgerEntry(lot, "HOLD", period, qty, new Map())], {
                posting_group_id: postingGroupId, actor: ACTOR.email, reason: `QC release ${lot.lot_code} ke Gudang QC`,
            });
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

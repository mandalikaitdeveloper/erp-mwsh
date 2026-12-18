import { createHash } from "node:crypto";
import { Prisma, type WarehouseStockRole } from "@prisma/client";
import { ConflictError } from "./errors.js";

// Stock write locks shared by every stock writer: the Warehouse and outlet locks, the opname freeze guard, and the
// idempotency request hash. The ledgers (lib/item-stock-ledger.ts) own the balance writes; this file owns no balance.

/*
 * Lock order for every stock posting. Every path takes the locks in this order:
 *   1. domain and document locks (PO, condition document row, document-number advisory lock, the stock-document
 *      key lock, the integration client row FOR NO KEY UPDATE of a client save);
 *   2. the warehouse row: FOR SHARE by each writer that checks stock_role (lockStockWarehouse),
 *      FOR UPDATE by a stock_role change (warehouse.service update); the outlet row: FOR SHARE by each
 *      writer that checks the integration client of the outlet (lockOutletsForStockWrite), FOR UPDATE by a
 *      client save that changes it, by an outlet delete, and by an outlet update (the code lock, BR20);
 *   3. the item rows FOR UPDATE;
 *   4. the balance rows.
 * A writer reads stock_role only after its share lock; the role change checks stock history only after its
 * update lock. So a role change and a posting to the same warehouse never both commit (review r1 F2).
 */

/** Takes the shared warehouse lock and returns the committed stock_role; null when the location is not a warehouse. */
export async function lockStockWarehouse(tx: Prisma.TransactionClient, locationId: string): Promise<WarehouseStockRole | null> {
    const [row] = await tx.$queryRaw<Array<{ stock_role: WarehouseStockRole }>>`
        SELECT stock_role FROM warehouses WHERE id = ${locationId} FOR SHARE
    `;
    return row?.stock_role ?? null;
}

// Outlets that an integration client writes stock at (docs/modules/integration/stock-document BR4, BR6, BR20).
// The outlet lock is level 2 of the lock order above, like the warehouse lock: call it before any item row lock.

// BR6: ERP FG adjust and reject refuse an outlet that an integration client writes. The error lives in
// lib/integration-managed-location.ts (S11, N4, A03): the callers import it from there.

/**
 * Locks the outlet rows FOR SHARE in id order, then answers the active client id per outlet (null = free).
 * An id that is not an outlet (a warehouse) is absent from the map.
 * Two statements on purpose: under READ COMMITTED a statement that waited on a row lock still reads other
 * tables from its start snapshot, so a joined read would miss an assignment that a save ended meanwhile.
 */
export async function lockOutletsForStockWrite(tx: Prisma.TransactionClient, outletIds: string[]): Promise<Map<string, string | null>> {
    const ids = [...new Set(outletIds)].sort();
    if (ids.length === 0) return new Map();
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM outlets WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR SHARE
    `;
    if (locked.length === 0) return new Map();
    const active = await tx.$queryRaw<Array<{ outlet_id: string; client_id: string }>>`
        SELECT outlet_id, client_id FROM integration_stock_locations
        WHERE outlet_id IN (${Prisma.join(locked.map((row) => row.id))}) AND removed_at IS NULL
    `;
    const clientByOutlet = new Map(active.map((row) => [row.outlet_id, row.client_id]));
    return new Map(locked.map((row) => [row.id, clientByOutlet.get(row.id) ?? null]));
}

const compareText = (left: string, right: string) => (left < right ? -1 : left > right ? 1 : 0);

/**
 * Freeze guard (BR9): a Warehouse with an active stock opname refuses every posting except the opname's own.
 * One read for the distinct locations (D09). Call it after the Warehouse lock of the writer: "Mulai hitung"
 * holds a stronger lock while it inserts the active row, so a writer either committed before the snapshot
 * or sees the row here. An outlet id matches no opname row and passes.
 */
export async function assertWarehouseNotFrozen(tx: Prisma.TransactionClient, locationIds: string[], ownOpnameId?: string): Promise<void> {
    const locations = [...new Set(locationIds)].sort(compareText);
    if (locations.length === 0) return;
    const own = ownOpnameId === undefined ? Prisma.empty : Prisma.sql`AND so.id <>${ownOpnameId}::uuid`;
    const [frozen] = await tx.$queryRaw<Array<{ document_number: string; warehouse_name: string }>>`
        SELECT so.document_number, w.name AS warehouse_name
        FROM stock_opnames so
        JOIN warehouses w ON w.id = so.warehouse_id
        WHERE so.warehouse_id IN (${Prisma.join(locations)})
          AND so.status IN ('COUNTING'::"StockOpnameStatus", 'COUNTED'::"StockOpnameStatus", 'WAITING_APPROVAL'::"StockOpnameStatus")
          ${own}
        ORDER BY so.document_number
        LIMIT 1
    `;
    if (frozen) {
        throw new ConflictError(
            `${frozen.warehouse_name} sedang stock opname ${frozen.document_number}. Posting stok ditolak sampai opname diposting atau dibatalkan.`,
            "STOCK_WAREHOUSE_FROZEN",
        );
    }
}

// SHA-256 of a canonical payload (keys sorted) for idempotency request_hash columns.
export function stockRequestHash(payload: Record<string, string | number | boolean | null>): string {
    const canonical = JSON.stringify(Object.keys(payload).sort().map((key) => [key, payload[key]]));
    return createHash("sha256").update(canonical).digest("hex");
}

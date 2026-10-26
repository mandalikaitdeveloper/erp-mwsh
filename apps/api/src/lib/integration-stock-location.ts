import { Prisma } from "@prisma/client";
import { ConflictError } from "./errors.js";

// Outlets that an integration client writes stock at (docs/modules/integration/stock-document BR4, BR6).
// Lock level 2 of the stock lock order in lib/stock-ledger.ts: call it before any FG row lock.

// BR6: ERP FG adjust and reject refuse an outlet that an integration client writes.
export const integrationManagedLocationError = () =>
    new ConflictError("Stok outlet ini dikelola client integrasi. Ubah stok lewat dokumen stok client.", "STOCK_LOCATION_INTEGRATION_MANAGED");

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

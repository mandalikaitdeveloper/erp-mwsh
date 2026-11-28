import { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { BadRequestError, ConflictError, NotFoundError, ValidationError } from "../../../../lib/errors.js";
import { NOT_SYSTEM_WAREHOUSE, scopedSlugWhere, type WarehouseScope } from "../warehouse.shared.js";
import * as warehouseService from "../warehouse.service.js";
import type { ResponseWarehouseDTO } from "../warehouse.schema.js";

// Outlet supply save of Detail Gudang (ux-flow BR8-BR12, flow.md → Outlet supply save, Lock order).
// Lock order: Warehouse FOR SHARE, then the Outlet rows FOR UPDATE in one sorted statement (D14).

// BR10: an Outlet holds at most 20 supplying Warehouses; this save refuses the twenty-first (docs/modules/warehouse/ux-flow BR10).
const MAX_SUPPLIERS_PER_OUTLET = 20;
// Outlet links one Warehouse can hold; above the cap the save refuses (D10, S22). Same bound as the Warehouse supply save.
const MAX_OUTLET_LINKS = 1000;
// A save that finds a moved Outlet set rolls back and locks again. Above this count it gives up (same bound as the supply save).
const MAX_ATTEMPTS = 3;
// SEC-5 (S22): all attempts together get one budget of 45 s. Each attempt's transaction timeout is the time left of it.
// A connection wait is at most 10 s, so the last attempt ends by 45 s + 10 s = 55 s, below the 60 s request timeout (app.ts).
const SAVE_BUDGET_MS = 45_000;
const CONNECTION_WAIT_MS = 10_000;

// primaried: the Outlets where this Warehouse became priority 1 by "Jadikan utama" (BR25). An Outlet already at priority 1 is not listed.
export type OutletSupplyChange = { added: string[]; removed: string[]; primaried: string[] };
export type OutletSupplySaved = { data: ResponseWarehouseDTO; change: OutletSupplyChange };

const invalid = (message: string): BadRequestError => new BadRequestError(message, "WAREHOUSE_OUTLET_SUPPLY_INVALID");

class OutletLockSetStale extends Error {}

const OUTLET_SELECT = { id: true, slug: true, name: true, deleted_at: true } satisfies Prisma.OutletSelect;
type OutletRow = Prisma.OutletGetPayload<{ select: typeof OUTLET_SELECT }>;

// The active Outlets that this Warehouse supplies now (a link to a trashed Outlet is not part of the list).
const activeOutletIdsOf = async (tx: Prisma.TransactionClient, warehouseId: string): Promise<string[]> => {
    const links = await tx.outletWarehouse.findMany({
        where:  { warehouse_id: warehouseId, outlet: { deleted_at: null } },
        select: { outlet_id: true },
        take:   MAX_OUTLET_LINKS + 1,
    });
    if (links.length > MAX_OUTLET_LINKS) throw new ConflictError("Gudang punya terlalu banyak relasi outlet untuk diubah");
    return links.map((l) => l.outlet_id);
};

// The rows of the touched Outlets in their old order: priority, then Warehouse name, then slug (the integration read order).
const rowsOfOutlets = (tx: Prisma.TransactionClient, outletIds: string[]) =>
    tx.outletWarehouse.findMany({
        where:   { outlet_id: { in: outletIds } },
        orderBy: [{ priority: "asc" }, { warehouse: { name: "asc" } }, { warehouse: { slug: "asc" } }],
        select:  { outlet_id: true, warehouse_id: true },
    });

// One save of the Outlet supply of one Warehouse, in one transaction (flow.md steps 1-7).
const applyOutletSupplies = async (
    tx: Prisma.TransactionClient,
    warehouseId: string,
    outletSlugs: string[],
    primarySlugs: string[],
): Promise<OutletSupplyChange> => {
    // Step 1: the Warehouse FOR SHARE lock blocks a soft delete and a type change of this Warehouse (flow.md).
    await tx.$queryRaw`SELECT id FROM warehouses WHERE id = ${warehouseId} FOR SHARE`;
    const warehouse = await tx.warehouse.findUnique({ where: { id: warehouseId }, select: { name: true, type: true, deleted_at: true } });
    if (!warehouse) throw new NotFoundError("Gudang tidak ditemukan");
    if (warehouse.deleted_at) throw invalid(`Gudang ${warehouse.name} ada di trash.`);
    if (!warehouse.type.includes("FINISH_GOODS")) throw invalid(`Gudang ${warehouse.name} bukan gudang Finished Goods.`);

    // Step 2: resolve the requested Outlets in one query. A missing Outlet refuses the save.
    const requested = await tx.outlet.findMany({ where: { slug: { in: outletSlugs } }, select: OUTLET_SELECT });
    const missing = outletSlugs.filter((s) => !requested.some((o) => o.slug === s));
    if (missing.length > 0) throw invalid(`Outlet tidak ditemukan atau sudah dihapus: ${missing.join(", ")}`);

    // The lock set: the requested Outlets and the Outlets linked now. Both are locked before any row is written.
    const linkedBefore = await activeOutletIdsOf(tx, warehouseId);
    const lockIds = [...new Set([...requested.map((o) => o.id), ...linkedBefore])];
    if (lockIds.length > 0) {
        // Step 4: the touched Outlet rows FOR UPDATE in sorted id order (ORDER BY in the statement), one statement (D14, BR12).
        await tx.$queryRaw`SELECT id FROM outlets WHERE id IN (${Prisma.join(lockIds)}) ORDER BY id FOR UPDATE`;
    }
    const outlets: OutletRow[] = lockIds.length > 0
        ? await tx.outlet.findMany({ where: { id: { in: lockIds } }, select: OUTLET_SELECT })
        : [];
    const byId = new Map(outlets.map((o) => [o.id, o]));

    // Step 5: the links read after the lock. A link to an Outlet outside the lock set means another save moved the list.
    const linkedAfter = await activeOutletIdsOf(tx, warehouseId);
    if (linkedAfter.some((id) => !byId.has(id))) throw new OutletLockSetStale();

    // A requested Outlet with no row after the lock (hard-deleted meanwhile) or with deleted_at set is gone.
    const gone = requested.filter((o) => {
        const row = byId.get(o.id);
        return !row || row.deleted_at !== null;
    });
    if (gone.length > 0) throw invalid(`Outlet tidak ditemukan atau sudah dihapus: ${gone.map((o) => o.slug).join(", ")}`);

    // Every id in linkedAfter is in byId (checked above). The guard keeps the read typed without a non-null assertion.
    const rowOf = (id: string): OutletRow => {
        const row = byId.get(id);
        if (!row) throw new OutletLockSetStale();
        return row;
    };

    // Step 3: added = next − current, removed = current − next (computed on the locked state).
    const nextIds = new Set(requested.map((o) => o.id));
    const currentIds = new Set(linkedAfter);
    const addedIds = [...nextIds].filter((id) => !currentIds.has(id));
    const removedIds = [...currentIds].filter((id) => !nextIds.has(id));
    const change: OutletSupplyChange = {
        added:     addedIds.map((id) => rowOf(id).slug),
        removed:   removedIds.map((id) => rowOf(id).slug),
        primaried: [],
    };
    // BR25: the primary Outlets. Each one is in `requested`, so each one is in the lock set.
    const primaryIds = new Set(requested.filter((o) => primarySlugs.includes(o.slug)).map((o) => o.id));
    const readIds = [...new Set([...addedIds, ...removedIds, ...primaryIds])];
    if (readIds.length === 0) return change;

    // Step 5 (BR10): refuse a removal that leaves 0 Warehouses and an addition that makes 21, naming each Outlet.
    const rows = await rowsOfOutlets(tx, readIds);
    const oldOrder = new Map<string, string[]>();
    for (const id of readIds) oldOrder.set(id, []);
    for (const row of rows) oldOrder.get(row.outlet_id)!.push(row.warehouse_id);

    // BR25: a primary Outlet that already has this Warehouse at priority 1 is a no-op (not touched).
    const reorderedIds = [...primaryIds].filter((id) => !addedIds.includes(id) && oldOrder.get(id)![0] !== warehouseId);
    change.primaried = reorderedIds.map((id) => rowOf(id).slug);
    const touched = [...addedIds, ...removedIds, ...reorderedIds];
    if (touched.length === 0) return change;

    const problems: string[] = [];
    for (const id of removedIds) {
        const remaining = oldOrder.get(id)!.filter((wid) => wid !== warehouseId);
        if (remaining.length === 0) problems.push(`Outlet ${rowOf(id).name} hanya disuplai gudang ini. Tambahkan outlet ini di Detail Gudang lain lebih dulu, lalu lepas dari gudang ini.`);
    }
    for (const id of addedIds) {
        if (oldOrder.get(id)!.length + 1 > MAX_SUPPLIERS_PER_OUTLET) {
            problems.push(`Outlet ${rowOf(id).name} sudah punya ${MAX_SUPPLIERS_PER_OUTLET} gudang pemasok.`);
        }
    }
    if (problems.length > 0) throw invalid([...new Set(problems)].join("; "));

    // Step 6: the next list of each touched Outlet, then one rewrite of all of them (no query inside a loop, D09).
    // BR25: a primary Outlet puts this Warehouse first; the other Warehouses keep their old order after it.
    const nextRows: Prisma.OutletWarehouseCreateManyInput[] = [];
    for (const id of touched) {
        const kept = oldOrder.get(id)!.filter((wid) => wid !== warehouseId);
        let list: string[] = kept;
        if (primaryIds.has(id)) list = [warehouseId, ...kept];
        else if (addedIds.includes(id)) list = [...kept, warehouseId];
        list.forEach((wid, idx) => nextRows.push({ outlet_id: id, warehouse_id: wid, priority: idx + 1 }));
    }
    await tx.outletWarehouse.deleteMany({ where: { outlet_id: { in: touched } } });
    await tx.outletWarehouse.createMany({ data: nextRows });
    return change;
};

// Saves the full next set of Outlets of one Warehouse (api.md, PUT /:slug/outlet-supplies). The route checks the permissions.
// primarySlugs: the Outlets where this Warehouse becomes priority 1 (BR25). Each must be in outletSlugs (422).
export const saveOutletSupplies = async (
    slug: string,
    outletSlugs: string[],
    scope: WarehouseScope,
    primarySlugs: string[] = [],
): Promise<OutletSupplySaved> => {
    if (primarySlugs.some((s) => !outletSlugs.includes(s))) {
        throw new ValidationError("Outlet utama harus termasuk outlet yang dipilih");
    }
    const existing = await prisma.warehouse.findFirst({
        where:  { ...scopedSlugWhere(slug, scope), ...NOT_SYSTEM_WAREHOUSE },
        select: { id: true },
    });
    if (!existing) throw new NotFoundError("Gudang tidak ditemukan");

    const startedAt = Date.now();
    let change: OutletSupplyChange = { added: [], removed: [], primaried: [] };
    for (let attempt = 1; ; attempt += 1) {
        const remainingMs = SAVE_BUDGET_MS - (Date.now() - startedAt);
        if (remainingMs <= 0) throw new ConflictError("Relasi outlet sedang berubah, coba lagi");
        try {
            change = await prisma.$transaction(
                (tx) => applyOutletSupplies(tx, existing.id, outletSlugs, primarySlugs),
                { maxWait: CONNECTION_WAIT_MS, timeout: remainingMs },
            );
            break;
        } catch (err) {
            if (!(err instanceof OutletLockSetStale)) throw err;
            if (attempt >= MAX_ATTEMPTS) throw new ConflictError("Relasi outlet sedang berubah, coba lagi");
        }
    }
    return { data: await warehouseService.detail(slug, scope), change };
};

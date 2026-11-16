import { Prisma, type PrismaClient } from "@prisma/client";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { DEFAULT_RM_Z_VALUE } from "@erp/shared/inventory/rm/rm.schema";
import { SUPPLIER_CATEGORY, takeDomainLock } from "../../../../../../lib/locks.js";
import { generateUniqueFGSlugs } from "../../../../../../lib/fg-slug.js";
import type { ImportMode, RMImportPreviewRow } from "../import.schema.js";
import type { ItemActor, ItemRoleFlags } from "../../../shared/item-access.shared.js";
import { PRODEV_OPEN_FG_MESSAGE, findOpenProdevMemberFgIds } from "../../../shared/prodev-member.shared.js";
import {
    IMPORT_ROW_MESSAGE,
    decideImportRow,
    lockImportTargets,
    matchImportRows,
    readFragranceLinkedItems,
    type ImportTarget,
} from "../../../shared/item-import.shared.js";

export function chunkArray<T>(arr: T[], size: number): T[][] {
    const chunks: T[][] = [];
    for (let i = 0; i < arr.length; i += size) {
        chunks.push(arr.slice(i, i + size));
    }
    return chunks;
}

/** A saved row with the roles before and after it, for the sheet jobs (IM20). */
export type UpsertedRM = {
    id: string;
    sku: string;
    op: "insert" | "update";
    revived?: boolean;
    role_added?: boolean;
    before?: ItemRoleFlags;
    after?: ItemRoleFlags;
};

type BulkDbClient = PrismaClient | Prisma.TransactionClient;
type TxClient = Prisma.TransactionClient;

const FRAGRANCE_FORBIDDEN = "Tidak memiliki akses untuk mengubah material ini.";
const NO_ROLE: ItemRoleFlags = { fg_role: false, rm_role: false };

// WHY: PO's lockDraftResources locks Supplier before RM. The later multi-row
// INSERT INTO supplier_materials (bulkUpsertSupplierMaterials) implicitly takes
// a FOR KEY SHARE lock on its referenced supplier row via the FK constraint —
// if the item were locked first, that implicit lock would invert PO's order and
// deadlock against a concurrent createDraft. Lock suppliers first here too.
async function lockSuppliers(db: BulkDbClient, supplierIds: readonly number[]): Promise<void> {
    const sortedIds = [...new Set(supplierIds)].sort((a, b) => a - b);
    if (sortedIds.length === 0) return;
    await db.$queryRaw<Array<{ id: number }>>`
        SELECT id FROM suppliers
        WHERE id IN (${Prisma.join(sortedIds)})
        ORDER BY id
        FOR UPDATE
    `;
}

export type SkippedRMRow = { sku: string; reason: string };

export type BulkUpsertRMResult = {
    upserted:      UpsertedRM[];
    skipped:       number;
    restored:      number;
    chunkWarnings: string[];
};

type PlannedUpdate = { row: RMImportPreviewRow; target: ImportTarget; addRole: boolean; revive: boolean; after: ItemRoleFlags; skuChange: boolean };

/**
 * RM import of one chunk on the item master (plan T6). Lock order (D14, flow.md#locks): the supplier
 * domain lock and supplier rows, then every matched item in one sorted statement (IM4), then the roles
 * read after the lock. Each row is decided with decideImportRow (AB6, AB10, AB18), then the data guards
 * run (IM12 Prodev, IM19 fragrance, IM1a SKU lock), and each new SKU is reserved (IM1). A refused row is
 * skipped with its reason; the other rows save. No old table is written (IM16).
 */
export async function bulkUpsertRawMaterials(
    db: TxClient,
    chunk: RMImportPreviewRow[],
    mode: ImportMode,
    categoryMap: Record<string, number>,
    unitMap: Record<string, number>,
    actor: ItemActor,
    supplierMap: Record<string, number> = {},
): Promise<BulkUpsertRMResult> {
    const skippedRows: SkippedRMRow[] = [];
    const result = (upserted: UpsertedRM[]): BulkUpsertRMResult => ({
        upserted,
        skipped: skippedRows.length,
        restored: upserted.filter((row) => row.revived).length,
        chunkWarnings: [
            ...skippedRows.map((row) => `Baris SKU ${row.sku} dilewati: ${row.reason}`),
            ...upserted.filter((row) => row.revived).map((row) => `Raw material "${row.sku}" dipulihkan dari trash`),
            ...upserted.filter((row) => row.role_added).map((row) => `Raw material "${row.sku}": peran RM ditambahkan`),
        ],
    });
    if (chunk.length === 0) return result([]);

    const supplierIdOf = (row: RMImportPreviewRow) => (row.supplier != null ? supplierMap[row.supplier] : undefined);
    const supplierIds = [...new Set(chunk.flatMap((row) => supplierIdOf(row) ?? []))];
    // BR18: the first statement of the worker chunk transaction. A chunk with a supplier rewrites the preferred link.
    if (supplierIds.length > 0) await takeDomainLock(db, SUPPLIER_CATEGORY);
    await lockSuppliers(db, supplierIds);

    const idOf = await matchImportRows(db, chunk, "RM");
    const targets = await lockImportTargets(db, chunk.flatMap((row) => idOf(row) ?? []));

    const creates: RMImportPreviewRow[] = [];
    const updates: PlannedUpdate[] = [];
    for (const row of chunk) {
        const id = idOf(row);
        const target = id ? targets.get(id) : undefined;
        if (row.slug && !target) {
            skippedRows.push({ sku: row.sku, reason: "SLUG tidak dikenal" });
            continue;
        }
        const skuChange = target !== undefined && target.sku !== row.sku;
        if (skuChange && target.fg_row) {
            skippedRows.push({ sku: row.sku, reason: IMPORT_ROW_MESSAGE.skuLocked });
            continue;
        }
        const decision = decideImportRow("RM", target, mode, actor, {
            name: row.name,
            category_id: categoryMap[row.category] ?? null,
            unit_id: unitMap[row.unit] ?? null,
            is_others: row.is_others,
        });
        if (decision.kind === "create") creates.push(row);
        else if (decision.kind === "update") updates.push({ row, ...decision, skuChange });
        else skippedRows.push({ sku: row.sku, reason: decision.reason });
    }

    // IM19: an actor without fragrance access writes no item with a fragrance link and links no fragrance supplier.
    const canFragrance = actor.can(PERMISSIONS.supplier.fragranceRead);
    const fragranceSuppliers = canFragrance || supplierIds.length === 0
        ? new Set<number>()
        : new Set((await db.supplier.findMany({ where: { id: { in: supplierIds }, is_fragrance: true }, select: { id: true } })).map((s) => s.id));
    const fragranceItems = canFragrance ? new Set<string>() : await readFragranceLinkedItems(db, updates.map((plan) => plan.target.id));
    // IM12: a Prodev member stays FG-only, so an import cannot add the RM role to an open member.
    const openProdev = await findOpenProdevMemberFgIds(db, updates.filter((plan) => plan.addRole).map((plan) => plan.target.id));
    const usesFragranceSupplier = (row: RMImportPreviewRow) => fragranceSuppliers.has(supplierIdOf(row) ?? -1);

    const allowedCreates = creates.filter((row) => {
        if (!usesFragranceSupplier(row)) return true;
        skippedRows.push({ sku: row.sku, reason: FRAGRANCE_FORBIDDEN });
        return false;
    });
    const allowedUpdates = updates.filter((plan) => {
        const reason = fragranceItems.has(plan.target.id) || usesFragranceSupplier(plan.row)
            ? FRAGRANCE_FORBIDDEN
            : plan.addRole && openProdev.has(plan.target.id) ? PRODEV_OPEN_FG_MESSAGE : null;
        if (reason) skippedRows.push({ sku: plan.row.sku, reason });
        return reason === null;
    });

    // IM1: reserve the SKU of each new item and each SKU change; a reserved SKU skips its row.
    const newIds = new Map(allowedCreates.map((row) => [row.sku, crypto.randomUUID()]));
    const toReserve = [
        ...allowedCreates.map((row) => ({ sku: row.sku, id: newIds.get(row.sku)! })),
        ...allowedUpdates.filter((plan) => plan.skuChange).map((plan) => ({ sku: plan.row.sku, id: plan.target.id })),
    ];
    const reserved = toReserve.length === 0 ? new Set<string>() : new Set((await db.$queryRaw<Array<{ sku: string }>>`
        INSERT INTO item_sku_registry (sku, item_id)
        SELECT * FROM unnest(${toReserve.map((row) => row.sku)}::text[], ${toReserve.map((row) => row.id)}::text[])
        ON CONFLICT (sku) DO NOTHING
        RETURNING sku
    `).map((row) => row.sku));
    const keepReserved = <T>(sku: string, needsReservation: boolean, value: T): T[] => {
        if (!needsReservation || reserved.has(sku)) return [value];
        skippedRows.push({ sku, reason: IMPORT_ROW_MESSAGE.skuTaken });
        return [];
    };
    const finalCreates = allowedCreates.flatMap((row) => keepReserved(row.sku, true, row));
    const finalUpdates = allowedUpdates.flatMap((plan) => keepReserved(plan.row.sku, plan.skuChange, plan));

    const inserted = await insertItems(db, finalCreates, newIds, categoryMap, unitMap, actor.email);
    const updated = await updateItems(db, finalUpdates, categoryMap, unitMap, actor.email);
    const upserted = [...inserted, ...updated];
    if (upserted.length === 0) return result([]);

    const rowBySku = new Map(chunk.map((row) => [row.sku, row]));
    // The RM role row: created, re-activated (removed_at = NULL, IM6), or updated.
    const detailValues = upserted.map((item) => Prisma.sql`(${item.id}, ${rowBySku.get(item.sku)!.min_stock}::numeric, (NOW() AT TIME ZONE 'UTC'), (NOW() AT TIME ZONE 'UTC'))`);
    await db.$executeRaw`
        INSERT INTO raw_material_details (item_id, min_stock, created_at, updated_at)
        VALUES ${Prisma.join(detailValues)}
        ON CONFLICT (item_id) DO UPDATE SET
            min_stock  = EXCLUDED.min_stock,
            removed_at = NULL,
            updated_at = (NOW() AT TIME ZONE 'UTC')
    `;
    // A new RM role gets its forecast parameter row with the default z value, as the role endpoint does (T5).
    const newRoleIds = upserted.filter((item) => item.op === "insert" || item.role_added).map((item) => item.id);
    if (newRoleIds.length > 0) {
        await db.$executeRaw`
            INSERT INTO raw_material_forecast_params (rm_id, z_value, created_at, updated_at)
            SELECT id, ${DEFAULT_RM_Z_VALUE}, (NOW() AT TIME ZONE 'UTC'), (NOW() AT TIME ZONE 'UTC') FROM unnest(${newRoleIds}::text[]) AS n(id)
            ON CONFLICT (rm_id) DO NOTHING
        `;
    }
    return result(upserted);
}

const insertItems = async (
    db: TxClient,
    rows: RMImportPreviewRow[],
    ids: Map<string, string>,
    categoryMap: Record<string, number>,
    unitMap: Record<string, number>,
    actorEmail: string,
): Promise<UpsertedRM[]> => {
    if (rows.length === 0) return [];
    // IM21: a new slug skips every item slug and every legacy slug.
    const slugs = await generateUniqueFGSlugs(db, rows.map((row) => row.name));
    const values = rows.map((row, index) => Prisma.sql`(
        ${ids.get(row.sku)!}, ${row.sku}, ${slugs[index]!}, ${row.name}, ${categoryMap[row.category] ?? null}::int,
        ${unitMap[row.unit] ?? null}::int, ${row.is_others ?? false}, ${actorEmail}, (NOW() AT TIME ZONE 'UTC'), (NOW() AT TIME ZONE 'UTC')
    )`);
    await db.$executeRaw`
        INSERT INTO items (id, sku, slug, name, category_id, unit_id, is_others, updated_by, created_at, updated_at)
        VALUES ${Prisma.join(values)}
    `;
    return rows.map((row) => ({
        id: ids.get(row.sku)!,
        sku: row.sku,
        op: "insert" as const,
        before: NO_ROLE,
        after: { fg_role: false, rm_role: true },
    }));
};

/** Shared fields (and an allowed SKU change) of matched items; a revived item leaves Trash. */
const updateItems = async (
    db: TxClient,
    plans: PlannedUpdate[],
    categoryMap: Record<string, number>,
    unitMap: Record<string, number>,
    actorEmail: string,
): Promise<UpsertedRM[]> => {
    if (plans.length === 0) return [];
    const values = plans.map(({ row, target }) => Prisma.sql`(
        ${target.id}, ${row.sku}, ${row.name}, ${categoryMap[row.category] ?? null}::int, ${unitMap[row.unit] ?? null}::int,
        ${row.is_others ?? null}::boolean, ${actorEmail}
    )`);
    await db.$executeRaw`
        UPDATE items SET
            sku         = v.sku,
            name        = v.name,
            category_id = v.category_id,
            unit_id     = v.unit_id,
            is_others   = COALESCE(v.is_others, items.is_others),
            updated_by  = v.updated_by,
            updated_at  = (NOW() AT TIME ZONE 'UTC'),
            deleted_at  = NULL
        FROM (VALUES ${Prisma.join(values)}) AS v(id, sku, name, category_id, unit_id, is_others, updated_by)
        WHERE items.id = v.id
    `;
    return plans.map(({ row, target, addRole, revive, after }) => ({
        id: target.id,
        sku: row.sku,
        op: "update" as const,
        revived: revive,
        role_added: addRole,
        before: { fg_role: target.fg_role, rm_role: target.rm_role },
        after,
    }));
};

export async function bulkUpsertSupplierMaterials(
    db: PrismaClient | Prisma.TransactionClient,
    upserted: UpsertedRM[],
    chunk: RMImportPreviewRow[],
    supplierMap: Record<string, number>,
): Promise<void> {
    if (upserted.length === 0) return;

    const rowMap = new Map(chunk.map((r) => [r.sku, r]));

    // Only process upserted rows that have a supplier
    const withSupplier = upserted.filter((u) => {
        const row = rowMap.get(u.sku);
        return row?.supplier != null && supplierMap[row.supplier] != null;
    });

    if (withSupplier.length === 0) return;

    const itemIds = [...new Set(withSupplier.map((u) => u.id))].sort();

    // WHY: PO locks every item first and then every SupplierMaterial in this exact order; the item rows
    // are already locked by bulkUpsertRawMaterials (or inserted in this transaction).
    await db.$queryRaw<Array<{ id: number }>>`
        SELECT id FROM supplier_materials
        WHERE raw_material_id IN (${Prisma.join(itemIds)})
        ORDER BY raw_material_id, id
        FOR UPDATE
    `;

    // Reset is_preferred for all supplier materials of these items
    await db.$executeRaw`
        UPDATE supplier_materials
        SET is_preferred = FALSE
        WHERE raw_material_id IN (${Prisma.join(itemIds)})
    `;

    // BR5: the file has no CURRENCY column. A new link takes the supplier
    // currency; an existing link keeps its stored currency, so the conflict
    // update does not set it.
    const now = new Date();
    const smValues = withSupplier.map((u) => {
        const row = rowMap.get(u.sku)!;
        const supplierId = supplierMap[row.supplier!]!;
        return Prisma.sql`(
            ${supplierId},
            ${u.id},
            ${row.price},
            (SELECT s.currency FROM suppliers s WHERE s.id = ${supplierId}),
            ${row.min_buy},
            ${row.lead_time},
            TRUE,
            ${now},
            ${now}
        )`;
    });

    await db.$executeRaw`
        INSERT INTO supplier_materials
            (supplier_id, raw_material_id, unit_price, currency, min_buy, lead_time, is_preferred, created_at, updated_at)
        VALUES ${Prisma.join(smValues)}
        ON CONFLICT (supplier_id, raw_material_id) DO UPDATE SET
            unit_price   = EXCLUDED.unit_price,
            min_buy      = EXCLUDED.min_buy,
            lead_time    = EXCLUDED.lead_time,
            is_preferred = TRUE,
            updated_at   = NOW() AT TIME ZONE 'UTC'
    `;
}

// z_value lives on raw_material_forecast_params (1:1 via rm_id); a row is only touched when the import
// cell was filled in, the same "only if present" contract the RM form uses (rm.service.ts).
export async function bulkUpsertRMForecastParams(
    db: PrismaClient | Prisma.TransactionClient,
    upserted: UpsertedRM[],
    chunk: RMImportPreviewRow[],
): Promise<void> {
    if (upserted.length === 0) return;

    const rowMap = new Map(chunk.map((r) => [r.sku, r]));

    const withZValue = upserted.filter((u) => rowMap.get(u.sku)?.z_value != null);
    if (withZValue.length === 0) return;

    const now = new Date();
    const paramValues = withZValue.map((u) => Prisma.sql`(${u.id}, ${rowMap.get(u.sku)!.z_value}, ${now}, ${now})`);

    await db.$executeRaw`
        INSERT INTO raw_material_forecast_params (rm_id, z_value, created_at, updated_at)
        VALUES ${Prisma.join(paramValues)}
        ON CONFLICT (rm_id) DO UPDATE SET
            z_value    = EXCLUDED.z_value,
            updated_at = NOW() AT TIME ZONE 'UTC'
    `;
}

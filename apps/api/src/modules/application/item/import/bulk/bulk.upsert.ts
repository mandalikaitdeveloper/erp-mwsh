import type { Prisma } from "@prisma/client";
import { findOpenProdevMembers, prodevManagedReason, type OpenProdevMembership } from "../../../../../lib/recipe-write.js";
import { normalizeSlug } from "../../../../../lib/utils/normalize-slug.js";
import { findOrCreateItemCategories } from "../../category/category.service.js";
import type { ItemTypeValue } from "../../item.service.js";
import { usedComponentIds } from "../../item-recipe-usage.service.js";
import { noSupplierAccess, type SupplierReadAccess } from "../../item-supplier.service.js";
import { classifyImportRow, SKU_TAKEN_MESSAGE, UNIT_CONVERSION_BASE_MESSAGE } from "../import-classify.shared.js";
import { forecastRowError } from "../import-forecast.shared.js";
import { purchaseRowError } from "../import-purchase.shared.js";
import type { ItemImportMode, ItemImportRecord } from "../import.schema.js";
import { lockBatchGroups, readStoredGroups, writeBatchForecast } from "./bulk.forecast.shared.js";
import {
    assertItemBatchFence, guardItemBatch, lockItemBatchUnits, planItemBatch, recordItemBatch,
} from "../../../forecast/internal/sign-off/recommendation-group-move.shared.js";
import {
    lockBatchSuppliers,
    readStoredPurchases,
    writeSupplierLinks,
    type LockedSupplier,
    type StoredItemPurchase,
    type SupplierLink,
} from "./bulk.purchase.shared.js";

// One batch of at most 500 rows = one transaction with a fixed number of statements (D09, D14).
// The caller owns the transaction. Lock the suppliers and the items, check the purchase rules with the locked
// state (S2B, N9), find-or-create the masters, insert, update, and write the supplier rows.

export const IMPORT_BATCH_SIZE = 500;

export type ItemImportBatchRow = { row: number; record: ItemImportRecord };
export type ItemImportRowError = { row: number; sku: string; message: string };
export type ItemImportBatchOutcome = {
    created: number;
    updated: number;
    restored: number;
    // Skip mode (BR23): rows of an existing SKU that the batch left alone. Not a row error.
    skipped: number;
    errors: ItemImportRowError[];
};

type LockedRow = { id: string; sku: string; type: ItemTypeValue; deleted_at: Date | null; unit_conversion_id: number | null };
type ConversionBase = { id: number; base_unit_id: number; slug: string };
// BR14: the locked row plus the base unit of its stored conversion; both are null when the item has no conversion.
type LockedItem = LockedRow & { conversion_base_unit_id: number | null; conversion_base_unit_slug: string | null };
type Prepared = ItemImportBatchRow & { id: string };

// BR14 (N6): the base unit of each stored conversion, in its own statement after the item lock. A statement uses the
// snapshot of its start, so a conversion that a writer assigns during the lock wait is seen only by this later
// statement (same rule as `readTrashReasons`). A batch without a conversion adds no statement (D09).
const lockedWithConversionBase = async (tx: Prisma.TransactionClient, rows: LockedRow[]): Promise<LockedItem[]> => {
    const conversionIds = [...new Set(rows.flatMap((row) => (row.unit_conversion_id === null ? [] : [row.unit_conversion_id])))];
    const bases =
        conversionIds.length === 0
            ? []
            : await tx.$queryRaw<ConversionBase[]>`
                SELECT unit_conversions.id, unit_conversions.base_unit_id, base_unit.slug
                FROM unit_conversions
                JOIN units AS base_unit ON base_unit.id = unit_conversions.base_unit_id
                WHERE unit_conversions.id = ANY(${conversionIds}::int[])`;
    const baseById = new Map(bases.map((base) => [base.id, base]));
    return rows.map((row) => {
        const base = row.unit_conversion_id === null ? undefined : baseById.get(row.unit_conversion_id);
        return { ...row, conversion_base_unit_id: base?.base_unit_id ?? null, conversion_base_unit_slug: base?.slug ?? null };
    });
};

const idsBySlug = <T extends { id: number; slug: string }>(rows: T[]) => new Map(rows.map((row) => [row.slug, row.id]));

// Unit and size follow `getOrCreateUnit` and `getOrCreateSize`, in two statements for the whole batch.
const findOrCreateUnits = async (tx: Prisma.TransactionClient, names: string[]): Promise<Map<string, number>> => {
    const bySlug = new Map(names.map((name) => [normalizeSlug(name), name]));
    await tx.unit.createMany({ data: [...bySlug].map(([slug, name]) => ({ slug, name })), skipDuplicates: true });
    return idsBySlug(await tx.unit.findMany({ where: { slug: { in: [...bySlug.keys()] } }, select: { id: true, slug: true } }));
};

const findOrCreateSizes = async (tx: Prisma.TransactionClient, sizes: number[]): Promise<Map<number, number>> => {
    await tx.finishGoodSize.createMany({ data: sizes.map((size) => ({ size })), skipDuplicates: true });
    const rows = await tx.finishGoodSize.findMany({ where: { size: { in: sizes } }, select: { id: true, size: true } });
    return new Map(rows.map((row) => [row.size, row.id]));
};

// S2B: the supplier code of a row, in upper case: the supplier master stores its codes so (supplier.service.ts:118).
const supplierCodeOf = (record: ItemImportRecord): string | undefined => record.purchase?.supplier_code.toUpperCase();

// S2B step 6: the supplier row of each written SKU with SUPPLIER. A blank file currency keeps the stored currency
// of an existing row, and gives a new row the supplier currency (BR5).
const supplierLinksOf = (
    written: Prepared[],
    suppliers: Map<string, LockedSupplier>,
    stored: Map<string, StoredItemPurchase>,
): SupplierLink[] =>
    written.flatMap((item) => {
        const code = supplierCodeOf(item.record);
        const supplier = code === undefined ? undefined : suppliers.get(code);
        if (!item.record.purchase || supplier === undefined) return [];
        const current = stored.get(item.id)?.suppliers.find((entry) => entry.supplier_id === supplier.id);
        return [{
            item_id: item.id,
            supplier_id: supplier.id,
            unit_price: item.record.purchase.unit_price,
            currency: item.record.purchase.currency ?? current?.currency ?? supplier.currency,
            min_buy: item.record.purchase.min_buy,
            lead_time: item.record.purchase.lead_time,
        }];
    });

export const bulkUpsertItemBatch = async (
    tx: Prisma.TransactionClient,
    type: ItemTypeValue,
    rows: ItemImportBatchRow[],
    actorEmail: string,
    mode: ItemImportMode = "update",
    access: SupplierReadAccess = noSupplierAccess,
): Promise<ItemImportBatchOutcome> => {
    const errors: ItemImportRowError[] = [];
    const seen = new Set<string>();
    const unique: ItemImportBatchRow[] = [];
    for (const item of rows) {
        if (seen.has(item.record.sku)) {
            errors.push({ row: item.row, sku: item.record.sku, message: "SKU duplikat di file" });
            continue;
        }
        seen.add(item.record.sku);
        unique.push(item);
    }
    if (unique.length === 0) return { created: 0, updated: 0, restored: 0, skipped: 0, errors };

    // S2B step 1 (N9): the suppliers of the batch are locked before the items (the order of the supplier writers).
    const codes = unique.flatMap((item) => {
        const code = supplierCodeOf(item.record);
        return code === undefined ? [] : [code];
    });
    // Recommendation approval PE3, A14, P2-R5-F2 (flow.md → WO writer guards): a row can change the planning group of its item (the
    // category, the setting, the supplier cell) and a restore row puts the WOs of a trashed item back into their units. The
    // unit locks come first, before the supplier and item row locks. A batch with a supplier cell or a restore row takes the
    // shared SUPPLIER_CATEGORY lock before its first read (C1-R1-F1, F3), as the item save does. Skip mode writes no existing
    // row and takes none of this.
    const groupFence = mode === "skip" ? null : await lockItemBatchUnits(
        tx,
        type,
        await planItemBatch(tx, type, unique.map((item) => ({
            sku: item.record.sku,
            categorySlug: normalizeSlug(item.record.category.trim()),
            planPurchase: item.record.plan_purchase ?? undefined,
            supplierCode: supplierCodeOf(item.record),
        })), { supplierCategory: codes.length > 0 }),
    );
    const suppliers = await lockBatchSuppliers(tx, [...new Set(codes)]);

    // S8 BR12: the groups of the batch lock after the suppliers and before the items (the order of the group save of Settings).
    const groupIds = [...new Set(unique.flatMap((item) => item.record.forecast?.group_id ?? []))];
    const liveGroupIds = await lockBatchGroups(tx, groupIds);

    // 1. Lock the existing items of the batch in id order, so two runs never wait on each other in a cycle.
    // This statement joins nothing: after a lock wait only the locked rows are re-read, joined rows would keep the
    // snapshot of the statement start. BR14 reads the conversion base after the lock (lockedWithConversionBase).
    const lockedRows = await tx.$queryRaw<LockedRow[]>`
        SELECT id, sku, type::text AS type, deleted_at, unit_conversion_id
        FROM items
        WHERE sku = ANY(${unique.map((item) => item.record.sku)}::text[]) ORDER BY id FOR UPDATE`;
    const locked = await lockedWithConversionBase(tx, lockedRows);
    const lockedBySku = new Map(locked.map((item) => [item.sku, item]));
    // Step 3 of the move: the group, the months, and the units of the trashed items are read again under the item locks.
    if (groupFence) await assertItemBatchFence(tx, groupFence, lockedRows);

    // S9a BR14, N9: the locked items that an OPEN Projection manages, read after the item locks in their own statement (FG only).
    const managed = type === "FG" && locked.length > 0
        ? await findOpenProdevMembers(tx, locked.map((item) => item.id))
        : new Map<string, OpenProdevMembership>();

    // S2B step 3: the setting and the supplier rows of the locked items. Read only when a row needs them (a SUPPLIER
    // cell, or PLAN PURCHASE `FALSE`), so a file without purchase cells keeps its statement count (D09, N4).
    const needsStored = unique.some((item) => item.record.purchase || item.record.plan_purchase === false || item.record.special_test_required === true);
    const stored = needsStored
        ? await readStoredPurchases(tx, locked.map((item) => item.id))
        : new Map<string, StoredItemPurchase>();

    // S8 BR12: the stored group of each locked FG item, read only when a row names a group (D09).
    const storedGroups = type === "FG" && groupIds.length > 0
        ? await readStoredGroups(tx, locked.map((item) => item.id))
        : new Map<string, string | null>();

    // BR30: one query for the live recipes that use a stored FG component this batch turns off. It runs under the item locks.
    const turningOff = unique.flatMap((item) => {
        const existing = lockedBySku.get(item.record.sku);
        return type === "FG" && existing && item.record.plan_purchase === false && stored.get(existing.id)?.plan_purchase === true
            ? [existing.id]
            : [];
    });
    const usedAsComponent = await usedComponentIds(tx, turningOff);

    // 2. Classify again: the state can differ from the preview. S2B step 4: BR3, BR8, BR7, BR6 with the locked state.
    const toCreate: Prepared[] = [];
    let toUpdate: Prepared[] = [];
    let restored = 0;
    let skipped = 0;
    for (const item of unique) {
        const existing = lockedBySku.get(item.record.sku);
        const classified = classifyImportRow(type, existing, item.record.unit);
        if (classified.result === "error") {
            errors.push({ row: item.row, sku: item.record.sku, message: classified.message });
            continue;
        }
        if (mode === "skip" && classified.result !== "create") {
            skipped += 1;
            continue;
        }
        const membership = existing ? managed.get(existing.id) : undefined;
        if (membership) {
            errors.push({ row: item.row, sku: item.record.sku, message: prodevManagedReason(membership) });
            continue;
        }
        const code = supplierCodeOf(item.record);
        const purchaseError = purchaseRowError({
            type,
            record: item.record,
            supplier: code === undefined ? undefined : suppliers.get(code),
            item: existing ? stored.get(existing.id) : undefined,
            access,
            usedInRecipe: existing !== undefined && usedAsComponent.has(existing.id),
        });
        // S8 BR12: the group still exists, the item is not in another group, and it is eligible, on the locked state.
        const forecastGroupId = item.record.forecast?.group_id ?? undefined;
        const forecastError = purchaseError !== null ? null : forecastRowError({
            record: item.record,
            hasAccess: true,
            groupId: forecastGroupId !== undefined && liveGroupIds.has(forecastGroupId) ? forecastGroupId : undefined,
            storedGroupId: existing ? (storedGroups.get(existing.id) ?? null) : null,
        });
        if (purchaseError !== null) {
            errors.push({ row: item.row, sku: item.record.sku, message: purchaseError });
        } else if (forecastError !== null) {
            errors.push({ row: item.row, sku: item.record.sku, message: forecastError });
        } else if (classified.result === "create") {
            toCreate.push({ ...item, id: crypto.randomUUID() });
        } else {
            if (classified.result === "restore") restored += 1;
            toUpdate.push({ ...item, id: existing!.id });
        }
    }
    if (toCreate.length + toUpdate.length === 0) return { created: 0, updated: 0, restored: 0, skipped, errors };

    // 3. Find or create the masters of the batch. The units come first: BR14 compares the resolved unit id with the
    // id of the conversion base, so a rename of the base unit after the lock is also a row error, not a failed batch.
    const units = await findOrCreateUnits(tx, [...toCreate, ...toUpdate].map((item) => item.record.unit.trim()));
    const keepsConversionBase = (item: Prepared): boolean => {
        const baseUnitId = lockedBySku.get(item.record.sku)?.conversion_base_unit_id ?? null;
        return baseUnitId === null || units.get(normalizeSlug(item.record.unit.trim())) === baseUnitId;
    };
    const movedAway = toUpdate.filter((item) => !keepsConversionBase(item));
    for (const item of movedAway) {
        errors.push({ row: item.row, sku: item.record.sku, message: UNIT_CONVERSION_BASE_MESSAGE });
        if (lockedBySku.get(item.record.sku)?.deleted_at) restored -= 1;
    }
    if (movedAway.length > 0) toUpdate = toUpdate.filter(keepsConversionBase);
    const writable = [...toCreate, ...toUpdate];
    if (writable.length === 0) return { created: 0, updated: 0, restored: 0, skipped, errors: errors.sort((a, b) => a.row - b.row) };
    // Steps 4 and 5 of the move, for the rows that the batch writes: a locked unit or a WO that cannot move answers 409.
    const guarded = groupFence === null ? null : await guardItemBatch(tx, groupFence, {
        itemIds: new Set(toUpdate.map((item) => item.id)),
        restoredIds: new Set(toUpdate.filter((item) => lockedBySku.get(item.record.sku)?.deleted_at).map((item) => item.id)),
    });
    const categories = await findOrCreateItemCategories(tx, writable.map((item) => item.record.category));
    const sizes = type === "FG"
        ? await findOrCreateSizes(tx, [...new Set(writable.map((item) => item.record.size!))])
        : new Map<number, number>();

    const columns = (list: Prepared[]) => ({
        ids: list.map((item) => item.id),
        skus: list.map((item) => item.record.sku),
        names: list.map((item) => item.record.name),
        categoryIds: list.map((item) => categories.get(normalizeSlug(item.record.category.trim()))!.id),
        unitIds: list.map((item) => units.get(normalizeSlug(item.record.unit.trim()))!),
        statuses: list.map((item) => item.record.status),
        sizeIds: list.map((item) => (item.record.size === null ? null : sizes.get(item.record.size)!)),
        genders: list.map((item) => item.record.gender),
        minStocks: list.map((item) => item.record.min_stock),
        others: list.map((item) => item.record.is_others),
        planPurchases: list.map((item) => item.record.plan_purchase ?? null),
        specialTests: list.map((item) => item.record.special_test_required ?? null),
    });

    // 4. One insert. A SKU that a parallel writer took after the lock is not returned: a row error, not a lost write.
    let created = 0;
    const written: Prepared[] = [...toUpdate];
    if (toCreate.length > 0) {
        const c = columns(toCreate);
        const inserted = await tx.$queryRaw<Array<{ sku: string }>>`
            INSERT INTO items (id, sku, type, name, category_id, unit_id, status, size_id, gender, min_stock, is_others, plan_purchase, special_test_required, version, updated_by, created_at, updated_at)
            SELECT t.id, t.sku, ${type}::"ItemType", t.name, t.category_id, t.unit_id, t.status::"ItemStatus", t.size_id, t.gender::"GENDER", t.min_stock, COALESCE(t.is_others, false), COALESCE(t.plan_purchase, false),
                CASE WHEN ${type}::"ItemType" = 'FG' AND NOT COALESCE(t.plan_purchase, false) THEN false ELSE COALESCE(t.special_test_required, false) END,
                1, ${actorEmail}, NOW() AT TIME ZONE 'UTC', NOW() AT TIME ZONE 'UTC'
            FROM unnest(${c.ids}::text[], ${c.skus}::text[], ${c.names}::text[], ${c.categoryIds}::int[], ${c.unitIds}::int[], ${c.statuses}::text[], ${c.sizeIds}::int[], ${c.genders}::text[], ${c.minStocks}::numeric[], ${c.others}::boolean[], ${c.planPurchases}::boolean[], ${c.specialTests}::boolean[])
                AS t(id, sku, name, category_id, unit_id, status, size_id, gender, min_stock, is_others, plan_purchase, special_test_required)
            ON CONFLICT (sku) DO NOTHING
            RETURNING sku`;
        const insertedSkus = new Set(inserted.map((row) => row.sku));
        created = insertedSkus.size;
        for (const item of toCreate) {
            if (insertedSkus.has(item.record.sku)) {
                written.push(item);
                continue;
            }
            // The SKU appeared after the lock. Skip mode leaves it alone; update mode reports it.
            if (mode === "skip") skipped += 1;
            else errors.push({ row: item.row, sku: item.record.sku, message: SKU_TAKEN_MESSAGE });
        }
    }

    // 5. One update for the update and the restore rows. `type` and `sku` never change (BR1). A blank setting keeps the stored one (BR7). The description is never written (BR7).
    let updated = 0;
    if (toUpdate.length > 0) {
        const c = columns(toUpdate);
        await tx.$executeRaw`
            UPDATE items AS i SET
                name = t.name, category_id = t.category_id, unit_id = t.unit_id, status = t.status::"ItemStatus",
                size_id = t.size_id, gender = t.gender::"GENDER",
                min_stock = t.min_stock, is_others = COALESCE(t.is_others, i.is_others),
                plan_purchase = COALESCE(t.plan_purchase, i.plan_purchase),
                -- qc special-test-required N2: the flag follows the setting of the same row, or the CHECK refuses the batch.
                special_test_required = CASE WHEN i.type = 'FG' AND NOT COALESCE(t.plan_purchase, i.plan_purchase) THEN false ELSE COALESCE(t.special_test_required, i.special_test_required) END,
                deleted_at = NULL, version = i.version + 1, updated_by = ${actorEmail}, updated_at = NOW() AT TIME ZONE 'UTC'
            FROM unnest(${c.ids}::text[], ${c.names}::text[], ${c.categoryIds}::int[], ${c.unitIds}::int[], ${c.statuses}::text[], ${c.sizeIds}::int[], ${c.genders}::text[], ${c.minStocks}::numeric[], ${c.others}::boolean[], ${c.planPurchases}::boolean[], ${c.specialTests}::boolean[])
                AS t(id, name, category_id, unit_id, status, size_id, gender, min_stock, is_others, plan_purchase, special_test_required)
            WHERE i.id = t.id`;
        updated = toUpdate.length - restored;
    }

    // 6. The supplier rows of the written SKUs (S2B step 6).
    await writeSupplierLinks(tx, supplierLinksOf(written, suppliers, stored));
    // Steps 6 and 7 of the move: after the supplier rows, because the preferred supplier is part of the group.
    if (guarded) await recordItemBatch(tx, guarded, actorEmail);

    // S8 BR6, BR12: the parameter row of every written FG item, and the group attach of the rows that name a group.
    if (type === "FG") await writeBatchForecast(tx, written, storedGroups, actorEmail);

    errors.sort((a, b) => a.row - b.row);
    return { created, updated, restored, skipped, errors };
};

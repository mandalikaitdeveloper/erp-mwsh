import type { Prisma } from "@prisma/client";
import { normalizeSlug } from "../../../../../lib/utils/normalize-slug.js";
import { findOrCreateItemCategories } from "../../category/category.service.js";
import type { ItemTypeValue } from "../../shared/item.shared.js";
import { classifyImportRow, SKU_TAKEN_MESSAGE } from "../import-classify.shared.js";
import type { ItemImportMode, ItemImportRecord } from "../import.schema.js";

// One batch of at most 500 rows = one transaction with a fixed number of statements (D09, D14).
// The caller owns the transaction. Lock, classify, find-or-create the masters, insert, update.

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

type LockedItem = { id: string; sku: string; type: ItemTypeValue; deleted_at: Date | null };
type Prepared = ItemImportBatchRow & { id: string };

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

export const bulkUpsertItemBatch = async (
    tx: Prisma.TransactionClient,
    type: ItemTypeValue,
    rows: ItemImportBatchRow[],
    actorEmail: string,
    mode: ItemImportMode = "update",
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

    // 1. Lock the existing items of the batch in id order, so two runs never wait on each other in a cycle.
    const locked = await tx.$queryRaw<LockedItem[]>`
        SELECT id, sku, type::text AS type, deleted_at FROM items
        WHERE sku = ANY(${unique.map((item) => item.record.sku)}::text[]) ORDER BY id FOR UPDATE`;
    const lockedBySku = new Map(locked.map((item) => [item.sku, item]));

    // 2. Classify again: the state can differ from the preview.
    const toCreate: Prepared[] = [];
    const toUpdate: Prepared[] = [];
    let restored = 0;
    let skipped = 0;
    for (const item of unique) {
        const existing = lockedBySku.get(item.record.sku);
        const classified = classifyImportRow(type, existing);
        if (classified.result === "error") {
            errors.push({ row: item.row, sku: item.record.sku, message: classified.message });
        } else if (mode === "skip" && classified.result !== "create") {
            skipped += 1;
        } else if (classified.result === "create") {
            toCreate.push({ ...item, id: crypto.randomUUID() });
        } else {
            if (classified.result === "restore") restored += 1;
            toUpdate.push({ ...item, id: existing!.id });
        }
    }
    const writable = [...toCreate, ...toUpdate];
    if (writable.length === 0) return { created: 0, updated: 0, restored: 0, skipped, errors };

    // 3. Find or create the masters of the batch.
    const categories = await findOrCreateItemCategories(tx, writable.map((item) => item.record.category));
    const units = await findOrCreateUnits(tx, writable.map((item) => item.record.unit.trim()));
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
        descriptions: list.map((item) => item.record.description),
        sizeIds: list.map((item) => (item.record.size === null ? null : sizes.get(item.record.size)!)),
        genders: list.map((item) => item.record.gender),
        minStocks: list.map((item) => item.record.min_stock),
        others: list.map((item) => item.record.is_others),
    });

    // 4. One insert. A SKU that a parallel writer took after the lock is not returned: a row error, not a lost write.
    let created = 0;
    if (toCreate.length > 0) {
        const c = columns(toCreate);
        const inserted = await tx.$queryRaw<Array<{ sku: string }>>`
            INSERT INTO items (id, sku, type, name, category_id, unit_id, status, description, size_id, gender, min_stock, is_others, version, updated_by, created_at, updated_at)
            SELECT t.id, t.sku, ${type}::"ItemType", t.name, t.category_id, t.unit_id, t.status::"ItemStatus", t.description, t.size_id, t.gender::"GENDER", t.min_stock, COALESCE(t.is_others, false), 1, ${actorEmail}, NOW() AT TIME ZONE 'UTC', NOW() AT TIME ZONE 'UTC'
            FROM unnest(${c.ids}::text[], ${c.skus}::text[], ${c.names}::text[], ${c.categoryIds}::int[], ${c.unitIds}::int[], ${c.statuses}::text[], ${c.descriptions}::text[], ${c.sizeIds}::int[], ${c.genders}::text[], ${c.minStocks}::numeric[], ${c.others}::boolean[])
                AS t(id, sku, name, category_id, unit_id, status, description, size_id, gender, min_stock, is_others)
            ON CONFLICT (sku) DO NOTHING
            RETURNING sku`;
        const insertedSkus = new Set(inserted.map((row) => row.sku));
        created = insertedSkus.size;
        for (const item of toCreate) {
            if (insertedSkus.has(item.record.sku)) continue;
            // The SKU appeared after the lock. Skip mode leaves it alone; update mode reports it.
            if (mode === "skip") skipped += 1;
            else errors.push({ row: item.row, sku: item.record.sku, message: SKU_TAKEN_MESSAGE });
        }
    }

    // 5. One update for the update and the restore rows. `type` and `sku` never change (BR1).
    let updated = 0;
    if (toUpdate.length > 0) {
        const c = columns(toUpdate);
        await tx.$executeRaw`
            UPDATE items AS i SET
                name = t.name, category_id = t.category_id, unit_id = t.unit_id, status = t.status::"ItemStatus",
                description = t.description, size_id = t.size_id, gender = t.gender::"GENDER",
                min_stock = t.min_stock, is_others = COALESCE(t.is_others, i.is_others),
                deleted_at = NULL, version = i.version + 1, updated_by = ${actorEmail}, updated_at = NOW() AT TIME ZONE 'UTC'
            FROM unnest(${c.ids}::text[], ${c.names}::text[], ${c.categoryIds}::int[], ${c.unitIds}::int[], ${c.statuses}::text[], ${c.descriptions}::text[], ${c.sizeIds}::int[], ${c.genders}::text[], ${c.minStocks}::numeric[], ${c.others}::boolean[])
                AS t(id, name, category_id, unit_id, status, description, size_id, gender, min_stock, is_others)
            WHERE i.id = t.id`;
        updated = toUpdate.length - restored;
    }

    errors.sort((a, b) => a.row - b.row);
    return { created, updated, restored, skipped, errors };
};

import type { Prisma } from "@prisma/client";
import type { ItemImportRecord } from "../import.schema.js";
import type { PurchaseSupplier } from "../import-purchase.shared.js";

// S2B writes of one import batch: the supplier locks (N9), the stored purchase state, and the supplier rows
// (flow.md → Import execute and worker, steps 1, 3, and 6). The caller owns the transaction and the item locks.

export type FileCurrency = NonNullable<NonNullable<ItemImportRecord["purchase"]>["currency"]>;
export type LockedSupplier = PurchaseSupplier & { code: string; currency: FileCurrency };
export type StoredItemPurchase = {
    plan_purchase: boolean;
    suppliers: Array<{ supplier_id: number; currency: FileCurrency; supplier: { is_fragrance: boolean } }>;
};
export type SupplierLink = {
    item_id: string;
    supplier_id: number;
    unit_price: number;
    currency: FileCurrency;
    min_buy: number | null;
    lead_time: number | null;
};

// Flow step 1 (N9): resolve the codes, then lock the rows by id with `FOR SHARE`. A soft delete of a supplier
// waits for this lock. `FOR KEY SHARE` would not wait for the `UPDATE … SET deleted_at` (PLAN r1 F3).
export const lockBatchSuppliers = async (tx: Prisma.TransactionClient, codes: string[]): Promise<Map<string, LockedSupplier>> => {
    if (codes.length === 0) return new Map();
    const resolved = await tx.supplier.findMany({ where: { code: { in: codes } }, select: { id: true } });
    if (resolved.length === 0) return new Map();
    const ids = resolved.map((supplier) => supplier.id);
    const locked = await tx.$queryRaw<Array<LockedSupplier & { id: number }>>`
        SELECT id, code, deleted_at, is_fragrance, currency FROM suppliers
        WHERE id = ANY(${ids}::int[]) ORDER BY id FOR SHARE`;
    return new Map(locked.map((supplier) => [supplier.code, supplier]));
};

// Flow step 3: the setting and the supplier rows of the locked items, in one statement. The item lock keeps them still.
export const readStoredPurchases = async (tx: Prisma.TransactionClient, itemIds: string[]): Promise<Map<string, StoredItemPurchase>> => {
    if (itemIds.length === 0) return new Map();
    const rows = await tx.$queryRaw<Array<{
        item_id: string;
        plan_purchase: boolean;
        supplier_id: number | null;
        currency: FileCurrency | null;
        is_fragrance: boolean | null;
    }>>`
        SELECT i.id AS item_id, i.plan_purchase, s.supplier_id, s.currency, sup.is_fragrance
        FROM items AS i
        LEFT JOIN item_suppliers AS s ON s.item_id = i.id
        LEFT JOIN suppliers AS sup ON sup.id = s.supplier_id
        WHERE i.id = ANY(${itemIds}::text[])`;
    const stored = new Map<string, StoredItemPurchase>();
    for (const row of rows) {
        const entry = stored.get(row.item_id) ?? { plan_purchase: row.plan_purchase, suppliers: [] };
        if (row.supplier_id !== null && row.currency !== null && row.is_fragrance !== null) {
            entry.suppliers.push({ supplier_id: row.supplier_id, currency: row.currency, supplier: { is_fragrance: row.is_fragrance } });
        }
        stored.set(row.item_id, entry);
    }
    return stored;
};

// Flow step 6: clear the old preferred mark first (BR4), so the partial unique index sees one preferred row at a time.
// Then one `INSERT … SELECT FROM unnest(…) ON CONFLICT` for the file rows (BR9). The other supplier rows stay (BR4).
export const writeSupplierLinks = async (tx: Prisma.TransactionClient, links: SupplierLink[]): Promise<void> => {
    if (links.length === 0) return;
    const itemIds = links.map((link) => link.item_id);
    const supplierIds = links.map((link) => link.supplier_id);
    await tx.$executeRaw`
        UPDATE item_suppliers AS s SET is_preferred = FALSE, updated_at = NOW() AT TIME ZONE 'UTC'
        FROM unnest(${itemIds}::text[], ${supplierIds}::int[]) AS t(item_id, supplier_id)
        WHERE s.item_id = t.item_id AND s.supplier_id <> t.supplier_id AND s.is_preferred = TRUE`;
    await tx.$executeRaw`
        INSERT INTO item_suppliers (item_id, supplier_id, unit_price, currency, min_buy, lead_time, is_preferred, created_at, updated_at)
        SELECT t.item_id, t.supplier_id, t.unit_price, CAST(t.currency AS "SupplierCurrency"), t.min_buy, t.lead_time, TRUE,
            NOW() AT TIME ZONE 'UTC', NOW() AT TIME ZONE 'UTC'
        FROM unnest(${itemIds}::text[], ${supplierIds}::int[], ${links.map((link) => link.unit_price)}::numeric[],
            ${links.map((link) => link.currency)}::text[], ${links.map((link) => link.min_buy)}::numeric[],
            ${links.map((link) => link.lead_time)}::int[])
            AS t(item_id, supplier_id, unit_price, currency, min_buy, lead_time)
        ON CONFLICT (item_id, supplier_id) DO UPDATE SET
            unit_price = EXCLUDED.unit_price, currency = EXCLUDED.currency, min_buy = EXCLUDED.min_buy,
            lead_time = EXCLUDED.lead_time, is_preferred = TRUE, updated_at = EXCLUDED.updated_at`;
};

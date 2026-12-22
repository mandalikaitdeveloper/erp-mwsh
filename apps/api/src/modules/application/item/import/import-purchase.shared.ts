import { ITEM_MAX_SUPPLIERS, ITEM_MAX_SUPPLIERS_MESSAGE } from "@erp/shared/item/item-supplier.schema";
import type { ItemTypeValue } from "../item.service.js";
import { COMPONENT_USED_IN_RECIPE_MESSAGE } from "../item-recipe-usage.service.js";
import type { SupplierReadAccess } from "../item-supplier.service.js";
import type { ItemImportRecord } from "./import.schema.js";

// S2B purchase checks of one import row, in this order: BR3, BR8, BR7, BR6. The first failing rule
// gives the row error (api.md → Import cell rules; N7). The preview uses these checks now, and the worker
// reuses them under the locks (N9).

export const SUPPLIER_TRASHED_MESSAGE = "Supplier sudah dihapus, restore dulu via halaman Supplier";
export const FRAGRANCE_ACCESS_MESSAGE = "Tidak memiliki akses supplier fragrance";
export const PLAN_PURCHASE_REQUIRED_MESSAGE = "Rencanakan Pembelian harus Ya untuk menyimpan supplier";
export const PLAN_PURCHASE_OFF_MESSAGE = "Rencanakan Pembelian tidak bisa dimatikan selama produk punya supplier";

export const SPECIAL_TEST_NOT_PURCHASABLE_MESSAGE = "Wajib uji khusus hanya untuk item yang direncanakan pembelian";

export type PurchaseSupplier = { id: number; deleted_at: Date | null; is_fragrance: boolean };

// The stored state of an item that the file may change: the setting and its supplier rows.
export type PurchaseItem = {
    plan_purchase: boolean;
    suppliers: Array<{ supplier_id: number; supplier: { is_fragrance: boolean } }>;
};

export type PurchaseCheckInput = {
    type: ItemTypeValue;
    record: ItemImportRecord;
    // The supplier of the SUPPLIER cell; undefined when no supplier has that code.
    supplier: PurchaseSupplier | undefined;
    // The stored item of the SKU; undefined for a new SKU.
    item: PurchaseItem | undefined;
    access: SupplierReadAccess;
    // BR30: a live recipe uses the stored item as a component. The caller reads it under the item lock.
    usedInRecipe?: boolean;
};

const supplierError = (code: string, supplier: PurchaseSupplier | undefined): string | null => {
    if (supplier === undefined) return `Supplier code "${code}" tidak ditemukan`;
    return supplier.deleted_at === null ? null : SUPPLIER_TRASHED_MESSAGE;
};

// Returns the row error of the first failing rule, or null when the purchase cells pass.
export const purchaseRowError = ({ type, record, supplier, item, access, usedInRecipe = false }: PurchaseCheckInput): string | null => {
    const purchase = record.purchase ?? null;

    // BR3: the code must match a supplier that is not in Trash.
    if (purchase !== null) {
        const error = supplierError(purchase.supplier_code, supplier);
        if (error !== null) return error;
    }

    // BR8: without the fragrance read key, a fragrance supplier or any supplier on a fragrance item is refused.
    if (purchase !== null && !access.fragrance) {
        const itemHasFragrance = item?.suppliers.some((row) => row.supplier.is_fragrance) ?? false;
        if (supplier?.is_fragrance === true || itemHasFragrance) return FRAGRANCE_ACCESS_MESSAGE;
    }

    // BR7: the setting after the row decides. The column exists on FG only.
    if (type === "FG") {
        const planAfter = record.plan_purchase ?? item?.plan_purchase ?? false;
        if (purchase !== null && !planAfter) return PLAN_PURCHASE_REQUIRED_MESSAGE;
        if (record.plan_purchase === false && (item?.suppliers.length ?? 0) > 0) return PLAN_PURCHASE_OFF_MESSAGE;
        // qc special-test-required BR4, AB2: `Ya` on an FG row whose setting is off after the row.
        if (record.special_test_required === true && !planAfter) return SPECIAL_TEST_NOT_PURCHASABLE_MESSAGE;
    }

    // BR6: a supplier that the item does not hold yet needs a free slot.
    if (purchase !== null && item !== undefined && supplier !== undefined) {
        const linked = item.suppliers.some((row) => row.supplier_id === supplier.id);
        if (!linked && item.suppliers.length >= ITEM_MAX_SUPPLIERS) return ITEM_MAX_SUPPLIERS_MESSAGE;
    }

    // BR30: the setting turns off on a component of a live recipe (last, after the supplier rules).
    if (type === "FG" && record.plan_purchase === false && item?.plan_purchase === true && usedInRecipe) {
        return COMPONENT_USED_IN_RECIPE_MESSAGE;
    }

    return null;
};

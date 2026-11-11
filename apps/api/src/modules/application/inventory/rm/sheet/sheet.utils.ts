import type { Prisma, RawMaterial, Unit, RawMatCategories, SupplierMaterial, Supplier } from "@prisma/client";

export type RMSheetWithRelations = RawMaterial & {
    unit:              Unit | null;
    raw_mat_category:  RawMatCategories | null;
    supplier_materials: (SupplierMaterial & { supplier: Supplier })[];
};

type SupplierMaterialWithSupplier = SupplierMaterial & { supplier: Supplier };

export function pickPreferredSupplier(
    sms: SupplierMaterialWithSupplier[],
): SupplierMaterialWithSupplier | undefined {
    if (sms.length === 0) return undefined;
    const preferred = sms.find((s) => s.is_preferred);
    if (preferred) return preferred;
    return sms.reduce((min, s) => (s.id < min.id ? s : min));
}

// Returns 12 values for cols B-M. Caller prepends rm.slug for append: [rm.slug, ...rmToDataRow(rm)]
export function rmToDataRow(rm: RMSheetWithRelations): string[] {
    const p = pickPreferredSupplier(rm.supplier_materials);
    return [
        rm.barcode                                ?? "",            // B: BARCODE
        rm.raw_mat_category?.name                 ?? "",            // C: CATEGORY
        rm.name,                                                     // D: MATERIAL NAME
        rm.unit?.name                             ?? "",            // E: UOM
        p?.supplier.code                          ?? "",            // F: SUPPLIER (code)
        p?.currency                               ?? "",            // G: CURRENCY (link currency)
        p ? p.unit_price.toString()               : "",             // H: PRICE
        p?.min_buy != null ? p.min_buy.toString() : "",             // I: MOQ
        p?.lead_time != null ? String(p.lead_time): "",             // J: LEAD TIME
        rm.min_stock != null ? rm.min_stock.toString() : "0",       // K: MIN STOCK
        p?.supplier.source                        ?? "",            // L: LOCAL/IMPORT
        rm.is_others ? "TRUE" : "FALSE",                          // M: OTHERS
    ];
}

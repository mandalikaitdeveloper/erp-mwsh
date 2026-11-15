import type { Prisma, SupplierMaterial, Supplier } from "@prisma/client";

/** The RM sheet row of an item with the RM role (plan T6): shared fields from `items`, RM fields from the role row. */
export const RM_SHEET_INCLUDE = {
    unit: true,
    category: true,
    rm_detail: true,
    supplier_materials: { include: { supplier: true } },
} satisfies Prisma.ItemInclude;

export type RMSheetWithRelations = Prisma.ItemGetPayload<{ include: typeof RM_SHEET_INCLUDE }>;

type SupplierMaterialWithSupplier = SupplierMaterial & { supplier: Supplier };

export function pickPreferredSupplier(
    sms: SupplierMaterialWithSupplier[],
): SupplierMaterialWithSupplier | undefined {
    if (sms.length === 0) return undefined;
    const preferred = sms.find((s) => s.is_preferred);
    if (preferred) return preferred;
    return sms.reduce((min, s) => (s.id < min.id ? s : min));
}

// The sheet is written with USER_ENTERED, so a text cell that starts with one of these runs as a formula (S18).
// Same rule as the FG sheet (fg/sheet/sheet.utils.ts).
const FORMULA_LEAD = /^[=+\-@\t\r]/;
const escapeFormula = (text: string): string => (FORMULA_LEAD.test(text) ? `'${text}` : text);

// Returns 12 values for cols B-M. Caller prepends the slug for append: [item.slug, ...rmToDataRow(item)]
export function rmToDataRow(rm: RMSheetWithRelations): string[] {
    const p = pickPreferredSupplier(rm.supplier_materials);
    const minStock = rm.rm_detail?.min_stock ?? null;
    return [
        escapeFormula(rm.sku),                                       // B: SKU (IM1b)
        escapeFormula(rm.category?.name           ?? ""),            // C: CATEGORY
        escapeFormula(rm.name),                                      // D: MATERIAL NAME
        escapeFormula(rm.unit?.name               ?? ""),            // E: UOM
        escapeFormula(p?.supplier.code            ?? ""),            // F: SUPPLIER (code)
        p?.currency                               ?? "",            // G: CURRENCY (link currency)
        p ? p.unit_price.toString()               : "",             // H: PRICE
        p?.min_buy != null ? p.min_buy.toString() : "",             // I: MOQ
        p?.lead_time != null ? String(p.lead_time): "",             // J: LEAD TIME
        minStock != null ? minStock.toString()    : "0",            // K: MIN STOCK
        p?.supplier.source                        ?? "",            // L: LOCAL/IMPORT
        rm.is_others ? "TRUE" : "FALSE",                             // M: OTHERS
    ];
}

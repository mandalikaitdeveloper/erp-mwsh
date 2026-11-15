import type { Prisma } from "@prisma/client";

/** The FG sheet row of an item with the FG role (plan T6): shared fields from `items`, FG fields from the role row. */
export const FG_SHEET_INCLUDE = {
    category: true,
    unit: true,
    fg_detail: { include: { size: true, forecast_param: true } },
} satisfies Prisma.ItemInclude;

export type FGWithRelations = Prisma.ItemGetPayload<{ include: typeof FG_SHEET_INCLUDE }>;

// The sheet is written with USER_ENTERED, so a text cell that starts with one of these runs as a formula (S18).
const FORMULA_LEAD = /^[=+\-@\t\r]/;
const escapeFormula = (text: string): string => (FORMULA_LEAD.test(text) ? `'${text}` : text);

// Returns 9 values (B-J). Caller prepends the slug for append: [item.slug, ...fgToDataRow(item)]
export const fgToDataRow = (fg: FGWithRelations): string[] => {
    const detail = fg.fg_detail;
    const param = detail?.forecast_param ?? null;
    return [
        escapeFormula(fg.sku),                                  // B: SKU
        param?.safety_percentage.toString()        ?? "0",      // C: SAFETY
        escapeFormula(fg.name),                                 // D: NAME
        escapeFormula(fg.category?.name            ?? ""),      // E: CATEGORY
        detail?.gender                             ?? "UNISEX", // F: GENDER
        detail?.size?.size?.toString()             ?? "",       // G: SIZE
        escapeFormula(fg.unit?.name                ?? ""),      // H: UOM
        param?.distribution_percentage.toString()  ?? "0",      // I: DISTRIBUTION
        fg.is_others ? "TRUE" : "FALSE",                        // J: OTHERS
    ];
};

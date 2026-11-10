import type { FinishGood, FinishGoodSize, FinishGoodCategory, Unit, FinishGoodForecastParam } from "@prisma/client";

export type FGWithRelations = FinishGood & {
    size:           FinishGoodSize | null;
    category:       FinishGoodCategory | null;
    unit:           Unit | null;
    forecast_param: FinishGoodForecastParam | null;
};

// The sheet is written with USER_ENTERED, so a text cell that starts with one of these runs as a formula (S18).
const FORMULA_LEAD = /^[=+\-@\t\r]/;
const escapeFormula = (text: string): string => (FORMULA_LEAD.test(text) ? `'${text}` : text);

// Returns 9 values (B-J). Caller prepends fg.slug for append: [fg.slug, ...fgToDataRow(fg)]
export const fgToDataRow = (fg: FGWithRelations): string[] => [
    escapeFormula(fg.code),                                               // B: CODE
    fg.forecast_param?.safety_percentage.toString()        ?? "0",       // C: SAFETY
    escapeFormula(fg.name),                                               // D: NAME
    escapeFormula(fg.category?.name                        ?? ""),       // E: CATEGORY
    fg.gender,                                                            // F: GENDER
    fg.size?.size?.toString()                              ?? "",        // G: SIZE
    escapeFormula(fg.unit?.name                            ?? ""),       // H: UOM
    fg.forecast_param?.distribution_percentage.toString()  ?? "0",      // I: DISTRIBUTION
    fg.is_others ? "TRUE" : "FALSE",                                     // J: OTHERS
];


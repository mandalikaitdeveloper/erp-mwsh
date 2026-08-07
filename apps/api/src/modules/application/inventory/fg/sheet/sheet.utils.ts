import type { FinishGood, FinishGoodSize, FinishGoodCategory, Unit, FinishGoodForecastParam } from "@prisma/client";

export type FGWithRelations = FinishGood & {
    size:           FinishGoodSize | null;
    category:       FinishGoodCategory | null;
    unit:           Unit | null;
    forecast_param: FinishGoodForecastParam | null;
};

// Returns 9 values (B-J). Caller prepends fg.slug for append: [fg.slug, ...fgToDataRow(fg)]
export const fgToDataRow = (fg: FGWithRelations): string[] => [
    fg.code,                                                              // B: CODE
    fg.forecast_param?.safety_percentage.toString()        ?? "0",       // C: SAFETY
    fg.name,                                                              // D: NAME
    fg.category?.name                                      ?? "",        // E: CATEGORY
    fg.gender,                                                            // F: GENDER
    fg.size?.size?.toString()                              ?? "",        // G: SIZE
    fg.unit?.name                                          ?? "",        // H: UOM
    fg.forecast_param?.distribution_percentage.toString()  ?? "0",      // I: DISTRIBUTION
    fg.is_others ? "TRUE" : "FALSE",                                     // J: OTHERS
];


import { z } from "zod";
import { zQueryNumber } from "@erp/shared/lib/boundary";
import { prodevMonth, prodevYear } from "@erp/shared/prodev/prodev.fields";
import { QueryProdevRecommendationSchema } from "@erp/shared/prodev/recommendation.schema";
import { parseDetailTab, type ProdevDetailTab } from "./prodev.labels";

// The list part is the shared query; the Work Order period only sets a new Work Order (BR7).
const DetailSearchSchema = QueryProdevRecommendationSchema.extend({
    month: zQueryNumber.pipe(prodevMonth).optional(),
    year: zQueryNumber.pipe(prodevYear).optional(),
});

export interface ProdevDetailSearch {
    tab?: ProdevDetailTab;
    page?: number;
    take?: number;
    search?: string;
    month?: number;
    year?: number;
}

/** Reads one param on its own, so one bad value does not drop the others. */
function readField<Field extends z.ZodType>(field: Field, value: unknown): z.output<Field> | undefined {
    const parsed = field.safeParse(value);
    return parsed.success ? parsed.data : undefined;
}

/**
 * The search params of the detail route: the open tab and the Recommendation tab state (FD04).
 * An invalid value falls back to its default. A period needs both month and year.
 */
export function parseProdevDetailSearch(raw: Record<string, unknown>): ProdevDetailSearch {
    const { shape } = DetailSearchSchema;
    const search = readField(shape.search, raw.search);
    const month = readField(shape.month, raw.month);
    const year = readField(shape.year, raw.year);
    return {
        tab: parseDetailTab(raw.tab),
        page: readField(shape.page, raw.page) ?? 1,
        take: readField(shape.take, raw.take) ?? 20,
        ...(search ? { search } : {}),
        ...(month !== undefined && year !== undefined ? { month, year } : {}),
    };
}

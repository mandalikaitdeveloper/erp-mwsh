import { z } from "zod";
import type { RM_WORK_ORDER_PRIORITY } from "@erp/shared";
import { checkProdevRecommendationPeriod, QueryProdevRecommendationFieldsSchema } from "@erp/shared/prodev/recommendation.schema";
import { parseDetailTab, type ProdevDetailTab } from "./prodev.labels";

// The list part is the shared query; the Work Order period only sets a new Work Order (BR7). Zod 4 refuses `.extend()`
// on a refined schema, so this uses the unrefined object part and applies the shared period check (P4-R5-F3, PH3).
export const DetailSearchSchema = QueryProdevRecommendationFieldsSchema.check(checkProdevRecommendationPeriod);

export interface ProdevDetailSearch {
    tab?: ProdevDetailTab;
    page?: number;
    take?: number;
    search?: string;
    /** The Priority filter of the Work Order period; kept only with a whole period (api.md → Changed behavior). */
    priority?: (typeof RM_WORK_ORDER_PRIORITY)[number];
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
 * An invalid value falls back to its default. A period needs both month and year; the Priority needs the period.
 */
export function parseProdevDetailSearch(raw: Record<string, unknown>): ProdevDetailSearch {
    const { shape } = DetailSearchSchema;
    const search = readField(shape.search, raw.search);
    const priority = readField(shape.priority, raw.priority);
    const month = readField(shape.month, raw.month);
    const year = readField(shape.year, raw.year);
    const period = month !== undefined && year !== undefined;
    return {
        tab: parseDetailTab(raw.tab),
        page: readField(shape.page, raw.page) ?? 1,
        take: readField(shape.take, raw.take) ?? 25,
        ...(search ? { search } : {}),
        ...(period && priority !== undefined ? { priority } : {}),
        ...(period ? { month, year } : {}),
    };
}

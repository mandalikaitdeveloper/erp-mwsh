import { z } from "zod";
import { QueryDiscontinueMaterialSchema } from "@erp/shared/forecast/discontinue/discontinue.schema";

export const DISCONTINUE_TABS = ["fg", "material"] as const;
export type DiscontinueTab = (typeof DISCONTINUE_TABS)[number];

// The Material sort keys include the FG keys, so one search shape serves both tabs (FD04).
export const DiscontinueSearchSchema = QueryDiscontinueMaterialSchema.extend({
    tab: z.enum(DISCONTINUE_TABS).default("fg"),
});
export type DiscontinueSearch = z.output<typeof DiscontinueSearchSchema>;

/** The search params of `/forecast/discontinue`. A missing period is the current month. */
export function parseDiscontinueSearch(search: Record<string, unknown>, now: Date = new Date()): DiscontinueSearch {
    return DiscontinueSearchSchema.parse({ month: now.getMonth() + 1, year: now.getFullYear(), ...search });
}

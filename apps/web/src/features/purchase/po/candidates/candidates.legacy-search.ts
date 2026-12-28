import { z } from "zod";
import { parseListSearch } from "@/lib/list-search";
import { zQueryNumber } from "@erp/shared/lib/boundary";
import { currentPeriodMonth } from "@erp/shared/lib/period-month";

/**
 * URL search of the page "Kandidat WO Lama": the category and the period of the candidate read. The page holds no wire
 * schema: both keys are route state, and the read query is the existing candidate query.
 */
export const LegacyCandidatesSearchSchema = z.object({
    category: z.enum(["FRAGRANCE", "IMPORT", "LOCAL"]).optional(),
    month: zQueryNumber.pipe(z.number().int().min(1).max(12)).optional(),
    year: zQueryNumber.pipe(z.number().int().min(2000).max(2100)).optional(),
}).strict();
export type LegacyCandidatesSearchDTO = z.infer<typeof LegacyCandidatesSearchSchema>;

export function parseLegacyCandidatesSearch(search: unknown): LegacyCandidatesSearchDTO {
    return parseListSearch(LegacyCandidatesSearchSchema, typeof search === "object" && search !== null ? Object.fromEntries(Object.entries(search)) : {});
}

/** The period of the read: the URL period, else the current month (Asia/Jakarta), the month the API picks too. */
export function legacyCandidatesPeriod(search: LegacyCandidatesSearchDTO, now: Date = new Date()): { month: number; year: number } {
    if (search.month !== undefined && search.year !== undefined) return { month: search.month, year: search.year };
    const [year, month] = currentPeriodMonth(now).split("-").map(Number) as [number, number];
    return { month, year };
}

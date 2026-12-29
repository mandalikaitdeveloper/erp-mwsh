import { z } from "zod";

/** The most drafts one merge takes (api.md → Merge, the contract cap). */
export const MERGE_DRAFTS_MAX = 10;

const SLUG_MAX = 255;

/** The slugs of a comma list: trimmed, no empty part, no repeat, in URL order. */
export function splitSlugList(value: string | undefined): string[] {
    if (value === undefined) return [];
    return [...new Set(value.split(",").map((part) => part.trim()).filter((part) => part !== ""))];
}

const DraftSlugListSchema = z.string().refine((value) => {
    const slugs = splitSlugList(value);
    return slugs.length >= 1 && slugs.length <= MERGE_DRAFTS_MAX && slugs.every((slug) => slug.length <= SLUG_MAX);
}, "drafts takes 1 to 10 slugs");

/** URL search of `/purchase/po/merge` (ui.md → List state in the URL). The list stays one comma text, as the URL shows it. */
export const MergeSearchSchema = z.object({
    drafts: DraftSlugListSchema.optional(),
    main: z.string().trim().min(1).max(SLUG_MAX).optional(),
}).strict();
export type MergeSearchDTO = z.infer<typeof MergeSearchSchema>;

/** The drafts of the page and its main draft. `main` is the first draft unless the URL names one of the drafts. */
export function mergeSelectionOf(search: MergeSearchDTO): { drafts: string[]; main: string | null } {
    const drafts = splitSlugList(search.drafts);
    const main = search.main !== undefined && drafts.includes(search.main) ? search.main : (drafts[0] ?? null);
    return { drafts, main };
}

/** The `drafts` text of a link to the merge page (the first slug is the main draft). */
export const mergeDraftsParam = (slugs: readonly string[]): string => slugs.join(",");

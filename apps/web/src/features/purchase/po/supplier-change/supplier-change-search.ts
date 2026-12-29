import { z } from "zod";
import { splitSlugList } from "../merge/merge-search";

const LINE_SLUG_MAX = 255;

/** URL search of `/purchase/po/$slug/supplier` (ui.md → List state in the URL). The list stays one comma text, as the URL shows it. */
export const SupplierChangeSearchSchema = z.object({
    lines: z.string().refine((value) => {
        const slugs = splitSlugList(value);
        return slugs.length >= 1 && slugs.every((slug) => slug.length <= LINE_SLUG_MAX);
    }, "lines takes 1 or more line slugs").optional(),
}).strict();
export type SupplierChangeSearchDTO = z.infer<typeof SupplierChangeSearchSchema>;

/** The lines to move. `undefined` means every line of the draft (the whole-draft change, BR1). */
export function supplierChangeLinesOf(search: SupplierChangeSearchDTO): string[] | undefined {
    const slugs = splitSlugList(search.lines);
    return slugs.length > 0 ? slugs : undefined;
}

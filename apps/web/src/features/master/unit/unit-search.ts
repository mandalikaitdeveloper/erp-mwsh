import { z } from "zod";
import { parseListSearch } from "@/lib/list-search";
import { QueryUnitSchema, type QueryUnitDTO } from "@erp/shared/master/unit/unit.schema";
import { zQueryNumber } from "@erp/shared/lib/boundary";

export type UnitPageSearch = QueryUnitDTO & {
    tab?: "unit" | "conversion";
    conversion_search?: string;
    panel?: "create" | "edit";
    id?: number;
};

export function parseUnitSearch(search: Record<string, unknown>): UnitPageSearch {
    const parsed = parseListSearch(QueryUnitSchema.extend({
        tab: z.enum(["unit", "conversion"]).catch("unit"),
        conversion_search: z.string().trim().max(100).optional().catch(undefined),
        panel: z.enum(["create", "edit"]).optional().catch(undefined),
        id: zQueryNumber.pipe(z.number().int().positive()).optional().catch(undefined),
    }), search);
    if (parsed.panel === "edit" && !parsed.id) parsed.panel = undefined;
    if (parsed.panel !== "edit") parsed.id = undefined;
    return parsed;
}

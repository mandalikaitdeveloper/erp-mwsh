import {
    DISCONTINUE_FG_SORT_KEYS,
    DISCONTINUE_MATERIAL_REPORT_COLUMN_KEYS,
    type QueryDiscontinueFgDTO,
    type QueryDiscontinueMaterialDTO,
} from "@erp/shared/forecast/discontinue/discontinue.schema";
import type { DiscontinueSearch } from "./discontinue-search.schema";

const isFgSortKey = (key: string | undefined): key is (typeof DISCONTINUE_FG_SORT_KEYS)[number] =>
    DISCONTINUE_FG_SORT_KEYS.some((item) => item === key);

/** The report keys of the visible table columns. The Work Order column carries two report keys. */
export function toReportColumnIds(visibleIds: readonly string[] | undefined): string[] {
    if (!visibleIds) return [...DISCONTINUE_MATERIAL_REPORT_COLUMN_KEYS];
    return visibleIds.flatMap((id) => (id === "work_order" ? ["work_order_status", "work_order_quantity"] : [id]))
        .filter((id) => DISCONTINUE_MATERIAL_REPORT_COLUMN_KEYS.some((key) => key === id));
}

export function toMaterialQuery({ month, year, page, take, search, sortBy, order, priority }: DiscontinueSearch): QueryDiscontinueMaterialDTO {
    return { month, year, page, take, search, sortBy, order, priority };
}

/** The FG list accepts fewer sort keys than the material list; a key left over from the other tab is dropped. */
export function toFgQuery({ month, year, page, take, search, sortBy, order }: DiscontinueSearch): QueryDiscontinueFgDTO {
    return { month, year, page, take, search, sortBy: isFgSortKey(sortBy) ? sortBy : undefined, order };
}

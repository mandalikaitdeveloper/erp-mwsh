import { LIST_TAKE_MAX } from "@erp/shared/lib/boundary";
import { QueryOutletViewSchema, type QueryOutletViewDTO, type OutletViewOptionDTO } from "@erp/shared/outlet/view/view.schema";

export const currentPeriod = (now = new Date()): { month: number; year: number } => {
    const parts = new Intl.DateTimeFormat("en", { timeZone: "Asia/Jakarta", month: "numeric", year: "numeric" }).formatToParts(now);
    return { month: Number(parts.find((part) => part.type === "month")?.value), year: Number(parts.find((part) => part.type === "year")?.value) };
};
// A URL `take` outside 1..LIST_TAKE_MAX is dropped, so the schema default applies and the screen still loads (BR3, BR4).
export const dropInvalidTake = <T extends Record<string, unknown>>(search: T): T => {
    if (search.take === undefined) return search;
    const take = typeof search.take === "string" ? (search.take.trim() === "" ? Number.NaN : Number(search.take)) : search.take;
    if (typeof take === "number" && Number.isInteger(take) && take >= 1 && take <= LIST_TAKE_MAX) return search;
    const { take: _dropped, ...rest } = search;
    return rest as T; // reason: only the optional `take` key is removed
};
export const normalizeViewSearch = (search: Record<string, unknown>, now = new Date()): QueryOutletViewDTO => {
    const period = currentPeriod(now);
    const safe = dropInvalidTake(search);
    return QueryOutletViewSchema.parse({ ...safe, month: safe.month ?? period.month, year: safe.year ?? period.year });
};
export const changeViewQuery = (query: QueryOutletViewDTO, patch: Partial<QueryOutletViewDTO>): QueryOutletViewDTO => {
    const next = { ...query, ...patch, page: patch.page ?? 1 };
    if (patch.month !== undefined || patch.year !== undefined) {
        if (next.date?.slice(0, 7) !== `${next.year}-${String(next.month).padStart(2, "0")}`) next.date = undefined;
    }
    return QueryOutletViewSchema.parse(next);
};
export const validPage = (page: number, total: number, take: number): number => Math.min(page, Math.max(1, Math.ceil(total / take)));
export const viewFilterOptions = (options: OutletViewOptionDTO[], selectedCode?: string): Array<{ value: string; label: string }> => {
    const result = options.map((option) => ({ value: option.code, label: `${option.code} — ${option.name ?? "Nama tidak tersedia"}` }));
    if (selectedCode && !options.some((option) => option.code === selectedCode)) {
        result.push({ value: selectedCode, label: `${selectedCode} — Tidak tersedia pada periode ini` });
    }
    return result;
};

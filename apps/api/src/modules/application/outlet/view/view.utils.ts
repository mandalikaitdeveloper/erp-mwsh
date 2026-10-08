import { StorageError } from "../../../../lib/errors.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import type { OutletUploadRowDTO, OutletUploadKindDTO } from "@erp/shared/outlet/upload/upload.schema";
import type { QueryOutletViewDTO, ResponseOutletViewDTO, OutletViewRowDTO } from "./view.schema.js";

export const columnKey = (code: string, date: string): string => JSON.stringify([code, date]);
const compare = (a: string, b: string): number => a < b ? -1 : a > b ? 1 : 0;
const finiteAdd = (total: number, value: number): number => {
    const next = total + value;
    if (!Number.isFinite(next)) throw new StorageError("Total quantity file JSON aktif tidak valid");
    return next;
};
export const buildGrid = (
    kind: OutletUploadKindDTO, query: QueryOutletViewDTO, source: OutletUploadRowDTO[], revision: string | null,
    outletNames: Map<string, string>, productNames: Map<string, string>,
): ResponseOutletViewDTO => {
    const options = (codes: string[], names: Map<string, string>) => [...new Set(codes)].sort(compare).map((code) => ({ code, name: names.get(code) ?? null }));
    const needle = query.search?.toLocaleLowerCase("id-ID");
    const filtered = source.filter((row) =>
        (!query.outlet_code || row.outlet_code === query.outlet_code) &&
        (!query.product_code || row.product_code === query.product_code) &&
        (!query.date || row.date === query.date) &&
        (!needle || [row.outlet_code, row.product_code, outletNames.get(row.outlet_code) ?? "", productNames.get(row.product_code) ?? ""].some((text) => text.toLocaleLowerCase("id-ID").includes(needle))),
    );
    const columnsMap = new Map(filtered.map((row) => [columnKey(row.outlet_code, row.date), {
        key: columnKey(row.outlet_code, row.date), outlet_code: row.outlet_code, outlet_name: outletNames.get(row.outlet_code) ?? null, date: row.date,
    }]));
    const columns = [...columnsMap.values()].sort((a, b) => compare(a.outlet_code, b.outlet_code) || compare(a.date, b.date));
    const codes = [...new Set(filtered.map((row) => row.product_code))].sort(compare);
    const { skip, take } = GetPagination(query.page, query.take);
    const pageCodes = codes.slice(skip, skip + take);
    const rowMap = new Map<string, OutletViewRowDTO>(pageCodes.map((code) => [code, { product_code: code, product_name: productNames.get(code) ?? null, values: {} }]));
    let filteredTotal = 0;
    for (const row of filtered) {
        filteredTotal = finiteAdd(filteredTotal, row.quantity);
        const target = rowMap.get(row.product_code);
        if (target) target.values[columnKey(row.outlet_code, row.date)] = row.quantity;
    }
    const rows = [...rowMap.values()];
    const pageTotals = Object.fromEntries(columns.map((column) => [column.key, rows.reduce((total, row) => finiteAdd(total, row.values[column.key] ?? 0), 0)]));
    return {
        kind, month: query.month, year: query.year, has_data: revision !== null, revision,
        columns, rows, total: codes.length, page: query.page, take, query,
        page_column_totals: pageTotals, filtered_total_quantity: filteredTotal,
        outlet_options: options(source.map((row) => row.outlet_code), outletNames),
        product_options: options(source.map((row) => row.product_code), productNames),
    };
};

import { Prisma } from "@prisma/client";
import { encodeItemCsvText, ITEM_CSV_COLUMNS } from "@erp/shared/item/import/import.schema";
import {
    ITEM_FG_REPORT_COLUMN_KEYS,
    ITEM_RM_REPORT_COLUMN_KEYS,
    type RequestReportFgItemDTO,
    type RequestReportRmItemDTO,
    type ResponseItemDTO,
} from "@erp/shared/item/item.schema";
import { REPORT_MAX_ROWS, type ReportCellDTO, type ResponseTableReportDTO } from "@erp/shared/report/report.schema";
import prisma from "../../../config/prisma.js";
import { BadRequestError, ConflictError } from "../../../lib/errors.js";
import { REPORT_TX_MAX_WAIT_MS, REPORT_TX_TIMEOUT_MS, serializeTableReportCsv } from "../../../lib/table-report.js";
import { buildOrderBy, buildWhere, ITEM_INCLUDE, mapItem, type ItemTypeValue } from "./item.service.js";
import { canReadSupplier, unrestrictedSupplierAccess, type SupplierReadAccess } from "./item-supplier.service.js";

// CSV export of FG and RM items (BR11, S18). The columns are the import columns of the type, so an
// export file imports again. The controller owns the activity log (A04).

export type ItemReportRequest = RequestReportFgItemDTO | RequestReportRmItemDTO;

const ID_BATCH = 1_000;

const COLUMN_KEYS = { FG: ITEM_FG_REPORT_COLUMN_KEYS, RM: ITEM_RM_REPORT_COLUMN_KEYS } as const;

// The default file is the import file (BR11): `forecast_group` is on request only, because its header "Grup Forecast" is not an import header.
const DEFAULT_COLUMN_KEYS = {
    FG: ITEM_FG_REPORT_COLUMN_KEYS.filter((key) => key !== "forecast_group"),
    RM: ITEM_RM_REPORT_COLUMN_KEYS,
} as const;

// Report key -> header, by position: the key arrays and `ITEM_CSV_COLUMNS` share one order.
// S8: `forecast_group` is the one key whose header is not the import header (FORECAST GROUP): the report says "Grup Forecast".
const FORECAST_GROUP_HEADER = "Grup Forecast";
const headerOf = (type: ItemTypeValue, key: string): string => {
    if (key === "forecast_group") return FORECAST_GROUP_HEADER;
    const keys: readonly string[] = COLUMN_KEYS[type];
    return ITEM_CSV_COLUMNS[type][keys.indexOf(key)] ?? key;
};

// Security review L3: the export reads only the preferred supplier row, with the fields its cells use (S22, API4).
const REPORT_SUPPLIER_SELECT = {
    supplier_id: true,
    unit_price: true,
    currency: true,
    min_buy: true,
    lead_time: true,
    supplier: { select: { id: true, code: true, name: true, is_fragrance: true } },
} satisfies Prisma.ItemSupplierSelect;
const REPORT_ITEM_INCLUDE = {
    ...ITEM_INCLUDE,
    suppliers: { where: { is_preferred: true }, select: REPORT_SUPPLIER_SELECT },
    // The group name of the `forecast_group` column; one param row per FG item (item_id is unique).
    forecast_params: { select: { forecast_group: { select: { name: true } } } },
} satisfies Prisma.ItemInclude;

type ItemDetailRow = Prisma.ItemGetPayload<{ include: typeof REPORT_ITEM_INCLUDE }>;
type ReportSupplier = Prisma.ItemSupplierGetPayload<{ select: typeof REPORT_SUPPLIER_SELECT }>;

// One export row: the item and its preferred supplier row, only when the actor can read that supplier (BR10).
type ReportRow = { item: ResponseItemDTO; preferred: ReportSupplier | undefined; groupName: string | null };

const toReportRow = (row: ItemDetailRow, access: SupplierReadAccess): ReportRow => ({
    item: mapItem(row),
    preferred: row.suppliers.find((link) => canReadSupplier(link.supplier.is_fragrance, access)),
    groupName: row.forecast_params[0]?.forecast_group?.name ?? null,
});

const cellOf = ({ item, preferred, groupName }: ReportRow, key: string): ReportCellDTO => {
    switch (key) {
        case "category": return encodeItemCsvText(item.category.name);
        case "size": return item.size;
        case "gender": return item.gender;
        case "min_stock": return item.min_stock;
        case "is_others": return item.is_others;
        case "plan_purchase": return item.plan_purchase ?? null;
        // BR4: the import reads `Ya` or `Tidak` (`import.schema.ts`), so the export writes the same words, not TRUE or FALSE.
        case "special_test_required": return item.special_test_required === undefined ? null : item.special_test_required ? "Ya" : "Tidak";
        case "sku": return item.sku;
        case "name": return encodeItemCsvText(item.name);
        case "unit": return item.unit;
        case "status": return item.status;
        case "supplier_code": return preferred ? encodeItemCsvText(preferred.supplier.code) : null;
        case "supplier_name": return preferred ? encodeItemCsvText(preferred.supplier.name) : null;
        case "unit_price": return preferred ? Number(preferred.unit_price) : null;
        case "currency": return preferred?.currency ?? null;
        case "min_buy": return preferred && preferred.min_buy !== null ? Number(preferred.min_buy) : null;
        case "lead_time": return preferred?.lead_time ?? null;
        case "forecast_group": return groupName;
        default: return null;
    }
};

const tooLarge = () => new BadRequestError("Data terlalu besar. Persempit filter; maksimal 50.000 baris.");
const staleSelection = () => new ConflictError("Pilihan data berubah. Refresh dan pilih ulang.");

const chunk = <T>(values: readonly T[], size: number): T[][] => {
    const parts: T[][] = [];
    for (let index = 0; index < values.length; index += size) parts.push(values.slice(index, index + size));
    return parts;
};

type SortKey = "sku" | "name" | "category" | "status" | "updated_at" | "created_at";

// A selected set sorts in memory; `category` compares by the category name, as the list order does (D05).
const compareItems = (sortBy: SortKey, sortOrder: "asc" | "desc") => (left: ReportRow, right: ReportRow): number => {
    const a = sortBy === "category" ? left.item.category.name : left.item[sortBy];
    const b = sortBy === "category" ? right.item.category.name : right.item[sortBy];
    const first = a instanceof Date && b instanceof Date ? a.getTime() - b.getTime() : String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0;
    const ordered = sortOrder === "desc" ? -first : first;
    return ordered !== 0 ? ordered : left.item.id < right.item.id ? -1 : left.item.id > right.item.id ? 1 : 0;
};

// One read-only snapshot: the count and the rows share a RepeatableRead transaction (C05, D09).
// The count runs first, so an over-cap filter is refused before any row is read (S18).
// BR8, BR12: the filter takes the supplier read access, so a row the actor cannot read never matches.
export const reportItemRows = async (
    type: ItemTypeValue,
    request: ItemReportRequest,
    access: SupplierReadAccess = unrestrictedSupplierAccess,
): Promise<ResponseTableReportDTO> =>
    prisma.$transaction(
        async (tx) => {
            await tx.$executeRaw`SET TRANSACTION READ ONLY`;
            const requested: readonly string[] | undefined = request.columns;
            const keys: readonly string[] = requested ?? DEFAULT_COLUMN_KEYS[type];
            const filter = buildWhere(type, request.query ?? {}, access);
            const sortBy = request.query?.sortBy ?? "updated_at";
            const sortOrder = request.query?.sortOrder ?? "desc";

            let items: ReportRow[];
            if (request.scope === "SELECTED") {
                const batches = chunk(request.selected_ids, ID_BATCH);
                const counts = await Promise.all(batches.map((ids) => tx.item.count({ where: { AND: [filter, { id: { in: ids } }] } })));
                const total = counts.reduce((sum, count) => sum + count, 0);
                if (total > REPORT_MAX_ROWS) throw tooLarge();
                if (total !== request.selected_ids.length) throw staleSelection();
                const rows = (
                    await Promise.all(
                        batches.map((ids) => tx.item.findMany({ where: { AND: [filter, { id: { in: ids } }] }, include: REPORT_ITEM_INCLUDE })),
                    )
                ).flat();
                items = rows.map((row) => toReportRow(row, access)).sort(compareItems(sortBy, sortOrder));
            } else {
                const total = await tx.item.count({ where: filter });
                if (total > REPORT_MAX_ROWS) throw tooLarge();
                const rows = await tx.item.findMany({
                    where: filter,
                    include: REPORT_ITEM_INCLUDE,
                    orderBy: buildOrderBy(sortBy, sortOrder),
                });
                items = rows.map((row) => toReportRow(row, access));
            }

            return {
                title: `Item ${type}`,
                columns: keys.map((key) => ({ key, label: headerOf(type, key) })),
                rows: items.map((entry) => Object.fromEntries(keys.map((key) => [key, cellOf(entry, key)]))),
                total: items.length,
            };
        },
        {
            isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
            maxWait: REPORT_TX_MAX_WAIT_MS,
            timeout: REPORT_TX_TIMEOUT_MS,
        },
    );

// BR25, S02: the print log names the type, scope, and column count. It never holds a SKU or a row value.
export const describeItemPrint = (
    type: ItemTypeValue,
    request: { scope: "ALL" | "SELECTED"; columns?: readonly string[] | undefined },
): string => `Report ${type.toLowerCase()} item: print, scope=${request.scope}, columns=${request.columns?.length ?? "default"}`;

// The formula-safe cell (S18, AB4, BR12) is shared with the other table reports (lib/table-report.ts).
// The re-export keeps the item issuance import path working.
export { escapeCell } from "../../../lib/table-report.js";

// Name and category carry the reversible marker (BR11, `encodeItemCsvText`); the CSV layout is the shared table report layout.
export const reportItemCsv = async (
    type: ItemTypeValue,
    request: ItemReportRequest,
    access: SupplierReadAccess = unrestrictedSupplierAccess,
): Promise<Buffer> => serializeTableReportCsv(await reportItemRows(type, request, access));

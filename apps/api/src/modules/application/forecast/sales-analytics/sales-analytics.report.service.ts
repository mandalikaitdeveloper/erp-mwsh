import { Prisma } from "@prisma/client";
import type { z } from "zod";
import type { ReportCellDTO } from "@erp/shared/report/report.schema";
import prisma from "../../../../config/prisma.js";
import { BadRequestError } from "../../../../lib/errors.js";
import { assertReportSize, assertSelectedMembership } from "../../../../lib/table-report.js";
import {
    QuerySalesAnalyticsReportSchema,
    RequestSalesAnalyticsReportSchema,
    ResponseSalesAnalyticsReportSchema,
    SalesAnalyticsReportColumnSchema,
    type ResponseSalesAnalyticsReportDTO,
    type ResponseSalesAnalyticsSummaryItemDTO,
    type SalesAnalyticsReportColumnDTO,
} from "./sales-analytics.schema.js";
import { countScope, readFgRows, readSummary, resolveChannelIds, resolveWindow, type FgRow, type SalesAnalyticsWindow } from "./sales-analytics.service.js";

// The column ids keep their names (fg_code, fg_name, fg_size); their values come from the item fields (BR18).
// Table reports (CSV and print) of Sales Analytics: docs/modules/table-reports.md. Read-only (S18).

/** The request as the route validates it: channel_codes is an array here, a comma string on the wire. */
export type SalesAnalyticsReportRequest = z.output<typeof RequestSalesAnalyticsReportSchema>;

const FIXED_LABELS = {
    fg_code: "SKU",
    fg_name: "Nama",
    category_name: "Kategori",
    fg_size: "Ukuran",
    unit_name: "Satuan",
    total_quantity: "Total",
} as const;

const TOTAL_LABELS = { all: "TOTAL ALL FG", hampers: "TOTAL ALL HAMPERS" } as const;
const TAB_TITLES = { all: "Semua FG", hampers: "Hampers" } as const;

const pad = (month: number): string => String(month).padStart(2, "0");
const column = (key: string): SalesAnalyticsReportColumnDTO => SalesAnalyticsReportColumnSchema.parse(key);

const defaultColumns = (window: SalesAnalyticsWindow): SalesAnalyticsReportColumnDTO[] => [
    column("fg_code"), column("fg_name"), column("category_name"), column("fg_size"), column("unit_name"),
    ...window.periods.flatMap((period) => [column(`qty_${period.year}_${pad(period.month)}`), column(`mom_${period.year}_${pad(period.month)}`)]),
    column("total_quantity"),
];

const labelOf = (key: SalesAnalyticsReportColumnDTO): string => {
    if (key.startsWith("qty_")) return `Qty ${key.slice(4, 8)}-${key.slice(9)}`;
    if (key.startsWith("mom_")) return `MoM ${key.slice(4, 8)}-${key.slice(9)} (%)`;
    return FIXED_LABELS[key as keyof typeof FIXED_LABELS];
};

/** A requested period column must belong to the resolved window (400). */
const resolveColumns = (requested: readonly SalesAnalyticsReportColumnDTO[] | undefined, window: SalesAnalyticsWindow): SalesAnalyticsReportColumnDTO[] => {
    const all = defaultColumns(window);
    if (requested === undefined) return all;
    const allowed = new Set<string>(all);
    if (requested.some((key) => !allowed.has(key))) {
        throw new BadRequestError("Kolom periode di luar rentang laporan.");
    }
    return [...requested];
};

const monthKeyOf = (key: SalesAnalyticsReportColumnDTO): string => `${key.slice(4, 8)}-${key.slice(9)}`;

/** One FG line, projected on the requested columns. */
const fgCells = (row: FgRow, columns: readonly SalesAnalyticsReportColumnDTO[]): Record<string, ReportCellDTO> => {
    const months = new Map(row.months.map((month) => [`${month.year}-${pad(month.month)}`, month]));
    return Object.fromEntries(columns.map((key): [string, ReportCellDTO] => {
        if (key === "fg_code") return [key, row.sku];
        if (key === "fg_name") return [key, row.name];
        if (key === "category_name") return [key, row.category_name];
        if (key === "fg_size") return [key, row.size];
        if (key === "unit_name") return [key, row.unit_name];
        if (key === "total_quantity") return [key, row.total_quantity];
        const month = months.get(monthKeyOf(key));
        return [key, key.startsWith("qty_") ? (month?.quantity ?? 0) : (month?.percentage ?? null)];
    }));
};

/** The TOTAL ALL line: the BR8 monthly totals of the whole tab. */
const totalCells = (summary: readonly ResponseSalesAnalyticsSummaryItemDTO[], columns: readonly SalesAnalyticsReportColumnDTO[], tab: keyof typeof TOTAL_LABELS): Record<string, ReportCellDTO> => {
    const byMonth = new Map(summary.map((item) => [`${item.year}-${pad(item.month)}`, item]));
    const windowTotal = summary.reduce((sum, item) => sum + item.quantity, 0);
    return Object.fromEntries(columns.map((key): [string, ReportCellDTO] => {
        if (key === "fg_code") return [key, TOTAL_LABELS[tab]];
        if (key === "total_quantity") return [key, windowTotal];
        if (key === "fg_name" || key === "category_name" || key === "fg_size" || key === "unit_name") return [key, null];
        const item = byMonth.get(monthKeyOf(key));
        return [key, key.startsWith("qty_") ? (item?.quantity ?? 0) : (item?.percentage ?? null)];
    }));
};

/**
 * The report dataset: FG rows plus the TOTAL ALL row, read in one read-only snapshot.
 * @throws ValidationError (422) when the period is out of range or a channel code is unknown.
 * @throws BadRequestError (400) when a period column is outside the window, or the scope holds more than the report cap.
 * @throws ConflictError (409) when a SELECTED item id is no longer in the tab, the search, or the active FG list.
 */
export const reportRows = async (request: SalesAnalyticsReportRequest, now: Date = new Date()): Promise<ResponseSalesAnalyticsReportDTO> =>
    prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SET TRANSACTION READ ONLY`;
        const query = request.query ?? QuerySalesAnalyticsReportSchema.parse({});
        const window = resolveWindow(query, now);
        const columns = resolveColumns(request.columns, window);
        const channelIds = await resolveChannelIds(tx, query.channel_codes);
        const selected = request.scope === "SELECTED" ? request.selected_ids : undefined;
        const scope = { tab: query.tab, search: query.search, itemIds: selected };

        // S18: count first. A selection that matches fewer FG than named is stale (409, AB4).
        const count = await countScope(tx, scope);
        if (selected !== undefined && count !== selected.length) assertSelectedMembership(selected, []);
        assertReportSize(count);

        const { rows } = await readFgRows(tx, { scope, window, channelIds, sortBy: query.sort_by, sortOrder: query.sort_order });
        const summary = await readSummary(tx, query.tab, window, channelIds);

        return ResponseSalesAnalyticsReportSchema.parse({
            title: `Sales Analytics ${TAB_TITLES[query.tab]}`,
            columns: columns.map((key) => ({ key, label: labelOf(key) })),
            rows: rows.map((row) => fgCells(row, columns)),
            total: rows.length,
            periods: window.periods,
            total_row: totalCells(summary, columns, query.tab),
        });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, maxWait: 10_000, timeout: 55_000 });

const escapeCell = (value: ReportCellDTO): string => {
    const text = value === null ? "" : String(value);
    // S18: a text cell that starts with a formula character gets a quote prefix. Numbers stay as they are.
    const safe = typeof value === "string" && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
    return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};

/**
 * BOM, CRLF, FG rows, then the TOTAL ALL line last (BR12).
 * @throws ValidationError (422), BadRequestError (400), ConflictError (409): as `reportRows`.
 */
export const reportCsv = async (request: SalesAnalyticsReportRequest, now: Date = new Date()): Promise<Buffer> => {
    const report = await reportRows(request, now);
    const line = (row: Record<string, ReportCellDTO>) => report.columns.map((item) => escapeCell(row[item.key] ?? null)).join(",");
    const lines = [
        report.columns.map((item) => escapeCell(item.label)).join(","),
        ...report.rows.map(line),
        line(report.total_row),
    ];
    return Buffer.from(`﻿${lines.join("\r\n")}\r\n`, "utf8");
};

import { Prisma } from "@prisma/client";
import type { Context, MiddlewareHandler } from "hono";
import { getConnInfo } from "hono/bun";
import { yearMonthRange, type YearMonth } from "@erp/shared/lib/period-month";
import { REPORT_MAX_ROWS, type ReportCellDTO, type ResponseTableReportDTO } from "@erp/shared/report/report.schema";
import prisma from "../../../../config/prisma.js";
import { BadRequestError, ConflictError } from "../../../../lib/errors.js";
import { rateLimiter } from "../../../../middleware/rate.limit.js";
import { escapeCell } from "../shared/item-report.shared.js";
import { resolveListPeriodRange } from "./issuance-period.shared.js";
import {
    eligibleClause,
    groupByItem,
    issuanceInclude,
    itemSelect,
    LIST_ORDER_EXPR,
    lockOf,
    REKAP_ORDER_EXPR,
    searchClause,
    type IssuanceType,
} from "./issuance.service.js";
import type {
    RequestItemIssuanceRekapReportFgDTO,
    RequestItemIssuanceRekapReportRmDTO,
    RequestItemIssuanceReportFgDTO,
    RequestItemIssuanceReportRmDTO,
} from "./issuance.schema.js";

// Print data and CSV of item issuance, both tabs, FG and RM (BR10, BR11, S18). The default CSV is the
// multi import format: `SKU` plus the active channel codes, so the file imports again (BR11, AC17).
// The controller owns the activity log (A04).

// S15: rate limit identity by the trusted connection address, as `middleware/rate.limit.ts` does.
// A forwarded header can be spoofed, so it is never read.
export const clientIpIdentity = (c: Context): string => {
    let ip = "127.0.0.1";
    try {
        const address = getConnInfo(c).remote.address;
        if (address) ip = address;
    } catch { /* No connection info (for example in a unit test): use the shared fallback bucket. */ }
    return `ip:${ip}`;
};

// Security F2, S15: each report reads up to 50,000 rows; 30 per account per minute and 30 per client IP per minute
// (rules.md S15: per account and per IP). The import template download shares both limiters (T9, N3).
// NODE_ENV=test skips both (L190).
const limitReportsPerAccount = rateLimiter({ namespace: "item-issuance-report", maxRequests: 30, interval: 60, temporaryBlockDuration: 0, enableBlocking: false });
const limitReportsPerIp = rateLimiter({ namespace: "item-issuance-report-ip", maxRequests: 30, interval: 60, temporaryBlockDuration: 0, enableBlocking: false, identify: clientIpIdentity });
export const limitReports: MiddlewareHandler = async (c, next) => {
    await limitReportsPerAccount(c, async () => { await limitReportsPerIp(c, next); });
};

export type IssuancePeriodReportRequest = RequestItemIssuanceReportFgDTO | RequestItemIssuanceReportRmDTO;
export type IssuanceRekapReportRequest = RequestItemIssuanceRekapReportFgDTO | RequestItemIssuanceRekapReportRmDTO;
export type IssuanceReportPurpose = "print" | "csv";
export type IssuanceReportChannel = { code: string; name: string };
export type IssuancePeriodReport = ResponseTableReportDTO & { periods: YearMonth[]; channels: IssuanceReportChannel[] };
export type IssuanceRekapReport = ResponseTableReportDTO & { year: number; month: number; channels: IssuanceReportChannel[] };

const ID_BATCH = 1_000;

// S22: the request timeout in `app.ts` is 60 s. Wait for a connection at most 10 s and run at most
// 45 s, so the transaction ends before Hono answers 408 and nothing runs on after the answer.
export const ISSUANCE_REPORT_TX_MAX_WAIT_MS = 10_000;
export const ISSUANCE_REPORT_TX_TIMEOUT_MS = 45_000;

const tooLarge = () => new BadRequestError("Data terlalu besar. Persempit filter; maksimal 50.000 baris.");
const staleSelection = () => new ConflictError("Pilihan data berubah. Refresh dan pilih ulang.");
const unknownColumn = () => new BadRequestError("Kolom laporan tidak tersedia pada filter ini.");

const chunk = <T>(values: readonly T[], size: number): T[][] => {
    const parts: T[][] = [];
    for (let index = 0; index < values.length; index += size) parts.push(values.slice(index, index + size));
    return parts;
};

const FIXED_LABELS: Record<string, string> = {
    sku: "SKU",
    name: "Nama",
    unit: "Satuan",
    size: "Ukuran",
    total_qty: "Total",
    locked: "Terkunci",
    updated_at: "Diubah",
};

type ReadTx = Prisma.TransactionClient;
type ChannelRow = { code: string; name: string; is_active: boolean };

const readOnlyTransaction = <Result>(work: (tx: ReadTx) => Promise<Result>): Promise<Result> =>
    prisma.$transaction(
        async (tx) => {
            await tx.$executeRaw`SET TRANSACTION READ ONLY`;
            return work(tx);
        },
        {
            isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
            maxWait: ISSUANCE_REPORT_TX_MAX_WAIT_MS,
            timeout: ISSUANCE_REPORT_TX_TIMEOUT_MS,
        },
    );

// The count runs first: an over-cap filter is refused before any row is read (S18). A selected set
// must match the filter exactly, or the selection is stale (409).
const readOrderedItemIds = async (
    tx: ReadTx,
    filtered: Prisma.Sql,
    sortOrder: "asc" | "desc",
    selected: readonly string[] | undefined,
): Promise<string[]> => {
    const [counted] = await tx.$queryRaw<Array<{ total: number }>>`SELECT COUNT(*)::int AS total FROM (${filtered}) f`;
    const total = counted?.total ?? 0;
    if (total > REPORT_MAX_ROWS) throw tooLarge();
    if (selected && total !== selected.length) throw staleSelection();
    const dir = sortOrder === "asc" ? Prisma.sql`ASC` : Prisma.sql`DESC`;
    const rows = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM (${filtered}) f ORDER BY sort_value ${dir}, sku ASC`;
    return rows.map((row) => row.id);
};

const selectedClause = (selected: readonly string[] | undefined): Prisma.Sql =>
    selected ? Prisma.sql`AND it.id = ANY(${[...selected]}::text[])` : Prisma.empty;

const readItems = async (tx: ReadTx, ids: readonly string[]) =>
    (await Promise.all(chunk(ids, ID_BATCH).map((batch) => tx.item.findMany({ where: { id: { in: batch } }, select: itemSelect })))).flat();

const readIssuances = async (tx: ReadTx, type: IssuanceType, ids: readonly string[], where: Prisma.ItemIssuanceWhereInput) =>
    (
        await Promise.all(
            chunk(ids, ID_BATCH).map((batch) =>
                tx.itemIssuance.findMany({ where: { item_id: { in: batch }, item_type: type, ...where }, include: issuanceInclude }),
            ),
        )
    ).flat();

const readChannels = (tx: ReadTx): Promise<ChannelRow[]> =>
    tx.issuanceChannel.findMany({ select: { code: true, name: true, is_active: true }, orderBy: [{ code: "asc" }, { id: "asc" }] });

const channelKey = (code: string) => `channel_${code}`;

// The default CSV is the import format: `SKU` plus the active channels, nothing else (BR11). A channel
// that is inactive is not in it, because the import refuses its column (BR19).
const csvKeys = (channels: readonly ChannelRow[]): string[] => [
    "sku",
    ...channels.filter((channel) => channel.is_active).map((channel) => channelKey(channel.code)),
];

// The default print columns lead with the item columns; FG adds its size.
const printLead = (type: IssuanceType): string[] => ["sku", "name", "unit", ...(type === "FG" ? ["size"] : [])];

// A print shows the active channels and any inactive channel that holds a quantity in the rows.
const printChannelKeys = (channels: readonly ChannelRow[], used: ReadonlySet<string>): string[] =>
    channels.filter((channel) => channel.is_active || used.has(channel.code)).map((channel) => channelKey(channel.code));

const resolveColumns = (keys: readonly string[], labels: ReadonlyMap<string, string>) => {
    if (keys.some((key) => !labels.has(key))) throw unknownColumn();
    return keys.map((key) => ({ key, label: labels.get(key) ?? key }));
};

// A CSV header names a channel by its code (import format); a print header names it by its name.
const labelMap = (purpose: IssuanceReportPurpose, channels: readonly ChannelRow[], extra: ReadonlyArray<readonly [string, string]> = []) =>
    new Map<string, string>([
        ...Object.entries(FIXED_LABELS),
        ...extra,
        ...channels.map((channel) => [channelKey(channel.code), purpose === "csv" ? channel.code : channel.name] as const),
    ]);

const itemCells = (item: Awaited<ReturnType<typeof readItems>>[number]): Record<string, ReportCellDTO> => ({
    sku: item.sku,
    name: item.name,
    unit: item.unit.name,
    size: item.size?.size ?? null,
});

const periodKey = (period: YearMonth) => `period_${period.year}_${period.month}`;

// ---- Tab "Per Periode" -----------------------------------------------------------------------

export const reportIssuancePeriodRows = async (
    type: IssuanceType,
    request: IssuancePeriodReportRequest,
    purpose: IssuanceReportPurpose,
): Promise<IssuancePeriodReport> =>
    readOnlyTransaction(async (tx) => {
        const query = request.query ?? {};
        const selected = request.scope === "SELECTED" ? request.selected_ids : undefined;
        const { startYear, startMonth, endYear, endMonth } = resolveListPeriodRange(query);
        const channelJoin = query.channel_code
            ? Prisma.sql`INNER JOIN issuance_channels ch ON ch.id = iss.channel_id AND ch.code = ${query.channel_code}`
            : Prisma.empty;
        const ids = await readOrderedItemIds(
            tx,
            Prisma.sql`
                SELECT it.id, it.sku, ${LIST_ORDER_EXPR[query.sortBy ?? "total_qty"]} AS sort_value
                FROM items it
                INNER JOIN item_issuances iss
                        ON iss.item_id = it.id
                       AND iss.item_type = ${type}::"ItemType"
                       AND (iss.year > ${startYear} OR (iss.year = ${startYear} AND iss.month >= ${startMonth}))
                       AND (iss.year < ${endYear} OR (iss.year = ${endYear} AND iss.month <= ${endMonth}))
                ${channelJoin}
                WHERE it.type = ${type}::"ItemType"
                  AND it.deleted_at IS NULL
                  ${eligibleClause(type)}
                  ${searchClause(query.search)}
                  ${selectedClause(selected)}
                GROUP BY it.id
            `,
            query.sortOrder ?? "desc",
            selected,
        );

        const [items, issuances, channels] = await Promise.all([
            readItems(tx, ids),
            readIssuances(tx, type, ids, {
                AND: [
                    { OR: [{ year: { gt: startYear } }, { year: startYear, month: { gte: startMonth } }] },
                    { OR: [{ year: { lt: endYear } }, { year: endYear, month: { lte: endMonth } }] },
                ],
                ...(query.channel_code && { channel: { code: query.channel_code } }),
            }),
            readChannels(tx),
        ]);
        const itemById = new Map(items.map((item) => [item.id, item]));
        const grouped = groupByItem(issuances);
        const periods = yearMonthRange({ year: startYear, month: startMonth }, { year: endYear, month: endMonth });
        const periodKeys = periods.map(periodKey);

        const labels = labelMap(purpose, channels, periods.map((period) => [periodKey(period), `${period.year}-${String(period.month).padStart(2, "0")}`] as const));
        const requested: readonly string[] | undefined = request.columns;
        const columns = resolveColumns(requested ?? (purpose === "csv" ? csvKeys(channels) : [...printLead(type), ...periodKeys, "total_qty", "locked", "updated_at"]), labels);

        const rows = ids.flatMap((id) => {
            const item = itemById.get(id);
            const records = grouped.get(id) ?? [];
            if (!item || records.length === 0) return [];
            const cells: Record<string, ReportCellDTO> = { ...itemCells(item) };
            const periodQty = new Map<string, number>();
            const channelQty = new Map<string, number>();
            let total = 0;
            for (const record of records) {
                const qty = Number(record.qty);
                const key = periodKey(record);
                periodQty.set(key, (periodQty.get(key) ?? 0) + qty);
                channelQty.set(record.channel.code, (channelQty.get(record.channel.code) ?? 0) + qty);
                total += qty;
            }
            for (const key of periodKeys) cells[key] = periodQty.get(key) ?? null;
            for (const channel of channels) cells[channelKey(channel.code)] = channelQty.get(channel.code) ?? 0;
            cells.total_qty = total;
            cells.locked = lockOf(records).locked_at !== null;
            cells.updated_at = records.reduce((latest, record) => (record.updated_at > latest ? record.updated_at : latest), records[0]!.updated_at).toISOString();
            return [Object.fromEntries(columns.map((column) => [column.key, cells[column.key] ?? null]))];
        });

        return {
            title: `Pengeluaran ${type === "FG" ? "Finish Good" : "Raw Material"}`,
            columns,
            rows,
            total: rows.length,
            periods,
            channels: channels.map((channel) => ({ code: channel.code, name: channel.name })),
        };
    });

// ---- Tab "Rekap Bulanan" ---------------------------------------------------------------------

export const reportIssuanceRekapRows = async (
    type: IssuanceType,
    request: IssuanceRekapReportRequest,
    purpose: IssuanceReportPurpose,
): Promise<IssuanceRekapReport> =>
    readOnlyTransaction(async (tx) => {
        const query = request.query;
        // The shared schema refuses a rekap request without a period; this guard narrows the type.
        if (!query) throw new BadRequestError("Rekap requires an explicit year and month");
        const selected = request.scope === "SELECTED" ? request.selected_ids : undefined;
        const ids = await readOrderedItemIds(
            tx,
            Prisma.sql`
                SELECT it.id, it.sku, ${REKAP_ORDER_EXPR[query.sortBy ?? "total_qty"]} AS sort_value
                FROM items it
                INNER JOIN item_issuances iss
                        ON iss.item_id = it.id
                       AND iss.item_type = ${type}::"ItemType"
                       AND iss.year = ${query.year}
                       AND iss.month = ${query.month}
                WHERE it.type = ${type}::"ItemType"
                  AND it.deleted_at IS NULL
                  ${eligibleClause(type)}
                  ${searchClause(query.search)}
                  ${selectedClause(selected)}
                GROUP BY it.id
            `,
            query.sortOrder ?? "desc",
            selected,
        );

        const [items, issuances, channels] = await Promise.all([
            readItems(tx, ids),
            readIssuances(tx, type, ids, { year: query.year, month: query.month }),
            readChannels(tx),
        ]);
        const itemById = new Map(items.map((item) => [item.id, item]));
        const grouped = groupByItem(issuances);
        const usedChannels = new Set(issuances.map((row) => row.channel.code));

        const labels = labelMap(purpose, channels);
        const requested: readonly string[] | undefined = request.columns;
        const columns = resolveColumns(requested ?? (purpose === "csv" ? csvKeys(channels) : [...printLead(type), ...printChannelKeys(channels, usedChannels), "total_qty", "locked"]), labels);

        const rows = ids.flatMap((id) => {
            const item = itemById.get(id);
            const records = grouped.get(id) ?? [];
            if (!item || records.length === 0) return [];
            const cells: Record<string, ReportCellDTO> = { ...itemCells(item) };
            const qtyByChannel = new Map(records.map((record) => [record.channel.code, Number(record.qty)]));
            for (const channel of channels) cells[channelKey(channel.code)] = qtyByChannel.get(channel.code) ?? 0;
            cells.total_qty = [...qtyByChannel.values()].reduce((sum, qty) => sum + qty, 0);
            cells.locked = lockOf(records).locked_at !== null;
            return [Object.fromEntries(columns.map((column) => [column.key, cells[column.key] ?? null]))];
        });

        return {
            title: `Rekap ${type === "FG" ? "Finish Good" : "Raw Material"}`,
            columns,
            rows,
            total: rows.length,
            year: query.year,
            month: query.month,
            channels: channels.map((channel) => ({ code: channel.code, name: channel.name })),
        };
    });

// ---- CSV and log text ------------------------------------------------------------------------

// UTF-8 BOM, CRLF line ends, formula-safe cells (S18, AB6). The BOM is the `\uFEFF` escape (L187).
const serializeReportCsv = (report: ResponseTableReportDTO): Buffer => {
    const lines = [
        report.columns.map((column) => escapeCell(column.label)).join(","),
        ...report.rows.map((row) => report.columns.map((column) => escapeCell(row[column.key] ?? null)).join(",")),
    ];
    return Buffer.from(`\uFEFF${lines.join("\r\n")}\r\n`, "utf8");
};

export const reportIssuancePeriodCsv = async (type: IssuanceType, request: IssuancePeriodReportRequest): Promise<Buffer> =>
    serializeReportCsv(await reportIssuancePeriodRows(type, request, "csv"));

export const reportIssuanceRekapCsv = async (type: IssuanceType, request: IssuanceRekapReportRequest): Promise<Buffer> =>
    serializeReportCsv(await reportIssuanceRekapRows(type, request, "csv"));

// BR17, S02: the log names the type, tab, format, scope, and column count. It holds no SKU or row value.
export const describeIssuanceReport = (
    type: IssuanceType,
    tab: "period" | "rekap",
    format: IssuanceReportPurpose,
    request: { scope: "ALL" | "SELECTED"; columns?: readonly string[] | undefined },
): string => `Report ${type.toLowerCase()} item issuance: ${tab} ${format}, scope=${request.scope}, columns=${request.columns?.length ?? "default"}`;

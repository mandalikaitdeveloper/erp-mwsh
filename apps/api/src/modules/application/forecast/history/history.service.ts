import type { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import type {
    ForecastArchiveScopeDTO,
    ForecastHistoryContextDTO,
    ForecastHistoryIndexItemDTO,
    ForecastHistoryStoredRowDTO,
    QueryForecastHistoryDTO,
    ResponseForecastHistoryListDTO,
    ResponseForecastHistoryRowDTO,
    ResponseForecastHistoryRowsDTO,
} from "@erp/shared/forecast/history/history.schema";
import { BadRequestError, NotFoundError } from "../../../../lib/errors.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import {
    findHistoryHeader,
    listArchiveRows,
    mapStoredRow,
    parseHistoryContext,
    readArchiveRow,
    type HistoryHeader,
} from "./history.read.shared.js";

const EXPORT_MAX_ROWS = 50_000;

const toIndexItem = (header: HistoryHeader, rowCount: number): ForecastHistoryIndexItemDTO => {
    if (header.completeness === "LEGACY_INCOMPLETE") {
        return {
            archive_id: header.id,
            scope: header.scope as ForecastArchiveScopeDTO,
            month: header.month,
            year: header.year,
            state: "LEGACY_INCOMPLETE",
            completeness: "LEGACY_INCOMPLETE",
            horizon: null,
            po_months: null,
            source: null,
            finalized_at: null,
            finalized_by: null,
            row_count: rowCount,
            total_need: null,
        };
    }
    const context = parseHistoryContext(header);
    return {
        archive_id: header.id,
        scope: header.scope as ForecastArchiveScopeDTO,
        month: header.month,
        year: header.year,
        state: context.state,
        completeness: "COMPLETE",
        horizon: header.horizon,
        po_months: header.po_months,
        source: context.state === "COMPLETE" ? context.source : null,
        finalized_at: context.state === "COMPLETE" ? context.finalized_at : null,
        finalized_by: header.finalized_by,
        row_count: rowCount,
        total_need: null,
    };
};

const toStoredRow = (
    record: Parameters<typeof mapStoredRow>[0],
    scope: ForecastArchiveScopeDTO,
): ForecastHistoryStoredRowDTO => {
    const stored = mapStoredRow(record, scope);
    return {
        scope: stored.scope,
        entity_key: stored.entity_key,
        slug: stored.slug,
        code: stored.code,
        name: stored.name,
        supplier_group: stored.supplier_group,
        hidden: stored.hidden,
        ordinal: stored.ordinal,
        need_quantity: stored.need_quantity,
        payload: stored.payload,
        provenance: stored.provenance,
    };
};

/** Paginated archive headers restricted to the caller's authorized scopes. */
export const index = async (
    allowedScopes: ForecastArchiveScopeDTO[],
    query: QueryForecastHistoryDTO,
): Promise<ResponseForecastHistoryListDTO> => {
    const page = Number(query.page ?? 1);
    const { skip, take } = GetPagination(page, Number(query.take ?? 25));
    const scopes = query.scope
        ? allowedScopes.filter((scope) => scope === query.scope)
        : allowedScopes;
    const where: Prisma.ForecastArchiveWhereInput = { scope: { in: scopes } };
    if (query.year) where.year = query.year;
    if (query.month) where.month = query.month;

    const [headers, total] = await Promise.all([
        prisma.forecastArchive.findMany({
            where,
            skip,
            take,
            orderBy: [{ year: "desc" }, { month: "desc" }, { scope: "asc" }],
            include: { _count: { select: { rows: true } } },
        }),
        prisma.forecastArchive.count({ where }),
    ]);
    return {
        items: headers.map((header) => toIndexItem(header, header._count.rows)),
        total,
        page,
        take,
        query,
    };
};

/** Single authorized archive header as an index item. */
export const detail = async (archiveId: string): Promise<ForecastHistoryIndexItemDTO> => {
    const header = await prisma.forecastArchive.findUnique({
        where: { id: archiveId },
        include: { _count: { select: { rows: true } } },
    });
    if (!header) throw new NotFoundError("Arsip periode tidak ditemukan");
    return toIndexItem(header, header._count.rows);
};

/** Resolve the period context. Live when no archive exists. */
export const period = async (
    scope: ForecastArchiveScopeDTO,
    month: number,
    year: number,
): Promise<ForecastHistoryContextDTO> => {
    const header = await findHistoryHeader(prisma, scope, year, month);
    if (!header) return { state: "LIVE", scope, month, year };
    return parseHistoryContext(header);
};

const requireHeader = async (archiveId: string): Promise<HistoryHeader> => {
    const header = await prisma.forecastArchive.findUnique({ where: { id: archiveId } });
    if (!header) throw new NotFoundError("Arsip periode tidak ditemukan");
    return header;
};

/** Typed stored rows for one archive with its frozen context. */
export const rows = async (
    archiveId: string,
    query: QueryForecastHistoryDTO,
): Promise<ResponseForecastHistoryRowsDTO> => {
    const header = await requireHeader(archiveId);
    const context = parseHistoryContext(header);
    const scope = header.scope as ForecastArchiveScopeDTO;
    const page = await listArchiveRows(prisma, archiveId, query);
    return {
        context,
        items: page.rows.map((record) => toStoredRow(record, scope)),
        total: page.total,
        page: page.page,
        take: page.take,
        query,
    };
};

/** Single stored row plus provenance. */
export const row = async (
    archiveId: string,
    entityKey: string,
): Promise<ResponseForecastHistoryRowDTO> => {
    const header = await requireHeader(archiveId);
    const context = parseHistoryContext(header);
    const record = await readArchiveRow(prisma, archiveId, entityKey);
    if (!record) throw new NotFoundError("Baris arsip tidak ditemukan");
    return { context, row: toStoredRow(record, header.scope as ForecastArchiveScopeDTO) };
};

const escapeCsv = (value: unknown): string => {
    const text = value == null ? "" : String(value);
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

const csvNumber = (value: unknown): string =>
    typeof value === "number" && Number.isFinite(value) ? String(value) : "";

/**
 * Stored-value snapshot CSV (RFC 4180, UTF-8 BOM, CRLF). Legacy archives keep
 * blank cells for unknown context — no live substitution.
 */
export const exportCsv = async (archiveId: string, _query: QueryForecastHistoryDTO): Promise<Buffer> => {
    const header = await requireHeader(archiveId);
    const scope = header.scope as ForecastArchiveScopeDTO;
    const records = await prisma.forecastArchiveRow.findMany({
        where: { archive_id: archiveId },
        orderBy: [{ ordinal: "asc" }, { entity_key: "asc" }],
        take: EXPORT_MAX_ROWS + 1,
    });
    if (records.length > EXPORT_MAX_ROWS) {
        throw new BadRequestError("Export melebihi batas 50.000 baris. Persempit arsip.");
    }
    const headers =
        scope === "RM"
            ? ["KODE RM", "NAMA RM", "GRUP", "TERSEMBUNYI", "NEED PRODUCE", "TOTAL FORECAST", "SAFETY STOCK", "REKOMENDASI"]
            : ["KODE FG", "NAMA FG", "NEED PRODUCE", "TOTAL FORECAST", "SAFETY STOCK", "STOK SAAT INI"];

    const lines: string[] = [headers.map(escapeCsv).join(",")];
    for (const record of records) {
        const stored = mapStoredRow(record, scope);
        if (stored.payload.kind === "RM") {
            const forecast = stored.payload.forecast;
            lines.push(
                [
                    escapeCsv(stored.code),
                    escapeCsv(stored.name),
                    escapeCsv(stored.supplier_group),
                    escapeCsv(stored.hidden),
                    csvNumber(forecast.need_produce),
                    csvNumber(forecast.total_forecast),
                    csvNumber(forecast.safety_stock),
                    csvNumber(forecast.recommendation_quantity),
                ].join(","),
            );
        } else if (stored.payload.kind === "FG") {
            const forecast = stored.payload.forecast;
            lines.push(
                [
                    escapeCsv(stored.code),
                    escapeCsv(stored.name),
                    csvNumber(forecast.need_produce),
                    csvNumber(forecast.total_forecast),
                    csvNumber(forecast.safety_stock),
                    csvNumber(forecast.current_stock),
                ].join(","),
            );
        } else {
            lines.push(
                [
                    escapeCsv(stored.code),
                    escapeCsv(stored.name),
                    csvNumber(stored.need_quantity),
                    "",
                    "",
                    "",
                ].join(","),
            );
        }
    }
    return Buffer.from(`\uFEFF${lines.join("\r\n")}`, "utf8");
};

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
import { buildForecastReportColumns, FORECAST_REPORT_COLUMN_IDS, isForecastReportColumnId } from "@erp/shared/forecast/forecast-report";
import { RmPlanningColumnSchema } from "@erp/shared/forecast/rm/rm-planning.schema";
import { buildRmPlanningTableCsv, DEFAULT_RM_PLANNING_COLUMNS } from "../rm/internal/rm-planning.report.shared.js";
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
    if (query.search) where.rows = { some: { OR: [
        { captured_code: { startsWith: query.search, mode: "insensitive" } },
        { captured_name: { contains: query.search, mode: "insensitive" } },
    ] } };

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
export const detail = async (archiveId: string): Promise<ForecastHistoryContextDTO> => {
    const header = await requireHeader(archiveId);
    return parseHistoryContext(header);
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
    const original = value == null ? "" : String(typeof value === "number" ? Math.round(value) : value);
    const text = typeof value === "string" && /^(?:[\u0000-\u001f\u007f]|[\s\u0000-\u001f\u007f]*[=+\-@])/u.test(original)
        ? `'${original}` : original;
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

const csvBuffer = (headers: string[], values: unknown[][]): Buffer =>
    Buffer.from(`\uFEFF${[headers, ...values].map((line) => line.map(escapeCsv).join(",")).join("\r\n")}\r\n`, "utf8");

/** Export all filtered stored rows, never a current-master projection. */
export const exportCsv = async (archiveId: string, query: QueryForecastHistoryDTO, selectedSlugs?: string[]): Promise<Buffer> => {
    const header = await requireHeader(archiveId);
    const context = parseHistoryContext(header);
    const scope = header.scope as ForecastArchiveScopeDTO;
    const records: Parameters<typeof mapStoredRow>[0][] = [];
    let page = 1;
    let total = 0;
    do {
        const result = await listArchiveRows(prisma, archiveId, { ...query, page, take: 500 });
        total = result.total;
        if (total > EXPORT_MAX_ROWS) throw new BadRequestError("Export melebihi batas 50.000 baris. Persempit filter arsip.");
        records.push(...result.rows);
        page += 1;
        if (!result.rows.length) break;
    } while (records.length < total);
    let stored = records.map((record) => mapStoredRow(record, scope));
    if (selectedSlugs) {
        const present = new Set(stored.map((row) => row.slug));
        if (selectedSlugs.some((slug) => !present.has(slug))) throw new BadRequestError("Pilihan RM tidak sesuai dengan filter saat ini");
        const wanted = new Set(selectedSlugs);
        stored = stored.filter((row) => row.slug !== null && wanted.has(row.slug));
    }
    if (context.state === "LEGACY_INCOMPLETE") {
        return csvBuffer(["STORED_CODE", "STORED_NAME", "STORED_GROUP", "STORED_HIDDEN", "STORED_NEED_QUANTITY", "UNKNOWN_FORECAST", "UNKNOWN_SAFETY_STOCK"],
            stored.map((row) => [row.code, row.name, row.supplier_group, row.hidden, row.need_quantity, null, null]));
    }
    if (context.state !== "COMPLETE") throw new BadRequestError("Konteks arsip tidak valid");
    const requested = query.export_columns?.split(",");
    if (requested && (requested.length === 0 || new Set(requested).size !== requested.length)) {
        throw new BadRequestError("Kolom export tidak valid");
    }
    if (scope === "RM") {
        const columns = requested ? requested.map((id) => {
            const parsed = RmPlanningColumnSchema.safeParse(id);
            if (!parsed.success) throw new BadRequestError("Kolom export tidak valid");
            return parsed.data;
        }) : DEFAULT_RM_PLANNING_COLUMNS;
        const rows = stored.map((row) => {
            if (row.payload.kind !== "RM") throw new BadRequestError("Payload arsip RM tidak valid");
            return { ...row.payload.forecast, history: context };
        });
        return buildRmPlanningTableCsv(rows, columns, {
            group: query.group, start_month: context.month, start_year: context.year,
            horizon: context.horizon ?? undefined, po_months: context.po_months ?? undefined,
        });
    }
    const columns = requested ? requested.map((id) => {
        if (!isForecastReportColumnId(id)) throw new BadRequestError("Kolom export tidak valid");
        return id;
    }) : [...FORECAST_REPORT_COLUMN_IDS];
    if (query.export_mode === "PURE" && columns.every((id) => id === "need_produce")) {
        throw new BadRequestError("Pilih minimal satu kolom selain Need Produce untuk Pure Forecast.");
    }
    const rows = stored.map((row) => {
        if (row.payload.kind !== "FG") throw new BadRequestError("Payload arsip FG tidak valid");
        return row.payload.forecast;
    });
    const periods = Array.from({ length: context.horizon }, (_, offset) => {
        const index = context.year * 12 + context.month - 1 + offset;
        return { month: index % 12 + 1, year: Math.floor(index / 12) };
    });
    const plan = buildForecastReportColumns(rows, columns, periods, query.export_mode);
    if (rows.reduce((count, row) => count + row.monthly_data.length, 0) > EXPORT_MAX_ROWS) {
        throw new BadRequestError("Export melebihi batas 50.000 baris bulanan. Persempit filter arsip.");
    }
    return csvBuffer(plan.map((column) => column.label), rows.map((row) => plan.map((column) => column.value(row))));
};

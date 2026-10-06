import { HISTORY_SCHEMA_VERSION } from "./history.version.shared.js";
import type { Prisma } from "@prisma/client";
import type {
    ForecastArchivePayloadDTO,
    ForecastArchiveProvenanceDTO,
    ForecastArchiveScopeDTO,
    ForecastHistoryContextDTO,
    QueryForecastHistoryDTO,
} from "@erp/shared/forecast/history/history.schema";
import {
    ForecastArchivePayloadSchema,
    ForecastArchiveProvenanceSchema,
    ForecastHistoryContextSchema,
    isForecastArchivePayloadCompatible,
} from "@erp/shared/forecast/history/history.schema";
import type {
    ResponseForecastRmDTO,
} from "@erp/shared/forecast/rm/rm-forecast.schema";
import type { ResponseForecastDTO } from "../forecast.schema.js";
import { ConflictError, NotFoundError } from "../../../../lib/errors.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import type { HistoryReadDb } from "./history.db.shared.js";

export type HistoryHeader = Prisma.ForecastArchiveGetPayload<object>;
export type HistoryRowRecord = Prisma.ForecastArchiveRowGetPayload<object>;

export type SupplierGroup = "FFO" | "FP_IMPORT" | "FP_LOCAL";

export type MappedStoredRow = {
    scope: ForecastArchiveScopeDTO;
    entity_key: string;
    slug: string | null;
    code: string | null;
    name: string | null;
    supplier_group: SupplierGroup | null;
    hidden: boolean;
    ordinal: number;
    need_quantity: number | null;
    payload: ForecastArchivePayloadDTO;
    provenance: ForecastArchiveProvenanceDTO;
};

/** Resolve the archive header for one scope/anchor, or null when live. */
export const findHistoryHeader = async (
    db: HistoryReadDb,
    scope: ForecastArchiveScopeDTO,
    year: number,
    month: number,
): Promise<HistoryHeader | null> =>
    db.forecastArchive.findUnique({
        where: { scope_year_month: { scope, year, month } },
    });

export const findScopeHeaders = async (
    db: HistoryReadDb,
    scopes: ForecastArchiveScopeDTO[],
    year: number,
    month: number,
): Promise<HistoryHeader[]> =>
    db.forecastArchive.findMany({
        where: { scope: { in: scopes }, year, month },
        orderBy: { scope: "asc" },
    });

/**
 * Rebuild the shared context from a header. COMPLETE context was stored
 * validated; LEGACY context is reconstructed from the header plus its explicit
 * classification basis. A corrupt/unsupported COMPLETE context is an
 * unavailable-history error — never a live fallback.
 */
export const parseHistoryContext = (header: HistoryHeader): ForecastHistoryContextDTO => {
    if (header.completeness === "LEGACY_INCOMPLETE") {
        const classification = readClassificationBasis(header.context);
        return {
            state: "LEGACY_INCOMPLETE",
            scope: header.scope as ForecastArchiveScopeDTO,
            month: header.month,
            year: header.year,
            archive_id: header.id,
            horizon: null,
            po_months: null,
            source: null,
            captured_settings: null,
            growth: null,
            finalized_at: null,
            finalized_by: null,
            schema_version: 0,
            calculation_version: null,
            classification_basis: classification,
        };
    }
    const parsed = ForecastHistoryContextSchema.safeParse(header.context);
    if (!parsed.success || parsed.data.state !== "COMPLETE" ||
        parsed.data.schema_version !== HISTORY_SCHEMA_VERSION || header.schema_version !== HISTORY_SCHEMA_VERSION ||
        parsed.data.archive_id !== header.id || parsed.data.scope !== header.scope ||
        parsed.data.year !== header.year || parsed.data.month !== header.month ||
        parsed.data.horizon !== header.horizon || parsed.data.po_months !== header.po_months) {
        throw new ConflictError(
            "Snapshot arsip tidak dapat dibaca",
            "FORECAST_HISTORY_UNAVAILABLE",
        );
    }
    return parsed.data;
};

const readClassificationBasis = (
    context: Prisma.JsonValue,
): "CURRENT_MASTER_AT_MIGRATION" => {
    if (
        typeof context === "object" &&
        context !== null &&
        !Array.isArray(context) &&
        (context as { classification_basis?: unknown }).classification_basis ===
            "CURRENT_MASTER_AT_MIGRATION"
    ) {
        return "CURRENT_MASTER_AT_MIGRATION";
    }
    return "CURRENT_MASTER_AT_MIGRATION";
};

export const mapStoredRow = (row: HistoryRowRecord, scope: ForecastArchiveScopeDTO): MappedStoredRow => {
    const payload = ForecastArchivePayloadSchema.safeParse(row.payload);
    const provenance = ForecastArchiveProvenanceSchema.safeParse(row.provenance);
    if (!payload.success || !provenance.success || !isForecastArchivePayloadCompatible(payload.data.kind, scope)) {
        throw new ConflictError("Snapshot arsip tidak dapat dibaca", "FORECAST_HISTORY_UNAVAILABLE");
    }
    return {
        scope,
        entity_key: row.entity_key,
        slug: row.captured_slug,
        code: row.captured_code,
        name: row.captured_name,
        supplier_group: row.supplier_group as SupplierGroup | null,
        hidden: row.hidden,
        ordinal: row.ordinal,
        need_quantity: row.need_quantity != null ? Number(row.need_quantity) : null,
        payload: payload.data,
        provenance: provenance.data,
    };
};

export type ArchivedRowsPage = {
    rows: HistoryRowRecord[];
    total: number;
    page: number;
    take: number;
};

/** Filter/paginate captured rows using captured columns only. */
export const listArchiveRows = async (
    db: HistoryReadDb,
    archiveId: string,
    query: QueryForecastHistoryDTO,
): Promise<ArchivedRowsPage> => {
    const page = Number(query.page ?? 1);
    const { skip, take } = GetPagination(page, Number(query.take ?? 25));
    const where: Prisma.ForecastArchiveRowWhereInput = { archive_id: archiveId };
    if (query.search) {
        where.OR = [
            { captured_name: { contains: query.search, mode: "insensitive" } },
            { captured_code: { startsWith: query.search, mode: "insensitive" } },
        ];
    }
    if (query.group) where.supplier_group = query.group;
    if (query.visibility === "VISIBLE") where.hidden = false;
    else if (query.visibility === "HIDDEN") where.hidden = true;

    const orderBy: Prisma.ForecastArchiveRowOrderByWithRelationInput[] =
        query.sortBy === "need_produce"
            ? [{ need_quantity: query.sortOrder ?? "asc" }, { entity_key: "asc" }]
            : [{ captured_code: query.sortOrder ?? "asc" }, { entity_key: "asc" }];

    const [rows, total] = await Promise.all([
        db.forecastArchiveRow.findMany({ where, skip, take, orderBy }),
        db.forecastArchiveRow.count({ where }),
    ]);
    return { rows, total, page, take };
};

export const readArchiveRow = async (
    db: HistoryReadDb,
    archiveId: string,
    entityKey: string,
): Promise<HistoryRowRecord | null> =>
    db.forecastArchiveRow.findFirst({ where: { archive_id: archiveId, entity_key: entityKey } });

const unavailable = (): never => {
    throw new ConflictError("Snapshot arsip tidak dapat dibaca", "FORECAST_HISTORY_UNAVAILABLE");
};

export type ArchivedListResult<T> = {
    items: T[];
    total: number;
    page: number;
    take: number;
    context: ForecastHistoryContextDTO;
};

/** Snapshot-only FG list. LEGACY returns the explicit incomplete context. */
export const readForecastListFromHistory = async (
    db: HistoryReadDb,
    header: HistoryHeader,
    query: QueryForecastHistoryDTO,
): Promise<ArchivedListResult<ResponseForecastDTO>> => {
    const context = parseHistoryContext(header);
    const page = Number(query.page ?? 1);
    const take = Number(query.take ?? 25);
    if (context.state === "LEGACY_INCOMPLETE") {
        return { items: [], total: 0, page, take, context };
    }
    const { rows, total } = await listArchiveRows(db, header.id, query);
    const scope = header.scope as ForecastArchiveScopeDTO;
    const items: ResponseForecastDTO[] = rows.map((row) => {
        const stored = mapStoredRow(row, scope);
        if (stored.payload.kind !== "FG") return unavailable();
        return { ...stored.payload.forecast, history: context };
    });
    return { items, total, page, take, context };
};

/** Snapshot-only RM list. LEGACY returns the explicit incomplete context. */
export const readRmListFromHistory = async (
    db: HistoryReadDb,
    header: HistoryHeader,
    query: QueryForecastHistoryDTO,
): Promise<ArchivedListResult<ResponseForecastRmDTO>> => {
    const context = parseHistoryContext(header);
    const page = Number(query.page ?? 1);
    const take = Number(query.take ?? 25);
    if (context.state === "LEGACY_INCOMPLETE") {
        return { items: [], total: 0, page, take, context };
    }
    const { rows, total } = await listArchiveRows(db, header.id, query);
    const items: ResponseForecastRmDTO[] = rows.map((row) => {
        const stored = mapStoredRow(row, "RM");
        if (stored.payload.kind !== "RM") return unavailable();
        return { ...stored.payload.forecast, history: context };
    });
    return { items, total, page, take, context };
};

/** Snapshot-only FG detail resolved by captured slug across FG scopes. */
export const readForecastDetailFromHistory = async (
    db: HistoryReadDb,
    headers: HistoryHeader[],
    slug: string,
): Promise<ResponseForecastDTO | null> => {
    for (const header of headers) {
        const row = await db.forecastArchiveRow.findFirst({
            where: { archive_id: header.id, captured_slug: slug },
        });
        if (!row) continue;
        const context = parseHistoryContext(header);
        if (context.state === "LEGACY_INCOMPLETE") {
            throw new ConflictError("Snapshot lengkap untuk periode ini tidak tersedia", "FORECAST_HISTORY_INCOMPLETE");
        }
        const stored = mapStoredRow(row, header.scope as ForecastArchiveScopeDTO);
        if (stored.payload.kind !== "FG") return unavailable();
        return { ...stored.payload.forecast, history: context };
    }
    return null;
};

/** Snapshot-only RM detail resolved by captured slug. */
export const readRmDetailFromHistory = async (
    db: HistoryReadDb,
    header: HistoryHeader,
    slug: string,
): Promise<ResponseForecastRmDTO> => {
    const context = parseHistoryContext(header);
    const row = await db.forecastArchiveRow.findFirst({
        where: { archive_id: header.id, captured_slug: slug },
    });
    if (!row) {
        if (context.state === "LEGACY_INCOMPLETE") {
            throw new ConflictError(
                "Snapshot lengkap untuk periode ini tidak tersedia",
                "FORECAST_HISTORY_INCOMPLETE",
            );
        }
        throw new NotFoundError("RM tidak ditemukan pada arsip periode ini");
    }
    const stored = mapStoredRow(row, "RM");
    if (stored.payload.kind !== "RM") return unavailable();
    return { ...stored.payload.forecast, history: context };
};

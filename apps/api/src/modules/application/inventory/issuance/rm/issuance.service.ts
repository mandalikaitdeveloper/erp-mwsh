import { Prisma } from "@prisma/client";
import prisma from "../../../../../config/prisma.js";
import { GetPagination } from "../../../../../lib/utils/pagination.js";
import { isPrismaUniqueError } from "../../../../../lib/prisma-errors.js";
import { BadRequestError, ConflictError, NotFoundError } from "../../../../../lib/errors.js";
import type {
    RequestRMIssuanceDTO, ResponseRMIssuanceDTO,
    QueryRMIssuanceDTO, QueryRMIssuanceRekapDTO,
    ResponseRMIssuanceRekapDTO, RequestRMIssuanceLockDTO,
    ResponseRMIssuanceLockDTO,
} from "./issuance.schema.js";
import { RM_ISSUANCE_IMPORT_HEADERS } from "./import/import.schema.js";

const issuanceInclude = {
    channel: { select: { code: true, name: true } },
} satisfies Prisma.RMIssuanceInclude;

type IssuanceWithChannel = Prisma.RMIssuanceGetPayload<{ include: typeof issuanceInclude }>;

const rmSelect = {
    id: true,
    slug: true,
    barcode: true,
    name: true,
    updated_at: true,
    unit: { select: { name: true } },
} satisfies Prisma.RawMaterialSelect;

type RMWithUnit = Prisma.RawMaterialGetPayload<{ select: typeof rmSelect }>;

const mapCommonResponse = (rm: RMWithUnit, issuances: IssuanceWithChannel[]) => {
    const lockedIssuance = issuances.find((issuance) => issuance.locked_at);
    return {
        rm_slug: rm.slug,
        rm_barcode: rm.barcode ?? "",
        rm_name: rm.name,
        rm_unit: rm.unit?.name ?? null,
        locked_at: lockedIssuance?.locked_at ?? null,
        locked_by: lockedIssuance?.locked_by ?? null,
    };
};

const groupIssuancesByRm = (issuances: IssuanceWithChannel[]): Map<string, IssuanceWithChannel[]> => {
    const grouped = new Map<string, IssuanceWithChannel[]>();
    for (const issuance of issuances) {
        const rows = grouped.get(issuance.rm_id) ?? [];
        rows.push(issuance);
        grouped.set(issuance.rm_id, rows);
    }
    return grouped;
};

const mapRekapItem = (rm: RMWithUnit, issuances: IssuanceWithChannel[]): ResponseRMIssuanceRekapDTO => {
    let total_qty = 0;
    const channels = issuances.map((issuance) => {
        total_qty += Number(issuance.qty);
        return {
            channel_code: issuance.channel.code,
            channel_name: issuance.channel.name,
            qty: Number(issuance.qty),
        };
    });
    return {
        ...mapCommonResponse(rm, issuances),
        channels,
        total_qty,
    };
};

const mapResponse = (rm: RMWithUnit, issuances: IssuanceWithChannel[]): ResponseRMIssuanceDTO => {
    const periodMap = new Map<string, number>();
    const channelMap = new Map<string, string>();
    let total_qty = 0;

    for (const issuance of issuances) {
        const key = `${issuance.year}-${issuance.month}`;
        periodMap.set(key, (periodMap.get(key) ?? 0) + Number(issuance.qty));
        if (!channelMap.has(issuance.channel.code)) {
            channelMap.set(issuance.channel.code, issuance.channel.name);
        }
        total_qty += Number(issuance.qty);
    }

    return {
        ...mapCommonResponse(rm, issuances),
        period_qtys: Array.from(periodMap.entries())
            .map(([k, qty]) => {
                const [y, m] = k.split("-").map(Number);
                return { year: y!, month: m!, qty };
            })
            .sort((a, b) => b.year - a.year || b.month - a.month),
        channels: Array.from(channelMap.entries()).map(([code, name]) => ({ code, name })),
        total_qty,
        updated_at: issuances.reduce(
            (latest, issuance) => issuance.updated_at > latest ? issuance.updated_at : latest,
            issuances[0]?.updated_at ?? rm.updated_at ?? new Date(0),
        ),
    };
};

const REKAP_SORT_KEYS = new Set(["rm_barcode", "rm_name", "total_qty"]);
const LIST_SORT_KEYS = new Set(["rm_barcode", "rm_name", "total_qty", "updated_at"]);
export const EXPORT_MAX_ROWS = 50_000;
const ELIGIBLE_WHERE = Prisma.sql`rm.deleted_at IS NULL AND rm.is_can_forecast = TRUE`;

const periodValue = (year: number, month: number) => year * 12 + month;

const resolveDefaultRange = () => {
    const now = new Date();
    const end = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    const start = new Date(end.getFullYear(), end.getMonth() - 6, 1);
    return {
        startYear: start.getFullYear(),
        startMonth: start.getMonth() + 1,
        endYear: end.getFullYear(),
        endMonth: end.getMonth() + 1,
    };
};

const resolveListPeriodRange = (query: QueryRMIssuanceDTO) => {
    const fallback = resolveDefaultRange();
    return {
        startYear: query.start_year ?? fallback.startYear,
        startMonth: query.start_month ?? (query.start_year ? 1 : fallback.startMonth),
        endYear: query.end_year ?? fallback.endYear,
        endMonth: query.end_month ?? (query.end_year ? 12 : fallback.endMonth),
    };
};

const escapeLike = (value: string): string => value.replace(/[\\%_]/g, (c) => `\\${c}`);

const LIST_ORDER_EXPR: Record<string, Prisma.Sql> = {
    rm_barcode: Prisma.sql`rm.barcode`,
    rm_name: Prisma.sql`rm.name`,
    total_qty: Prisma.sql`COALESCE(SUM(iss.qty), 0)`,
    updated_at: Prisma.sql`MAX(iss.updated_at)`,
};

const REKAP_ORDER_EXPR: Record<string, Prisma.Sql> = {
    rm_barcode: Prisma.sql`rm.barcode`,
    rm_name: Prisma.sql`rm.name`,
    total_qty: Prisma.sql`COALESCE(SUM(iss.qty), 0)`,
};

type PagedRmIds = { ids: string[]; total: number };

const runPagedRmIdsQuery = async (sql: Prisma.Sql): Promise<PagedRmIds> => {
    const rows = await prisma.$queryRaw<Array<{ id: string | null; full_count: number }>>(sql);
    return {
        ids: rows.flatMap((row) => row.id === null ? [] : [row.id]),
        total: rows.length > 0 ? rows[0]!.full_count : 0,
    };
};

const paginateListRmIds = async (query: QueryRMIssuanceDTO): Promise<PagedRmIds> => {
    const { startYear, startMonth, endYear, endMonth } = resolveListPeriodRange(query);
    const { skip, take } = GetPagination(Number(query.page ?? 1), Number(query.take ?? 10));
    const sortKey = LIST_SORT_KEYS.has(String(query.sortBy)) ? query.sortBy! : "total_qty";
    const orderExpr = LIST_ORDER_EXPR[sortKey]!;
    const sortDir = query.sortOrder === "asc" ? Prisma.sql`ASC` : Prisma.sql`DESC`;

    const searchClause = query.search
        ? Prisma.sql`AND rm.name ILIKE ${`%${escapeLike(query.search)}%`} ESCAPE '\\'`
        : Prisma.empty;
    const slugClause = query.rm_slug ? Prisma.sql`AND rm.slug = ${query.rm_slug}` : Prisma.empty;

    const channelJoinClause = query.channel_code
        ? Prisma.sql`LEFT JOIN rm_issuances iss_ch ON iss_ch.rm_id = rm.id
                   AND (iss_ch.year > ${startYear} OR (iss_ch.year = ${startYear} AND iss_ch.month >= ${startMonth}))
                   AND (iss_ch.year < ${endYear} OR (iss_ch.year = ${endYear} AND iss_ch.month <= ${endMonth}))
            INNER JOIN issuance_channels ch ON ch.id = iss_ch.channel_id AND ch.code = ${query.channel_code}`
        : Prisma.empty;

    const channelWhereClause = query.channel_code
        ? Prisma.sql`AND iss_ch.rm_id IS NOT NULL`
        : Prisma.empty;

    return runPagedRmIdsQuery(Prisma.sql`
        WITH filtered AS (
            SELECT rm.id, rm.slug, ${orderExpr} AS sort_value
            FROM raw_materials rm
            LEFT JOIN rm_issuances iss
                    ON iss.rm_id = rm.id
                   AND (iss.year > ${startYear} OR (iss.year = ${startYear} AND iss.month >= ${startMonth}))
                   AND (iss.year < ${endYear} OR (iss.year = ${endYear} AND iss.month <= ${endMonth}))
            ${channelJoinClause}
            WHERE ${ELIGIBLE_WHERE}
              ${searchClause}
              ${slugClause}
              ${channelWhereClause}
            GROUP BY rm.id
        ), page_rows AS (
            SELECT id, ROW_NUMBER() OVER (ORDER BY sort_value ${sortDir}, slug ASC) AS page_order
            FROM filtered
            ORDER BY sort_value ${sortDir}, slug ASC
            LIMIT ${take} OFFSET ${skip}
        )
        SELECT page_rows.id, (SELECT COUNT(*)::int FROM filtered) AS full_count
        FROM (SELECT 1) sentinel
        LEFT JOIN page_rows ON TRUE
        ORDER BY page_rows.page_order
    `);
};

const paginateRekapRmIds = async (query: QueryRMIssuanceRekapDTO): Promise<PagedRmIds> => {
    const { skip, take } = GetPagination(Number(query.page ?? 1), Number(query.take ?? 25));
    const sortKey = REKAP_SORT_KEYS.has(String(query.sortBy)) ? query.sortBy! : "total_qty";
    const orderExpr = REKAP_ORDER_EXPR[sortKey]!;
    const sortDir = query.sortOrder === "asc" ? Prisma.sql`ASC` : Prisma.sql`DESC`;

    const searchClause = query.search
        ? Prisma.sql`AND rm.name ILIKE ${`%${escapeLike(query.search)}%`} ESCAPE '\\'`
        : Prisma.empty;
    const slugClause = query.rm_slug ? Prisma.sql`AND rm.slug = ${query.rm_slug}` : Prisma.empty;

    return runPagedRmIdsQuery(Prisma.sql`
        WITH filtered AS (
            SELECT rm.id, rm.slug, ${orderExpr} AS sort_value
            FROM raw_materials rm
            LEFT JOIN rm_issuances iss
                    ON iss.rm_id = rm.id
                   AND iss.year = ${query.year}
                   AND iss.month = ${query.month}
            WHERE ${ELIGIBLE_WHERE}
              ${searchClause}
              ${slugClause}
            GROUP BY rm.id
        ), page_rows AS (
            SELECT id, ROW_NUMBER() OVER (ORDER BY sort_value ${sortDir}, slug ASC) AS page_order
            FROM filtered
            ORDER BY sort_value ${sortDir}, slug ASC
            LIMIT ${take} OFFSET ${skip}
        )
        SELECT page_rows.id, (SELECT COUNT(*)::int FROM filtered) AS full_count
        FROM (SELECT 1) sentinel
        LEFT JOIN page_rows ON TRUE
        ORDER BY page_rows.page_order
    `);
};

const assertRowLimit = (total: number, noun: string): void => {
    if (total > EXPORT_MAX_ROWS) {
        throw new BadRequestError(
            `Data terlalu besar (${total} ${noun}). Gunakan filter. Maks ${EXPORT_MAX_ROWS} ${noun}.`,
        );
    }
};

const throwWriteError = (error: unknown): never => {
    const isWriteConflict = typeof error === "object"
        && error !== null
        && "code" in error
        && error.code === "P2034";
    if (isPrismaUniqueError(error) || isWriteConflict) {
        throw new ConflictError("Data pengeluaran sedang diubah oleh proses lain");
    }
    throw error;
};

const resolveRm = async (slug: string) => {
    const rm = await prisma.rawMaterial.findFirst({
        where: { slug },
        select: { id: true, slug: true, barcode: true, name: true, deleted_at: true, is_can_forecast: true, updated_at: true },
    });
    if (!rm || rm.deleted_at) throw new NotFoundError("Raw material tidak ditemukan", "RM_NOT_FOUND");
    if (!rm.is_can_forecast) throw new BadRequestError("Raw material tidak eligible untuk pengeluaran", "RM_NOT_FORECASTABLE");
    return rm;
};

const resolveRmOrFail = async (slug: string) => {
    const rm = await prisma.rawMaterial.findFirst({ where: { slug } });
    if (!rm) throw new NotFoundError("Raw material tidak ditemukan", "RM_NOT_FOUND");
    if (rm.deleted_at) throw new NotFoundError("Raw material tidak ditemukan", "RM_NOT_FOUND");
    return rm;
};

const resolveChannel = async (code: string) => {
    const channel = await prisma.issuanceChannel.findUnique({ where: { code } });
    if (!channel) throw new BadRequestError("Channel pengeluaran tidak ditemukan", "CHANNEL_NOT_FOUND");
    return channel;
};

export const bulkUpsert = async (
    data: RequestRMIssuanceDTO,
    actorEmail: string,
): Promise<{ items: ResponseRMIssuanceDTO[]; updated: number }> => {
    const seenCodes = new Set<string>();
    const duplicateCode = data.channels.find((item) => {
        if (seenCodes.has(item.channel_code)) return true;
        seenCodes.add(item.channel_code);
        return false;
    })?.channel_code;
    if (duplicateCode) {
        throw new BadRequestError(
            `Tipe pengeluaran '${duplicateCode}' duplikat dalam satu permintaan`,
            "DUPLICATE_CHANNEL_IN_BULK",
        );
    }

    const now = new Date();
    const maximumPeriod = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    if (periodValue(data.year, data.month) > periodValue(maximumPeriod.getFullYear(), maximumPeriod.getMonth() + 1)) {
        throw new BadRequestError(
            "Tidak dapat mencatat pengeluaran untuk periode yang terlalu jauh ke depan",
            "PERIOD_TOO_FAR_FUTURE",
        );
    }

    const rm = await resolveRm(data.rm_slug);
    const channelCodes = data.channels.map((item) => item.channel_code);

    try {
        return await prisma.$transaction(async (tx) => {
            const currentRm = await tx.rawMaterial.findFirst({
                where: { id: rm.id, deleted_at: null, is_can_forecast: true },
                select: { ...rmSelect, deleted_at: true },
            });
            if (!currentRm) throw new BadRequestError("Raw material tidak eligible untuk pengeluaran", "RM_NOT_FORECASTABLE");

            const currentChannels = await tx.issuanceChannel.findMany({
                where: { code: { in: channelCodes } },
            });
            const currentChannelMap = new Map(currentChannels.map((ch) => [ch.code, ch]));
            for (const code of channelCodes) {
                const channel = currentChannelMap.get(code);
                if (!channel) throw new BadRequestError("Channel pengeluaran tidak ditemukan", "CHANNEL_NOT_FOUND");
                if (!channel.is_active) throw new BadRequestError(`Channel pengeluaran '${code}' sedang tidak aktif`, "CHANNEL_INACTIVE");
            }

            const existingRows = await tx.$queryRaw<Array<{ channel_id: number; locked_at: Date | null }>>`
                SELECT channel_id, locked_at
                FROM rm_issuances
                WHERE rm_id = ${rm.id}
                  AND channel_id IN (${Prisma.join(currentChannels.map((ch) => ch.id))})
                  AND year = ${data.year}
                  AND month = ${data.month}
                FOR UPDATE
            `;
            const locked = existingRows.find((row) => row.locked_at !== null);
            if (locked) {
                const channel = currentChannels.find((c) => c.id === locked.channel_id);
                throw new ConflictError(
                    `Data pengeluaran periode ${data.month}/${data.year} channel ${channel?.code ?? locked.channel_id} sudah terkunci`,
                    "ISSUANCE_LOCKED",
                );
            }

            const values = Prisma.join(data.channels.map((item) => {
                const channel = currentChannelMap.get(item.channel_code)!;
                return Prisma.sql`(
                    ${rm.id}, ${channel.id}, ${data.year}, ${data.month}, ${item.qty},
                    ${actorEmail}, ${actorEmail}, NOW(), NOW()
                )`;
            }));
            const updated = await tx.$executeRaw`
                INSERT INTO rm_issuances
                    (rm_id, channel_id, year, month, qty, created_by, updated_by, created_at, updated_at)
                VALUES ${values}
                ON CONFLICT (rm_id, channel_id, year, month)
                DO UPDATE SET
                    qty = EXCLUDED.qty,
                    updated_by = EXCLUDED.updated_by,
                    updated_at = NOW()
                WHERE rm_issuances.locked_at IS NULL
            `;
            if (updated !== data.channels.length) {
                throw new ConflictError(
                    `Data pengeluaran periode ${data.month}/${data.year} sudah terkunci`,
                    "ISSUANCE_LOCKED",
                );
            }

            const savedIssuances = await tx.rMIssuance.findMany({
                where: { rm_id: rm.id, year: data.year, month: data.month },
                include: issuanceInclude,
                orderBy: { channel: { code: "asc" } },
            });
            return { items: [mapResponse(currentRm, savedIssuances)], updated };
        }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
        return throwWriteError(error);
    }
};

export const lock = async (
    data: RequestRMIssuanceLockDTO,
    actorEmail: string,
): Promise<ResponseRMIssuanceLockDTO> => {
    const rm = await resolveRmOrFail(data.rm_slug);
    const channel = data.channel_code !== undefined ? await resolveChannel(data.channel_code) : null;
    const lockData = data.action === "lock"
        ? { locked_at: new Date(), locked_by: actorEmail }
        : { locked_at: null, locked_by: null };
    const where: Prisma.RMIssuanceWhereInput = {
        rm_id: rm.id,
        year: data.year,
        month: data.month,
        ...(channel && { channel_id: channel.id }),
    };

    try {
        const result = await prisma.rMIssuance.updateMany({
            where,
            data: lockData,
        });
        return { affected: result.count };
    } catch (error) {
        return throwWriteError(error);
    }
};

const escapeCsv = (value: string | number): string => {
    const raw = String(value);
    const text = typeof value === "string" && /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
    return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

const buildCsv = (rows: Array<{ barcode: string; qty: number }>): Buffer => {
    const lines = [
        [RM_ISSUANCE_IMPORT_HEADERS.barcode, RM_ISSUANCE_IMPORT_HEADERS.qty].join(","),
        ...rows.map((row) => [escapeCsv(row.barcode), escapeCsv(row.qty)].join(",")),
    ];
    return Buffer.from(`\uFEFF${lines.join("\r\n")}\r\n`, "utf8");
};

export const rekap = async (
    query: QueryRMIssuanceRekapDTO,
): Promise<{ items: ResponseRMIssuanceRekapDTO[]; total: number; year: number; month: number }> => {
    const { ids, total } = await paginateRekapRmIds(query);
    assertRowLimit(total, "Raw Material");

    const rms = ids.length > 0
        ? await prisma.rawMaterial.findMany({ where: { id: { in: ids } }, select: rmSelect })
        : [];
    const rmById = new Map(rms.map((rm) => [rm.id, rm]));

    const issuances = ids.length > 0
        ? await prisma.rMIssuance.findMany({
            where: { rm_id: { in: ids }, year: query.year, month: query.month },
            include: issuanceInclude,
            orderBy: { channel: { code: "asc" } },
        })
        : [];
    const grouped = groupIssuancesByRm(issuances);

    const items = ids
        .map((id) => rmById.get(id))
        .filter((rm): rm is RMWithUnit => rm !== undefined)
        .map((rm) => mapRekapItem(rm, grouped.get(rm.id) ?? []));

    return { items, total, year: query.year, month: query.month };
};

export const list = async (
    query: QueryRMIssuanceDTO,
): Promise<{ items: ResponseRMIssuanceDTO[]; total: number; page: number; take: number }> => {
    const { ids, total } = await paginateListRmIds(query);
    assertRowLimit(total, "Raw Material");
    const { take } = GetPagination(Number(query.page ?? 1), Number(query.take ?? 10));

    const rms = ids.length > 0
        ? await prisma.rawMaterial.findMany({ where: { id: { in: ids } }, select: rmSelect })
        : [];
    const rmById = new Map(rms.map((rm) => [rm.id, rm]));

    const { startYear, startMonth, endYear, endMonth } = resolveListPeriodRange(query);
    const issuanceWhere: Prisma.RMIssuanceWhereInput = {
        AND: [
            { OR: [{ year: { gt: startYear } }, { year: startYear, month: { gte: startMonth } }] },
            { OR: [{ year: { lt: endYear } }, { year: endYear, month: { lte: endMonth } }] },
        ],
        ...(query.channel_code && { channel: { code: query.channel_code } }),
    };
    const issuances = ids.length > 0
        ? await prisma.rMIssuance.findMany({
            where: { rm_id: { in: ids }, ...issuanceWhere },
            include: issuanceInclude,
            orderBy: [{ year: "desc" }, { month: "desc" }, { channel: { code: "asc" } }],
        })
        : [];
    const grouped = groupIssuancesByRm(issuances);

    const items = ids
        .map((id) => rmById.get(id))
        .filter((rm): rm is RMWithUnit => rm !== undefined)
        .map((rm) => mapResponse(rm, grouped.get(rm.id) ?? []));

    return {
        items,
        total,
        page: Number(query.page ?? 1),
        take,
    };
};

export const exportCsv = async (query: QueryRMIssuanceDTO): Promise<Buffer> => {
    const result = await list({ ...query, page: 1, take: EXPORT_MAX_ROWS });
    return buildCsv(result.items.map((item) => ({ barcode: item.rm_barcode, qty: item.total_qty })));
};

export const exportRekapCsv = async (query: QueryRMIssuanceRekapDTO): Promise<Buffer> => {
    const result = await rekap({ ...query, page: 1, take: EXPORT_MAX_ROWS });
    return buildCsv(result.items.map((item) => ({ barcode: item.rm_barcode, qty: item.total_qty })));
};

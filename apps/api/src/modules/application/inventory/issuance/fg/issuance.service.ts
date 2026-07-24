import { Prisma } from "@prisma/client";
import prisma from "../../../../../config/prisma.js";
import { GetPagination } from "../../../../../lib/utils/pagination.js";
import { isPrismaUniqueError } from "../../../../../lib/prisma-errors.js";
import { BadRequestError, ConflictError, NotFoundError } from "../../../../../lib/errors.js";
import type {
    RequestFGIssuanceDTO, ResponseFGIssuanceDTO,
    QueryFGIssuanceDTO, QueryFGIssuanceRekapDTO,
    ResponseFGIssuanceRekapDTO, RequestFGIssuanceLockDTO,
    ResponseFGIssuanceLockDTO,
} from "./issuance.schema.js";
import { FG_ISSUANCE_IMPORT_HEADERS } from "./import/import.schema.js";

const issuanceInclude = {
    channel: { select: { code: true, name: true } },
} satisfies Prisma.FGIssuanceInclude;

type IssuanceWithChannel = Prisma.FGIssuanceGetPayload<{ include: typeof issuanceInclude }>;

const fgSelect = {
    id: true,
    slug: true,
    code: true,
    name: true,
    updated_at: true,
    size: { select: { size: true } },
} satisfies Prisma.FinishGoodSelect;

type FGWithSize = Prisma.FinishGoodGetPayload<{ select: typeof fgSelect }>;

const mapCommonResponse = (fg: FGWithSize, issuances: IssuanceWithChannel[]) => {
    const lockedIssuance = issuances.find((issuance) => issuance.locked_at);
    return {
        fg_slug: fg.slug,
        fg_code: fg.code,
        fg_name: fg.name,
        fg_size: fg.size?.size ?? null,
        locked_at: lockedIssuance?.locked_at ?? null,
        locked_by: lockedIssuance?.locked_by ?? null,
    };
};

const groupIssuancesByFg = (issuances: IssuanceWithChannel[]): Map<string, IssuanceWithChannel[]> => {
    const grouped = new Map<string, IssuanceWithChannel[]>();
    for (const issuance of issuances) {
        const rows = grouped.get(issuance.fg_id) ?? [];
        rows.push(issuance);
        grouped.set(issuance.fg_id, rows);
    }
    return grouped;
};

const mapRekapItem = (
    fg: FGWithSize,
    issuances: IssuanceWithChannel[],
): ResponseFGIssuanceRekapDTO => {
    let total_qty = 0;
    const channels = issuances.map((issuance) => {
        total_qty += issuance.qty;
        return {
            channel_code: issuance.channel.code,
            channel_name: issuance.channel.name,
            qty: issuance.qty,
        };
    });
    return {
        ...mapCommonResponse(fg, issuances),
        channels,
        total_qty,
    };
};

const mapResponse = (
    fg: FGWithSize,
    issuances: IssuanceWithChannel[],
): ResponseFGIssuanceDTO => {
    const periodMap = new Map<string, number>();
    const channelMap = new Map<string, string>();
    let total_qty = 0;

    for (const issuance of issuances) {
        const key = `${issuance.year}-${issuance.month}`;
        periodMap.set(key, (periodMap.get(key) ?? 0) + issuance.qty);
        if (!channelMap.has(issuance.channel.code)) {
            channelMap.set(issuance.channel.code, issuance.channel.name);
        }
        total_qty += issuance.qty;
    }

    return {
        ...mapCommonResponse(fg, issuances),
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
            issuances[0]?.updated_at ?? fg.updated_at,
        ),
    };
};

const REKAP_SORT_KEYS = new Set(["fg_code", "fg_name", "total_qty"]);
const LIST_SORT_KEYS = new Set(["fg_code", "fg_name", "total_qty", "updated_at"]);
export const EXPORT_MAX_ROWS = 50_000;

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

const resolveListPeriodRange = (query: QueryFGIssuanceDTO) => {
    const fallback = resolveDefaultRange();
    return {
        startYear: query.start_year ?? fallback.startYear,
        startMonth: query.start_month ?? (query.start_year ? 1 : fallback.startMonth),
        endYear: query.end_year ?? fallback.endYear,
        endMonth: query.end_month ?? (query.end_year ? 12 : fallback.endMonth),
    };
};

const escapeLike = (value: string): string => value.replace(/[\\%_]/g, (character) => `\\${character}`);

const LIST_ORDER_EXPR: Record<string, Prisma.Sql> = {
    fg_code: Prisma.sql`fg.code`,
    fg_name: Prisma.sql`fg.name`,
    total_qty: Prisma.sql`COALESCE(SUM(iss.qty), 0)`,
    updated_at: Prisma.sql`MAX(iss.updated_at)`,
};

const REKAP_ORDER_EXPR: Record<string, Prisma.Sql> = {
    fg_code: Prisma.sql`fg.code`,
    fg_name: Prisma.sql`fg.name`,
    total_qty: Prisma.sql`COALESCE(SUM(iss.qty), 0)`,
};

type PagedFgIds = { ids: string[]; total: number };

const runPagedFgIdsQuery = async (sql: Prisma.Sql): Promise<PagedFgIds> => {
    const rows = await prisma.$queryRaw<Array<{ id: string | null; full_count: number }>>(sql);
    return {
        ids: rows.flatMap((row) => row.id === null ? [] : [row.id]),
        total: rows.length > 0 ? rows[0]!.full_count : 0,
    };
};

const paginateListFgIds = async (query: QueryFGIssuanceDTO): Promise<PagedFgIds> => {
    const { startYear, startMonth, endYear, endMonth } = resolveListPeriodRange(query);
    const { skip, take } = GetPagination(Number(query.page ?? 1), Number(query.take ?? 10));
    const sortKey = LIST_SORT_KEYS.has(String(query.sortBy)) ? query.sortBy! : "total_qty";
    const orderExpr = LIST_ORDER_EXPR[sortKey]!;
    const sortDir = query.sortOrder === "asc" ? Prisma.sql`ASC` : Prisma.sql`DESC`;

    const searchClause = query.search
        ? Prisma.sql`AND fg.name ILIKE ${`%${escapeLike(query.search)}%`} ESCAPE '\\'`
        : Prisma.empty;
    const slugClause = query.fg_slug ? Prisma.sql`AND fg.slug = ${query.fg_slug}` : Prisma.empty;
    const channelClause = query.channel_code ? Prisma.sql`AND ch.code = ${query.channel_code}` : Prisma.empty;

    return runPagedFgIdsQuery(Prisma.sql`
        WITH filtered AS (
            SELECT fg.id, fg.slug, ${orderExpr} AS sort_value
            FROM finish_goods fg
            INNER JOIN fg_issuances iss
                    ON iss.fg_id = fg.id
                   AND (iss.year > ${startYear} OR (iss.year = ${startYear} AND iss.month >= ${startMonth}))
                   AND (iss.year < ${endYear} OR (iss.year = ${endYear} AND iss.month <= ${endMonth}))
            INNER JOIN issuance_channels ch ON ch.id = iss.channel_id
            WHERE fg.deleted_at IS NULL
              AND fg.status <> 'PENDING'
              ${searchClause}
              ${slugClause}
              ${channelClause}
            GROUP BY fg.id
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

const paginateRekapFgIds = async (query: QueryFGIssuanceRekapDTO): Promise<PagedFgIds> => {
    const { skip, take } = GetPagination(Number(query.page ?? 1), Number(query.take ?? 25));
    const sortKey = REKAP_SORT_KEYS.has(String(query.sortBy)) ? query.sortBy! : "total_qty";
    const orderExpr = REKAP_ORDER_EXPR[sortKey]!;
    const sortDir = query.sortOrder === "asc" ? Prisma.sql`ASC` : Prisma.sql`DESC`;

    const searchClause = query.search
        ? Prisma.sql`AND fg.name ILIKE ${`%${escapeLike(query.search)}%`} ESCAPE '\\'`
        : Prisma.empty;
    const slugClause = query.fg_slug ? Prisma.sql`AND fg.slug = ${query.fg_slug}` : Prisma.empty;

    return runPagedFgIdsQuery(Prisma.sql`
        WITH filtered AS (
            SELECT fg.id, fg.slug, ${orderExpr} AS sort_value
            FROM finish_goods fg
            INNER JOIN fg_issuances iss
                    ON iss.fg_id = fg.id
                   AND iss.year = ${query.year}
                   AND iss.month = ${query.month}
            WHERE fg.deleted_at IS NULL
              AND fg.status <> 'PENDING'
              ${searchClause}
              ${slugClause}
            GROUP BY fg.id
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

export const assertRowLimit = (total: number, noun: string): void => {
    if (total > EXPORT_MAX_ROWS) {
        throw new BadRequestError(
            `Data terlalu besar (${total} ${noun}). Gunakan filter. Maks ${EXPORT_MAX_ROWS} ${noun}.`,
        );
    }
};

export const throwIssuanceWriteError = (error: unknown): never => {
    const isWriteConflict = typeof error === "object"
        && error !== null
        && "code" in error
        && error.code === "P2034";
    if (isPrismaUniqueError(error) || isWriteConflict) {
        throw new ConflictError("Data pengeluaran sedang diubah oleh proses lain");
    }
    throw error;
};

const resolveFg = async (slug: string) => {
    const fg = await prisma.finishGood.findFirst({ where: { slug, deleted_at: null } });
    if (!fg) throw new NotFoundError("Finish Good tidak ditemukan", "FG_NOT_FOUND");
    return fg;
};

const resolveChannel = async (code: string) => {
    const channel = await prisma.issuanceChannel.findUnique({ where: { code } });
    if (!channel) throw new BadRequestError("Channel pengeluaran tidak ditemukan", "CHANNEL_NOT_FOUND");
    return channel;
};

export const bulkUpsert = async (
    data: RequestFGIssuanceDTO,
    actorEmail: string,
): Promise<{ items: ResponseFGIssuanceDTO[]; updated: number }> => {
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

    const fg = await resolveFg(data.fg_slug);
    const channelCodes = data.channels.map((item) => item.channel_code);

    try {
        return await prisma.$transaction(async (tx) => {
            const currentFg = await tx.finishGood.findFirst({
                where: { id: fg.id, deleted_at: null },
                select: { ...fgSelect, status: true },
            });
            if (!currentFg) throw new NotFoundError("Finish Good tidak ditemukan", "FG_NOT_FOUND");
            if (currentFg.status === "PENDING") {
                throw new BadRequestError("Finish Good berstatus PENDING, tidak dapat menerima entry pengeluaran", "FG_STATUS_INVALID");
            }
            const currentChannels = await tx.issuanceChannel.findMany({
                where: { code: { in: channelCodes } },
            });
            const currentChannelMap = new Map(currentChannels.map((channel) => [channel.code, channel]));
            for (const code of channelCodes) {
                const channel = currentChannelMap.get(code);
                if (!channel) {
                    throw new BadRequestError("Channel pengeluaran tidak ditemukan", "CHANNEL_NOT_FOUND");
                }
                if (!channel.is_active) {
                    throw new BadRequestError(`Channel pengeluaran '${code}' sedang tidak aktif`, "CHANNEL_INACTIVE");
                }
            }
            const existingRows = await tx.$queryRaw<Array<{ channel_id: number; locked_at: Date | null }>>`
                SELECT channel_id, locked_at
                FROM fg_issuances
                WHERE fg_id = ${fg.id}
                  AND channel_id IN (${Prisma.join(currentChannels.map((channel) => channel.id))})
                  AND year = ${data.year}
                  AND month = ${data.month}
                FOR UPDATE
            `;
            const locked = existingRows.find((row) => row.locked_at !== null);
            if (locked) {
                const channel = currentChannels.find((candidate) => candidate.id === locked.channel_id);
                throw new ConflictError(
                    `Data pengeluaran periode ${data.month}/${data.year} channel ${channel?.code ?? locked.channel_id} sudah terkunci`,
                    "ISSUANCE_LOCKED",
                );
            }

            const values = Prisma.join(data.channels.map((item) => {
                const channel = currentChannelMap.get(item.channel_code);
                if (!channel) {
                    throw new BadRequestError("Channel pengeluaran tidak ditemukan", "CHANNEL_NOT_FOUND");
                }
                return Prisma.sql`(
                    ${fg.id}, ${channel.id}, ${data.year}, ${data.month}, ${item.qty},
                    ${actorEmail}, ${actorEmail}, NOW(), NOW()
                )`;
            }));
            const updated = await tx.$executeRaw`
                INSERT INTO fg_issuances
                    (fg_id, channel_id, year, month, qty, created_by, updated_by, created_at, updated_at)
                VALUES ${values}
                ON CONFLICT (fg_id, channel_id, year, month)
                DO UPDATE SET
                    qty = EXCLUDED.qty,
                    updated_by = EXCLUDED.updated_by,
                    updated_at = NOW()
                WHERE fg_issuances.locked_at IS NULL
            `;
            if (updated !== data.channels.length) {
                throw new ConflictError(
                    `Data pengeluaran periode ${data.month}/${data.year} sudah terkunci`,
                    "ISSUANCE_LOCKED",
                );
            }

            const savedIssuances = await tx.fGIssuance.findMany({
                where: { fg_id: fg.id, year: data.year, month: data.month },
                include: issuanceInclude,
                orderBy: { channel: { code: "asc" } },
            });
            return { items: [mapResponse(currentFg, savedIssuances)], updated };
        }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
        return throwIssuanceWriteError(error);
    }
};

export const lock = async (
    data: RequestFGIssuanceLockDTO,
    actorEmail: string,
): Promise<ResponseFGIssuanceLockDTO> => {
    const fg = await resolveFg(data.fg_slug);
    const channel = data.channel_code !== undefined ? await resolveChannel(data.channel_code) : null;
    const lockData = data.action === "lock"
        ? { locked_at: new Date(), locked_by: actorEmail }
        : { locked_at: null, locked_by: null };
    const where: Prisma.FGIssuanceWhereInput = {
        fg_id: fg.id,
        year: data.year,
        month: data.month,
        ...(channel && { channel_id: channel.id }),
    };

    try {
        const result = await prisma.fGIssuance.updateMany({
            where,
            data: lockData,
        });
        return { affected: result.count };
    } catch (error) {
        return throwIssuanceWriteError(error);
    }
};

const escapeCsv = (value: string | number): string => {
    const raw = String(value);
    const text = typeof value === "string" && /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
    return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

const buildCsv = (rows: Array<{ code: string; qty: number }>): Buffer => {
    const lines = [
        [FG_ISSUANCE_IMPORT_HEADERS.code, FG_ISSUANCE_IMPORT_HEADERS.qty].join(","),
        ...rows.map((row) => [escapeCsv(row.code), escapeCsv(row.qty)].join(",")),
    ];
    return Buffer.from(`\uFEFF${lines.join("\r\n")}\r\n`, "utf8");
};

export const rekap = async (
    query: QueryFGIssuanceRekapDTO,
): Promise<{ items: ResponseFGIssuanceRekapDTO[]; total: number; year: number; month: number }> => {
    const { ids, total } = await paginateRekapFgIds(query);
    assertRowLimit(total, "Finish Good");

    const fgs = ids.length > 0
        ? await prisma.finishGood.findMany({ where: { id: { in: ids } }, select: fgSelect })
        : [];
    const fgById = new Map(fgs.map((fg) => [fg.id, fg]));

    const issuances = ids.length > 0
        ? await prisma.fGIssuance.findMany({
            where: { fg_id: { in: ids }, year: query.year, month: query.month },
            include: issuanceInclude,
            orderBy: { channel: { code: "asc" } },
        })
        : [];
    const grouped = groupIssuancesByFg(issuances);

    const items = ids
        .map((id) => fgById.get(id))
        .filter((fg): fg is FGWithSize => fg !== undefined)
        .map((fg) => mapRekapItem(fg, grouped.get(fg.id) ?? []));

    return { items, total, year: query.year, month: query.month };
};

export const list = async (
    query: QueryFGIssuanceDTO,
): Promise<{ items: ResponseFGIssuanceDTO[]; total: number; page: number; take: number }> => {
    const { ids, total } = await paginateListFgIds(query);
    assertRowLimit(total, "Finish Good");
    const { take } = GetPagination(Number(query.page ?? 1), Number(query.take ?? 10));

    const fgs = ids.length > 0
        ? await prisma.finishGood.findMany({ where: { id: { in: ids } }, select: fgSelect })
        : [];
    const fgById = new Map(fgs.map((fg) => [fg.id, fg]));

    const { startYear, startMonth, endYear, endMonth } = resolveListPeriodRange(query);
    const issuanceWhere: Prisma.FGIssuanceWhereInput = {
        AND: [
            { OR: [{ year: { gt: startYear } }, { year: startYear, month: { gte: startMonth } }] },
            { OR: [{ year: { lt: endYear } }, { year: endYear, month: { lte: endMonth } }] },
        ],
        ...(query.channel_code && { channel: { code: query.channel_code } }),
    };
    const issuances = ids.length > 0
        ? await prisma.fGIssuance.findMany({
            where: { fg_id: { in: ids }, ...issuanceWhere },
            include: issuanceInclude,
            orderBy: [{ year: "desc" }, { month: "desc" }, { channel: { code: "asc" } }],
        })
        : [];
    const grouped = groupIssuancesByFg(issuances);

    const items = ids
        .map((id) => fgById.get(id))
        .filter((fg): fg is FGWithSize => fg !== undefined)
        .map((fg) => mapResponse(fg, grouped.get(fg.id) ?? []));

    return {
        items,
        total,
        page: Number(query.page ?? 1),
        take,
    };
};

export const exportCsv = async (query: QueryFGIssuanceDTO): Promise<Buffer> => {
    const result = await list({ ...query, page: 1, take: EXPORT_MAX_ROWS });
    return buildCsv(result.items.map((item) => ({ code: item.fg_code, qty: item.total_qty })));
};

export const exportRekapCsv = async (query: QueryFGIssuanceRekapDTO): Promise<Buffer> => {
    const result = await rekap({ ...query, page: 1, take: EXPORT_MAX_ROWS });
    return buildCsv(result.items.map((item) => ({ code: item.fg_code, qty: item.total_qty })));
};

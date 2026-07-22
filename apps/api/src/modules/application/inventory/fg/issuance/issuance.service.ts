import { Prisma } from "@prisma/client";
import prisma from "../../../../../config/prisma.js";
import { GetPagination } from "../../../../../lib/utils/pagination.js";
import { isPrismaUniqueError } from "../../../../../lib/prisma-errors.js";
import { BadRequestError, ConflictError, NotFoundError } from "../../../../../lib/errors.js";
import type {
    RequestIssuanceBulkDTO, ResponseFGIssuanceDTO,
    QueryIssuanceDTO, QueryIssuanceRekapDTO, RekapItemDTO,
    LockIssuanceDTO,
} from "./issuance.schema.js";
import { FG_ISSUANCE_IMPORT_HEADERS } from "./issuance.schema.js";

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

const mapRekapItem = (
    fg: FGWithSize,
    issuances: IssuanceWithChannel[],
): RekapItemDTO => {
    let total_qty = 0;
    const channels = issuances.map((i) => {
        total_qty += i.qty;
        return { channel_code: i.channel.code, channel_name: i.channel.name, qty: i.qty };
    });
    const locked = issuances.find((i) => i.locked_at);
    return {
        fg_slug: fg.slug,
        fg_code: fg.code,
        fg_name: fg.name,
        fg_size: fg.size?.size ?? null,
        channels,
        total_qty,
        locked_at: locked?.locked_at ?? null,
        locked_by: locked?.locked_by ?? null,
    };
};

const mapResponse = (
    fg: FGWithSize,
    issuances: IssuanceWithChannel[],
): ResponseFGIssuanceDTO => {
    const periodMap = new Map<string, number>();
    const channelMap = new Map<string, string>();
    let total_qty = 0;

    for (const i of issuances) {
        const key = `${i.year}-${i.month}`;
        periodMap.set(key, (periodMap.get(key) ?? 0) + i.qty);
        if (!channelMap.has(i.channel.code)) {
            channelMap.set(i.channel.code, i.channel.name);
        }
        total_qty += i.qty;
    }

    const locked = issuances.find((i) => i.locked_at);

    return {
        fg_slug: fg.slug,
        fg_code: fg.code,
        fg_name: fg.name,
        fg_size: fg.size?.size ?? null,
        period_qtys: Array.from(periodMap.entries())
            .map(([k, qty]) => {
                const [y, m] = k.split("-").map(Number);
                return { year: y!, month: m!, qty };
            })
            .sort((a, b) => b.year - a.year || b.month - a.month),
        channels: Array.from(channelMap.entries()).map(([code, name]) => ({ code, name })),
        total_qty,
        locked_at: locked?.locked_at ?? null,
        locked_by: locked?.locked_by ?? null,
        updated_at: issuances.reduce(
            (latest, issuance) => issuance.updated_at > latest ? issuance.updated_at : latest,
            issuances[0]?.updated_at ?? fg.updated_at,
        ),
    };
};

const REKAP_SORT_KEYS = new Set(["fg_code", "fg_name", "total_qty"]);
const LIST_SORT_KEYS = new Set(["fg_code", "fg_name", "total_qty", "updated_at"]);
export const EXPORT_MAX_ROWS = 50_000;
const AGGREGATION_MAX_ROWS = 50_000;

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

const buildPeriodFilter = (query: QueryIssuanceDTO): Prisma.FGIssuanceWhereInput => {
    const fallback = resolveDefaultRange();
    const startYear = query.start_year ?? fallback.startYear;
    const startMonth = query.start_month ?? (query.start_year ? 1 : fallback.startMonth);
    const endYear = query.end_year ?? fallback.endYear;
    const endMonth = query.end_month ?? (query.end_year ? 12 : fallback.endMonth);

    return {
        AND: [
            { OR: [{ year: { gt: startYear } }, { year: startYear, month: { gte: startMonth } }] },
            { OR: [{ year: { lt: endYear } }, { year: endYear, month: { lte: endMonth } }] },
        ],
    };
};

const buildListFilters = (query: QueryIssuanceDTO): {
    fgWhere: Prisma.FinishGoodWhereInput;
    issuanceWhere: Prisma.FGIssuanceWhereInput;
} => {
    const issuanceWhere: Prisma.FGIssuanceWhereInput = {
        ...buildPeriodFilter(query),
        ...(query.channel_code && { channel: { code: query.channel_code } }),
    };
    return {
        issuanceWhere,
        fgWhere: {
            fg_issuances: { some: issuanceWhere },
            deleted_at: null,
            ...(query.search && { name: { contains: query.search, mode: "insensitive" } }),
            ...(query.fg_slug && { slug: query.fg_slug }),
        },
    };
};

const buildRekapWhere = (query: QueryIssuanceRekapDTO): Prisma.FinishGoodWhereInput => ({
    fg_issuances: { some: { year: query.year, month: query.month } },
    deleted_at: null,
    ...(query.search && { name: { contains: query.search, mode: "insensitive" } }),
    ...(query.fg_slug && { slug: query.fg_slug }),
});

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
    const channel = await prisma.fGIssuanceChannel.findUnique({ where: { code } });
    if (!channel) throw new BadRequestError("Channel pengeluaran tidak ditemukan", "CHANNEL_NOT_FOUND");
    return channel;
};

export const bulkUpsert = async (
    data: RequestIssuanceBulkDTO,
    actorEmail: string,
): Promise<{ items: ResponseFGIssuanceDTO[]; updated: number }> => {
    const seenCodes = new Set<string>();
    const duplicateCode = data.items.find((item) => {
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
    if (fg.status === "PENDING") {
        throw new BadRequestError(
            `Finish Good '${fg.code}' berstatus PENDING, tidak dapat menerima entry pengeluaran`,
            "FG_STATUS_INVALID",
        );
    }

    const channelCodes = data.items.map((i) => i.channel_code);
    const channels = await prisma.fGIssuanceChannel.findMany({
        where: { code: { in: channelCodes } },
    });
    const channelMap = new Map(channels.map((c) => [c.code, c]));
    for (const code of channelCodes) {
        const channel = channelMap.get(code);
        if (!channel) throw new BadRequestError("Channel pengeluaran tidak ditemukan", "CHANNEL_NOT_FOUND");
        if (!channel.is_active) {
            throw new BadRequestError(`Channel pengeluaran '${code}' sedang tidak aktif`, "CHANNEL_INACTIVE");
        }
    }

    let updated = 0;
    try {
        await prisma.$transaction(async (tx) => {
            const currentFg = await tx.finishGood.findFirst({
                where: { id: fg.id, deleted_at: null },
                select: { status: true },
            });
            if (!currentFg) throw new NotFoundError("Finish Good tidak ditemukan", "FG_NOT_FOUND");
            if (currentFg.status === "PENDING") {
                throw new BadRequestError("Finish Good berstatus PENDING, tidak dapat menerima entry pengeluaran", "FG_STATUS_INVALID");
            }
            const currentChannels = await tx.fGIssuanceChannel.findMany({
                where: { code: { in: channelCodes }, is_active: true },
            });
            if (currentChannels.length !== channelCodes.length) {
                throw new BadRequestError("Channel pengeluaran tidak ditemukan atau sedang tidak aktif", "CHANNEL_INACTIVE");
            }
            const currentChannelMap = new Map(currentChannels.map((channel) => [channel.code, channel]));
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

            for (const item of data.items) {
                const channel = currentChannelMap.get(item.channel_code);
                if (!channel) continue;
                const result = await tx.fGIssuance.upsert({
                    where: {
                        fg_id_channel_id_year_month: {
                            fg_id: fg.id,
                            channel_id: channel.id,
                            year: data.year,
                            month: data.month,
                        },
                    },
                    update: { qty: item.qty, updated_by: actorEmail },
                    create: {
                        fg_id: fg.id,
                        channel_id: channel.id,
                        year: data.year,
                        month: data.month,
                        qty: item.qty,
                        created_by: actorEmail,
                        updated_by: actorEmail,
                    },
                });
                if (result) updated++;
            }
        }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
        return throwIssuanceWriteError(error);
    }

    const listResult = await list({
        start_year: data.year,
        start_month: data.month,
        end_year: data.year,
        end_month: data.month,
        fg_slug: data.fg_slug,
        page: 1,
        take: 1,
        sortBy: "fg_code",
        sortOrder: "asc",
    });

    return { items: listResult.items, updated };
};

export const lock = async (
    data: LockIssuanceDTO,
    actorEmail: string,
): Promise<{ affected: number }> => {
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

const fetchRekap = async (
    query: QueryIssuanceRekapDTO,
): Promise<{ items: RekapItemDTO[]; total: number; page: number; take: number }> => {
    const { skip, take } = GetPagination(Number(query.page ?? 1), Number(query.take ?? 25));

    const fgWhere = buildRekapWhere(query);

    const sortDir = query.sortOrder === "asc" ? "asc" as const : "desc" as const;

    const fgs = await prisma.finishGood.findMany({
        where: fgWhere,
        select: fgSelect,
        take: AGGREGATION_MAX_ROWS + 1,
    });
    assertAggregationLimit(fgs.length);

    const fgIds = fgs.map((f) => f.id);
    const issuances = fgIds.length > 0
        ? await prisma.fGIssuance.findMany({
            where: { fg_id: { in: fgIds }, year: query.year, month: query.month },
            include: issuanceInclude,
            orderBy: { channel: { code: "asc" } },
        })
        : [];

    const grouped = new Map<string, typeof issuances>();
    for (const iss of issuances) {
        const arr = grouped.get(iss.fg_id) ?? [];
        arr.push(iss);
        grouped.set(iss.fg_id, arr);
    }

    const items = fgs.map((fg) => mapRekapItem(fg, grouped.get(fg.id) ?? []));

    const sortKey = REKAP_SORT_KEYS.has(String(query.sortBy)) ? query.sortBy! : "total_qty";
    items.sort((a, b) => {
        const comparison = sortKey === "total_qty"
            ? a.total_qty - b.total_qty
            : sortKey === "fg_name"
                ? a.fg_name.localeCompare(b.fg_name)
                : a.fg_code.localeCompare(b.fg_code);
        return (sortDir === "desc" ? -comparison : comparison) || a.fg_slug.localeCompare(b.fg_slug);
    });

    return { items: items.slice(skip, skip + take), total: items.length, page: Number(query.page ?? 1), take };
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

const assertExportLimit = (total: number): void => {
    if (total > EXPORT_MAX_ROWS) {
        throw new BadRequestError(
            `Data terlalu besar (${total} baris). Gunakan filter. Maks ${EXPORT_MAX_ROWS} baris.`,
        );
    }
};

const assertAggregationLimit = (total: number): void => {
    if (total > AGGREGATION_MAX_ROWS) {
        throw new BadRequestError(`Data terlalu besar. Gunakan filter. Maks ${AGGREGATION_MAX_ROWS} Finish Good.`);
    }
};

export const loadBoundedExport = async <T>(
    countRows: () => Promise<number>,
    loadRows: () => Promise<T>,
): Promise<T> => {
    assertExportLimit(await countRows());
    return loadRows();
};

export const rekap = async (
    query: QueryIssuanceRekapDTO,
): Promise<{ items: RekapItemDTO[]; total: number; year: number; month: number }> => {
    const result = await fetchRekap(query);
    return { items: result.items, total: result.total, year: query.year, month: query.month };
};

export const list = async (
    query: QueryIssuanceDTO,
): Promise<{ items: ResponseFGIssuanceDTO[]; total: number; page: number; take: number }> => {
    const { skip, take } = GetPagination(Number(query.page ?? 1), Number(query.take ?? 10));

    const { fgWhere, issuanceWhere } = buildListFilters(query);

    const sortDir = query.sortOrder === "asc" ? "asc" as const : "desc" as const;

    const fgs = await prisma.finishGood.findMany({
        where: fgWhere,
        select: fgSelect,
        take: AGGREGATION_MAX_ROWS + 1,
    });
    assertAggregationLimit(fgs.length);

    const fgIds = fgs.map((f) => f.id);
    const issuances = fgIds.length > 0
        ? await prisma.fGIssuance.findMany({
            where: { fg_id: { in: fgIds }, ...issuanceWhere },
            include: issuanceInclude,
            orderBy: [{ year: "desc" }, { month: "desc" }, { channel: { code: "asc" } }],
        })
        : [];

    const grouped = new Map<string, typeof issuances>();
    for (const iss of issuances) {
        const arr = grouped.get(iss.fg_id) ?? [];
        arr.push(iss);
        grouped.set(iss.fg_id, arr);
    }

    const items = fgs.map((fg) => mapResponse(fg, grouped.get(fg.id) ?? []));

    const sortKey = LIST_SORT_KEYS.has(String(query.sortBy)) ? query.sortBy! : "total_qty";
    items.sort((a, b) => {
        const comparison = sortKey === "total_qty"
            ? a.total_qty - b.total_qty
            : sortKey === "fg_name"
                ? a.fg_name.localeCompare(b.fg_name)
                : sortKey === "updated_at"
                    ? a.updated_at.getTime() - b.updated_at.getTime()
                    : a.fg_code.localeCompare(b.fg_code);
        return (sortDir === "desc" ? -comparison : comparison) || a.fg_slug.localeCompare(b.fg_slug);
    });

    return {
        items: items.slice(skip, skip + take),
        total: items.length,
        page: Number(query.page ?? 1),
        take,
    };
};

export const exportCsv = async (query: QueryIssuanceDTO): Promise<Buffer> => {
    const result = await loadBoundedExport(
        () => prisma.finishGood.count({ where: buildListFilters(query).fgWhere }),
        () => list({ ...query, page: 1, take: EXPORT_MAX_ROWS }),
    );
    return buildCsv(result.items.map((item) => ({ code: item.fg_code, qty: item.total_qty })));
};

export const exportRekapCsv = async (query: QueryIssuanceRekapDTO): Promise<Buffer> => {
    const result = await loadBoundedExport(
        () => prisma.finishGood.count({ where: buildRekapWhere(query) }),
        () => fetchRekap({ ...query, page: 1, take: EXPORT_MAX_ROWS }),
    );
    return buildCsv(result.items.map((item) => ({ code: item.fg_code, qty: item.total_qty })));
};

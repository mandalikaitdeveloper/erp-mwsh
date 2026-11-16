import { RequestFGIssuanceReportSchema, RequestFGIssuanceRekapReportSchema, ResponseFGIssuanceReportSchema, ResponseFGIssuanceRekapReportSchema, type RequestFGIssuanceReportDTO, type RequestFGIssuanceRekapReportDTO, type ResponseFGIssuanceReportDTO, type ResponseFGIssuanceRekapReportDTO } from "./issuance.schema.js";
import { type ReportCellDTO, type ResponseTableReportDTO } from "@erp/shared/report/report.schema";
import { assertReportSize, assertSelectedMembership } from "../../../../../lib/table-report.js";
import { Prisma } from "@prisma/client";
import prisma from "../../../../../config/prisma.js";
import { GetPagination } from "../../../../../lib/utils/pagination.js";
import { isPrismaUniqueError } from "../../../../../lib/prisma-errors.js";
import { BadRequestError, ConflictError } from "../../../../../lib/errors.js";
import { assertIssuancePeriodClosed, resolveDefaultIssuanceRange } from "../internal/issuance-period.shared.js";
import { assertWholeQuantities, lockMenuItem } from "../internal/issuance-item.shared.js";
import { resolveItemId } from "../../shared/item-resolve.shared.js";
import type {
    RequestFGIssuanceDTO, ResponseFGIssuanceDTO,
    QueryFGIssuanceDTO, QueryFGIssuanceRekapDTO,
    ResponseFGIssuanceRekapDTO, RequestFGIssuanceLockDTO,
    ResponseFGIssuanceLockDTO,
} from "./issuance.schema.js";

/*
 * FG issuance on the item master (plan T8; api.md "/inventory/issuance/fg/*"): item_issuances through the
 * items that have the FG role. Writers lock the item first (IM4, N3). Whole numbers (IM9). No PENDING block.
 */

const issuanceInclude = {
    channel: { select: { code: true, name: true } },
} satisfies Prisma.ItemIssuanceInclude;

type IssuanceWithChannel = Prisma.ItemIssuanceGetPayload<{ include: typeof issuanceInclude }>;

const fgSelect = {
    id: true,
    slug: true,
    sku: true,
    name: true,
    updated_at: true,
    fg_detail: { select: { size: { select: { size: true } } } },
} satisfies Prisma.ItemSelect;

type FGWithSize = Prisma.ItemGetPayload<{ select: typeof fgSelect }>;

const mapCommonResponse = (fg: FGWithSize, issuances: IssuanceWithChannel[]) => {
    const lockedIssuance = issuances.find((issuance) => issuance.locked_at);
    return {
        fg_slug: fg.slug,
        fg_sku: fg.sku,
        fg_name: fg.name,
        fg_size: fg.fg_detail?.size?.size ?? null,
        locked_at: lockedIssuance?.locked_at ?? null,
        locked_by: lockedIssuance?.locked_by ?? null,
    };
};

const groupIssuancesByFg = (issuances: IssuanceWithChannel[]): Map<string, IssuanceWithChannel[]> => {
    const grouped = new Map<string, IssuanceWithChannel[]>();
    for (const issuance of issuances) {
        const rows = grouped.get(issuance.item_id) ?? [];
        rows.push(issuance);
        grouped.set(issuance.item_id, rows);
    }
    return grouped;
};

const mapRekapItem = (
    fg: FGWithSize,
    issuances: IssuanceWithChannel[],
): ResponseFGIssuanceRekapDTO => {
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
        periodMap.set(key, (periodMap.get(key) ?? 0) + Number(issuance.qty));
        if (!channelMap.has(issuance.channel.code)) {
            channelMap.set(issuance.channel.code, issuance.channel.name);
        }
        total_qty += Number(issuance.qty);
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

const REKAP_SORT_KEYS = new Set(["fg_sku", "fg_name", "total_qty"]);
const LIST_SORT_KEYS = new Set(["fg_sku", "fg_name", "total_qty", "updated_at"]);
export const EXPORT_MAX_ROWS = 50_000;

const periodValue = (year: number, month: number) => year * 12 + month;

const resolveListPeriodRange = (query: QueryFGIssuanceDTO) => {
    const fallback = resolveDefaultIssuanceRange();
    return {
        startYear: query.start_year ?? fallback.startYear,
        startMonth: query.start_month ?? (query.start_year ? 1 : fallback.startMonth),
        endYear: query.end_year ?? fallback.endYear,
        endMonth: query.end_month ?? (query.end_year ? 12 : fallback.endMonth),
    };
};

const escapeLike = (value: string): string => value.replace(/[\\%_]/g, (character) => `\\${character}`);

const LIST_ORDER_EXPR: Record<string, Prisma.Sql> = {
    fg_sku: Prisma.sql`fg.sku`,
    fg_name: Prisma.sql`fg.name`,
    total_qty: Prisma.sql`COALESCE(SUM(iss.qty), 0)`,
    updated_at: Prisma.sql`MAX(iss.updated_at)`,
};

const REKAP_ORDER_EXPR: Record<string, Prisma.Sql> = {
    fg_sku: Prisma.sql`fg.sku`,
    fg_name: Prisma.sql`fg.name`,
    total_qty: Prisma.sql`COALESCE(SUM(iss.qty), 0)`,
};

type PagedFgIds = { ids: string[]; total: number };

const runPagedFgIdsQuery = async (sql: Prisma.Sql, db: Prisma.TransactionClient = prisma): Promise<PagedFgIds> => {
    const rows = await db.$queryRaw<Array<{ id: string | null; full_count: number }>>(sql);
    return {
        ids: rows.flatMap((row) => row.id === null ? [] : [row.id]),
        total: rows.length > 0 ? rows[0]!.full_count : 0,
    };
};

// A name or SKU search (IM1b); both columns have a trigram index (data.md).
const searchClauseOf = (search: string | undefined): Prisma.Sql => {
    if (!search) return Prisma.empty;
    const pattern = `%${escapeLike(search)}%`;
    return Prisma.sql`AND (fg.name ILIKE ${pattern} ESCAPE '\\' OR fg.sku ILIKE ${pattern} ESCAPE '\\')`;
};

// The slug filter accepts the canonical slug or the legacy FG slug (IM21); an unknown slug matches nothing.
const slugClauseOf = async (slug: string | undefined, db: Prisma.TransactionClient): Promise<Prisma.Sql> => {
    if (!slug) return Prisma.empty;
    const id = await resolveItemId(db, slug, "FG");
    return id ? Prisma.sql`AND fg.id = ${id}` : Prisma.sql`AND FALSE`;
};

type ReadOptions = { paginate?: boolean; selected?: readonly string[]; countOnly?: boolean; db?: Prisma.TransactionClient };
const paginateListFgIds = async (query: QueryFGIssuanceDTO, options: ReadOptions = {}): Promise<PagedFgIds> => {
    const db = options.db ?? prisma;
    const { startYear, startMonth, endYear, endMonth } = resolveListPeriodRange(query);
    const { skip, take } = GetPagination(Number(query.page ?? 1), Number(query.take ?? 10));
    const sortKey = LIST_SORT_KEYS.has(String(query.sortBy)) ? query.sortBy! : "total_qty";
    const orderExpr = LIST_ORDER_EXPR[sortKey]!;
    const sortDir = query.sortOrder === "asc" ? Prisma.sql`ASC` : Prisma.sql`DESC`;

    const searchClause = searchClauseOf(query.search);
    const slugClause = await slugClauseOf(query.fg_slug, db);
    const channelClause = query.channel_code ? Prisma.sql`AND ch.code = ${query.channel_code}` : Prisma.empty;

    const selectedClause = options.selected ? Prisma.sql`AND fg.slug = ANY(${[...options.selected]}::text[])` : Prisma.empty;
    const pagination = options.countOnly ? Prisma.sql`LIMIT 0` : options.paginate === false ? Prisma.empty : Prisma.sql`LIMIT ${take} OFFSET ${skip}`;
    return runPagedFgIdsQuery(Prisma.sql`
        WITH filtered AS (
            SELECT fg.id, fg.slug, ${orderExpr} AS sort_value
            FROM items fg
            INNER JOIN finish_good_details fgd ON fgd.item_id = fg.id AND fgd.removed_at IS NULL
            INNER JOIN item_issuances iss
                    ON iss.item_id = fg.id
                   AND (iss.year > ${startYear} OR (iss.year = ${startYear} AND iss.month >= ${startMonth}))
                   AND (iss.year < ${endYear} OR (iss.year = ${endYear} AND iss.month <= ${endMonth}))
            INNER JOIN issuance_channels ch ON ch.id = iss.channel_id
            WHERE fg.deleted_at IS NULL
              ${searchClause}
              ${slugClause}
              ${selectedClause}
              ${channelClause}
            GROUP BY fg.id
        ), page_rows AS (
            SELECT id, ROW_NUMBER() OVER (ORDER BY sort_value ${sortDir}, slug ASC) AS page_order
            FROM filtered
            ORDER BY sort_value ${sortDir}, slug ASC
            ${pagination}
        )
        SELECT page_rows.id, (SELECT COUNT(*)::int FROM filtered) AS full_count
        FROM (SELECT 1) sentinel
        LEFT JOIN page_rows ON TRUE
        ORDER BY page_rows.page_order
    `, db);
};

const paginateRekapFgIds = async (query: QueryFGIssuanceRekapDTO, options: ReadOptions = {}): Promise<PagedFgIds> => {
    const db = options.db ?? prisma;
    const { skip, take } = GetPagination(Number(query.page ?? 1), Number(query.take ?? 25));
    const sortKey = REKAP_SORT_KEYS.has(String(query.sortBy)) ? query.sortBy! : "total_qty";
    const orderExpr = REKAP_ORDER_EXPR[sortKey]!;
    const sortDir = query.sortOrder === "asc" ? Prisma.sql`ASC` : Prisma.sql`DESC`;

    const searchClause = searchClauseOf(query.search);
    const slugClause = await slugClauseOf(query.fg_slug, db);

    const selectedClause = options.selected ? Prisma.sql`AND fg.slug = ANY(${[...options.selected]}::text[])` : Prisma.empty;
    const pagination = options.countOnly ? Prisma.sql`LIMIT 0` : options.paginate === false ? Prisma.empty : Prisma.sql`LIMIT ${take} OFFSET ${skip}`;
    return runPagedFgIdsQuery(Prisma.sql`
        WITH filtered AS (
            SELECT fg.id, fg.slug, ${orderExpr} AS sort_value
            FROM items fg
            INNER JOIN finish_good_details fgd ON fgd.item_id = fg.id AND fgd.removed_at IS NULL
            INNER JOIN item_issuances iss
                    ON iss.item_id = fg.id
                   AND iss.year = ${query.year}
                   AND iss.month = ${query.month}
            WHERE fg.deleted_at IS NULL
              ${searchClause}
              ${slugClause}
              ${selectedClause}
            GROUP BY fg.id
        ), page_rows AS (
            SELECT id, ROW_NUMBER() OVER (ORDER BY sort_value ${sortDir}, slug ASC) AS page_order
            FROM filtered
            ORDER BY sort_value ${sortDir}, slug ASC
            ${pagination}
        )
        SELECT page_rows.id, (SELECT COUNT(*)::int FROM filtered) AS full_count
        FROM (SELECT 1) sentinel
        LEFT JOIN page_rows ON TRUE
        ORDER BY page_rows.page_order
    `, db);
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

    assertIssuancePeriodClosed(data.year, data.month);
    const channelCodes = data.channels.map((item) => item.channel_code);

    try {
        return await prisma.$transaction(async (tx) => {
            // IM4, N3: lock the item first; the roles and the Trash state are read after the lock.
            const locked = await lockMenuItem(tx, data.fg_slug, "FG");
            assertWholeQuantities(locked, data.channels.map((item) => item.qty));
            const currentFg = await tx.item.findUniqueOrThrow({ where: { id: locked.id }, select: fgSelect });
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
                FROM item_issuances
                WHERE item_id = ${locked.id}
                  AND channel_id IN (${Prisma.join(currentChannels.map((channel) => channel.id))})
                  AND year = ${data.year}
                  AND month = ${data.month}
                FOR UPDATE
            `;
            const lockedRow = existingRows.find((row) => row.locked_at !== null);
            if (lockedRow) {
                const channel = currentChannels.find((candidate) => candidate.id === lockedRow.channel_id);
                throw new ConflictError(
                    `Data pengeluaran periode ${data.month}/${data.year} channel ${channel?.code ?? lockedRow.channel_id} sudah terkunci`,
                    "ISSUANCE_LOCKED",
                );
            }

            const values = Prisma.join(data.channels.map((item) => {
                const channel = currentChannelMap.get(item.channel_code)!;
                return Prisma.sql`(
                    ${locked.id}, ${channel.id}, ${data.year}, ${data.month}, ${item.qty},
                    ${actorEmail}, ${actorEmail}, NOW() AT TIME ZONE 'UTC', NOW() AT TIME ZONE 'UTC'
                )`;
            }));
            const updated = await tx.$executeRaw`
                INSERT INTO item_issuances
                    (item_id, channel_id, year, month, qty, created_by, updated_by, created_at, updated_at)
                VALUES ${values}
                ON CONFLICT (item_id, channel_id, year, month)
                DO UPDATE SET
                    qty = EXCLUDED.qty,
                    updated_by = EXCLUDED.updated_by,
                    updated_at = NOW() AT TIME ZONE 'UTC'
                WHERE item_issuances.locked_at IS NULL
            `;
            if (updated !== data.channels.length) {
                throw new ConflictError(
                    `Data pengeluaran periode ${data.month}/${data.year} sudah terkunci`,
                    "ISSUANCE_LOCKED",
                );
            }

            const savedIssuances = await tx.itemIssuance.findMany({
                where: { item_id: locked.id, year: data.year, month: data.month },
                include: issuanceInclude,
                orderBy: { channel: { code: "asc" } },
            });
            return { items: [mapResponse(currentFg, savedIssuances)], updated };
        // READ COMMITTED on purpose: the item lock already serializes writers of one item, and a Serializable
        // snapshot taken before the lock wait would read the roles from before a concurrent role change (lib/item-lock.ts).
        });
    } catch (error) {
        return throwIssuanceWriteError(error);
    }
};

export const lock = async (
    data: RequestFGIssuanceLockDTO,
    actorEmail: string,
): Promise<ResponseFGIssuanceLockDTO> => {
    assertIssuancePeriodClosed(data.year, data.month);
    const lockData = data.action === "lock"
        ? { locked_at: new Date(), locked_by: actorEmail }
        : { locked_at: null, locked_by: null };

    try {
        return await prisma.$transaction(async (tx) => {
            const item = await lockMenuItem(tx, data.fg_slug, "FG");
            const channel = data.channel_code !== undefined
                ? await tx.issuanceChannel.findUnique({ where: { code: data.channel_code } })
                : null;
            if (data.channel_code !== undefined && !channel) {
                throw new BadRequestError("Channel pengeluaran tidak ditemukan", "CHANNEL_NOT_FOUND");
            }
            const result = await tx.itemIssuance.updateMany({
                where: {
                    item_id: item.id,
                    year: data.year,
                    month: data.month,
                    ...(channel && { channel_id: channel.id }),
                },
                data: lockData,
            });
            return { affected: result.count };
        });
    } catch (error) {
        return throwIssuanceWriteError(error);
    }
};


const readProductRows = async (ids: string[], db: Prisma.TransactionClient) => {
    const rows: Array<FGWithSize> = [];
    for (let index = 0; index < ids.length; index += 1000) {
        rows.push(...await db.item.findMany({ where: { id: { in: ids.slice(index, index + 1000) } }, select: fgSelect }));
    }
    return rows;
};
const readIssuanceRows = async (ids: string[], where: Prisma.ItemIssuanceWhereInput, db: Prisma.TransactionClient): Promise<IssuanceWithChannel[]> => {
    const rows: IssuanceWithChannel[] = [];
    for (let index = 0; index < ids.length; index += 1000) {
        rows.push(...await db.itemIssuance.findMany({ where: { item_id: { in: ids.slice(index, index + 1000) }, ...where }, include: issuanceInclude, orderBy: [{ year: "desc" }, { month: "desc" }, { channel: { code: "asc" } }] }));
    }
    return rows;
};
const preflight = async (total: number, options: ReadOptions) => {
    if (options.selected && total !== options.selected.length) assertSelectedMembership(options.selected, []);
    assertReportSize(total);
};
const readRekap = async (
    query: QueryFGIssuanceRekapDTO,
    options: ReadOptions = {},
): Promise<{ items: ResponseFGIssuanceRekapDTO[]; total: number; year: number; month: number; issuances: IssuanceWithChannel[]; productIdBySlug: Map<string, string> }> => {
    const db = options.db ?? prisma;
    if (options.paginate === false) {
        const count = await paginateRekapFgIds(query, { ...options, countOnly: true });
        await preflight(count.total, options);
    }
    const { ids, total } = await paginateRekapFgIds(query, options);
    assertRowLimit(total, "Finish Good");

    const fgs = await readProductRows(ids, db);
    const fgById = new Map(fgs.map((fg) => [fg.id, fg]));

    const issuances = await readIssuanceRows(ids, { year: query.year, month: query.month }, db);
    const grouped = groupIssuancesByFg(issuances);

    const items = ids
        .map((id) => fgById.get(id))
        .filter((fg): fg is FGWithSize => fg !== undefined)
        .map((fg) => mapRekapItem(fg, grouped.get(fg.id) ?? []));

    return { items, total, year: query.year, month: query.month, issuances, productIdBySlug: new Map(fgs.map(product => [product.slug, product.id])) };
};

const readList = async (
    query: QueryFGIssuanceDTO,
    options: ReadOptions = {},
): Promise<{ items: ResponseFGIssuanceDTO[]; total: number; page: number; take: number; issuances: IssuanceWithChannel[]; productIdBySlug: Map<string, string> }> => {
    const db = options.db ?? prisma;
    if (options.paginate === false) {
        const count = await paginateListFgIds(query, { ...options, countOnly: true });
        await preflight(count.total, options);
    }
    const { ids, total } = await paginateListFgIds(query, options);
    assertRowLimit(total, "Finish Good");
    const { take } = GetPagination(Number(query.page ?? 1), Number(query.take ?? 10));

    const fgs = await readProductRows(ids, db);
    const fgById = new Map(fgs.map((fg) => [fg.id, fg]));

    const { startYear, startMonth, endYear, endMonth } = resolveListPeriodRange(query);
    const issuanceWhere: Prisma.ItemIssuanceWhereInput = {
        AND: [
            { OR: [{ year: { gt: startYear } }, { year: startYear, month: { gte: startMonth } }] },
            { OR: [{ year: { lt: endYear } }, { year: endYear, month: { lte: endMonth } }] },
        ],
        ...(query.channel_code && { channel: { code: query.channel_code } }),
    };
    const issuances = await readIssuanceRows(ids, issuanceWhere, db);
    const grouped = groupIssuancesByFg(issuances);

    const items = ids
        .map((id) => fgById.get(id))
        .filter((fg): fg is FGWithSize => fg !== undefined)
        .map((fg) => mapResponse(fg, grouped.get(fg.id) ?? []));

    return {
        items,
        issuances,
        productIdBySlug: new Map(fgs.map(product => [product.slug, product.id])),
        total,
        page: Number(query.page ?? 1),
        take,
    };
};

export const exportCsv = async (query: QueryFGIssuanceDTO): Promise<Buffer> => {
    const { page: _page, take: _take, ...filters } = query;
    return reportCsv({ scope: "ALL", query: filters });
};

export const exportRekapCsv = async (query: QueryFGIssuanceRekapDTO): Promise<Buffer> => {
    const { page: _page, take: _take, ...filters } = query;
    return reportRekapCsv({ scope: "ALL", query: filters });
};

export const list = async (query: QueryFGIssuanceDTO) => { const { issuances, productIdBySlug, ...result } = await readList(query); return result; };
export const rekap = async (query: QueryFGIssuanceRekapDTO) => { const { issuances, productIdBySlug, ...result } = await readRekap(query); return result; };

export const report = async (request: RequestFGIssuanceReportDTO, csv = false): Promise<ResponseFGIssuanceReportDTO> => prisma.$transaction(async (db) => {
    await db.$executeRaw`SET TRANSACTION READ ONLY`;
    const parsed = RequestFGIssuanceReportSchema.parse(request);
    const query: QueryFGIssuanceDTO = parsed.query ?? {};
    const result = await readList(query, { paginate: false, selected: parsed.scope === "SELECTED" ? parsed.selected_ids : undefined, db });
    assertReportSize(result.items.length);
    const { startYear, startMonth, endYear, endMonth } = resolveListPeriodRange(query);
    const periods: Array<{ year: number; month: number }> = [];
    for (let value = periodValue(startYear, startMonth); value <= periodValue(endYear, endMonth); value++) { const year = Math.floor((value - 1) / 12); periods.push({ year, month: value - year * 12 }); }
    const channels = [...new Map(result.issuances.map(row => [row.channel.code, row.channel])).values()].sort((a, b) => a.code.localeCompare(b.code));
    const keys = parsed.columns ?? (csv ? ["fg_sku", ...channels.map(channel => `channel_${channel.code}`)] : ["fg_sku", "fg_name", ...periods.map(period => `period_${period.year}_${period.month}`), "total_qty", "locked", "updated_at"]);
    const labels = new Map<string, string>([["fg_sku", "SKU"], ["fg_name", "fg_name"], ["total_qty", "Total"], ["locked", "Locked"], ["updated_at", "Updated at"], ...periods.map(period => [`period_${period.year}_${period.month}`, `${period.year}-${String(period.month).padStart(2, "0")}`] as [string, string]), ...channels.map(channel => [`channel_${channel.code}`, channel.name] as [string, string])]);
    if (keys.some(key => !labels.has(key))) throw new BadRequestError("Kolom laporan tidak tersedia pada filter ini.");
    const grouped = groupIssuancesByFg(result.issuances);
    return ResponseFGIssuanceReportSchema.parse({ title: "FG Issuance", columns: keys.map(key => ({ key, label: csv && key.startsWith("channel_") ? key.slice(8) : labels.get(key) })), periods, channels, rows: result.items.map(item => {
        const cells: Record<string, ReportCellDTO> = { fg_sku: item.fg_sku, fg_name: item.fg_name, total_qty: item.total_qty, locked: item.locked_at !== null, updated_at: item.updated_at.toISOString() };
        periods.forEach(period => { cells[`period_${period.year}_${period.month}`] = item.period_qtys.find(value => value.year === period.year && value.month === period.month)?.qty ?? null; });
        const rows = grouped.get(result.productIdBySlug.get(item.fg_slug) ?? "") ?? [];
        channels.forEach(channel => { cells[`channel_${channel.code}`] = rows.filter(row => row.channel.code === channel.code).reduce((total, row) => total + Number(row.qty), 0); });
        return Object.fromEntries(keys.map(key => [key, cells[key] ?? null]));
    }), total: result.items.length });
}, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 120_000 });

export const reportRekap = async (request: RequestFGIssuanceRekapReportDTO): Promise<ResponseFGIssuanceRekapReportDTO> => prisma.$transaction(async (db) => {
    await db.$executeRaw`SET TRANSACTION READ ONLY`;
    const parsed = RequestFGIssuanceRekapReportSchema.parse(request);
    if (!parsed.query) throw new BadRequestError("Rekap requires an explicit year and month.");
    const query = parsed.query;
    const result = await readRekap(query, { paginate: false, selected: parsed.scope === "SELECTED" ? parsed.selected_ids : undefined, db });
    assertReportSize(result.items.length);
    const catalogChannels = await db.issuanceChannel.findMany({ select: { code: true, name: true }, orderBy: [{ code: "asc" }, { id: "asc" }] });
    const channels = [...new Map([...catalogChannels.map(channel => [channel.code, channel] as const), ...result.items.flatMap(item => item.channels.map(channel => [channel.channel_code, { code: channel.channel_code, name: channel.channel_name }] as const))]).values()].sort((a, b) => a.code.localeCompare(b.code));
    const keys = parsed.columns ?? ["fg_sku", "fg_name", ...channels.map(channel => `channel_${channel.code}`), "total_qty", "locked"];
    const labels = new Map<string, string>([["fg_sku", "SKU"], ["fg_name", "fg_name"], ["total_qty", "Total"], ["locked", "Locked"], ...channels.map(channel => [`channel_${channel.code}`, channel.name] as [string, string])]);
    if (keys.some(key => !labels.has(key))) throw new BadRequestError("Kolom laporan tidak tersedia pada filter ini.");
    return ResponseFGIssuanceRekapReportSchema.parse({ title: "FG Issuance Rekap", year: query.year, month: query.month, channels, columns: keys.map(key => ({ key, label: labels.get(key) })), rows: result.items.map(item => {
        const cells: Record<string, ReportCellDTO> = { fg_sku: item.fg_sku, fg_name: item.fg_name, total_qty: item.total_qty, locked: item.locked_at !== null };
        channels.forEach(channel => { cells[`channel_${channel.code}`] = item.channels.find(value => value.channel_code === channel.code)?.qty ?? 0; });
        return Object.fromEntries(keys.map(key => [key, cells[key] ?? null]));
    }), total: result.items.length });
}, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 120_000 });
const serializeReportCsv = (report: ResponseTableReportDTO): Buffer => {
    const escape = (value: ReportCellDTO): string => { const text = value === null ? "" : String(value); const safe = typeof value === "string" && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text; return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe; };
    return Buffer.from(`﻿${[report.columns.map(column => escape(column.label)).join(","), ...report.rows.map(row => report.columns.map(column => escape(row[column.key] ?? null)).join(","))].join("\r\n")}\r\n`, "utf8");
};
export const reportCsv = async (request: RequestFGIssuanceReportDTO): Promise<Buffer> => {
    return serializeReportCsv(await report(request, true));
};
export const reportRekapCsv = async (request: RequestFGIssuanceRekapReportDTO): Promise<Buffer> => {
    const result = await reportRekap(request);
    if (!request.columns) {
        result.columns = [{ key: "fg_sku", label: "SKU" }, ...result.channels.map(channel => ({ key: `channel_${channel.code}` as const, label: channel.code }))];
        result.rows = result.rows.map(row => Object.fromEntries(result.columns.map(column => [column.key, row[column.key] ?? null])));
    } else {
        result.columns = result.columns.map(column => ({ ...column, label: column.key.startsWith("channel_") ? column.key.slice(8) : column.label }));
    }
    return serializeReportCsv(result);
};

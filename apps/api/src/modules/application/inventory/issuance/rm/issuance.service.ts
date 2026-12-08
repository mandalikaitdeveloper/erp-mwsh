import { RequestRMIssuanceReportSchema, RequestRMIssuanceRekapReportSchema, ResponseRMIssuanceReportSchema, ResponseRMIssuanceRekapReportSchema, type RequestRMIssuanceReportDTO, type RequestRMIssuanceRekapReportDTO, type ResponseRMIssuanceReportDTO, type ResponseRMIssuanceRekapReportDTO } from "./issuance.schema.js";
import { type ReportCellDTO, type ResponseTableReportDTO } from "@erp/shared/report/report.schema";
import { assertReportSize, assertSelectedMembership } from "../../../../../lib/table-report.js";
import { Prisma } from "@prisma/client";
import prisma from "../../../../../config/prisma.js";
import { GetPagination } from "../../../../../lib/utils/pagination.js";
import { escapeLike } from "../../../../../lib/sql-like.js";
import { isPrismaLockConflictError, isPrismaUniqueError } from "../../../../../lib/prisma-errors.js";
import { BadRequestError, ConflictError, NotFoundError } from "../../../../../lib/errors.js";
import { assertIssuancePeriodClosed, resolveDefaultIssuanceRange } from "../internal/issuance-period.shared.js";
import { assertRmIssuanceEnabled, assertRmIssuanceEnabledPlain } from "../internal/rm-issuance-mode.shared.js";
import { yearMonthRange } from "@erp/shared/lib/period-month";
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
    // RM qty is Decimal(18,2): sum as decimals, convert once (D07).
    const total_qty = issuances.reduce((total, issuance) => total.plus(issuance.qty), new Prisma.Decimal(0)).toNumber();
    const channels = issuances.map((issuance) => {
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
    // RM qty is Decimal(18,2): sum as decimals, convert once per value (D07).
    const periodMap = new Map<string, Prisma.Decimal>();
    const channelMap = new Map<string, string>();
    let total = new Prisma.Decimal(0);

    for (const issuance of issuances) {
        const key = `${issuance.year}-${issuance.month}`;
        periodMap.set(key, (periodMap.get(key) ?? new Prisma.Decimal(0)).plus(issuance.qty));
        if (!channelMap.has(issuance.channel.code)) {
            channelMap.set(issuance.channel.code, issuance.channel.name);
        }
        total = total.plus(issuance.qty);
    }
    const total_qty = total.toNumber();

    return {
        ...mapCommonResponse(rm, issuances),
        period_qtys: Array.from(periodMap.entries())
            .map(([k, qty]) => {
                const [y, m] = k.split("-").map(Number);
                return { year: y!, month: m!, qty: qty.toNumber() };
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
// Every non-deleted RM is eligible in both modes; `is_others` has no effect (BR1).
const ELIGIBLE_WHERE = Prisma.sql`rm.deleted_at IS NULL`;

const resolveListPeriodRange = (query: QueryRMIssuanceDTO) => {
    const fallback = resolveDefaultIssuanceRange();
    return {
        startYear: query.start_year ?? fallback.startYear,
        startMonth: query.start_month ?? (query.start_year ? 1 : fallback.startMonth),
        endYear: query.end_year ?? fallback.endYear,
        endMonth: query.end_month ?? (query.end_year ? 12 : fallback.endMonth),
    };
};

const rmSearchClause = (search: string): Prisma.Sql => {
    const pattern = `%${escapeLike(search)}%`;
    return Prisma.sql`AND (rm.name ILIKE ${pattern} ESCAPE '\\' OR rm.barcode ILIKE ${pattern} ESCAPE '\\')`;
};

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

const runPagedRmIdsQuery = async (sql: Prisma.Sql, db: Prisma.TransactionClient = prisma): Promise<PagedRmIds> => {
    const rows = await db.$queryRaw<Array<{ id: string | null; full_count: number }>>(sql);
    return {
        ids: rows.flatMap((row) => row.id === null ? [] : [row.id]),
        total: rows.length > 0 ? rows[0]!.full_count : 0,
    };
};

type ReadOptions = { paginate?: boolean; selected?: readonly string[]; countOnly?: boolean; db?: Prisma.TransactionClient };
const paginateListRmIds = async (query: QueryRMIssuanceDTO, options: ReadOptions = {}): Promise<PagedRmIds> => {
    const { startYear, startMonth, endYear, endMonth } = resolveListPeriodRange(query);
    const { skip, take } = GetPagination(Number(query.page ?? 1), Number(query.take ?? 10));
    const sortKey = LIST_SORT_KEYS.has(String(query.sortBy)) ? query.sortBy! : "total_qty";
    const orderExpr = LIST_ORDER_EXPR[sortKey]!;
    const sortDir = query.sortOrder === "asc" ? Prisma.sql`ASC` : Prisma.sql`DESC`;

    const searchClause = query.search ? rmSearchClause(query.search) : Prisma.empty;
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

    const selectedClause = options.selected ? Prisma.sql`AND rm.slug = ANY(${[...options.selected]}::text[])` : Prisma.empty;
    const pagination = options.countOnly ? Prisma.sql`LIMIT 0` : options.paginate === false ? Prisma.empty : Prisma.sql`LIMIT ${take} OFFSET ${skip}`;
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
              ${selectedClause}
              ${channelWhereClause}
            GROUP BY rm.id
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
    `, options.db ?? prisma);
};

const paginateRekapRmIds = async (query: QueryRMIssuanceRekapDTO, options: ReadOptions = {}): Promise<PagedRmIds> => {
    const { skip, take } = GetPagination(Number(query.page ?? 1), Number(query.take ?? 25));
    const sortKey = REKAP_SORT_KEYS.has(String(query.sortBy)) ? query.sortBy! : "total_qty";
    const orderExpr = REKAP_ORDER_EXPR[sortKey]!;
    const sortDir = query.sortOrder === "asc" ? Prisma.sql`ASC` : Prisma.sql`DESC`;

    const searchClause = query.search ? rmSearchClause(query.search) : Prisma.empty;
    const slugClause = query.rm_slug ? Prisma.sql`AND rm.slug = ${query.rm_slug}` : Prisma.empty;

    const selectedClause = options.selected ? Prisma.sql`AND rm.slug = ANY(${[...options.selected]}::text[])` : Prisma.empty;
    const pagination = options.countOnly ? Prisma.sql`LIMIT 0` : options.paginate === false ? Prisma.empty : Prisma.sql`LIMIT ${take} OFFSET ${skip}`;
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
              ${selectedClause}
            GROUP BY rm.id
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
    `, options.db ?? prisma);
};

const assertRowLimit = (total: number, noun: string): void => {
    if (total > EXPORT_MAX_ROWS) {
        throw new BadRequestError(
            `Data terlalu besar (${total} ${noun}). Gunakan filter. Maks ${EXPORT_MAX_ROWS} ${noun}.`,
        );
    }
};

const throwWriteError = (error: unknown): never => {
    if (isPrismaUniqueError(error) || isPrismaLockConflictError(error)) {
        throw new ConflictError("Data pengeluaran sedang diubah oleh proses lain");
    }
    throw error;
};

const resolveRm = async (slug: string) => {
    const rm = await prisma.rawMaterial.findFirst({
        where: { slug },
        select: { id: true, slug: true, barcode: true, name: true, deleted_at: true, updated_at: true },
    });
    if (!rm || rm.deleted_at) throw new NotFoundError("Raw material tidak ditemukan", "RM_NOT_FOUND");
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
    await assertRmIssuanceEnabledPlain(prisma);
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

    const rm = await resolveRm(data.rm_slug);
    const channelCodes = data.channels.map((item) => item.channel_code);

    try {
        return await prisma.$transaction(async (tx) => {
            await assertRmIssuanceEnabled(tx);
            const [lockedRm] = await tx.$queryRaw<Array<{ id: string }>>`
                SELECT id FROM raw_materials
                WHERE id = ${rm.id} AND deleted_at IS NULL
                FOR SHARE
            `;
            if (!lockedRm) throw new NotFoundError("Raw material tidak ditemukan", "RM_NOT_FOUND");
            const currentRm = await tx.rawMaterial.findUniqueOrThrow({ where: { id: lockedRm.id }, select: rmSelect });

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
                    ${actorEmail}, ${actorEmail}, NOW() AT TIME ZONE 'UTC', NOW() AT TIME ZONE 'UTC'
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
                    updated_at = NOW() AT TIME ZONE 'UTC'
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
    await assertRmIssuanceEnabledPlain(prisma);
    assertIssuancePeriodClosed(data.year, data.month);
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
        const result = await prisma.$transaction(async (tx) => {
            await assertRmIssuanceEnabled(tx);
            // BE-SEC-03: the RM read above runs before this transaction. FOR SHARE keeps a soft delete from
            // committing between that read and the lock, as the save does.
            const [lockedRm] = await tx.$queryRaw<Array<{ id: string }>>`
                SELECT id FROM raw_materials
                WHERE id = ${rm.id} AND deleted_at IS NULL
                FOR SHARE
            `;
            if (!lockedRm) throw new NotFoundError("Raw material tidak ditemukan", "RM_NOT_FOUND");
            return tx.rMIssuance.updateMany({ where, data: lockData });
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


const readProductRows = async (ids: string[], db: Prisma.TransactionClient) => {
    const rows: Array<RMWithUnit> = [];
    for (let index = 0; index < ids.length; index += 1000) {
        rows.push(...await db.rawMaterial.findMany({ where: { id: { in: ids.slice(index, index + 1000) } }, select: rmSelect }));
    }
    return rows;
};
const readIssuanceRows = async (ids: string[], where: Prisma.RMIssuanceWhereInput, db: Prisma.TransactionClient): Promise<IssuanceWithChannel[]> => {
    const rows: IssuanceWithChannel[] = [];
    for (let index = 0; index < ids.length; index += 1000) {
        rows.push(...await db.rMIssuance.findMany({ where: { rm_id: { in: ids.slice(index, index + 1000) }, ...where }, include: issuanceInclude, orderBy: [{ year: "desc" }, { month: "desc" }, { channel: { code: "asc" } }] }));
    }
    return rows;
};
const preflight = async (total: number, options: ReadOptions) => {
    if (options.selected && total !== options.selected.length) assertSelectedMembership(options.selected, []);
    assertReportSize(total);
};
const readRekap = async (
    query: QueryRMIssuanceRekapDTO,
    options: ReadOptions = {},
): Promise<{ items: ResponseRMIssuanceRekapDTO[]; total: number; year: number; month: number; issuances: IssuanceWithChannel[]; productIdBySlug: Map<string, string> }> => {
    const db = options.db ?? prisma;
    if (options.paginate === false) {
        const count = await paginateRekapRmIds(query, { ...options, countOnly: true });
        await preflight(count.total, options);
    }
    const { ids, total } = await paginateRekapRmIds(query, options);
    assertRowLimit(total, "Raw Material");

    const rms = await readProductRows(ids, db);
    const rmById = new Map(rms.map((rm) => [rm.id, rm]));

    const issuances = await readIssuanceRows(ids, { year: query.year, month: query.month }, db);
    const grouped = groupIssuancesByRm(issuances);

    const items = ids
        .map((id) => rmById.get(id))
        .filter((rm): rm is RMWithUnit => rm !== undefined)
        .map((rm) => mapRekapItem(rm, grouped.get(rm.id) ?? []));

    return { items, total, year: query.year, month: query.month, issuances, productIdBySlug: new Map(rms.map(product => [product.slug, product.id])) };
};

const readList = async (
    query: QueryRMIssuanceDTO,
    options: ReadOptions = {},
): Promise<{ items: ResponseRMIssuanceDTO[]; total: number; page: number; take: number; issuances: IssuanceWithChannel[]; productIdBySlug: Map<string, string> }> => {
    const db = options.db ?? prisma;
    if (options.paginate === false) {
        const count = await paginateListRmIds(query, { ...options, countOnly: true });
        await preflight(count.total, options);
    }
    const { ids, total } = await paginateListRmIds(query, options);
    assertRowLimit(total, "Raw Material");
    const { take } = GetPagination(Number(query.page ?? 1), Number(query.take ?? 10));

    const rms = await readProductRows(ids, db);
    const rmById = new Map(rms.map((rm) => [rm.id, rm]));

    const { startYear, startMonth, endYear, endMonth } = resolveListPeriodRange(query);
    const issuanceWhere: Prisma.RMIssuanceWhereInput = {
        AND: [
            { OR: [{ year: { gt: startYear } }, { year: startYear, month: { gte: startMonth } }] },
            { OR: [{ year: { lt: endYear } }, { year: endYear, month: { lte: endMonth } }] },
        ],
        ...(query.channel_code && { channel: { code: query.channel_code } }),
    };
    const issuances = await readIssuanceRows(ids, issuanceWhere, db);
    const grouped = groupIssuancesByRm(issuances);

    const items = ids
        .map((id) => rmById.get(id))
        .filter((rm): rm is RMWithUnit => rm !== undefined)
        .map((rm) => mapResponse(rm, grouped.get(rm.id) ?? []));

    return {
        items,
        issuances,
        productIdBySlug: new Map(rms.map(product => [product.slug, product.id])),
        total,
        page: Number(query.page ?? 1),
        take,
    };
};

export const exportCsv = async (query: QueryRMIssuanceDTO): Promise<Buffer> => {
    const result = await readList(query, { paginate: false });
    return buildCsv(result.items.map((item) => ({ barcode: item.rm_barcode, qty: item.total_qty })));
};

export const exportRekapCsv = async (query: QueryRMIssuanceRekapDTO): Promise<Buffer> => {
    const result = await readRekap(query, { paginate: false });
    return buildCsv(result.items.map((item) => ({ barcode: item.rm_barcode, qty: item.total_qty })));
};

export const list = async (query: QueryRMIssuanceDTO) => { const { issuances, productIdBySlug, ...result } = await readList(query); return result; };
export const rekap = async (query: QueryRMIssuanceRekapDTO) => { const { issuances, productIdBySlug, ...result } = await readRekap(query); return result; };

export const report = async (request: RequestRMIssuanceReportDTO): Promise<ResponseRMIssuanceReportDTO> => prisma.$transaction(async (db) => {
    await db.$executeRaw`SET TRANSACTION READ ONLY`;
    const parsed = RequestRMIssuanceReportSchema.parse(request);
    const query: QueryRMIssuanceDTO = parsed.query ?? {};
    const result = await readList(query, { paginate: false, selected: parsed.scope === "SELECTED" ? parsed.selected_ids : undefined, db });
    assertReportSize(result.items.length);
    const { startYear, startMonth, endYear, endMonth } = resolveListPeriodRange(query);
    const periods = yearMonthRange({ year: startYear, month: startMonth }, { year: endYear, month: endMonth });
    const channels = [...new Map(result.issuances.map(row => [row.channel.code, row.channel])).values()].sort((a, b) => a.code.localeCompare(b.code));
    const keys = parsed.columns ?? ["rm_barcode", "rm_name", "rm_unit", ...periods.map(period => `period_${period.year}_${period.month}`), "total_qty", "locked", "updated_at"];
    const labels = new Map<string, string>([["rm_barcode", "rm_barcode"], ["rm_name", "rm_name"], ["rm_unit", "rm_unit"], ["total_qty", "Total"], ["locked", "Locked"], ["updated_at", "Updated at"], ...periods.map(period => [`period_${period.year}_${period.month}`, `${period.year}-${String(period.month).padStart(2, "0")}`] as [string, string]), ...channels.map(channel => [`channel_${channel.code}`, channel.name] as [string, string])]);
    if (keys.some(key => !labels.has(key))) throw new BadRequestError("Kolom laporan tidak tersedia pada filter ini.");
    const grouped = groupIssuancesByRm(result.issuances);
    return ResponseRMIssuanceReportSchema.parse({ title: "RM Issuance", columns: keys.map(key => ({ key, label: labels.get(key) })), periods, channels, rows: result.items.map(item => {
        const cells: Record<string, ReportCellDTO> = { rm_barcode: item.rm_barcode, rm_name: item.rm_name, rm_unit: item.rm_unit, total_qty: item.total_qty, locked: item.locked_at !== null, updated_at: item.updated_at.toISOString() };
        periods.forEach(period => { cells[`period_${period.year}_${period.month}`] = item.period_qtys.find(value => value.year === period.year && value.month === period.month)?.qty ?? null; });
        const rows = grouped.get(result.productIdBySlug.get(item.rm_slug) ?? "") ?? [];
        channels.forEach(channel => { cells[`channel_${channel.code}`] = rows.filter(row => row.channel.code === channel.code).reduce((total, row) => total.plus(row.qty), new Prisma.Decimal(0)).toNumber(); });
        return Object.fromEntries(keys.map(key => [key, cells[key] ?? null]));
    }), total: result.items.length });
}, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 120_000 });

export const reportRekap = async (request: RequestRMIssuanceRekapReportDTO): Promise<ResponseRMIssuanceRekapReportDTO> => prisma.$transaction(async (db) => {
    await db.$executeRaw`SET TRANSACTION READ ONLY`;
    const parsed = RequestRMIssuanceRekapReportSchema.parse(request);
    if (!parsed.query) throw new BadRequestError("Rekap requires an explicit year and month.");
    const query = parsed.query;
    const result = await readRekap(query, { paginate: false, selected: parsed.scope === "SELECTED" ? parsed.selected_ids : undefined, db });
    assertReportSize(result.items.length);
    const catalogChannels = await db.issuanceChannel.findMany({ select: { code: true, name: true }, orderBy: [{ code: "asc" }, { id: "asc" }] });
    const channels = [...new Map([...catalogChannels.map(channel => [channel.code, channel] as const), ...result.items.flatMap(item => item.channels.map(channel => [channel.channel_code, { code: channel.channel_code, name: channel.channel_name }] as const))]).values()].sort((a, b) => a.code.localeCompare(b.code));
    const keys = parsed.columns ?? ["rm_barcode", "rm_name", "rm_unit", ...channels.map(channel => `channel_${channel.code}`), "total_qty", "locked"];
    const labels = new Map<string, string>([["rm_barcode", "rm_barcode"], ["rm_name", "rm_name"], ["rm_unit", "rm_unit"], ["total_qty", "Total"], ["locked", "Locked"], ...channels.map(channel => [`channel_${channel.code}`, channel.name] as [string, string])]);
    if (keys.some(key => !labels.has(key))) throw new BadRequestError("Kolom laporan tidak tersedia pada filter ini.");
    return ResponseRMIssuanceRekapReportSchema.parse({ title: "RM Issuance Rekap", year: query.year, month: query.month, channels, columns: keys.map(key => ({ key, label: labels.get(key) })), rows: result.items.map(item => {
        const cells: Record<string, ReportCellDTO> = { rm_barcode: item.rm_barcode, rm_name: item.rm_name, rm_unit: item.rm_unit, total_qty: item.total_qty, locked: item.locked_at !== null };
        channels.forEach(channel => { cells[`channel_${channel.code}`] = item.channels.find(value => value.channel_code === channel.code)?.qty ?? 0; });
        return Object.fromEntries(keys.map(key => [key, cells[key] ?? null]));
    }), total: result.items.length });
}, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 120_000 });
const serializeReportCsv = (report: ResponseTableReportDTO): Buffer => {
    const escape = (value: ReportCellDTO): string => { const text = value === null ? "" : String(value); const safe = typeof value === "string" && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text; return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe; };
    return Buffer.from(`\uFEFF${[report.columns.map(column => escape(column.label)).join(","), ...report.rows.map(row => report.columns.map(column => escape(row[column.key] ?? null)).join(","))].join("\r\n")}\r\n`, "utf8");
};
export const reportCsv = async (request: RequestRMIssuanceReportDTO): Promise<Buffer> => {
    if (request.columns) return serializeReportCsv(await report(request));
    const scoped = await report({ ...request, columns: ["rm_barcode", "total_qty"] });
    return buildCsv(scoped.rows.map(row => {
        const code = row.rm_barcode;
        const qty = row.total_qty;
        if (typeof code !== "string" || typeof qty !== "number") throw new BadRequestError("Invalid issuance export projection.");
        return { barcode: code, qty };
    }));
};
export const reportRekapCsv = async (request: RequestRMIssuanceRekapReportDTO) => serializeReportCsv(await reportRekap(request));

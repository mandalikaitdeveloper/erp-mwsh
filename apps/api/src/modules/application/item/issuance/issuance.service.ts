import { Prisma } from "@prisma/client";
import type { ITEM_TYPE } from "@erp/shared/enums";
import prisma from "../../../../config/prisma.js";
import { BadRequestError, ConflictError, NotFoundError } from "../../../../lib/errors.js";
import { isPrismaUniqueError } from "../../../../lib/prisma-errors.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import { assertRmIssuanceEnabled, assertRmIssuanceEnabledPlain } from "./internal/rm-issuance-mode.shared.js";
import { assertIssuancePeriodClosed, resolveListPeriodRange } from "./issuance-period.shared.js";
import type {
    QueryItemIssuanceDTO,
    QueryItemIssuanceEntryDTO,
    QueryItemIssuanceItemsDTO,
    QueryItemIssuanceRekapDTO,
    RequestItemIssuanceLockDTO,
    RequestSaveItemIssuanceFgDTO,
    ResponseItemIssuanceDTO,
    ResponseItemIssuanceEntryFgDTO,
    ResponseItemIssuanceLockDTO,
    ResponseItemIssuanceLookupDTO,
    ResponseItemIssuanceRekapDTO,
    ResponseSaveItemIssuanceFgDTO,
} from "./issuance.schema.js";

// One service for FG and RM item issuance. The caller passes the type from the route path; no body
// field sets it (BR2). Quantities leave the database as Decimal and go out as numbers (BR5).
// Controllers own the activity log (A04).

export type IssuanceType = (typeof ITEM_TYPE)[number];

const itemNotFound = () => new NotFoundError("Item tidak ditemukan", "ITEM_NOT_FOUND");
const channelNotFound = () => new BadRequestError("Channel pengeluaran tidak ditemukan", "CHANNEL_NOT_FOUND");

// This module's own copy of the current helper (no cross-feature import, A02). A unique violation,
// a serialization failure, and a deadlock all mean "another process wrote the same rows" (N2).
const CONFLICT_SQLSTATES = new Set(["23505", "40001", "40P01"]);
export const throwIssuanceWriteError = (error: unknown): never => {
    const known = typeof error === "object" && error !== null ? (error as { code?: unknown; meta?: { code?: unknown } }) : {};
    const isWriteConflict = known.code === "P2034"
        || (known.code === "P2010" && typeof known.meta?.code === "string" && CONFLICT_SQLSTATES.has(known.meta.code));
    if (isPrismaUniqueError(error) || isWriteConflict) {
        throw new ConflictError("Data pengeluaran sedang diubah oleh proses lain", "CONFLICT");
    }
    throw error;
};

const escapeLike = (value: string): string => value.replace(/[\\%_]/g, (character) => `\\${character}`);

// Live items of the path type, in any status, qualify; the Others flag has no effect (BR1, BR2).
export const searchClause = (search: string | undefined): Prisma.Sql => {
    if (!search) return Prisma.empty;
    const pattern = `%${escapeLike(search)}%`;
    return Prisma.sql`AND (it.sku ILIKE ${pattern} ESCAPE '\\' OR it.name ILIKE ${pattern} ESCAPE '\\')`;
};

// D05: the sort key picks a fixed expression; the input string never reaches the SQL.
export const LIST_ORDER_EXPR: Record<QueryItemIssuanceDTO["sortBy"], Prisma.Sql> = {
    sku: Prisma.sql`it.sku`,
    name: Prisma.sql`it.name`,
    total_qty: Prisma.sql`COALESCE(SUM(iss.qty), 0)`,
    updated_at: Prisma.sql`MAX(iss.updated_at)`,
};
export const REKAP_ORDER_EXPR: Record<QueryItemIssuanceRekapDTO["sortBy"], Prisma.Sql> = {
    sku: Prisma.sql`it.sku`,
    name: Prisma.sql`it.name`,
    total_qty: Prisma.sql`COALESCE(SUM(iss.qty), 0)`,
};

type PagedIds = { ids: string[]; total: number };

// One statement gives the page ids and the total. The sentinel row keeps the total when the page
// is past the end (D09).
const pagedItemIds = async (
    filtered: Prisma.Sql,
    sortDir: Prisma.Sql,
    window: { skip: number; take: number },
): Promise<PagedIds> => {
    const rows = await prisma.$queryRaw<Array<{ id: string | null; full_count: number }>>`
        WITH filtered AS (${filtered}),
        page_rows AS (
            SELECT id, ROW_NUMBER() OVER (ORDER BY sort_value ${sortDir}, sku ASC) AS page_order
            FROM filtered
            ORDER BY sort_value ${sortDir}, sku ASC
            LIMIT ${window.take} OFFSET ${window.skip}
        )
        SELECT page_rows.id, (SELECT COUNT(*)::int FROM filtered) AS full_count
        FROM (SELECT 1) sentinel
        LEFT JOIN page_rows ON TRUE
        ORDER BY page_rows.page_order
    `;
    return {
        ids: rows.flatMap((row) => (row.id === null ? [] : [row.id])),
        total: rows.length > 0 ? rows[0]!.full_count : 0,
    };
};

export const itemSelect = {
    id: true,
    sku: true,
    name: true,
    unit: { select: { name: true } },
    size: { select: { size: true } },
} satisfies Prisma.ItemSelect;

export const issuanceInclude = { channel: { select: { code: true, name: true } } } satisfies Prisma.ItemIssuanceInclude;
export type IssuanceRow = Prisma.ItemIssuanceGetPayload<{ include: typeof issuanceInclude }>;

export const groupByItem = (rows: IssuanceRow[]): Map<string, IssuanceRow[]> => {
    const grouped = new Map<string, IssuanceRow[]>();
    for (const row of rows) {
        const bucket = grouped.get(row.item_id) ?? [];
        bucket.push(row);
        grouped.set(row.item_id, bucket);
    }
    return grouped;
};

export const lockOf = (rows: IssuanceRow[]) => {
    const locked = rows.find((row) => row.locked_at !== null);
    return { locked_at: locked?.locked_at ?? null, locked_by: locked?.locked_by ?? null };
};

// ---- List: tab "Per Periode" (BR10, BR12, BR20) --------------------------------------------

export const listItemIssuance = async (type: IssuanceType, query: QueryItemIssuanceDTO): Promise<ResponseItemIssuanceDTO> => {
    const { startYear, startMonth, endYear, endMonth } = resolveListPeriodRange(query);
    const page = Number(query.page);
    const window = GetPagination(page, Number(query.take));
    const channelJoin = query.channel_code
        ? Prisma.sql`INNER JOIN issuance_channels ch ON ch.id = iss.channel_id AND ch.code = ${query.channel_code}`
        : Prisma.empty;
    // S12e BR26: the RM list shows every live RM item, also without rows in the range, as `main` (LEFT JOIN). With a
    // channel filter `main` keeps only the RM with rows in that channel, so the join stays INNER; the FG list is unchanged.
    const everyRm = type === "RM" && !query.channel_code;
    const issuanceJoin = everyRm ? Prisma.sql`LEFT JOIN` : Prisma.sql`INNER JOIN`;
    const { ids, total } = await pagedItemIds(
        Prisma.sql`
            SELECT it.id, it.sku, ${LIST_ORDER_EXPR[query.sortBy]} AS sort_value
            FROM items it
            ${issuanceJoin} item_issuances iss
                    ON iss.item_id = it.id
                   AND iss.item_type = ${type}::"ItemType"
                   AND (iss.year > ${startYear} OR (iss.year = ${startYear} AND iss.month >= ${startMonth}))
                   AND (iss.year < ${endYear} OR (iss.year = ${endYear} AND iss.month <= ${endMonth}))
            ${channelJoin}
            WHERE it.type = ${type}::"ItemType"
              AND it.deleted_at IS NULL
              ${searchClause(query.search)}
            GROUP BY it.id
        `,
        query.sortOrder === "asc" ? Prisma.sql`ASC` : Prisma.sql`DESC`,
        window,
    );

    const [items, issuances] = await Promise.all([
        prisma.item.findMany({ where: { id: { in: ids } }, select: { ...itemSelect, updated_at: true } }),
        prisma.itemIssuance.findMany({
            where: {
                item_id: { in: ids },
                item_type: type,
                AND: [
                    { OR: [{ year: { gt: startYear } }, { year: startYear, month: { gte: startMonth } }] },
                    { OR: [{ year: { lt: endYear } }, { year: endYear, month: { lte: endMonth } }] },
                ],
                ...(query.channel_code && { channel: { code: query.channel_code } }),
            },
            include: issuanceInclude,
            orderBy: [{ year: "desc" }, { month: "desc" }, { channel: { code: "asc" } }],
        }),
    ]);
    const itemById = new Map(items.map((item) => [item.id, item]));
    const grouped = groupByItem(issuances);

    return {
        items: ids.flatMap((id) => {
            const item = itemById.get(id);
            const rows = grouped.get(id) ?? [];
            if (!item || (rows.length === 0 && !everyRm)) return [];
            const periods = new Map<string, { year: number; month: number; qty: number }>();
            const channels = new Map<string, string>();
            let totalQty = 0;
            for (const row of rows) {
                const key = `${row.year}-${row.month}`;
                const qty = Number(row.qty);
                const period = periods.get(key) ?? { year: row.year, month: row.month, qty: 0 };
                period.qty += qty;
                periods.set(key, period);
                channels.set(row.channel.code, row.channel.name);
                totalQty += qty;
            }
            return [{
                item_id: item.id,
                sku: item.sku,
                name: item.name,
                unit: item.unit.name,
                size: item.size?.size ?? null,
                period_qtys: [...periods.values()],
                channels: [...channels].map(([code, name]) => ({ code, name })),
                total_qty: totalQty,
                ...lockOf(rows),
                // An RM item without rows shows its own update time, as `main` (`rm.updated_at`).
                updated_at: rows.reduce((latest, row) => (row.updated_at > latest ? row.updated_at : latest), rows[0]?.updated_at ?? item.updated_at),
            }];
        }),
        total,
        page,
        take: window.take,
    };
};

// ---- Rekap: tab "Rekap Bulanan" (BR11, BR20) -----------------------------------------------

export const rekapItemIssuance = async (type: IssuanceType, query: QueryItemIssuanceRekapDTO): Promise<ResponseItemIssuanceRekapDTO> => {
    const page = Number(query.page);
    const window = GetPagination(page, Number(query.take));
    // S12e BR26: the RM rekap shows every live RM item of the month, also without rows, as `main` (LEFT JOIN).
    const everyRm = type === "RM";
    const { ids, total } = await pagedItemIds(
        Prisma.sql`
            SELECT it.id, it.sku, ${REKAP_ORDER_EXPR[query.sortBy]} AS sort_value
            FROM items it
            ${everyRm ? Prisma.sql`LEFT JOIN` : Prisma.sql`INNER JOIN`} item_issuances iss
                    ON iss.item_id = it.id
                   AND iss.item_type = ${type}::"ItemType"
                   AND iss.year = ${query.year}
                   AND iss.month = ${query.month}
            WHERE it.type = ${type}::"ItemType"
              AND it.deleted_at IS NULL
              ${searchClause(query.search)}
            GROUP BY it.id
        `,
        query.sortOrder === "asc" ? Prisma.sql`ASC` : Prisma.sql`DESC`,
        window,
    );

    const [items, issuances] = await Promise.all([
        prisma.item.findMany({ where: { id: { in: ids } }, select: itemSelect }),
        prisma.itemIssuance.findMany({
            where: { item_id: { in: ids }, item_type: type, year: query.year, month: query.month },
            include: issuanceInclude,
            orderBy: { channel: { code: "asc" } },
        }),
    ]);
    const itemById = new Map(items.map((item) => [item.id, item]));
    const grouped = groupByItem(issuances);

    return {
        items: ids.flatMap((id) => {
            const item = itemById.get(id);
            const rows = grouped.get(id) ?? [];
            if (!item || (rows.length === 0 && !everyRm)) return [];
            const channels = rows.map((row) => ({ channel_code: row.channel.code, channel_name: row.channel.name, qty: Number(row.qty) }));
            return [{
                item_id: item.id,
                sku: item.sku,
                name: item.name,
                unit: item.unit.name,
                channels,
                total_qty: channels.reduce((sum, channel) => sum + channel.qty, 0),
                ...lockOf(rows),
            }];
        }),
        total,
        page,
        take: window.take,
        year: query.year,
        month: query.month,
    };
};

// ---- Item check, entry, and lookup ---------------------------------------------------------

type CheckedItem = { id: string; sku: string; name: string };

// The item must be live and of the path type; an item of the other type or in Trash is 404 (BR2, BR3).
const readLiveItem = async (type: IssuanceType, itemId: string, db: Prisma.TransactionClient): Promise<CheckedItem> => {
    const item = await db.item.findFirst({
        where: { id: itemId, type, deleted_at: null },
        select: { id: true, sku: true, name: true },
    });
    if (!item) throw itemNotFound();
    return item;
};

const buildEntry = async (
    item: CheckedItem,
    year: number,
    month: number,
    db: Prisma.TransactionClient,
): Promise<ResponseItemIssuanceEntryFgDTO> => {
    const [records, channels] = await Promise.all([
        db.itemIssuance.findMany({ where: { item_id: item.id, year, month } }),
        db.issuanceChannel.findMany({
            where: { OR: [{ is_active: true }, { item_issuances: { some: { item_id: item.id, year, month } } }] },
            orderBy: { code: "asc" },
            select: { id: true, code: true, name: true, is_active: true },
        }),
    ]);
    const recordByChannel = new Map(records.map((record) => [record.channel_id, record]));
    return {
        item_id: item.id,
        sku: item.sku,
        name: item.name,
        year,
        month,
        channels: channels.map((channel) => {
            const record = recordByChannel.get(channel.id);
            return {
                channel_code: channel.code,
                channel_name: channel.name,
                is_active: channel.is_active,
                qty: record ? Number(record.qty) : null,
                locked_at: record?.locked_at ?? null,
            };
        }),
    };
};

export const getItemIssuanceEntry = async (type: IssuanceType, query: QueryItemIssuanceEntryDTO): Promise<ResponseItemIssuanceEntryFgDTO> => {
    assertIssuancePeriodClosed(query.year, query.month);
    const item = await readLiveItem(type, query.item_id, prisma);
    return buildEntry(item, query.year, query.month, prisma);
};

export const listEligibleIssuanceItems = async (type: IssuanceType, query: QueryItemIssuanceItemsDTO): Promise<ResponseItemIssuanceLookupDTO[]> => {
    const rows = await prisma.item.findMany({
        where: {
            type,
            deleted_at: null,
            ...(query.search && {
                OR: [
                    { sku: { contains: query.search, mode: "insensitive" } },
                    { name: { contains: query.search, mode: "insensitive" } },
                ],
            }),
        },
        orderBy: { sku: "asc" },
        take: Number(query.take),
        select: { id: true, sku: true, name: true, unit: { select: { name: true } } },
    });
    return rows.map((row) => ({ item_id: row.id, sku: row.sku, name: row.name, unit: row.unit.name }));
};

// ---- Save (BR1, BR2, BR3, BR4, BR6, BR7; N2, D14) ------------------------------------------
// RM only (mode BR3): the plain read answers first, so a client in active mode never learns which other
// check would fail. The shared lock on the settings row is the first statement of the write transaction,
// so a settings save waits for the write (D12, L356). Lock order: settings, items, item_issuances.

export const saveItemIssuance = async (
    type: IssuanceType,
    data: RequestSaveItemIssuanceFgDTO,
    actorEmail: string,
): Promise<ResponseSaveItemIssuanceFgDTO> => {
    if (type === "RM") await assertRmIssuanceEnabledPlain(prisma);
    const codes = data.channels.map((channel) => channel.channel_code);
    const duplicate = codes.find((code, index) => codes.indexOf(code) !== index);
    if (duplicate !== undefined) {
        throw new BadRequestError(`Channel pengeluaran '${duplicate}' duplikat dalam satu permintaan`, "DUPLICATE_CHANNEL_IN_BULK");
    }
    assertIssuancePeriodClosed(data.year, data.month);

    try {
        return await prisma.$transaction(async (tx) => {
            if (type === "RM") await assertRmIssuanceEnabled(tx);
            // FOR SHARE: a parallel Trash or permanent delete waits for this save (D14).
            const [locked] = await tx.$queryRaw<CheckedItem[]>`
                SELECT id, sku, name FROM items
                WHERE id = ${data.item_id} AND type = ${type}::"ItemType" AND deleted_at IS NULL
                FOR SHARE
            `;
            if (!locked) throw itemNotFound();

            const channels = await tx.issuanceChannel.findMany({ where: { code: { in: codes } } });
            const channelByCode = new Map(channels.map((channel) => [channel.code, channel]));
            for (const code of codes) {
                const channel = channelByCode.get(code);
                if (!channel) throw channelNotFound();
                if (!channel.is_active) {
                    throw new BadRequestError(`Channel pengeluaran '${code}' sedang tidak aktif`, "CHANNEL_INACTIVE");
                }
            }

            // A fixed channel order keeps two parallel saves from locking rows in opposite orders.
            const ordered = [...data.channels].sort((a, b) => channelByCode.get(a.channel_code)!.id - channelByCode.get(b.channel_code)!.id);
            const values = Prisma.join(ordered.map((entry) => Prisma.sql`(
                ${data.item_id}, ${type}::"ItemType", ${channelByCode.get(entry.channel_code)!.id}, ${data.year}, ${data.month},
                ${entry.qty}, ${actorEmail}, ${actorEmail}, NOW() AT TIME ZONE 'UTC', NOW() AT TIME ZONE 'UTC'
            )`));
            // One statement: a locked row is skipped by the WHERE and not counted (BR7).
            const updated = await tx.$executeRaw`
                INSERT INTO item_issuances
                    (item_id, item_type, channel_id, year, month, qty, created_by, updated_by, created_at, updated_at)
                VALUES ${values}
                ON CONFLICT (item_id, channel_id, year, month)
                DO UPDATE SET
                    qty = EXCLUDED.qty,
                    updated_by = EXCLUDED.updated_by,
                    updated_at = NOW() AT TIME ZONE 'UTC'
                WHERE item_issuances.locked_at IS NULL
            `;
            if (updated !== ordered.length) {
                throw new ConflictError(
                    `Data pengeluaran periode ${data.month}/${data.year} sudah terkunci`,
                    "ISSUANCE_LOCKED",
                );
            }

            return { ...(await buildEntry(locked, data.year, data.month, tx)), updated };
        });
    } catch (error) {
        return throwIssuanceWriteError(error);
    }
};

// ---- Lock (BR7) ----------------------------------------------------------------------------

export const lockItemIssuance = async (
    type: IssuanceType,
    data: RequestItemIssuanceLockDTO,
    actorEmail: string,
): Promise<ResponseItemIssuanceLockDTO> => {
    if (type === "RM") await assertRmIssuanceEnabledPlain(prisma);
    assertIssuancePeriodClosed(data.year, data.month);
    await readLiveItem(type, data.item_id, prisma);
    // An inactive channel can still be locked or unlocked: the record keeps its channel.
    const channel = data.channel_code === undefined
        ? null
        : await prisma.issuanceChannel.findUnique({ where: { code: data.channel_code }, select: { id: true } });
    if (data.channel_code !== undefined && !channel) throw channelNotFound();

    try {
        const result = await prisma.$transaction(async (tx) => {
            if (type === "RM") await assertRmIssuanceEnabled(tx);
            return tx.itemIssuance.updateMany({
                where: {
                    item_id: data.item_id,
                    item_type: type,
                    year: data.year,
                    month: data.month,
                    ...(channel && { channel_id: channel.id }),
                },
                data: data.action === "lock"
                    ? { locked_at: new Date(), locked_by: actorEmail }
                    : { locked_at: null, locked_by: null },
            });
        });
        return { affected: result.count };
    } catch (error) {
        return throwIssuanceWriteError(error);
    }
};

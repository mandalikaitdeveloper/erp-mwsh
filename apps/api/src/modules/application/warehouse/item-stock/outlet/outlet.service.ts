import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { addPeriodMonths } from "@erp/shared/lib/period-month";
import type { ResponseTableReportDTO } from "@erp/shared/report/report.schema";
import prisma from "../../../../../config/prisma.js";
import { AppError, BadRequestError, ConflictError, NotFoundError } from "../../../../../lib/errors.js";
import { lockItemStockItems, lockItemStockOutlets, postItemStockEntries } from "../../../../../lib/item-stock-ledger.js";
import { isPrismaUniqueError } from "../../../../../lib/prisma-errors.js";
import { escapeLike } from "../../../../../lib/sql-like.js";
import { assertReportSize } from "../../../../../lib/table-report.js";
import { GetPagination } from "../../../../../lib/utils/pagination.js";
import {
    goodReservationOf,
    ITEM_STOCK_READ_TX as READ_TX,
    beginItemStockRead,
    readItemStockCardItem,
    readItemStockCardPage,
    readItemStockCardSummary,
    type ItemStockSnapshotClient,
} from "../stock/stock-read.shared.js";
import {
    countOutletStockRows,
    readItemStockCardOutlets,
    readOutletStockRows,
    type OutletStockRow,
} from "./outlet-read.shared.js";
import { outletReportTable } from "./outlet-report.shared.js";
import {
    findOutletAdjustReplay,
    outletAdjustRequestHash,
    outletAdjustScope,
    type OutletActor,
    type OutletAdjustOutcome,
} from "./outlet-write.shared.js";
import type {
    QueryItemStockOutletCardDTO,
    QueryItemStockOutletDTO,
    QueryItemStockOutletOptionDTO,
    QueryItemStockOutletReportDTO,
    RequestItemStockOutletAdjustDTO,
    ResponseItemStockOutletCardDTO,
    ResponseItemStockOutletItemDTO,
    ResponseItemStockOutletListDTO,
    ResponseItemStockOutletOptionDTO,
} from "./outlet.schema.js";

// Outlet item stock (docs/modules/warehouse/item-stock/api.md → S7f delta; flow.md → S7f; README BR76, BR81, BR82, BR84; ADR 0028).
// An outlet is the second location kind of item stock: FG items, GOOD and RETURN only. The reads use the item stock tables, the outlet
// table, and the item table only (BR21, BR87): the old outlet stock and the integration link never join in. An outlet that an
// integration client manages is listed and writable here (BR84).

const decimalOf = (text: string | undefined): Prisma.Decimal => new Prisma.Decimal(text ?? 0);

// One row of the list. `return_available_qty` is RETURN minus its Dipesan, never below 0 (BR78). Total is GOOD plus RETURN.
const listItemOf = (row: OutletStockRow): ResponseItemStockOutletItemDTO => {
    const good = decimalOf(row.good_txt);
    const returned = decimalOf(row.return_txt);
    const { reserved, available } = goodReservationOf(returned, row.return_reserved_txt, true);
    return {
        outlet: { slug: row.outlet_slug, code: row.outlet_code, name: row.outlet_name },
        item: { id: row.item_id, sku: row.sku, name: row.item_name },
        good_qty: good.toNumber(),
        return_qty: returned.toNumber(),
        return_reserved_qty: reserved.toNumber(),
        return_available_qty: available.toNumber(),
        total_qty: good.plus(returned).toNumber(),
    };
};

/**
 * Daftar: one row per live outlet and live FG item with an on hand balance above 0 (BR76, BR84). The count and the page run in one
 * RepeatableRead snapshot, so the total and the rows show one committed state (L389). An outlet with no stock has no row (AC144).
 * The client parameter defaults to the module client (A05). A test passes a client that counts or hooks the statements.
 */
export async function list(query: QueryItemStockOutletDTO, db: ItemStockSnapshotClient = prisma): Promise<ResponseItemStockOutletListDTO> {
    const filter = { search: query.search, outletSlug: query.outlet };
    const { skip } = GetPagination(query.page, query.take);
    return db.$transaction(async (tx) => {
        await beginItemStockRead(tx, "page");
        const total = await countOutletStockRows(tx, filter);
        const rows = await readOutletStockRows(tx, filter, { skip, take: query.take });
        return { items: rows.map(listItemOf), total, page: query.page, take: query.take };
    }, READ_TX);
}

/**
 * The report of the list view: every row of the view in the screen order, as the table of the CSV and the print window (BR36, BR84).
 * The count runs first, so an over-cap view is refused before any row is read (S18). The rows come from one statement, in one
 * read-only snapshot: never one statement per row (D09, S22).
 */
export async function reportList(query: QueryItemStockOutletReportDTO, db: ItemStockSnapshotClient = prisma): Promise<ResponseTableReportDTO> {
    const filter = { search: query.search, outletSlug: query.outlet };
    return db.$transaction(async (tx) => {
        await beginItemStockRead(tx, "report");
        const total = await countOutletStockRows(tx, filter);
        assertReportSize(total);
        const rows = await readOutletStockRows(tx, filter, { skip: 0, take: total });
        return outletReportTable(rows.map(listItemOf));
    }, READ_TX);
}

/**
 * Live outlets for the filter and the panels (api.md → S7f delta). The search matches the name, the code, or the slug.
 * `take` has a hard maximum in the query schema (D10). A single read, so no snapshot is needed.
 */
export async function options(query: QueryItemStockOutletOptionDTO): Promise<ResponseItemStockOutletOptionDTO[]> {
    const term = query.search ? escapeLike(query.search) : undefined;
    return prisma.outlet.findMany({
        where: {
            deleted_at: null,
            ...(term
                ? {
                      OR: [
                          { name: { contains: term, mode: "insensitive" } },
                          { code: { contains: term, mode: "insensitive" } },
                          { slug: { contains: term, mode: "insensitive" } },
                      ],
                  }
                : {}),
        },
        select: { slug: true, code: true, name: true },
        orderBy: [{ name: "asc" }, { slug: "asc" }],
        take: query.take,
    });
}

/**
 * Kartu Stok of one item at one outlet and one condition in a month range, oldest first, with Saldo awal above the rows (BR84; AC156).
 * The range rules are those of the Warehouse card. The reads run in one snapshot (L389). An outlet without a balance row of the item,
 * and an unknown outlet, answer 404 STOCK_LOCATION_NOT_FOUND. A missing, trashed, or RM item answers 404 STOCK_ITEM_NOT_FOUND.
 */
export async function card(itemId: string, query: QueryItemStockOutletCardDTO, db: ItemStockSnapshotClient = prisma): Promise<ResponseItemStockOutletCardDTO> {
    const { skip } = GetPagination(query.page, query.take);
    const fromMonth = query.period_month;
    const untilMonth = addPeriodMonths(query.period_month_to, 1);
    return db.$transaction(async (tx) => {
        await beginItemStockRead(tx, "page");
        const item = await readItemStockCardItem(tx, "FG", itemId);
        if (!item) throw new NotFoundError("Item tidak ditemukan", "STOCK_ITEM_NOT_FOUND");
        const places = await readItemStockCardOutlets(tx, itemId);
        const place = places.find((candidate) => candidate.slug === query.outlet);
        if (!place) throw new NotFoundError("Outlet tidak ditemukan", "STOCK_LOCATION_NOT_FOUND");

        const head = {
            item: { id: item.id, sku: item.sku, name: item.name },
            locations: places.map(({ slug, name }) => ({ slug, name })),
            location: { slug: place.slug, name: place.name },
            stock_condition: query.stock_condition,
            period_month: query.period_month,
            period_month_to: query.period_month_to,
            page: query.page,
            take: query.take,
        };
        const key = { itemId: item.id, outletId: place.outlet_id, condition: query.stock_condition };
        const sums = await readItemStockCardSummary(tx, key, fromMonth, untilMonth);
        const opening = decimalOf(sums.opening_txt);
        const masuk = decimalOf(sums.in_txt);
        const keluar = decimalOf(sums.out_txt);
        const summary = { opening_qty: opening.toNumber(), in_qty: masuk.toNumber(), out_qty: keluar.toNumber(), closing_qty: opening.plus(masuk).minus(keluar).toNumber() };
        if (sums.total === 0) return { ...head, items: [], total: 0, summary };

        const movements = await readItemStockCardPage(tx, key, { fromMonth, untilMonth, openingTxt: sums.opening_txt, skip, take: query.take });
        return {
            ...head,
            summary,
            items: movements.map((row) => ({
                id: row.id,
                created_at: row.created_at,
                movement_type: row.movement_type,
                reason: row.reason,
                actor: row.actor,
                in_qty: decimalOf(row.in_txt).toNumber(),
                out_qty: decimalOf(row.out_txt).toNumber(),
                balance_qty: decimalOf(row.balance_txt).toNumber(),
            })),
            total: sums.total,
        };
    }, READ_TX);
}

// Waits for a lock held by another posting, so the limit is the lock wait, not the default 2 s (flow.md → S7f Lock order).
const WRITE_TX = { maxWait: 10_000, timeout: 30_000 };

const outletNotFound = () => new NotFoundError("Outlet tidak ditemukan", "STOCK_LOCATION_NOT_FOUND");
const outletInvalid = () => new BadRequestError("Outlet tidak dapat dipakai untuk stok item", "STOCK_LOCATION_INVALID");
const itemNotFound = () => new NotFoundError("Item tidak ditemukan", "STOCK_ITEM_NOT_FOUND");
// A missing or trashed item is 404. A live RM item is 400: an outlet holds FG items only (BR76).
function assertFgItem(item: { type: string; deleted_at: Date | null } | null | undefined): asserts item is { type: string; deleted_at: Date | null } {
    if (!item || item.deleted_at) throw itemNotFound();
    if (item.type !== "FG") throw new BadRequestError("Outlet hanya menyimpan stok item FG", "STOCK_CONDITION_INVALID");
}

/**
 * Adjust at an outlet: one IN or OUT of FG GOOD for one item at one outlet at the posting time (BR81; AC156, AC157). The sign of `qty`
 * gives the direction. Lock order (flow.md → S7f Lock order): the outlet FOR SHARE, then the item FOR UPDATE, then the ledger balance.
 * Every check after the locks reads the committed rows (L354). A result below 0 is refused whole (BR82).
 * @throws NotFoundError STOCK_LOCATION_NOT_FOUND for an unknown outlet, STOCK_ITEM_NOT_FOUND for a missing or trashed item.
 * @throws BadRequestError STOCK_LOCATION_INVALID for an outlet in Trash, STOCK_CONDITION_INVALID for an RM item, STOCK_INSUFFICIENT below 0.
 */
export async function adjust(body: RequestItemStockOutletAdjustDTO, actor: OutletActor): Promise<OutletAdjustOutcome> {
    const key = body.idempotency_key.toLowerCase();
    const scope = outletAdjustScope(actor.id);
    const requestHash = outletAdjustRequestHash(body);
    // The replay lookup runs before every state check, so a retry gets its first result also after a later change (S11).
    const replay = await findOutletAdjustReplay(prisma, scope, key, requestHash);
    if (replay) return replay;

    try {
        return await prisma.$transaction(async (tx) => {
            const place = await tx.outlet.findUnique({ where: { slug: body.outlet_slug }, select: { id: true } });
            if (!place) throw outletNotFound();
            const [outlet] = await lockItemStockOutlets(tx, [place.id]);
            const [item] = await lockItemStockItems(tx, [body.item_id]);
            // The locks wait for an identical posting that holds them. Its committed key answers first, before the state guards (S11).
            const concurrent = await findOutletAdjustReplay(tx, scope, key, requestHash);
            if (concurrent) return concurrent;

            if (!outlet) throw outletNotFound();
            // Only a live outlet takes item stock (BR76).
            if (outlet.deleted_at) throw outletInvalid();
            assertFgItem(item);
            const { sku } = await tx.item.findUniqueOrThrow({ where: { id: body.item_id }, select: { sku: true } });

            const [posting] = await postItemStockEntries(
                tx,
                [{
                    item_id: body.item_id,
                    item_type: "FG",
                    outlet_id: place.id,
                    // Adjust posts GOOD only (BR81): the body has no condition field.
                    stock_condition: "GOOD",
                    delta: body.qty,
                    idempotency_key: key,
                }],
                {
                    posting_group_id: randomUUID(),
                    actor: actor.email,
                    reason: body.reason,
                    idempotency: { scope, request_hash: requestHash },
                },
            );

            // The ledger returns the movement id; the database set the posting time (BR4), so one read gives the response its time.
            const { created_at } = await tx.itemStockMovement.findUniqueOrThrow({ where: { id: posting!.movement_id }, select: { created_at: true } });

            return {
                data: {
                    movement: {
                        id: posting!.movement_id,
                        item_id: body.item_id,
                        outlet_slug: body.outlet_slug,
                        created_at,
                        movement_type: body.qty > 0 ? "IN" : "OUT",
                        qty: Math.abs(body.qty),
                        qty_before: posting!.qty_before.toNumber(),
                        qty_after: posting!.qty_after.toNumber(),
                    },
                    replayed: false,
                },
                item_sku: sku,
            };
        }, WRITE_TX);
    } catch (err) {
        if (err instanceof AppError) throw err;
        if (isPrismaUniqueError(err)) {
            // A concurrent identical request committed first: return its result.
            const concurrent = await findOutletAdjustReplay(prisma, scope, key, requestHash);
            if (concurrent) return concurrent;
            throw new ConflictError("Posting stok bentrok, coba lagi", "STOCK_POSTING_CONFLICT");
        }
        throw err;
    }
}

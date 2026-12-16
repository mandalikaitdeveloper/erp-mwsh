import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { addPeriodMonths } from "@erp/shared/lib/period-month";
import type { ResponseTableReportDTO } from "@erp/shared/report/report.schema";
import prisma from "../../../../../config/prisma.js";
import { AppError, BadRequestError, ConflictError, NotFoundError } from "../../../../../lib/errors.js";
import { integrationManagedLocationError } from "../../../../../lib/integration-managed-location.js";
import { assertItemStockCovers, lockItemStockItems, lockItemStockOutlets, postItemStockEntries } from "../../../../../lib/item-stock-ledger.js";
import { jakartaToday } from "../../../../../lib/outlet-safety-stock.js";
import { isPrismaUniqueError } from "../../../../../lib/prisma-errors.js";
import { escapeLike } from "../../../../../lib/sql-like.js";
import { nextStockDocumentNumber } from "../../../../../lib/stock-document-number.js";
import { assertReportSize } from "../../../../../lib/table-report.js";
import { GetPagination } from "../../../../../lib/utils/pagination.js";
import { assertDateWindow, jakartaMonthKey } from "../stock-document-date.utils.js";
import {
    goodReservationOf,
    ITEM_STOCK_READ_TX as READ_TX,
    beginItemStockRead,
    readItemStockCardItem,
    readItemStockCardPage,
    readItemStockCardSummary,
    type ItemStockSnapshotClient,
} from "../stock-read.shared.js";
import {
    countOutletStockRows,
    readItemStockCardOutlets,
    readOutletStockRows,
    type OutletStockRow,
} from "./outlet-read.shared.js";
import {
    assertOutletReversible,
    findOutletConditionReplay,
    outletConditionCreateHash,
    outletConditionCreateScope,
    outletConditionReverseHash,
    outletConditionReverseScope,
    outletDocumentWhere,
    readOutletConditionDocument,
    staleVersionError,
} from "./outlet-condition.shared.js";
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
    RequestItemStockOutletConditionDTO,
    RequestItemStockOutletConditionReverseDTO,
    ResponseItemStockOutletCardDTO,
    ResponseItemStockOutletConditionDocumentDTO,
    ResponseItemStockOutletConditionDTO,
    ResponseItemStockOutletItemDTO,
    ResponseItemStockOutletListDTO,
    ResponseItemStockOutletOptionDTO,
} from "./outlet.schema.js";

// Outlet item stock (docs/modules/warehouse/item-stock/api.md → S7f delta; flow.md → S7f; README BR76, BR81, BR82, BR84; ADR 0028).
// An outlet is the second location kind of item stock: FG items, GOOD and RETURN only. The reads use the item stock tables, the outlet
// table, and the item table only (BR21, BR87): the old outlet stock never joins in. An outlet that an integration client manages is listed
// here, but its adjust and condition writes are refused (S11 BR16; it replaces BR84).

// The advice read of the managed-outlet guard (BR16): no lock, so it only orders the refusal before the shortage check. The writers
// repeat the check on the row that lockItemStockOutlets returns.
async function assertOutletNotManaged(tx: Prisma.TransactionClient, outletId: string): Promise<void> {
    const active = await tx.integrationStockLocation.findFirst({ where: { outlet_id: outletId, removed_at: null }, select: { id: true } });
    if (active) throw integrationManagedLocationError();
}

const decimalOf =(text: string | undefined): Prisma.Decimal => new Prisma.Decimal(text ?? 0);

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
                // S7g (BR96): the row of an import movement shows the sales date and links to the import.
                sales_import: row.sales_import_slug === null || row.sales_import_number === null || row.sales_import_date === null
                    ? null
                    : { slug: row.sales_import_slug, document_number: row.sales_import_number, sales_date: row.sales_import_date },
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
            // BR16: an outlet that an integration client writes takes no ERP adjust. Read after the share lock (L381).
            if (outlet.integration_client_id !== null) throw integrationManagedLocationError();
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

// ─── Condition move GOOD to RETURN and its reversal (BR80; flow.md → S7f Entries per write) ─────────────────────────────────────────
// The document reuses item_stock_condition_documents with `outlet_id` set. The route fixes the move: the body names no condition,
// so GOOD to RETURN is the only move (the CHECK item_stock_cd_outlet_direction_check holds the same rule). The move has no approval.
// The posting time is the database clock of the movement insert (BR4); the body has no time.

export type OutletConditionResult = { document: ResponseItemStockOutletConditionDocumentDTO; replayed: boolean };

type ConditionOutcome = { replay: ResponseItemStockOutletConditionDocumentDTO } | { documentId: string };

const documentNotFound = () => new NotFoundError("Dokumen kondisi outlet tidak ditemukan", "STOCK_DOCUMENT_NOT_FOUND");

// The response document is read in one read-only snapshot (flow.md → Reads; L389).
async function readCommittedDocument(documentId: string): Promise<ResponseItemStockOutletConditionDocumentDTO> {
    return prisma.$transaction(async (tx) => {
        await beginItemStockRead(tx, "page");
        return readOutletConditionDocument(tx, documentId);
    }, READ_TX);
}

// The replay read outside a posting transaction. Its document has two queries, so it runs in one read-only snapshot (L389).
const replayInSnapshot = (scope: string, key: string, requestHash: string) =>
    prisma.$transaction(async (tx) => {
        await beginItemStockRead(tx, "page");
        return findOutletConditionReplay(tx, scope, key, requestHash);
    }, READ_TX);

// A concurrent identical request commits first and wins the unique (scope, key): return its document.
async function resolveConcurrent(err: unknown, scope: string, key: string, requestHash: string): Promise<OutletConditionResult> {
    if (!(err instanceof AppError) && isPrismaUniqueError(err)) {
        const concurrent = await replayInSnapshot(scope, key, requestHash);
        if (concurrent) return { document: concurrent, replayed: true };
        throw new ConflictError("Posting stok bentrok, coba lagi", "STOCK_POSTING_CONFLICT");
    }
    throw err;
}

/**
 * Create: moves one whole quantity of one FG item from GOOD to RETURN at one outlet (BR80; AC153, AC154). Order: the replay, the date
 * window (BR15), a read-only pre-check that uses no number, the number IRT, then one transaction under the locks of flow.md → S7f Lock
 * order (the outlet FOR SHARE, the item FOR UPDATE, the ledger). The ledger refuses a quantity above GOOD on hand (BR82).
 * @throws BadRequestError STOCK_DATE_INVALID, STOCK_LOCATION_INVALID (outlet in Trash), STOCK_CONDITION_INVALID (RM item), STOCK_INSUFFICIENT.
 * @throws NotFoundError STOCK_LOCATION_NOT_FOUND, STOCK_ITEM_NOT_FOUND.
 */
export async function createCondition(body: RequestItemStockOutletConditionDTO, actor: OutletActor): Promise<OutletConditionResult> {
    const now = new Date();
    const key = body.idempotency_key.toLowerCase();
    const scope = outletConditionCreateScope(actor.id);
    const requestHash = outletConditionCreateHash(body);
    // The replay runs first: a retry gets its first answer also after the date or the outlet changed (S11).
    const replay = await replayInSnapshot(scope, key, requestHash);
    if (replay) return { document: replay, replayed: true };

    assertDateWindow(body.occurred_on, now);
    // Read-only pre-check before a number is used. It starts with the replay in one snapshot, so an identical request that committed
    // after the first replay check answers its first document. The other checks are advice: the posting checks again under its locks.
    const committed = await prisma.$transaction(async (tx): Promise<ResponseItemStockOutletConditionDocumentDTO | null> => {
        await beginItemStockRead(tx, "page");
        const replayNow = await findOutletConditionReplay(tx, scope, key, requestHash);
        if (replayNow) return replayNow;
        const item = await tx.item.findUnique({ where: { id: body.item_id }, select: { type: true, deleted_at: true } });
        assertFgItem(item);
        const outlet = await tx.outlet.findUnique({ where: { slug: body.outlet_slug }, select: { id: true, deleted_at: true } });
        if (!outlet) throw outletNotFound();
        if (outlet.deleted_at) throw outletInvalid();
        // BR16 first: a managed outlet answers 409, never a shortage 400 (advice read; the locked check below decides).
        await assertOutletNotManaged(tx, outlet.id);
        await assertItemStockCovers(tx, [{ item_id: body.item_id, item_type: "FG", outlet_id: outlet.id, stock_condition: "GOOD", delta: -body.qty }]);
        return null;
    }, READ_TX);
    if (committed) return { document: committed, replayed: true };
    // Allocated outside the posting transaction (SOP 36): a race inside the transaction leaves a gap, as in every stock document.
    const documentNumber = await nextStockDocumentNumber("IRT", prisma, jakartaMonthKey(now));

    try {
        const outcome = await prisma.$transaction(async (tx): Promise<ConditionOutcome> => {
            const place = await tx.outlet.findUnique({ where: { slug: body.outlet_slug }, select: { id: true } });
            if (!place) throw outletNotFound();
            const [outlet] = await lockItemStockOutlets(tx, [place.id]);
            const [item] = await lockItemStockItems(tx, [body.item_id]);
            // An identical request that committed while the locks waited answers first (S11).
            const concurrent = await findOutletConditionReplay(tx, scope, key, requestHash);
            if (concurrent) return { replay: concurrent };

            if (!outlet) throw outletNotFound();
            if (outlet.deleted_at) throw outletInvalid();
            // BR16: refused at a managed outlet, read after the share lock (L381).
            if (outlet.integration_client_id !== null) throw integrationManagedLocationError();
            assertFgItem(item);

            // The server sets the actor, the status, and the version. The conditions are fixed by the route (BR80).
            const document = await tx.itemStockConditionDocument.create({
                data: {
                    slug: `icd-${randomUUID()}`,
                    document_number: documentNumber,
                    operation: "RECLASSIFY",
                    item_id: body.item_id,
                    item_type: "FG",
                    outlet_id: place.id,
                    from_condition: "GOOD",
                    to_condition: "RETURN",
                    qty: body.qty,
                    occurred_on: new Date(`${body.occurred_on}T00:00:00.000Z`),
                    reason: body.reason,
                    notes: body.notes || null,
                    idempotency_scope: scope,
                    idempotency_key: key,
                    request_hash: requestHash,
                    created_by: actor.email,
                },
                select: { id: true },
            });
            // The document id is the posting group and the condition document of both movements (N2, SOP 34).
            await postItemStockEntries(tx, [
                { item_id: body.item_id, item_type: "FG", outlet_id: place.id, stock_condition: "GOOD", delta: -body.qty },
                { item_id: body.item_id, item_type: "FG", outlet_id: place.id, stock_condition: "RETURN", delta: body.qty },
            ], {
                posting_group_id: document.id,
                actor: actor.email,
                reason: `Pindah kondisi FG ${documentNumber}`,
                condition_document_id: document.id,
            });
            return { documentId: document.id };
        }, WRITE_TX);

        if ("replay" in outcome) return { document: outcome.replay, replayed: true };
        return { document: await readCommittedDocument(outcome.documentId), replayed: false };
    } catch (err) {
        return resolveConcurrent(err, scope, key, requestHash);
    }
}

/**
 * Detail: one condition document of an outlet by its slug. A Warehouse document and an unknown slug answer 404 (BR80). The answer is
 * `{ document }` without `replayed`.
 */
export async function detailCondition(slug: string, db: ItemStockSnapshotClient = prisma): Promise<ResponseItemStockOutletConditionDTO> {
    const document = await db.$transaction(async (tx) => {
        await beginItemStockRead(tx, "page");
        const found = await tx.itemStockConditionDocument.findFirst({ where: { slug, ...outletDocumentWhere }, select: { id: true } });
        if (!found) throw documentNotFound();
        return readOutletConditionDocument(tx, found.id);
    }, READ_TX);
    return { document };
}

/**
 * Reverse: takes the quantity back from RETURN to GOOD at the outlet, as BR68 does at a Warehouse (BR80; AC155). The reversal is a document
 * of its own (number IRR) at the posting day. It is refused when Sisa of RETURN (on hand minus Dipesan) is below the document quantity
 * (BR82). Lock order: the document row FOR UPDATE, the outlet FOR SHARE, the item FOR UPDATE, the ledger (flow.md → S7f Lock order).
 * @throws NotFoundError STOCK_DOCUMENT_NOT_FOUND, STOCK_ITEM_NOT_FOUND.
 * @throws BadRequestError STOCK_DOCUMENT_STATE_INVALID, STOCK_LOCATION_INVALID, STOCK_INSUFFICIENT.
 * @throws ConflictError STALE_VERSION, STOCK_DOCUMENT_REVERSED, IDEMPOTENCY_CONFLICT.
 */
export async function reverseCondition(slug: string, body: RequestItemStockOutletConditionReverseDTO, actor: OutletActor): Promise<OutletConditionResult> {
    const now = new Date();
    const key = body.idempotency_key.toLowerCase();
    const scope = outletConditionReverseScope(actor.id);
    const requestHash = outletConditionReverseHash(slug, body);
    // The replay runs before the version check: a retry after a success answers the first reversal (L363).
    const replay = await replayInSnapshot(scope, key, requestHash);
    if (replay) return { document: replay, replayed: true };

    // Read-only pre-check, no lock: advice only, so a refused request uses no number. One snapshot for its reads (L389); it starts
    // with the replay, so an identical reverse that committed after the first replay check answers its first reversal (S11).
    const committed = await prisma.$transaction(async (tx): Promise<ResponseItemStockOutletConditionDocumentDTO | null> => {
        await beginItemStockRead(tx, "page");
        const replayNow = await findOutletConditionReplay(tx, scope, key, requestHash);
        if (replayNow) return replayNow;
        const target = await tx.itemStockConditionDocument.findFirst({
            where: { slug, ...outletDocumentWhere },
            include: { reversed_by: { select: { id: true } }, outlet: { select: { deleted_at: true } }, item: { select: { deleted_at: true } } },
        });
        if (!target || target.outlet === null || target.outlet_id === null) throw documentNotFound();
        assertOutletReversible(target, body.expected_version);
        if (target.outlet.deleted_at) throw outletInvalid();
        if (target.item.deleted_at) throw itemNotFound();
        // BR16 first: a managed outlet answers 409, never a shortage 400 (advice read; the locked check below decides).
        await assertOutletNotManaged(tx, target.outlet_id);
        await assertItemStockCovers(tx, [{
            item_id: target.item_id,
            item_type: "FG",
            outlet_id: target.outlet_id,
            stock_condition: target.to_condition,
            delta: target.qty.negated(),
        }]);
        return null;
    }, READ_TX);
    if (committed) return { document: committed, replayed: true };
    // Allocated outside the posting transaction (SOP 36): the Jakarta month key, as in the create.
    const documentNumber = await nextStockDocumentNumber("IRR", prisma, jakartaMonthKey(now));
    const postingDay = jakartaToday(now);

    try {
        const outcome = await prisma.$transaction(async (tx): Promise<ConditionOutcome> => {
            // Lock order: the document row FOR UPDATE, then the outlet, then the item.
            const [locked] = await tx.$queryRaw<Array<{ id: string; outlet_id: string | null; item_id: string }>>`
                SELECT id, outlet_id, item_id FROM item_stock_condition_documents
                WHERE slug = ${slug} AND item_type = 'FG' AND outlet_id IS NOT NULL FOR UPDATE
            `;
            if (!locked || locked.outlet_id === null) throw documentNotFound();
            const outletId = locked.outlet_id;
            const [outlet] = await lockItemStockOutlets(tx, [outletId]);
            const [item] = await lockItemStockItems(tx, [locked.item_id]);
            // An identical reverse that committed while the locks waited answers first (S11).
            const concurrent = await findOutletConditionReplay(tx, scope, key, requestHash);
            if (concurrent) return { replay: concurrent };

            // The state checks on the committed row (D12). The ledger repeats the Trash checks after the locks.
            const original = await tx.itemStockConditionDocument.findUniqueOrThrow({
                where: { id: locked.id },
                include: { reversed_by: { select: { id: true } } },
            });
            assertOutletReversible(original, body.expected_version);
            if (!outlet || outlet.deleted_at) throw outletInvalid();
            // BR16: the reversal of a move made before the assignment is refused too (AC22), read after the share lock (L381).
            if (outlet.integration_client_id !== null) throw integrationManagedLocationError();
            if (!item || item.deleted_at) throw itemNotFound();

            const reversal = await tx.itemStockConditionDocument.create({
                data: {
                    slug: `icd-${randomUUID()}`,
                    document_number: documentNumber,
                    operation: "REVERSAL",
                    item_id: original.item_id,
                    item_type: "FG",
                    outlet_id: outletId,
                    from_condition: original.to_condition,
                    to_condition: original.from_condition,
                    qty: original.qty,
                    occurred_on: new Date(`${postingDay}T00:00:00.000Z`),
                    reason: body.reason,
                    notes: null,
                    idempotency_scope: scope,
                    idempotency_key: key,
                    request_hash: requestHash,
                    reversal_of_id: original.id,
                    created_by: actor.email,
                },
                select: { id: true },
            });
            // The reversal id is the posting group and the condition document of both movements (N2, SOP 34).
            await postItemStockEntries(tx, [
                { item_id: original.item_id, item_type: "FG", outlet_id: outletId, stock_condition: original.to_condition, delta: original.qty.negated() },
                { item_id: original.item_id, item_type: "FG", outlet_id: outletId, stock_condition: original.from_condition, delta: original.qty },
            ], {
                posting_group_id: reversal.id,
                actor: actor.email,
                reason: `Pembalik kondisi FG ${documentNumber}`,
                condition_document_id: reversal.id,
            });
            // The original moves to REVERSED only while its version and status still match (D12).
            const updated = await tx.itemStockConditionDocument.updateMany({
                where: { id: original.id, version: body.expected_version, status: "POSTED" },
                data: { status: "REVERSED", version: { increment: 1 } },
            });
            if (updated.count !== 1) throw staleVersionError();
            return { documentId: reversal.id };
        }, WRITE_TX);

        if ("replay" in outcome) return { document: outcome.replay, replayed: true };
        return { document: await readCommittedDocument(outcome.documentId), replayed: false };
    } catch (err) {
        return resolveConcurrent(err, scope, key, requestHash);
    }
}

import { Prisma } from "@prisma/client";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { warehouseScopeOf } from "@erp/shared/rbac/warehouse-access";
import prisma from "../../../../config/prisma.js";
import { BadRequestError, ConflictError, ValidationError } from "../../../../lib/errors.js";
import { escapeLike } from "../../../../lib/sql-like.js";
import { lockStockWarehouse, postStockEntries, type StockPostingContext, type StockPostingEntry } from "../../../../lib/stock-ledger.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import type { PaginatedResponse } from "../../../../types/index.js";
import { applyLotChanges, freeOf } from "../internal/goods-issue.shared.js";
import {
    actorName,
    handoverDestinationOf,
    handoverEntries,
    handoverLotSource,
    lockHandoverWarehouses,
    postReceipt,
    sendHandover,
    type HandoverDestination,
    type HandoverLotSource,
} from "../internal/handover.shared.js";
import {
    assertFgWholeQuantities,
    assertLotCategories,
    assertWarehouseNotArchived,
    dateOnly,
    destinationMismatch,
    findQcReplay,
    holdsPermission,
    insufficientBalance,
    lockLotsWithIncomings,
    nextQcNumbers,
    qcNotFound,
    qcRequestHash,
    qcScope,
    readablePurchaseCategories,
    readsEveryPurchaseCategory,
    serverBusinessDate,
    settleQcMutation,
    staleVersion,
    stateInvalid,
    storeQcResult,
    supplierCategoryWhere,
    toQty,
    writeAuditEvents,
    type LockedLot,
    type QCActor,
    type QCClient,
    type QCIdempotency,
} from "../internal/qc.shared.js";
import {
    QCPenyerahanStatusSchema,
    ResponseQCPenyerahanSchema,
    type QueryQCPenyerahanDTO,
    type QueryQCPenyerahanLotDTO,
    type RequestQCPenyerahanDTO,
    type RequestQCPenyerahanReceiveDTO,
    type RequestQCPenyerahanReverseDTO,
    type ResponseQCPenyerahanDTO,
    type ResponseQCPenyerahanLotDTO,
} from "./penyerahan.schema.js";

// Penyerahan: QC sends RELEASE lots from Gudang QC to their RM or FG warehouse, and that warehouse receives them
// (docs/modules/qc/lot-release/, final-decision BR37 to BR40). Lock order: the document of a receipt or a reversal, the Incoming documents of the lots, the lots, the document number, the warehouses, then
// the ledger. Nothing that holds a lot waits for a document, so the document goes first.

export type PenyerahanResult = { penyerahan: ResponseQCPenyerahanDTO; replayed: boolean };

const TX_OPTIONS = { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 30_000 } as const;

// ─── Lots: "Siap Diserahkan" (BR13) ──────────────────────────────────────────
const baFileCount = { _count: { select: { attachments: { where: { deleted_at: null } } } } } as const;
const lotInclude = {
    ...handoverLotSource,
    // The checks that are not corrected, the newest first. At most 3 Cek ulang per check keep them few.
    decisions: {
        where: { corrections: { none: {} } },
        orderBy: [{ created_at: "desc" }, { id: "desc" }],
        select: { result: true, slug: true, ba_number: true, held_qty: true, ...baFileCount },
    },
    counts: {
        where: { corrections: { none: {} } },
        orderBy: [{ created_at: "desc" }, { id: "desc" }],
        take: 1,
        select: { outcome: true, slug: true, ba_number: true, ...baFileCount },
    },
} satisfies Prisma.QCLotInclude;
type LotRow = Prisma.QCLotGetPayload<{ include: typeof lotInclude }>;

const warehouseReference = ({ slug, name, kind }: HandoverDestination) => ({ slug, name, kind });

const rmReference = (item: HandoverLotSource["incoming_item"]) => ({
    slug: item.po_item.rm.slug,
    code: item.po_item.rm_code_snapshot ?? item.po_item.rm.barcode,
    name: item.po_item.rm_name_snapshot || item.po_item.rm.name,
    uom: item.uom_snapshot ?? item.po_item.rm.unit?.name ?? null,
});

/** The open HOLD of each check. The newest HOLD is the open one while the status of the lot is HOLD (lot-inspection BR53). */
function openHolds(lot: LotRow): ResponseQCPenyerahanLotDTO["holds"] {
    const [count] = lot.counts;
    const decision = lot.quality_status === "HOLD" ? lot.decisions.find((row) => row.result === "HOLD") : undefined;
    return [
        ...(isCountHeld(lot) && count?.ba_number
            ? [{ owner: "COUNT" as const, slug: count.slug, ba_number: count.ba_number, held_qty: toQty(lot.received_qty), ba_file_count: count._count.attachments }] : []),
        ...(decision?.ba_number && decision.held_qty
            ? [{ owner: "DECISION" as const, slug: decision.slug, ba_number: decision.ba_number, held_qty: toQty(decision.held_qty), ba_file_count: decision._count.attachments }] : []),
    ];
}

const isCountHeld = (lot: LotRow): boolean => lot.counted_at === null && lot.hold_qty.gt(0) && lot.counts[0]?.outcome === "HOLD";

/** The same conditions as `waitingLots`. Null for a lot that left the list between the two reads. */
function lotListStatus(lot: LotRow): ResponseQCPenyerahanLotDTO["status"] | null {
    if (lot.quality_status === "HOLD" || isCountHeld(lot)) return "WAITING";
    if (lot.quality_status === "RELEASE" && freeOf(lot, "GOOD").gt(0)) return "RELEASE";
    return lot.counted_at !== null && lot.hold_qty.gt(0) && lot.decisions[0]?.result === "RELEASED" ? "WAITING" : null;
}

function toLotRow(lot: LotRow, status: ResponseQCPenyerahanLotDTO["status"]): ResponseQCPenyerahanLotDTO {
    const destination = handoverDestinationOf(lot);
    const pairedFg = lot.incoming_item.po_item.rm.paired_fg;
    return {
        slug: lot.slug,
        lot_code: lot.lot_code,
        version: lot.version,
        supplier_batch: lot.supplier_batch,
        incoming: { slug: lot.incoming.slug, incoming_number: lot.incoming.incoming_number },
        po: { slug: lot.incoming.po.slug, po_number: lot.incoming.po.po_number },
        supplier: { slug: lot.incoming.po.supplier.slug, name: lot.incoming.po.supplier.name },
        rm: rmReference(lot.incoming_item),
        fg: destination?.kind === "FG" && pairedFg && pairedFg.deleted_at === null ? { code: pairedFg.code, name: pairedFg.name } : null,
        destination_warehouse: destination && warehouseReference(destination),
        status,
        accepted_qty: toQty(lot.accepted_qty),
        reject_qty: toQty(lot.reject_qty),
        issued_qty: toQty(lot.issued_permanent_qty.plus(lot.loan_outstanding_qty)),
        sent_qty: toQty(lot.allocated_good_qty),
        handed_over_qty: toQty(lot.handed_over_qty),
        available_qty: status === "WAITING" ? 0 : toQty(freeOf(lot, "GOOD")),
        holds: openHolds(lot),
    };
}

/** The categories that the actor can read, as a condition on the supplier; null when they can read every one. */
function categoryCondition(actor: QCActor): Prisma.Sql | null {
    const categories = readablePurchaseCategories(actor);
    if (readsEveryPurchaseCategory(categories)) return null;
    const conditions = categories.map((category) => category === "FRAGRANCE"
        ? Prisma.sql`supplier.is_fragrance`
        : Prisma.sql`(NOT supplier.is_fragrance AND supplier.source = ${category}::"SupplierSource")`);
    return conditions.length === 0 ? Prisma.sql`FALSE` : Prisma.sql`(${Prisma.join(conditions, " OR ")})`;
}

/** The newest check of a lot that no correction took back. */
const newestCheck = (column: Prisma.Sql, table: Prisma.Sql, correctionKey: Prisma.Sql) => Prisma.sql`(
    SELECT checked.${column}::text FROM ${table} checked
    WHERE checked.lot_id = lot.id AND NOT EXISTS (SELECT 1 FROM qc_incoming_corrections correction WHERE correction.${correctionKey} = checked.id)
    ORDER BY checked.created_at DESC, checked.id DESC LIMIT 1)`;

/** GOOD that waits for its warehouse is reserved, so a lot with only that has nothing to hand over. */
const RELEASED_LOT = Prisma.sql`(lot.quality_status IS NOT DISTINCT FROM 'RELEASE' AND lot.good_qty > lot.allocated_good_qty)`;
/** final-decision BR36: a HOLD of either check, or both checks released and no final decision yet. */
const WAITING_LOT = Prisma.sql`(lot.quality_status IS NOT DISTINCT FROM 'HOLD' OR (lot.hold_qty > 0 AND NOT ${RELEASED_LOT} AND CASE WHEN lot.counted_at IS NULL
    THEN ${newestCheck(Prisma.sql`outcome`, Prisma.sql`qc_counts`, Prisma.sql`count_id`)} = 'HOLD'
    ELSE ${newestCheck(Prisma.sql`result`, Prisma.sql`qc_decisions`, Prisma.sql`decision_id`)} = 'RELEASED' END))`;
const LISTED_LOT = { WAITING: WAITING_LOT, RELEASE: RELEASED_LOT } satisfies Record<ResponseQCPenyerahanLotDTO["status"], Prisma.Sql>;

/** The FROM and WHERE of the lot list: the lots that wait in Gudang QC now. */
function waitingLots(query: QueryQCPenyerahanLotDTO, actor: QCActor): Prisma.Sql {
    const category = categoryCondition(actor);
    const pattern = query.search ? `%${escapeLike(query.search)}%` : null;
    const conditions = [
        Prisma.sql`lot.stock_place = 'QC_WAREHOUSE'`,
        query.status ? LISTED_LOT[query.status] : Prisma.sql`(${WAITING_LOT} OR ${RELEASED_LOT})`,
        ...(query.lots ? [Prisma.sql`lot.slug IN (${Prisma.join(query.lots.split(","))})`] : []),
        ...(category ? [category] : []),
        ...(pattern === null ? [] : [Prisma.sql`(
            lot.lot_code ILIKE ${pattern} ESCAPE '\\' OR po.po_number ILIKE ${pattern} ESCAPE '\\'
            OR po_item.rm_name_snapshot ILIKE ${pattern} ESCAPE '\\' OR po_item.rm_code_snapshot ILIKE ${pattern} ESCAPE '\\'
        )`]),
    ];
    return Prisma.sql`
        FROM qc_lots lot
        JOIN qc_incomings incoming ON incoming.id = lot.incoming_id
        JOIN purchase_orders po ON po.id = incoming.po_id
        JOIN suppliers supplier ON supplier.id = po.supplier_id
        JOIN purchase_order_items po_item ON po_item.id = lot.po_item_id
        WHERE ${Prisma.join(conditions, " AND ")}`;
}

/** Lots that wait for the release decision, and RELEASE lots with Dapat diserahkan above 0. The lot with the newest decision is first (data.md → Reads). */
export const listLots = async (query: QueryQCPenyerahanLotDTO, actor: QCActor): Promise<PaginatedResponse<ResponseQCPenyerahanLotDTO, QueryQCPenyerahanLotDTO>> => {
    const { skip, take } = GetPagination(query.page, query.take);
    const lots = waitingLots(query, actor);
    const [page, [count]] = await Promise.all([
        prisma.$queryRaw<Array<{ id: string }>>`
            SELECT lot.id::text AS id ${lots}
            ORDER BY COALESCE((
                SELECT MAX(decision.created_at) FROM qc_decisions decision
                WHERE decision.lot_id = lot.id
                  AND NOT EXISTS (SELECT 1 FROM qc_incoming_corrections correction WHERE correction.decision_id = decision.id)
            ), (SELECT MAX(counted.created_at) FROM qc_counts counted WHERE counted.lot_id = lot.id)) DESC NULLS LAST, lot.id
            OFFSET ${skip} LIMIT ${take}`,
        prisma.$queryRaw<Array<{ total: number }>>`SELECT COUNT(*)::int AS total ${lots}`,
    ]);
    const rows = await prisma.qCLot.findMany({ where: { id: { in: page.map((row) => row.id) } }, include: lotInclude });
    const byId = new Map(rows.map((row) => [row.id, row]));
    return {
        // A lot that left the list between the two reads can have another status; it is not shown.
        items: page.flatMap(({ id }) => {
            const row = byId.get(id);
            const status = row ? lotListStatus(row) : null;
            return row && status ? [toLotRow(row, status)] : [];
        }),
        total: count!.total, page: query.page, take, query,
    };
};

// ─── Documents (BR18) ────────────────────────────────────────────────────────
const documentSelect = {
    slug: true, handover_number: true, version: true, status: true, occurred_on: true, destination_kind: true,
    surrendered_by_name: true, created_by: true, received_by: true, received_by_name: true, received_at: true, difference_reason: true,
    cancelled_by: true, cancelled_at: true, cancel_reason: true, reversed_by: true, reversed_at: true, reverse_reason: true, created_at: true,
    source_warehouse: { select: { slug: true, name: true } },
    destination_warehouse: { select: { slug: true, name: true } },
    _count: { select: { items: true } },
} satisfies Prisma.QCHandoverSelect;
type DocumentRow = Prisma.QCHandoverGetPayload<{ select: typeof documentSelect }>;

const documentDetailSelect = {
    ...documentSelect,
    surrendered_by_id: true,
    items: {
        orderBy: [{ created_at: "asc" }, { id: "asc" }],
        select: {
            id: true, lot_id: true, slug: true, qty: true, received_qty: true, fg_id: true,
            fg: { select: { code: true, name: true } },
            lot: {
                select: {
                    slug: true, lot_code: true, supplier_batch: true, supplier_batch_internal: true, ...handoverLotSource,
                    // Who released the lot (final-decision BR39). At most one final decision of a lot is not corrected.
                    decisions: { where: { result: "DECIDED", corrections: { none: {} } }, select: { created_by_id: true } },
                },
            },
        },
    },
} satisfies Prisma.QCHandoverSelect;
type DocumentDetailRow = Prisma.QCHandoverGetPayload<{ select: typeof documentDetailSelect }>;

/** The enum also has the values of the old handover. `SHOWN` keeps them out of every read. */
const toDocument = (row: DocumentRow): ResponseQCPenyerahanDTO => ({
    slug: row.slug,
    handover_number: row.handover_number,
    version: row.version,
    status: QCPenyerahanStatusSchema.parse(row.status),
    occurred_on: dateOnly(row.occurred_on),
    source_warehouse: row.source_warehouse,
    destination_warehouse: { ...row.destination_warehouse, kind: row.destination_kind },
    lot_count: row._count.items,
    handed_over_by: row.surrendered_by_name ?? row.created_by,
    received_by: row.received_by_name ?? row.received_by,
    received_at: row.received_at,
    difference_reason: row.difference_reason,
    reversed_by: row.reversed_by ?? row.cancelled_by,
    reversed_at: row.reversed_at ?? row.cancelled_at,
    reverse_reason: row.reverse_reason ?? row.cancel_reason,
    created_at: row.created_at,
});

const toDocumentDetail = (row: DocumentDetailRow): ResponseQCPenyerahanDTO => ({
    ...toDocument(row),
    items: row.items.map(({ slug, qty, received_qty, fg, lot }) => ({
        slug,
        // final-decision BR60: the mark of the internal batch number. The lot list ("Siap Diserahkan") shows no batch mark.
        lot: { slug: lot.slug, lot_code: lot.lot_code, supplier_batch: lot.supplier_batch, supplier_batch_internal: lot.supplier_batch_internal },
        incoming_slug: lot.incoming.slug,
        po: { slug: lot.incoming.po.slug, po_number: lot.incoming.po.po_number },
        rm: rmReference(lot.incoming_item),
        fg,
        qty: toQty(qty),
        received_qty: received_qty && toQty(received_qty),
    })),
});

// A draft and an approval step of the handover before this release posted nothing, so no read shows them.
const SHOWN = { in: [...QCPenyerahanStatusSchema.options] } satisfies Prisma.EnumQCHandoverStatusFilter;

// ─── Who reads and who receives (final-decision BR39) ────────────────────────
const canReceiveAt = (actor: QCActor, warehouseSlug: string): boolean => {
    const scope = warehouseScopeOf(actor.perms, actor.is_system);
    return holdsPermission(actor, PERMISSIONS.qc.penyerahanReceive) && (scope.all || scope.slugs.includes(warehouseSlug));
};

/** The warehouse staff read the documents of their own warehouse without a PO category key. */
function receiverWhere(actor: QCActor): Prisma.QCHandoverWhereInput | null {
    if (!holdsPermission(actor, PERMISSIONS.qc.penyerahanReceive)) return null;
    const scope = warehouseScopeOf(actor.perms, actor.is_system);
    if (scope.all) return {};
    return scope.slugs.length > 0 ? { destination_warehouse: { slug: { in: scope.slugs } } } : null;
}

function assertReadable(actor: QCActor, row: DocumentDetailRow): void {
    if (!canReceiveAt(actor, row.destination_warehouse.slug)) assertLotCategories(actor, row.items.map((item) => item.lot));
}

/** The person who sent the goods, or who released one of the lots, does not receive them. A system account has no exception. */
const isSender = (actor: QCActor, row: DocumentDetailRow): boolean =>
    row.surrendered_by_id === actor.id || row.items.some(({ lot }) => lot.decisions.some((decision) => decision.created_by_id === actor.id));

export const list = async (query: QueryQCPenyerahanDTO, actor: QCActor): Promise<PaginatedResponse<ResponseQCPenyerahanDTO, QueryQCPenyerahanDTO>> => {
    const { skip, take } = GetPagination(query.page, query.take);
    const categories = readablePurchaseCategories(actor);
    // A document with one lot of another category stays out, because its detail answers 403 (S05).
    const readable: Prisma.QCHandoverWhereInput[] = [
        ...(readsEveryPurchaseCategory(categories) ? [{}] : categories.length > 0
            ? [{ items: { every: { lot: { incoming: { po: { supplier: supplierCategoryWhere(categories) } } } } } }] : []),
        ...[receiverWhere(actor)].filter((where) => where !== null),
    ];
    if (readable.length === 0) return { items: [], total: 0, page: query.page, take, query };
    const contains = { contains: escapeLike(query.search ?? ""), mode: "insensitive" } as const;
    const where: Prisma.QCHandoverWhereInput = {
        status: query.status ?? SHOWN,
        AND: [{ OR: readable }],
        ...(query.search && {
            OR: [
                { handover_number: contains },
                { items: { some: { lot: { OR: [
                    { lot_code: contains },
                    { incoming: { po: { po_number: contains } } },
                    { incoming_item: { po_item: { OR: [{ rm_name_snapshot: contains }, { rm_code_snapshot: contains }] } } },
                ] } } } },
            ],
        }),
    };
    const [rows, total] = await Promise.all([
        prisma.qCHandover.findMany({ where, select: documentSelect, skip, take, orderBy: [{ created_at: "desc" }, { id: "desc" }] }),
        prisma.qCHandover.count({ where }),
    ]);
    return { items: rows.map(toDocument), total, page: query.page, take, query };
};

async function loadDocument(client: QCClient, where: Prisma.QCHandoverWhereUniqueInput): Promise<DocumentDetailRow> {
    const row = await client.qCHandover.findUnique({ where: { ...where, status: SHOWN }, select: documentDetailSelect });
    if (!row) throw qcNotFound("Penyerahan tidak ditemukan");
    return row;
}

export const detail = async (slug: string, actor: QCActor): Promise<ResponseQCPenyerahanDTO> => {
    const row = await loadDocument(prisma, { slug });
    assertReadable(actor, row);
    return { ...toDocumentDetail(row), can_receive: row.status === "SENT" && canReceiveAt(actor, row.destination_warehouse.slug) && !isSender(actor, row) };
};

// ─── Hand over (BR12, BR14–BR17) ─────────────────────────────────────────────
const QUANTITY = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 });

type Line = { index: number; lot: LockedLot; source: HandoverLotSource; qty: Prisma.Decimal };

/** BR14: only a RELEASE lot whose stock is in Gudang QC is handed over. */
function assertReleased(lot: LockedLot): void {
    if (lot.stock_place !== "QC_WAREHOUSE") throw stateInvalid(`Stok lot ${lot.lot_code} sudah di gudang tujuan, jadi tidak perlu diserahkan`);
    if (lot.quality_status === "HOLD") throw stateInvalid(`Lot ${lot.lot_code} masih HOLD. Putuskan HOLD itu dulu`);
    if (lot.quality_status !== "RELEASE") throw stateInvalid(`Lot ${lot.lot_code} tidak berstatus RELEASE, jadi tidak dapat diserahkan`);
}

/** BR15: at most Dapat diserahkan, which is the free GOOD of the locked lot (BR12). The error names every line above it. */
function assertAvailable(lines: readonly Line[]): void {
    const above = lines.filter(({ lot, qty }) => qty.gt(freeOf(lot, "GOOD"))).map(({ index, lot, source }) => {
        const free = freeOf(lot, "GOOD");
        const { uom } = rmReference(source.incoming_item);
        return {
            path: ["items", index, "qty"],
            message: free.isZero() ? `Tidak ada sisa lot ${lot.lot_code}` : `Paling banyak ${QUANTITY.format(free.toNumber())}${uom ? ` ${uom}` : ""}`,
        };
    });
    if (above.length > 0) throw new ValidationError("Jumlah melebihi yang dapat diserahkan", above);
}

/** BR15, BR16: the one warehouse of the document, from the shipment of its lots. The request never names it (AB5). */
function oneDestination(lines: readonly Line[]): HandoverDestination {
    const destinations = lines.map(({ lot, source }) => {
        const destination = handoverDestinationOf(source);
        if (!destination) throw destinationMismatch(`Lot ${lot.lot_code} tidak punya gudang tujuan`);
        return destination;
    });
    const [first] = destinations;
    if (destinations.some((destination) => destination.id !== first!.id || destination.kind !== first!.kind)) {
        throw destinationMismatch("Satu penyerahan hanya untuk satu gudang tujuan");
    }
    // A line keeps the Gudang QC of its document (data.md → I2).
    if (new Set(lines.map(({ lot }) => lot.qc_warehouse_id)).size !== 1) throw destinationMismatch("Satu penyerahan hanya memakai lot dari satu gudang QC");
    return first!;
}

/** The stored first result returns only while the actor can still read the document. */
async function storedReplay(idempotency: QCIdempotency, actor: QCActor): Promise<PenyerahanResult | null> {
    const replay = await findQcReplay(prisma, idempotency);
    if (!replay?.handover_id) return null;
    assertReadable(actor, await loadDocument(prisma, { id: replay.handover_id }));
    return { penyerahan: ResponseQCPenyerahanSchema.parse(replay.result), replayed: true };
}

async function storeResult(tx: QCClient, idempotency: QCIdempotency, id: string): Promise<PenyerahanResult> {
    const penyerahan = toDocumentDetail(await loadDocument(tx, { id }));
    await storeQcResult(tx, idempotency, penyerahan);
    return { penyerahan, replayed: false };
}

/** Sends RELEASE lots to their warehouse. The stock moves when that warehouse receives them (final-decision BR37). */
export const create = async (data: RequestQCPenyerahanDTO, actor: QCActor): Promise<PenyerahanResult> => {
    const idempotency: QCIdempotency = {
        scope: qcScope("QC_PENYERAHAN_CREATE", actor.id),
        key: data.idempotency_key,
        hash: qcRequestHash({
            items: data.items.map((item) => ({ lot_slug: item.lot_slug, expected_lot_version: item.expected_lot_version, qty: new Prisma.Decimal(item.qty).toFixed(2) }))
                .sort((left, right) => left.lot_slug.localeCompare(right.lot_slug)),
        }),
    };
    const replay = await storedReplay(idempotency, actor);
    if (replay) return replay;
    const posting = serverBusinessDate();
    const identities = await prisma.qCLot.findMany({ where: { slug: { in: data.items.map((item) => item.lot_slug) } }, select: { id: true } });
    if (identities.length !== data.items.length) throw qcNotFound("Lot tidak ditemukan");

    return settleQcMutation(() => prisma.$transaction(async (tx): Promise<PenyerahanResult | null> => {
        const locked = new Map((await lockLotsWithIncomings(tx, identities.map((lot) => lot.id))).map((lot) => [lot.slug, lot]));
        const sources = await tx.qCLot.findMany({ where: { id: { in: identities.map((lot) => lot.id) } }, select: { slug: true, ...handoverLotSource } });
        assertLotCategories(actor, sources);
        if (await findQcReplay(tx, idempotency)) return null;

        const sourceBySlug = new Map(sources.map((source) => [source.slug, source]));
        const lines = data.items.map((item, index): Line => {
            const lot = locked.get(item.lot_slug)!;
            assertReleased(lot);
            if (lot.version !== item.expected_lot_version) throw staleVersion();
            return { index, lot, source: sourceBySlug.get(item.lot_slug)!, qty: new Prisma.Decimal(item.qty) };
        });
        const destination = oneDestination(lines);
        for (const line of lines) assertFgWholeQuantities(destination.kind, [line.qty], ["items", line.index, "qty"]);
        assertAvailable(lines);

        const [handoverNumber] = await nextQcNumbers(tx, "QCH");
        await lockHandoverWarehouses(tx, lines[0]!.lot.qc_warehouse_id, destination);
        const document = await sendHandover(tx, lines, { number: handoverNumber!, destination, posting, actor, idempotency });
        return storeResult(tx, idempotency, document.id);
    }, TX_OPTIONS), () => storedReplay(idempotency, actor));
};

// ─── Receipt by the warehouse (final-decision BR37 to BR39) ──────────────────
/** What arrived of each line, in the order of the document. The request names every line once, and never more than QC sent. */
function receivedLines(row: DocumentDetailRow, data: RequestQCPenyerahanReceiveDTO): Array<{ item: DocumentDetailRow["items"][number]; received: Prisma.Decimal }> {
    const asked = new Map(data.items.map((item, index) => [item.item_slug, { index, received: new Prisma.Decimal(item.received_qty) }]));
    if (asked.size !== row.items.length || row.items.some((item) => !asked.has(item.slug))) {
        throw new ValidationError("Isi jumlah diterima untuk setiap lot", [{ path: ["items"], message: "Isi jumlah diterima untuk setiap lot" }]);
    }
    const lines = row.items.map((item) => ({ item, ...asked.get(item.slug)! }));
    for (const { index, received } of lines) assertFgWholeQuantities(row.destination_kind, [received], ["items", index, "received_qty"]);
    const above = lines.filter(({ item, received }) => received.gt(item.qty)).map(({ index, item }) => ({
        path: ["items", index, "received_qty"], message: `Paling banyak ${QUANTITY.format(item.qty.toNumber())}`,
    }));
    if (above.length > 0) throw new ValidationError("Jumlah diterima melebihi yang diserahkan", above);
    return lines;
}

/**
 * The warehouse receives a sent document once. The received goods move there now; the rest is free GOOD in Gudang QC again, with
 * a reason. A document of which nothing arrived is REJECTED, and no stock moves.
 */
export const receive = async (slug: string, data: RequestQCPenyerahanReceiveDTO, actor: QCActor): Promise<PenyerahanResult> => {
    const reason = data.reason?.trim() || null;
    const idempotency: QCIdempotency = {
        scope: qcScope("QC_PENYERAHAN_RECEIVE", actor.id),
        key: data.idempotency_key,
        hash: qcRequestHash({
            slug, expected_version: data.expected_version, reason,
            items: data.items.map((item) => ({ item_slug: item.item_slug, received_qty: new Prisma.Decimal(item.received_qty).toFixed(2) }))
                .sort((left, right) => left.item_slug.localeCompare(right.item_slug)),
        }),
    };
    const replay = await storedReplay(idempotency, actor);
    if (replay) return replay;
    const posting = serverBusinessDate();

    return settleQcMutation(() => prisma.$transaction(async (tx): Promise<PenyerahanResult | null> => {
        await tx.$queryRaw`SELECT id FROM qc_handovers WHERE slug = ${slug} FOR UPDATE`;
        const document = await tx.qCHandover.findUnique({
            where: { slug, status: SHOWN },
            select: { ...documentDetailSelect, id: true, source_warehouse_id: true, destination_warehouse: { select: { id: true, slug: true, name: true } } },
        });
        // Another warehouse is out of scope (S05).
        if (!document || !canReceiveAt(actor, document.destination_warehouse.slug)) throw qcNotFound("Penyerahan tidak ditemukan");
        if (await findQcReplay(tx, idempotency)) return null;
        if (document.status !== "SENT") throw stateInvalid("Penyerahan ini tidak lagi menunggu diterima");
        if (document.version !== data.expected_version) throw staleVersion();
        if (isSender(actor, document)) {
            throw new ConflictError("Anda yang merilis atau menyerahkan barang ini, jadi orang lain yang harus menerimanya", "QC_RECEIVER_INVALID");
        }
        const lines = receivedLines(document, data);
        const short = lines.some(({ item, received }) => received.lt(item.qty));
        if (short && !reason) throw new ValidationError("Alasan selisih wajib diisi", [{ path: ["reason"], message: "Alasan selisih wajib diisi" }]);

        const lots = new Map((await lockLotsWithIncomings(tx, document.items.map((item) => item.lot_id))).map((lot) => [lot.id, lot]));
        const destination = { ...document.destination_warehouse, kind: document.destination_kind };
        await lockHandoverWarehouses(tx, document.source_warehouse_id, destination);
        const postingGroupId = await postReceipt(
            tx, lines.map(({ item, received }) => ({ item_id: item.id, lot: lots.get(item.lot_id)!, sent: item.qty, received })),
            { number: document.handover_number, destination, posting, actor },
        );
        await tx.qCHandover.update({
            where: { id: document.id },
            data: {
                status: postingGroupId ? "RECEIVED" : "REJECTED", version: { increment: 1 }, received_by: actor.email, received_by_id: actor.id,
                received_by_name: await actorName(tx, actor), received_at: new Date(), difference_reason: short ? reason : null, receive_posting_group_id: postingGroupId,
            },
        });
        await writeAuditEvents(tx, [{
            event_type: postingGroupId ? "HANDOVER_RECEIVED" : "HANDOVER_REJECTED", owner: { handover_id: document.id }, actor, idempotency,
            ...(postingGroupId && { posting_group_id: postingGroupId }),
            payload: { reason, items: lines.map(({ item, received }) => ({ lot: item.lot.lot_code, sent: item.qty.toFixed(2), received: received.toFixed(2) })) },
        }]);
        return storeResult(tx, idempotency, document.id);
    }, TX_OPTIONS), () => storedReplay(idempotency, actor));
};

// ─── Reversal (BR19) ─────────────────────────────────────────────────────────
/** Posts a reversal. The warehouse can hold less than the document by now; the error names it (AC20). */
async function postBack(tx: QCClient, entries: StockPostingEntry[], warehouseName: string, context: StockPostingContext): Promise<void> {
    try {
        await postStockEntries(tx, entries, context);
    } catch (error) {
        if (!(error instanceof BadRequestError && error.code === "STOCK_INSUFFICIENT")) throw error;
        throw insufficientBalance(`Stok ${warehouseName} tidak mencukupi untuk membatalkan penyerahan ini`);
    }
}

/**
 * Takes a document back once, with a reason. Before the receipt it only frees the goods (CANCELLED, final-decision BR40). After it,
 * each line gives back the stock that the warehouse received, also after its pair changed (REVERSED).
 */
export const reverse = async (slug: string, data: RequestQCPenyerahanReverseDTO, actor: QCActor): Promise<PenyerahanResult> => {
    const reason = data.reason.trim();
    const idempotency: QCIdempotency = {
        scope: qcScope("QC_PENYERAHAN_REVERSE", actor.id),
        key: data.idempotency_key,
        hash: qcRequestHash({ slug, expected_version: data.expected_version, reason }),
    };
    const replay = await storedReplay(idempotency, actor);
    if (replay) return replay;
    const posting = serverBusinessDate();

    return settleQcMutation(() => prisma.$transaction(async (tx): Promise<PenyerahanResult | null> => {
        await tx.$queryRaw`SELECT id FROM qc_handovers WHERE slug = ${slug} FOR UPDATE`;
        const document = await tx.qCHandover.findUnique({
            where: { slug, status: SHOWN },
            select: {
                id: true, status: true, version: true, source_warehouse_id: true, destination_warehouse_id: true,
                destination_warehouse: { select: { name: true } },
                items: { select: { lot_id: true, qty: true, received_qty: true, fg_id: true, lot: { select: handoverLotSource } } },
            },
        });
        if (!document) throw qcNotFound("Penyerahan tidak ditemukan");
        assertLotCategories(actor, document.items.map((item) => item.lot));
        if (await findQcReplay(tx, idempotency)) return null;
        if (document.status === "REJECTED") throw stateInvalid("Penyerahan sudah ditolak gudang");
        if (document.status !== "SENT" && document.status !== "RECEIVED") throw stateInvalid("Penyerahan sudah dibatalkan");
        if (document.version !== data.expected_version) throw staleVersion();

        const lots = new Map((await lockLotsWithIncomings(tx, document.items.map((item) => item.lot_id))).map((lot) => [lot.id, lot]));
        if (document.status === "SENT") {
            await applyLotChanges(tx, document.items.map((item) => ({ lotId: item.lot_id, allocated: item.qty.negated() })));
            await tx.qCHandover.update({
                where: { id: document.id },
                data: { status: "CANCELLED", version: { increment: 1 }, cancelled_by: actor.email, cancelled_at: new Date(), cancel_reason: reason },
            });
            await writeAuditEvents(tx, [{ event_type: "HANDOVER_CANCELLED", owner: { handover_id: document.id }, actor, idempotency, payload: { reason } }]);
            return storeResult(tx, idempotency, document.id);
        }
        // A document from before the receipt step posted its whole quantity.
        const posted = document.items.map((item) => ({ ...item, qty: item.received_qty ?? item.qty })).filter((item) => item.qty.gt(0));
        for (const id of [document.source_warehouse_id, document.destination_warehouse_id].sort()) await lockStockWarehouse(tx, id);
        await assertWarehouseNotArchived(tx, document.source_warehouse_id);
        const postingGroupId = crypto.randomUUID();
        await postBack(
            tx,
            posted.flatMap((item) => handoverEntries(lots.get(item.lot_id)!, item.qty.negated(), document.destination_warehouse_id, item.fg_id, posting.period)),
            document.destination_warehouse.name,
            { posting_group_id: postingGroupId, actor: actor.email, reason: "QC Penyerahan reversal" },
        );
        await applyLotChanges(tx, posted.map((item) => ({ lotId: item.lot_id, good: item.qty, handed_over: item.qty.negated() })));
        await tx.qCHandover.update({
            where: { id: document.id },
            data: {
                status: "REVERSED", version: { increment: 1 }, reversed_by: actor.email, reversed_by_id: actor.id, reversed_at: new Date(),
                reverse_reason: reason, reverse_posting_group_id: postingGroupId,
            },
        });
        await writeAuditEvents(tx, [{ event_type: "HANDOVER_REVERSED", owner: { handover_id: document.id }, actor, idempotency, posting_group_id: postingGroupId, payload: { reason } }]);
        return storeResult(tx, idempotency, document.id);
    }, TX_OPTIONS), () => storedReplay(idempotency, actor));
};

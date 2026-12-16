import { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { BadRequestError, ValidationError } from "../../../../lib/errors.js";
import { escapeLike } from "../../../../lib/sql-like.js";
import { lockStockWarehouse, postStockEntries, type StockPostingContext, type StockPostingEntry } from "../../../../lib/stock-ledger.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import { warehouseDestinationKind } from "../../../../lib/warehouse-destination.js";
import type { PaginatedResponse } from "../../../../types/index.js";
import { assertPostedFgsActive, resolvePairedFgs } from "../internal/fg-pair.shared.js";
import { applyLotChanges, freeOf } from "../internal/goods-issue.shared.js";
import {
    assertFgWholeQuantities,
    assertLotCategories,
    assertWarehouseNotArchived,
    dateOnly,
    destinationMismatch,
    findQcReplay,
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
    ResponseQCPenyerahanSchema,
    type QueryQCPenyerahanDTO,
    type QueryQCPenyerahanLotDTO,
    type RequestQCPenyerahanDTO,
    type RequestQCPenyerahanReverseDTO,
    type ResponseQCPenyerahanDTO,
    type ResponseQCPenyerahanLotDTO,
} from "./penyerahan.schema.js";

// Penyerahan: QC hands RELEASE lots over from Gudang QC to their RM or FG warehouse (docs/modules/qc/lot-release/).
// Lock order: the document of a reversal, the Incoming documents of the lots, the lots, the document number, the warehouses, then
// the ledger. Nothing that holds a lot waits for a document, so the document goes first.

export type PenyerahanResult = { penyerahan: ResponseQCPenyerahanDTO; replayed: boolean };

const TX_OPTIONS = { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 30_000 } as const;

// ─── Lots: "Siap Diserahkan" (BR13) ──────────────────────────────────────────
// The fields that name a lot, its PO, and its warehouse.
const lotSource = {
    incoming: {
        select: {
            slug: true, incoming_number: true, coverage_rule: true, destination_kind: true,
            destination_warehouse: { select: { id: true, slug: true, name: true } },
            po: { select: { slug: true, po_number: true, supplier: { select: { slug: true, name: true, source: true, is_fragrance: true } } } },
        },
    },
    incoming_item: {
        select: {
            uom_snapshot: true, destination_kind: true,
            destination_warehouse: { select: { id: true, slug: true, name: true } },
            po_item: {
                select: {
                    rm_code_snapshot: true, rm_name_snapshot: true,
                    rm: { select: { slug: true, barcode: true, name: true, unit: { select: { name: true } }, paired_fg: { select: { code: true, name: true, deleted_at: true } } } },
                },
            },
        },
    },
} satisfies Prisma.QCLotSelect;

const lotInclude = {
    ...lotSource,
    // The newest HOLD that is not corrected. It is the open one when the status of the lot is HOLD (lot-inspection BR53).
    decisions: {
        where: { result: "HOLD", corrections: { none: {} } },
        orderBy: [{ created_at: "desc" }, { id: "desc" }],
        take: 1,
        select: { slug: true, ba_number: true, held_qty: true, _count: { select: { attachments: { where: { deleted_at: null } } } } },
    },
} satisfies Prisma.QCLotInclude;
type LotRow = Prisma.QCLotGetPayload<{ include: typeof lotInclude }>;

type LotSource = Pick<LotRow, "incoming" | "incoming_item">;

type Destination = { id: string; slug: string; name: string; kind: "RM" | "FG" };

/** BR16: the destination of a DIRECT lot is the one of its item, and of an older lot the one of its Incoming. Null without one. */
function destinationOf(lot: LotSource): Destination | null {
    const source = lot.incoming.coverage_rule === "DIRECT" ? lot.incoming_item : lot.incoming;
    return source.destination_warehouse && source.destination_kind ? { ...source.destination_warehouse, kind: source.destination_kind } : null;
}

const warehouseReference = ({ slug, name, kind }: Destination) => ({ slug, name, kind });

const rmReference = (item: LotRow["incoming_item"]) => ({
    slug: item.po_item.rm.slug,
    code: item.po_item.rm_code_snapshot ?? item.po_item.rm.barcode,
    name: item.po_item.rm_name_snapshot || item.po_item.rm.name,
    uom: item.uom_snapshot ?? item.po_item.rm.unit?.name ?? null,
});

function toLotRow(lot: LotRow): ResponseQCPenyerahanLotDTO {
    const isHeld = lot.quality_status === "HOLD";
    const destination = destinationOf(lot);
    const pairedFg = lot.incoming_item.po_item.rm.paired_fg;
    const [hold] = lot.decisions;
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
        quality_status: isHeld ? "HOLD" : "RELEASE",
        accepted_qty: toQty(lot.accepted_qty),
        reject_qty: toQty(lot.reject_qty),
        issued_qty: toQty(lot.issued_permanent_qty.plus(lot.loan_outstanding_qty)),
        handed_over_qty: toQty(lot.handed_over_qty),
        available_qty: isHeld ? 0 : toQty(freeOf(lot, "GOOD")),
        hold: isHeld && hold?.ba_number && hold.held_qty
            ? { decision_slug: hold.slug, ba_number: hold.ba_number, held_qty: toQty(hold.held_qty), ba_file_count: hold._count.attachments }
            : null,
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

/**
 * The FROM and WHERE of the lot list. The first two conditions are the ones of the partial index `qc_lots_handover_list_idx`, so
 * the scan reads only the lots that wait in Gudang QC now.
 */
function waitingLots(query: QueryQCPenyerahanLotDTO, actor: QCActor): Prisma.Sql {
    const category = categoryCondition(actor);
    const pattern = query.search ? `%${escapeLike(query.search)}%` : null;
    const conditions = [
        Prisma.sql`lot.stock_place = 'QC_WAREHOUSE'`,
        Prisma.sql`(lot.quality_status = 'HOLD' OR (lot.quality_status = 'RELEASE' AND lot.good_qty > 0))`,
        // GOOD that a draft of the old handover reserves never leaves, so a lot with only that has nothing to hand over.
        Prisma.sql`(lot.quality_status = 'HOLD' OR lot.good_qty > lot.allocated_good_qty)`,
        ...(query.status ? [Prisma.sql`lot.quality_status = ${query.status}::"QCLotQualityStatus"`] : []),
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

/** Lots on HOLD, and RELEASE lots with Dapat diserahkan above 0. The lot with the newest decision is first (data.md → Reads). */
export const listLots = async (query: QueryQCPenyerahanLotDTO, actor: QCActor): Promise<PaginatedResponse<ResponseQCPenyerahanLotDTO, QueryQCPenyerahanLotDTO>> => {
    const { skip, take } = GetPagination(query.page, query.take);
    const lots = waitingLots(query, actor);
    const [page, [count]] = await Promise.all([
        prisma.$queryRaw<Array<{ id: string }>>`
            SELECT lot.id::text AS id ${lots}
            ORDER BY (
                SELECT MAX(decision.created_at) FROM qc_decisions decision
                WHERE decision.lot_id = lot.id
                  AND NOT EXISTS (SELECT 1 FROM qc_incoming_corrections correction WHERE correction.decision_id = decision.id)
            ) DESC NULLS LAST, lot.id
            OFFSET ${skip} LIMIT ${take}`,
        prisma.$queryRaw<Array<{ total: number }>>`SELECT COUNT(*)::int AS total ${lots}`,
    ]);
    const rows = await prisma.qCLot.findMany({ where: { id: { in: page.map((row) => row.id) } }, include: lotInclude });
    const byId = new Map(rows.map((row) => [row.id, row]));
    return {
        // A lot that left the list between the two reads can have another status; it is not shown.
        items: page.flatMap(({ id }) => {
            const row = byId.get(id);
            return row && (row.quality_status === "HOLD" || row.quality_status === "RELEASE") ? [toLotRow(row)] : [];
        }),
        total: count!.total, page: query.page, take, query,
    };
};

// ─── Documents (BR18) ────────────────────────────────────────────────────────
const documentSelect = {
    slug: true, handover_number: true, version: true, status: true, occurred_on: true, destination_kind: true,
    surrendered_by_name: true, created_by: true, reversed_by: true, reversed_at: true, reverse_reason: true, created_at: true,
    source_warehouse: { select: { slug: true, name: true } },
    destination_warehouse: { select: { slug: true, name: true } },
    _count: { select: { items: true } },
} satisfies Prisma.QCHandoverSelect;
type DocumentRow = Prisma.QCHandoverGetPayload<{ select: typeof documentSelect }>;

const documentDetailSelect = {
    ...documentSelect,
    items: {
        orderBy: [{ created_at: "asc" }, { id: "asc" }],
        select: {
            slug: true, qty: true,
            fg: { select: { code: true, name: true } },
            lot: { select: { slug: true, lot_code: true, supplier_batch: true, ...lotSource } },
        },
    },
} satisfies Prisma.QCHandoverSelect;
type DocumentDetailRow = Prisma.QCHandoverGetPayload<{ select: typeof documentDetailSelect }>;

const toDocument = (row: DocumentRow): ResponseQCPenyerahanDTO => ({
    slug: row.slug,
    handover_number: row.handover_number,
    version: row.version,
    status: row.status === "REVERSED" ? "REVERSED" : "RECEIVED",
    occurred_on: dateOnly(row.occurred_on),
    source_warehouse: row.source_warehouse,
    destination_warehouse: { ...row.destination_warehouse, kind: row.destination_kind },
    lot_count: row._count.items,
    handed_over_by: row.surrendered_by_name ?? row.created_by,
    reversed_by: row.reversed_by,
    reversed_at: row.reversed_at,
    reverse_reason: row.reverse_reason,
    created_at: row.created_at,
});

const toDocumentDetail = (row: DocumentDetailRow): ResponseQCPenyerahanDTO => ({
    ...toDocument(row),
    items: row.items.map(({ slug, qty, fg, lot }) => ({
        slug,
        lot: { slug: lot.slug, lot_code: lot.lot_code, supplier_batch: lot.supplier_batch },
        incoming_slug: lot.incoming.slug,
        po: { slug: lot.incoming.po.slug, po_number: lot.incoming.po.po_number },
        rm: rmReference(lot.incoming_item),
        fg,
        qty: toQty(qty),
    })),
});

// A document of the handover before this release can be a draft or cancelled. It posted nothing, so the history leaves it out.
const POSTED = { in: ["RECEIVED", "REVERSED"] } satisfies Prisma.EnumQCHandoverStatusFilter;

export const list = async (query: QueryQCPenyerahanDTO, actor: QCActor): Promise<PaginatedResponse<ResponseQCPenyerahanDTO, QueryQCPenyerahanDTO>> => {
    const { skip, take } = GetPagination(query.page, query.take);
    const categories = readablePurchaseCategories(actor);
    if (categories.length === 0) return { items: [], total: 0, page: query.page, take, query };
    const contains = { contains: escapeLike(query.search ?? ""), mode: "insensitive" } as const;
    const where: Prisma.QCHandoverWhereInput = {
        status: query.status ?? POSTED,
        // A document with one lot of another category stays out, because its detail answers 403 (S05).
        ...(!readsEveryPurchaseCategory(categories) && { items: { every: { lot: { incoming: { po: { supplier: supplierCategoryWhere(categories) } } } } } }),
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
    const row = await client.qCHandover.findUnique({ where: { ...where, status: POSTED }, select: documentDetailSelect });
    if (!row) throw qcNotFound("Penyerahan tidak ditemukan");
    return row;
}

export const detail = async (slug: string, actor: QCActor): Promise<ResponseQCPenyerahanDTO> => {
    const row = await loadDocument(prisma, { slug });
    assertLotCategories(actor, row.items.map((item) => item.lot));
    return toDocumentDetail(row);
};

// ─── Hand over (BR12, BR14–BR17) ─────────────────────────────────────────────
const QUANTITY = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 });

type Line = { index: number; lot: LockedLot; source: LotSource; qty: Prisma.Decimal };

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
function oneDestination(lines: readonly Line[]): Destination {
    const destinations = lines.map(({ lot, source }) => {
        const destination = destinationOf(source);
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

/** Locks both warehouses in id order. The master can change after the shipment, so the destination is checked under its lock. */
async function lockWarehouses(tx: QCClient, sourceId: string, destination: Destination): Promise<void> {
    for (const id of [sourceId, destination.id].sort()) await lockStockWarehouse(tx, id);
    await assertWarehouseNotArchived(tx, destination.id);
    const warehouse = await tx.warehouse.findUniqueOrThrow({ where: { id: destination.id }, select: { type: true, stock_role: true, deleted_at: true } });
    const type = destination.kind === "FG" ? "FINISH_GOODS" : "RAW_MATERIAL";
    if (warehouseDestinationKind(warehouse) === null || !warehouse.type.includes(type)) {
        throw new BadRequestError(`Gudang ${destination.name} bukan lagi gudang ${destination.kind}`, "WAREHOUSE_STOCK_ROLE_INVALID");
    }
}

/** The stock of one line (BR17): the RM leaves Gudang QC, and the RM or its paired FG arrives. A reversal passes the negative quantity. */
function lineEntries(lot: Pick<LockedLot, "rm_id" | "qc_warehouse_id">, qty: Prisma.Decimal, destinationId: string, fgId: string | null, period: Date): StockPostingEntry[] {
    const good = { stock_condition: "GOOD", period_month: period } as const;
    return [
        { ...good, entity_type: "RM", entity_id: lot.rm_id, location_id: lot.qc_warehouse_id, delta: qty.negated() },
        { ...good, entity_type: fgId ? "FG" : "RM", entity_id: fgId ?? lot.rm_id, location_id: destinationId, delta: qty },
    ];
}

/** The name on the document (BR18): the user of the account, or its email. */
async function actorName(tx: QCClient, actor: QCActor): Promise<string> {
    const user = await tx.user.findUnique({ where: { account_id: actor.id }, select: { first_name: true, last_name: true } });
    return [user?.first_name, user?.last_name].filter(Boolean).join(" ") || actor.email;
}

/** The stored first result returns only while the actor still holds the PO category read key of its lots. */
async function storedReplay(idempotency: QCIdempotency, actor: QCActor): Promise<PenyerahanResult | null> {
    const replay = await findQcReplay(prisma, idempotency);
    if (!replay?.handover_id) return null;
    assertLotCategories(actor, (await loadDocument(prisma, { id: replay.handover_id })).items.map((item) => item.lot));
    return { penyerahan: ResponseQCPenyerahanSchema.parse(replay.result), replayed: true };
}

async function storeResult(tx: QCClient, idempotency: QCIdempotency, id: string): Promise<PenyerahanResult> {
    const penyerahan = toDocumentDetail(await loadDocument(tx, { id }));
    await storeQcResult(tx, idempotency, penyerahan);
    return { penyerahan, replayed: false };
}

/** Hands RELEASE lots over to their warehouse. The stock moves at once, without an approval by the receiver (BR17). */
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
        const sources = await tx.qCLot.findMany({ where: { id: { in: identities.map((lot) => lot.id) } }, select: { slug: true, ...lotSource } });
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
        const sourceWarehouseId = lines[0]!.lot.qc_warehouse_id;
        await lockWarehouses(tx, sourceWarehouseId, destination);
        const pairs = destination.kind === "FG" ? await resolvePairedFgs(tx, lines.map(({ lot }) => lot.rm_id)) : new Map<string, string>();
        const fgOf = (lot: LockedLot) => pairs.get(lot.rm_id) ?? null;
        const postingGroupId = crypto.randomUUID();
        const entries = lines.flatMap(({ lot, qty }) => lineEntries(lot, qty, destination.id, fgOf(lot), posting.period));
        await postStockEntries(tx, entries, { posting_group_id: postingGroupId, actor: actor.email, reason: `QC Penyerahan ${handoverNumber}` });
        await assertPostedFgsActive(tx, entries);
        const document = await tx.qCHandover.create({
            data: {
                slug: `qch-${crypto.randomUUID()}`, handover_number: handoverNumber!, status: "RECEIVED",
                source_warehouse_id: sourceWarehouseId, destination_warehouse_id: destination.id, destination_kind: destination.kind,
                occurred_on: posting.date, surrendered_by_id: actor.id, surrendered_by_name: await actorName(tx, actor),
                received_at: new Date(), receive_posting_group_id: postingGroupId, created_by: actor.email, created_by_id: actor.id,
            },
            select: { id: true },
        });
        await tx.qCHandoverItem.createMany({
            data: lines.map(({ lot, qty }) => ({
                slug: `qchi-${crypto.randomUUID()}`, handover_id: document.id, lot_id: lot.id,
                source_warehouse_id: sourceWarehouseId, destination_warehouse_id: destination.id, qty, fg_id: fgOf(lot),
            })),
        });
        await applyLotChanges(tx, lines.map(({ lot, qty }) => ({ lotId: lot.id, good: qty.negated(), handed_over: qty })));
        await writeAuditEvents(tx, [{
            event_type: "HANDOVER_RECEIVED", owner: { handover_id: document.id }, actor, idempotency, posting_group_id: postingGroupId,
            payload: { items: lines.map(({ lot, qty }) => ({ lot: lot.lot_code, qty: qty.toFixed(2) })) },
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

/** Reverses a document once, with a reason. Each line gives back the stock that it posted, also after its pair changed. */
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
            where: { slug, status: POSTED },
            select: {
                id: true, status: true, version: true, source_warehouse_id: true, destination_warehouse_id: true,
                destination_warehouse: { select: { name: true } },
                items: { select: { lot_id: true, qty: true, fg_id: true, lot: { select: lotSource } } },
            },
        });
        if (!document) throw qcNotFound("Penyerahan tidak ditemukan");
        assertLotCategories(actor, document.items.map((item) => item.lot));
        if (await findQcReplay(tx, idempotency)) return null;
        if (document.status === "REVERSED") throw stateInvalid("Penyerahan sudah dibatalkan");
        if (document.version !== data.expected_version) throw staleVersion();

        const lots = new Map((await lockLotsWithIncomings(tx, document.items.map((item) => item.lot_id))).map((lot) => [lot.id, lot]));
        for (const id of [document.source_warehouse_id, document.destination_warehouse_id].sort()) await lockStockWarehouse(tx, id);
        await assertWarehouseNotArchived(tx, document.source_warehouse_id);
        const postingGroupId = crypto.randomUUID();
        await postBack(
            tx,
            document.items.flatMap((item) => lineEntries(lots.get(item.lot_id)!, item.qty.negated(), document.destination_warehouse_id, item.fg_id, posting.period)),
            document.destination_warehouse.name,
            { posting_group_id: postingGroupId, actor: actor.email, reason: "QC Penyerahan reversal" },
        );
        await applyLotChanges(tx, document.items.map((item) => ({ lotId: item.lot_id, good: item.qty, handed_over: item.qty.negated() })));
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

import { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { escapeLike } from "../../../../lib/sql-like.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import type { PaginatedResponse } from "../../../../types/index.js";
import {
    assertLotCategories,
    dateOnly,
    qcNotFound,
    readablePurchaseCategories,
    readsEveryPurchaseCategory,
    supplierCategoryWhere,
    toQty,
    type QCActor,
    type QCClient,
} from "../internal/qc.shared.js";
import type {
    QueryQCPenyerahanDTO,
    QueryQCPenyerahanLotDTO,
    ResponseQCPenyerahanDTO,
    ResponseQCPenyerahanLotDTO,
} from "./penyerahan.schema.js";

// Penyerahan: QC hands RELEASE lots over from Gudang QC to their RM or FG warehouse (docs/modules/qc/lot-release/).

// ─── Lots: "Siap Diserahkan" (BR13) ──────────────────────────────────────────
const lotInclude = {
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
    // The newest HOLD that is not corrected. It is the open one when the status of the lot is HOLD (lot-inspection BR53).
    decisions: {
        where: { result: "HOLD", corrections: { none: {} } },
        orderBy: [{ created_at: "desc" }, { id: "desc" }],
        take: 1,
        select: { slug: true, ba_number: true, held_qty: true, _count: { select: { attachments: { where: { deleted_at: null } } } } },
    },
} satisfies Prisma.QCLotInclude;
type LotRow = Prisma.QCLotGetPayload<{ include: typeof lotInclude }>;

type Destination = { id: string; slug: string; name: string; kind: "RM" | "FG" };

/** BR16: the destination of a DIRECT lot is the one of its item, and of an older lot the one of its Incoming. Null without one. */
function destinationOf(lot: Pick<LotRow, "incoming" | "incoming_item">): Destination | null {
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
        available_qty: isHeld ? 0 : toQty(lot.good_qty),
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
        ...(query.status ? [Prisma.sql`lot.quality_status = ${query.status}::"QCLotQualityStatus"`] : []),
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
            lot: { select: { slug: true, lot_code: true, supplier_batch: true, incoming: lotInclude.incoming, incoming_item: lotInclude.incoming_item } },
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

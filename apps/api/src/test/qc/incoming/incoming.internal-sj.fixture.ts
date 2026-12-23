import prisma from "../../../config/prisma.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { attachReceiveDocuments } from "../qc.fixture.js";
import { createInput, jakartaDate, SYSTEM_ACTOR, type QcContext } from "./incoming.fixture.js";

// "Tidak ada nomor SJ" (final-decision BR63–BR71): the Incoming without an SJ number and the receive body. Used by the receive tests
// (incoming.internal-sj.receive, plan T7) and the replacement tests (incoming.internal-sj.replace, plan T8).

/** One receive line; `boxes` are the box lines of the form as [box_count, box_content_qty] (AC89). */
export type ReceiveRow = { index?: number; qty: number; batch?: string; absent?: true; boxes?: Array<[number, number]> };
export type ReceiveVersions = { version: number; po: { version: number } };
export type ReceiveExtra = {
    sj_number_absent?: true; internal_batch_number?: string; sj_number?: string; sj_date?: string; idempotency_key?: string;
    received_on?: string; sj_files?: File[]; packing_list_files?: File[];
};

/**
 * A LEGACY arrival (no shipment) of one PO without an SJ number. It keeps the stored SJ date, when given, and has the files of `kinds`:
 * a Packing List and a Surat Jalan by default, because the receive needs both (BR24, BR66).
 */
export const arrivalWithoutSj = async (
    ctx: QcContext, sjQty: number[], over: { sj_date?: string | null; kinds?: Array<"PACKING_LIST" | "SURAT_JALAN"> } = {},
) => {
    const { incoming } = await incomingService.create(createInput(ctx, {
        expected_po_version: (await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: ctx.po.po_id }, select: { version: true } })).version,
        items: sjQty.map((qty, index) => ({ po_item_slug: ctx.po.po_item_slugs[index]!, sj_qty: qty })),
    }), SYSTEM_ACTOR);
    // Before the receipt the SJ data can change (data.md I23).
    const sjDate = over.sj_date ?? null;
    await prisma.qCIncoming.update({
        where: { slug: incoming.slug },
        data: { sj_number: null, sj_date: sjDate === null ? null : new Date(`${sjDate}T00:00:00.000Z`) },
    });
    const kinds = over.kinds ?? ["PACKING_LIST", "SURAT_JALAN"];
    if (kinds.length > 0) await attachReceiveDocuments(incoming.slug, kinds);
    return incoming;
};

export const receiveBody = (ctx: QcContext, incoming: ReceiveVersions, rows: ReceiveRow[], extra: ReceiveExtra = {}) => {
    const { idempotency_key, received_on, ...rest } = extra;
    return {
        expected_version: incoming.version,
        expected_po_version: incoming.po.version,
        idempotency_key: idempotency_key ?? crypto.randomUUID(),
        received_on: received_on ?? jakartaDate(),
        ...rest,
        items: rows.map((row) => ({
            po_item_slug: ctx.po.po_item_slugs[row.index ?? 0]!,
            received_qty: row.qty,
            ...(row.batch !== undefined && { supplier_batch: row.batch }),
            ...(row.absent && { supplier_batch_absent: true as const }),
            ...(row.boxes && { packing_lines: row.boxes.map(([box_count, box_content_qty]) => ({ box_count, box_content_qty })) }),
        })),
    };
};

/** The SJ data, the number, and the lots of an Incoming, in lot code order. */
export const storedSjOf = async (slug: string) => {
    const row = await prisma.qCIncoming.findUniqueOrThrow({
        where: { slug },
        select: {
            status: true, sj_number: true, sj_date: true, sj_number_internal: true, internal_batch_number: true,
            lots: { select: { supplier_batch: true, supplier_batch_internal: true }, orderBy: { lot_code: "asc" } },
        },
    });
    return { ...row, sj_date: row.sj_date ? row.sj_date.toISOString().slice(0, 10) : null };
};

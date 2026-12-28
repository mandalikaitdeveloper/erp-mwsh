import prisma from "../../../config/prisma.js";
import { shipToQc, unlinkFromShipment, type ItemQcContext } from "../qc-item.fixture.js";
import { fakeS3Storage, jakartaDate, pdfFile } from "./incoming.fixture.js";

// "Tidak ada nomor SJ" (final-decision BR63–BR71): the Incoming without an SJ number and the receive body. Used by the receive tests
// (incoming.internal-sj.receive, plan T7) and the replacement tests (incoming.internal-sj.replace, plan T8).

/** One receive line; `boxes` are the box lines of the form as [box_count, box_content_qty] (AC89). */
export type ReceiveRow = { index?: number; qty: number; batch?: string; absent?: true; boxes?: Array<[number, number]> };
export type ReceiveVersions = { version: number; po: { version: number } };
export type ReceiveExtra = {
    delivery_note_number_absent?: true; internal_batch_number?: string; delivery_note_number?: string; delivery_note_date?: string; idempotency_key?: string;
    received_on?: string; sj_files?: File[]; packing_list_files?: File[];
};

/**
 * A LEGACY arrival (no shipment link) of one PO without a delivery note number. The shipment save makes it, then the link is cut, so the
 * receive checks the stored SJ date and the allocation of each item (BR26), as it did for an arrival without a shipment. It keeps the
 * stored delivery note date, when given, and has the files of `kinds`: a Packing List and a Surat Jalan by default, because the receive needs both (BR24, BR66). `kinds: []` keeps one Surat Jalan file and no Packing List.
 */
export const arrivalWithoutSj = async (
    ctx: ItemQcContext, sjQty: number[], over: { delivery_note_date?: string | null; kinds?: Array<"PACKING_LIST" | "DELIVERY_NOTE">; linked?: true } = {},
) => {
    const kinds = over.kinds ?? ["PACKING_LIST", "DELIVERY_NOTE"];
    const variant = crypto.randomUUID().slice(0, 8);
    fakeS3Storage();
    // The shipment save needs one file (`qc_arrival_delivery_note_document`). A case without any file saves one and removes it below.
    const files = kinds.length > 0 ? kinds : ["DELIVERY_NOTE" as const];
    const arrival = await shipToQc(ctx, sjQty, {
        delivery_note_number: null,
        delivery_note_date: over.delivery_note_date ?? null,
        fileInput: {
            sj_files: files.includes("DELIVERY_NOTE") ? [pdfFile("sj.pdf", `${variant}-sj`)] : [],
            // PU4 BR10: every shipment save carries one Packing List. A case without one removes it below (a shipment saved before PU4, BR11).
            packing_list_files: [pdfFile("pl.pdf", variant)],
        },
    });
    // An arrival that was saved before the rule has no required file, or only a Surat Jalan. The row is set up in one transaction with the
    // document triggers off, because the rule refuses to take the last file away, or to clear its flag.
    if (kinds.length === 0 || !kinds.includes("PACKING_LIST")) {
        await prisma.$transaction(async (tx) => {
            await tx.$executeRaw`SET LOCAL session_replication_role = replica`;
            if (kinds.length === 0) await tx.qCIncoming.update({ where: { slug: arrival.slug }, data: { delivery_note_document_required: false } });
            await tx.qCAttachment.deleteMany({ where: { incoming: { slug: arrival.slug }, ...(kinds.length > 0 && { document_type: "PACKING_LIST" }) } });
        });
    }
    // Two arrivals of one PO keep their links (`linked`): a cut link would count their quantities twice in the room of the PO line.
    if (!over.linked) await unlinkFromShipment(arrival.slug);
    return arrival;
};

export const receiveBody = (ctx: ItemQcContext, incoming: ReceiveVersions, rows: ReceiveRow[], extra: ReceiveExtra = {}) => {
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
            status: true, delivery_note_number: true, delivery_note_date: true, delivery_note_number_internal: true, internal_batch_number: true,
            lots: { select: { supplier_batch: true, supplier_batch_internal: true }, orderBy: { lot_code: "asc" } },
        },
    });
    return { ...row, delivery_note_date: row.delivery_note_date ? row.delivery_note_date.toISOString().slice(0, 10) : null };
};

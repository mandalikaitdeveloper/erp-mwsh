import { Prisma } from "@prisma/client";
import type { ResponsePurchaseTrackingDestinationWarehouseListDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import prisma from "../../../../config/prisma.js";
import { matchesPackingTotal, QC_PACKING_TOTAL_MESSAGE, QCPackingLineSchema, type QCPackingLineDTO } from "./incoming.schema.js";
import { BadRequestError, ValidationError } from "../../../../lib/errors.js";
import { lockItemStockWarehouse } from "../../../../lib/item-stock-ledger.js";
import { loadPurchaseOrderCoverageStatus, nextPurchaseReceiptNumber } from "../../../../lib/purchase-coverage/coverage.js";
import { classifyOverReceipt } from "../../../../lib/purchase-coverage/coverage.utils.js";
import { listDestinationWarehouseOptions } from "../internal/destination-warehouse.shared.js";
import { itemQtyOfLine } from "../internal/direct-stock.shared.js";
import { postQcReceiptRows } from "../internal/qc-item-stock.shared.js";
import {
    assertPurchaseCategory,
    findQcReplay,
    nextQcNumbers,
    qcItemLineSelect,
    qcNotFound,
    qcRequestHash,
    qcScope,
    quantityMismatch,
    resolveBusinessDate,
    staleVersion,
    stateInvalid,
    sumDecimal,
    writeAuditEvents,
    type QCActor,
    type QCIdempotency,
} from "../internal/qc.shared.js";
import {
    ARRIVED_GOODS_PO_STATUSES,
    assertReceivablePo,
    createIncomingAttachments,
    invalidQcWarehouse,
    lockArrivalShipment,
    lockPurchaseOrder,
    recordShipmentArrival,
    resolveItemReceiveDestinations,
} from "./internal/incoming-arrival.shared.js";
import {
    arrivalFilesHash,
    checkArrivalFiles,
    discardArrivalObjects,
    readArrivalFiles,
    storeArrivalFiles,
    type ArrivalFile,
} from "./internal/incoming-arrival-files.shared.js";
import {
    TX_OPTIONS,
    findIncomingIdentity,
    lockIncoming,
    settleMutation,
    storeResult,
    storedReplay,
    type IncomingResult,
    type Outcome,
} from "./internal/incoming-lock.shared.js";

// QC Incoming, receive part: the physical receipt (Terima Fisik). Its correction stands in
// internal/incoming-receive-correction.shared.ts. Lock order: incoming.service.ts.

export type ReceiveIncomingInput = {
    expected_version: number;
    expected_po_version: number;
    idempotency_key: string;
    received_on: string;
    notes?: string | undefined;
    items: Array<{
        po_item_slug: string;
        received_qty: number;
        over_receipt_reason?: string | undefined;
        supplier_batch?: string | undefined;
        /** QC change of the destination of this row (BR14); absent keeps the stored destination. */
        destination_warehouse_slug?: string | undefined;
        /** The boxes of the Packing List (final-decision BR22). They add up to `received_qty`. */
        packing_lines?: QCPackingLineDTO[] | undefined;
    }>;
    /** The delivery note number and date (Surat Jalan), when the goods have one (final-decision BR24, BR15). A missing value keeps the stored one (N2). */
    delivery_note_number?: string | undefined;
    delivery_note_date?: string | undefined;
    /** New files of the receive (multipart parts). A Packing List file is required, stored or new (final-decision BR24). */
    sj_files?: File[] | undefined;
    packing_list_files?: File[] | undefined;
};

// FS01-B1 (BR14): the destination select of Terima Fisik. The same list as the Tandai Tiba lookup, read through the shared helper.
export const listDestinationWarehouses = (): Promise<ResponsePurchaseTrackingDestinationWarehouseListDTO> =>
    listDestinationWarehouseOptions(prisma);

// ─── Receive into QC HOLD (Q05) ──────────────────────────────────────────────
// S11: the QC destination and the boxes of a row join the hash only when the request sends them, so a key of an old request keeps its hash.
const receiveItemsHash = (items: ReceiveIncomingInput["items"]) =>
    items.map((item) => ({
        po_item_slug: item.po_item_slug,
        received_qty: new Prisma.Decimal(item.received_qty).toFixed(2),
        over_receipt_reason: item.over_receipt_reason?.trim() || null,
        supplier_batch: item.supplier_batch?.trim() || null,
        ...(item.destination_warehouse_slug === undefined ? {} : { destination_warehouse_slug: item.destination_warehouse_slug }),
        ...(item.packing_lines === undefined ? {} : {
            packing_lines: item.packing_lines.map((line) => ({ box_content_qty: new Prisma.Decimal(line.box_content_qty).toFixed(2), box_count: line.box_count })),
        }),
    })).sort((left, right) => `${left.po_item_slug}|${left.supplier_batch ?? ""}`.localeCompare(`${right.po_item_slug}|${right.supplier_batch ?? ""}`));

/**
 * The delivery note fields and the type and SHA-256 of each new file join the hash only when the request sends them (S11, L464).
 * The names follow BR15 with no alias; the multipart part keeps the name `sj_files`.
 */
const receiveDocumentHash = (data: ReceiveIncomingInput, files: readonly ArrivalFile[]) =>
    data.delivery_note_number === undefined && data.delivery_note_date === undefined && files.length === 0
        ? {}
        : { delivery_note_number: data.delivery_note_number?.trim() ?? null, delivery_note_date: data.delivery_note_date ?? null, delivery_note_files: arrivalFilesHash(files) };

/** The PO category grant of the receive, checked before any file is read (api.md → Receive request, step 2). */
async function assertReceiveCategory(poId: string, actor: QCActor): Promise<void> {
    const po = await prisma.purchaseOrder.findUnique({ where: { id: poId }, select: { supplier: { select: { is_fragrance: true, source: true } } } });
    if (!po) throw qcNotFound("PO tidak ditemukan");
    assertPurchaseCategory(actor, po.supplier, "receive");
}

/** final-decision BR24: Terima Fisik needs the number, the date, and a file of the Surat Jalan (the delivery note, BR15). The error code is kept. */
const deliveryNoteRequired = (missing: Array<{ path: string[]; message: string }>) =>
    new ValidationError(missing.map(({ message }) => message).join(". "), missing, 400, "QC_SJ_REQUIRED");

/**
 * Receives the physical arrival into HOLD at Gudang QC in one transaction (lot-release BR1, AC6): the PO receipt
 * (warehouse = QC warehouse, receipt_date = received_on), one lot and one receipt item per received row,
 * the HOLD posting in the item ledger (item unit, one posting group per receipt row, design R3), the consumed allocation,
 * the PO status, and one audit event per row. The lot keeps the line unit; the stock is in the item unit (BR9, BR15).
 */
export const receive = async (slug: string, data: ReceiveIncomingInput, actor: QCActor): Promise<IncomingResult> => {
    // api.md → Receive request, steps 1–7: counts and sizes, grants, read and hash, replay, store, transaction, discard.
    const wrongTotal = data.items.findIndex((item) => item.packing_lines?.some((line) => !QCPackingLineSchema.safeParse(line).success) || !matchesPackingTotal(item));
    if (wrongTotal >= 0) throw new ValidationError(QC_PACKING_TOTAL_MESSAGE, [{ path: ["items", wrongTotal, "packing_lines"], message: QC_PACKING_TOTAL_MESSAGE }]);
    const newFiles = checkArrivalFiles({ sj_files: data.sj_files ?? [], packing_list_files: data.packing_list_files }, { allowEmpty: true });
    const identity = await findIncomingIdentity(prisma, slug);
    await assertReceiveCategory(identity.po_id, actor);
    const files = await readArrivalFiles(newFiles);
    const idempotency: QCIdempotency = {
        scope: qcScope("QC_INCOMING_RECEIVE", actor.id),
        key: data.idempotency_key,
        hash: qcRequestHash({
            slug,
            expected_version: data.expected_version,
            expected_po_version: data.expected_po_version,
            received_on: data.received_on,
            notes: data.notes?.trim() || null,
            items: receiveItemsHash(data.items),
            ...receiveDocumentHash(data, files),
        }),
    };
    const replay = await storedReplay(prisma, idempotency, { actor, action: "receive" });
    if (replay) return replay;
    const receivedOn = resolveBusinessDate(data.received_on);
    const stored = files.length > 0 ? await storeArrivalFiles(identity.id, files) : [];
    const storedKeys = stored.map((file) => file.key);

    const result = await settleMutation(prisma, idempotency, { actor, action: "receive" }, () => prisma.$transaction(async (tx): Promise<Outcome> => {
        const po = await lockPurchaseOrder(tx, identity.po_id);
        assertPurchaseCategory(actor, po, "receive");
        // Lock order PO → shipment (when linked) → incoming (flow.md → Lock order, N3): the receive writes the shipment ATA.
        const shipment = identity.tracking_shipment_id ? await lockArrivalShipment(tx, identity.tracking_shipment_id) : null;
        const incoming = await lockIncoming(tx, identity.id);
        const concurrent = await findQcReplay(tx, idempotency);
        if (concurrent?.incoming_id) return null;
        if (incoming.status !== "AWAITING_RECEIPT") throw stateInvalid("Incoming sudah diterima atau dibatalkan");
        if (incoming.version !== data.expected_version) throw staleVersion();
        if (po.version !== data.expected_po_version) throw staleVersion();
        assertReceivablePo(po, ARRIVED_GOODS_PO_STATUSES);
        // BR15, BR16: the receive date is not before the ship date; the shipment ATA becomes the receive date. A later refusal rolls both back.
        if (shipment) await recordShipmentArrival(tx, { shipment, receivedOn: receivedOn.date, actorEmail: actor.email });
        // final-decision BR24: the delivery note number, date, and file are required. The request values win, or the stored ones stay.
        const deliveryNoteNumber = data.delivery_note_number?.trim() || incoming.delivery_note_number;
        const deliveryNoteDate = data.delivery_note_date ? new Date(`${data.delivery_note_date}T00:00:00.000Z`) : incoming.delivery_note_date;
        if (!deliveryNoteNumber || !deliveryNoteDate) {
            throw deliveryNoteRequired([
                ...(deliveryNoteNumber ? [] : [{ path: ["delivery_note_number"], message: "Nomor SJ wajib diisi" }]),
                ...(deliveryNoteDate ? [] : [{ path: ["delivery_note_date"], message: "Tanggal SJ wajib diisi" }]),
            ]);
        }
        if (receivedOn.date < deliveryNoteDate) {
            throw new BadRequestError("Tanggal terima tidak boleh sebelum tanggal SJ", "STOCK_DATE_INVALID");
        }
        // The delivery note data and the new files are written under the incoming lock. The deferred trigger and the check below
        // count the stored and the new files together.
        await tx.qCIncoming.update({
            where: { id: incoming.id },
            data: { delivery_note_number: deliveryNoteNumber, delivery_note_date: deliveryNoteDate, delivery_note_document_required: true },
        });
        const attachments = stored.length === 0 ? [] : await createIncomingAttachments(tx, {
            incomingId: incoming.id,
            files: stored,
            title: (file) => `${file.kind === "DELIVERY_NOTE" ? "Surat Jalan" : "Packing List"} ${deliveryNoteNumber}`,
            uploadedBy: actor.email,
        });
        if (await tx.qCAttachment.count({ where: { incoming_id: incoming.id, document_type: "PACKING_LIST", deleted_at: null } }) === 0) {
            const message = "File Packing List wajib dilampirkan";
            throw new ValidationError(message, [{ path: ["packing_list_files"], message }], 400, "QC_PACKING_LIST_REQUIRED");
        }
        if (await tx.qCAttachment.count({ where: { incoming_id: incoming.id, document_type: "DELIVERY_NOTE", deleted_at: null } }) === 0) {
            throw deliveryNoteRequired([{ path: ["sj_files"], message: "File Surat Jalan wajib dilampirkan" }]);
        }

        // BR3: the receive serves item rows only (an old row has no item and answers as not found).
        const incomingItemRows = await tx.qCIncomingItem.findMany({
            where: { incoming_id: incoming.id, item_id: { not: null } },
            select: {
                id: true, po_item_id: true, item_id: true, item_type: true, delivery_note_qty: true, allocated_qty: true,
                destination_warehouse_id: true, destination_kind: true, po_item: { select: { slug: true, ...qcItemLineSelect } },
            },
        });
        const incomingItems = incomingItemRows.flatMap(({ item_id, item_type, po_item, ...item }) => (
            item_id === null || item_type === null || po_item === null ? [] : [{ ...item, item_id, item_type, po_item }]
        ));
        const itemBySlug = new Map(incomingItems.map((item) => [item.po_item.slug, item]));
        if (data.items.some((row) => !itemBySlug.has(row.po_item_slug))) {
            throw quantityMismatch("Item penerimaan tidak terdapat pada Incoming ini");
        }
        // BR9, BR15: the item-unit quantity of each row (quantity × the frozen line factor) is whole for an FG item and has at most
        // 2 decimals for an RM item, else 422 QC_ITEM_UNIT_QTY_INVALID. The check runs before any write (the adapter converts again).
        data.items.forEach((row, index) => { itemQtyOfLine(itemBySlug.get(row.po_item_slug)!.po_item, row.received_qty, ["items", index, "received_qty"]); });
        // BR14: each row of a DIRECT receive has its own destination (QC change or stored). The goods go there with a Penyerahan.
        // The QC Warehouse is share-locked and its role checked in the same call (D14). Another coverage rule locks and checks it here.
        let destinations: Awaited<ReturnType<typeof resolveItemReceiveDestinations>> | null = null;
        if (incoming.coverage_rule === "DIRECT") {
            destinations = await resolveItemReceiveDestinations(tx, incoming.qc_warehouse_id, data.items.map((row, index) => {
                const item = itemBySlug.get(row.po_item_slug)!;
                return {
                    po_item_slug: row.po_item_slug,
                    item_type: item.item_type,
                    stored_warehouse_id: item.destination_warehouse_id,
                    stored_kind: item.destination_kind,
                    requested_slug: row.destination_warehouse_slug,
                    index,
                };
            }));
        } else if ((await lockItemStockWarehouse(tx, incoming.qc_warehouse_id))?.stock_role !== "QC_INCOMING") {
            throw invalidQcWarehouse();
        }

        // BR26: each item compares with the quantity of its own shipment, never with the PO remainder. A surplus of another
        // shipment does not refuse these goods. An Incoming without a shipment compares with its allocation.
        for (const item of incomingItems) {
            const rows = data.items.filter((row) => row.po_item_slug === item.po_item.slug);
            if (rows.length === 0) continue;
            const expected = shipment ? item.delivery_note_qty : item.allocated_qty;
            const total = sumDecimal(rows, (row) => row.received_qty);
            const check = classifyOverReceipt(expected, total, rows.every((row) => Boolean(row.over_receipt_reason?.trim())));
            if (check === "NO_REMAINING") throw quantityMismatch(`Item PO ${item.po_item.slug} tidak memiliki jumlah kiriman pada Incoming ini`);
            if (check === "REASON_REQUIRED") throw quantityMismatch(`Alasan kelebihan terima wajib diisi untuk item PO ${item.po_item.slug}`);
            if (check === "OVER_TOLERANCE") throw quantityMismatch(`Jumlah diterima item PO ${item.po_item.slug} melebihi 110% dari jumlah kirimannya`);
        }

        // Document locks (receipt sequence, lot numbers), then the Warehouse share locks and the item ledger (adapter).
        const receiptNumber = await nextPurchaseReceiptNumber(tx, receivedOn.period);
        const lotCodes = await nextQcNumbers(tx, "LOT", data.items.length);

        const receiptId = crypto.randomUUID();
        await tx.purchaseReceipt.create({
            data: {
                id: receiptId,
                slug: `receipt-${crypto.randomUUID()}`,
                receipt_number: receiptNumber,
                po_id: po.id,
                warehouse_id: incoming.qc_warehouse_id,
                type: "RECEIPT",
                receipt_date: receivedOn.date,
                idempotency_key: data.idempotency_key,
                request_hash: idempotency.hash,
                po_version: po.version + 1,
                notes: data.notes?.trim() || null,
                created_by: actor.email,
            },
        });
        const rows = data.items.map((row, index) => {
            const item = itemBySlug.get(row.po_item_slug)!;
            return { row, item, index, lotId: crypto.randomUUID(), receiptItemId: crypto.randomUUID(), lotCode: lotCodes[index]! };
        });
        // The receipt items and the lots come first: the adapter reads each lot (its item and its frozen line factor), and a lot needs
        // its receipt item. The movement of each receipt row is written onto its receipt item right after the posting (design R3).
        await tx.purchaseReceiptItem.createMany({
            data: rows.map(({ row, item, receiptItemId }) => ({
                id: receiptItemId,
                slug: `receipt-item-${crypto.randomUUID()}`,
                receipt_id: receiptId,
                po_id: po.id,
                po_item_id: item.po_item_id,
                type: "RECEIPT",
                qty: row.received_qty,
                missing_qty: 0,
                over_receipt_reason: row.over_receipt_reason?.trim() || null,
                created_by: actor.email,
            })),
        });
        await tx.qCLot.createMany({
            data: rows.map(({ row, item, lotId, receiptItemId, lotCode }) => ({
                id: lotId,
                slug: `qcl-${crypto.randomUUID()}`,
                lot_code: lotCode,
                incoming_id: incoming.id,
                incoming_item_id: item.id,
                po_item_id: item.po_item_id,
                item_id: item.item_id,
                item_type: item.item_type,
                qc_warehouse_id: incoming.qc_warehouse_id,
                stock_place: "QC_WAREHOUSE" as const,
                // BR14: a DIRECT lot keeps the destination of its row for its Penyerahan.
                destination_warehouse_id: destinations ? destinations.get(row.po_item_slug)!.warehouse_id : incoming.destination_warehouse_id,
                supplier_batch: row.supplier_batch?.trim() || null,
                receipt_item_id: receiptItemId,
                received_qty: row.received_qty,
                accepted_qty: row.received_qty,
                hold_qty: row.received_qty,
            })),
        });
        await tx.qCLotBoxLine.createMany({
            data: rows.flatMap(({ row, lotId }) => (row.packing_lines ?? []).map((line, index) => ({
                lot_id: lotId, position: index + 1, box_content_qty: line.box_content_qty, box_count: line.box_count,
            }))),
        });
        // lot-release BR1, AC6: every received row is HOLD in Gudang QC, in the item unit, one posting group and one movement per
        // receipt row (R3). Nothing posts at the destination.
        const postings = await postQcReceiptRows(tx, rows.map(({ row, lotId, index }) => ({
            lot_id: lotId, warehouse_id: incoming.qc_warehouse_id, stock_condition: "HOLD" as const, delta: row.received_qty,
            path: ["items", index, "received_qty"],
        })), { actor: actor.email, reason: `QC receive ${receiptNumber}` });
        const movementOf = (index: number) => postings[index]!.movements[0]!.movement_id;
        await tx.$executeRaw`
            UPDATE purchase_receipt_items AS receipt_item
            SET item_stock_movement_id = posted.movement_id
            FROM (VALUES ${Prisma.join(rows.map(({ receiptItemId, index }) => Prisma.sql`(${receiptItemId}::text, ${movementOf(index)}::int)`))}) AS posted(id, movement_id)
            WHERE receipt_item.id = posted.id
        `;
        // Receive consumes the allocation of every item; items that did not arrive return to the PO remainder.
        const receivedByItem = incomingItems.map((item) => Prisma.sql`(${item.id}::uuid, ${sumDecimal(
            rows.filter((entry) => entry.item.id === item.id), (entry) => entry.row.received_qty,
        ).toFixed(2)}::numeric)`);
        await tx.$executeRaw`
            UPDATE qc_incoming_items AS item
            SET allocated_qty = 0, received_qty = item.received_qty + received.qty, updated_at = NOW() AT TIME ZONE 'UTC'
            FROM (VALUES ${Prisma.join(receivedByItem)}) AS received(id, qty)
            WHERE item.id = received.id
        `;
        // BR14: the final destination of each received item is a snapshot on its row (one statement, no loop).
        if (destinations) {
            const snapshots = [...new Map(data.items.map((row) => [itemBySlug.get(row.po_item_slug)!.id, destinations.get(row.po_item_slug)!])).entries()];
            await tx.$executeRaw`
                UPDATE qc_incoming_items AS item
                SET destination_warehouse_id = snapshot.warehouse_id, destination_kind = snapshot.kind, updated_at = NOW() AT TIME ZONE 'UTC'
                FROM (VALUES ${Prisma.join(snapshots.map(([id, destination]) => Prisma.sql`(${id}::uuid, ${destination.warehouse_id}, ${destination.kind}::"QCDestinationKind")`))}) AS snapshot(id, warehouse_id, kind)
                WHERE item.id = snapshot.id
            `;
        }
        await tx.qCIncoming.update({
            where: { id: incoming.id },
            data: { status: "QUANTITY_CHECK", received_on: receivedOn.date, receipt_id: receiptId, version: { increment: 1 } },
        });
        const status = await loadPurchaseOrderCoverageStatus(tx, po.id);
        const poUpdate = await tx.purchaseOrder.updateMany({
            where: { id: po.id, version: data.expected_po_version },
            data: { status, version: { increment: 1 }, updated_by: actor.email },
        });
        if (poUpdate.count !== 1) throw staleVersion();
        // BR32: one event per received row, each with its lot and its posting group (R3); the first carries the idempotency key and
        // the request data (AB1: the delivery note data and the type of each new file).
        await writeAuditEvents(tx, rows.map(({ lotId, index }) => ({
            event_type: "INCOMING_RECEIVED" as const,
            owner: { incoming_id: incoming.id },
            actor,
            lot_id: lotId,
            posting_group_id: postings[index]!.posting_group_id,
            source_type: "PURCHASE_RECEIPT",
            source_id: receiptId,
            ...(index === 0 && { idempotency }),
            payload: index === 0
                ? {
                    receipt_number: receiptNumber,
                    received_on: receivedOn.value,
                    items: receiveItemsHash(data.items),
                    delivery_note_number: deliveryNoteNumber,
                    delivery_note_date: deliveryNoteDate.toISOString().slice(0, 10),
                    attachments: attachments.map((file) => ({ slug: file.slug, document_type: file.document_type })),
                }
                : { receipt_number: receiptNumber },
        })));
        return storeResult(tx, idempotency, incoming.id);
    }, TX_OPTIONS)).catch(async (error: unknown) => {
        await discardArrivalObjects(storedKeys);
        throw error;
    });
    // A replay returns the first result, so the objects that this request stored are not used (api.md step 7).
    if (result.replayed) await discardArrivalObjects(storedKeys);
    return result;
};

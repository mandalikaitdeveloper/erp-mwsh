import { Prisma } from "@prisma/client";
import type { ResponsePurchaseTrackingDestinationWarehouseListDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import prisma from "../../../../config/prisma.js";
import {
    matchesPackingTotal,
    QC_BATCH_EQUALS_INTERNAL_MESSAGE,
    QC_INTERNAL_BATCH_REQUIRED_MESSAGE,
    QC_PACKING_TOTAL_MESSAGE,
    QC_SJ_DATE_WITH_ABSENT_MESSAGE,
    QC_SJ_OR_ABSENT_MESSAGE,
    QCPackingLineSchema,
    type QCPackingLineDTO,
} from "./incoming.schema.js";
import { BadRequestError, ValidationError } from "../../../../lib/errors.js";
import { notifyAccounts } from "../../../../lib/notification.js";
import { lockStockWarehouse, postStockEntries } from "../../../../lib/stock-ledger.js";
import { loadPurchaseOrderCoverageStatus, nextPurchaseReceiptNumber } from "../../purchase/internal/purchase.coverage.shared.js";
import { classifyOverReceipt } from "../../purchase/internal/purchase.coverage.utils.js";
import { listDestinationWarehouseOptions } from "../internal/destination-warehouse.shared.js";
import {
    assertFgWholeQuantities,
    assertPurchaseCategory,
    findQcReplay,
    nextQcNumbers,
    purchaseCategoryOf,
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
    resolveReceiveDestinations,
} from "./internal/incoming-arrival.shared.js";
import {
    arrivalFilesHash,
    checkArrivalFiles,
    discardArrivalObjects,
    readArrivalFiles,
    storeArrivalFiles,
    type ArrivalFile,
} from "./internal/incoming-arrival-files.shared.js";
import { assertInternalBatchFree, storeInternalBatch } from "./internal/incoming-internal-batch.shared.js";
import { qcDifferenceRecipients } from "./internal/quantity-difference-notification.shared.js";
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
    /** The internal batch number of the rows with `supplier_batch_absent` and of `sj_number_absent` (final-decision BR57, BR64). One per Incoming. */
    internal_batch_number?: string | undefined;
    /** "Tidak ada nomor SJ" (BR63–BR66): the SJ number is the internal number, the SJ date the stored one or `received_on`. Never with an SJ field. */
    sj_number_absent?: true | undefined;
    items: Array<{
        po_item_slug: string;
        received_qty: number;
        over_receipt_reason?: string | undefined;
        /** receive-quantity-difference BR3: the user accepted a total above 110% of the reference of this PO item. */
        confirm_over_tolerance?: boolean | undefined;
        supplier_batch?: string | undefined;
        /** "Tidak ada batch" (BR56): the lot takes `internal_batch_number` with the mark. Never with `supplier_batch`. */
        supplier_batch_absent?: true | undefined;
        /** QC change of the destination of this row (BR14); absent keeps the stored destination. */
        destination_warehouse_slug?: string | undefined;
        /** The boxes of the Packing List (final-decision BR22). They add up to `received_qty`. */
        packing_lines?: QCPackingLineDTO[] | undefined;
    }>;
    /** The SJ number and SJ date, when the goods have a Surat Jalan (final-decision BR24). A missing value keeps the stored one (N2). */
    sj_number?: string | undefined;
    sj_date?: string | undefined;
    /** New files of the receive (multipart parts). A Packing List file is required, stored or new (final-decision BR24). */
    sj_files?: File[] | undefined;
    packing_list_files?: File[] | undefined;
};

// FS01-B1 (BR14): the destination select of Terima Fisik. The same list as the Tandai Tiba lookup, read through the shared helper.
export const listDestinationWarehouses = (): Promise<ResponsePurchaseTrackingDestinationWarehouseListDTO> =>
    listDestinationWarehouseOptions(prisma);

// ─── Receive into QC HOLD (Q05) ──────────────────────────────────────────────
// S11: the QC destination, the boxes, and the mark of a row join the hash only when the request sends them, and the confirmation
// only when it is true (receive-quantity-difference N2), so a key of an old request keeps its hash (L464). A marked row sorts after
// the unmarked row without a batch of its item (api.md → Replay, N4).
const receiveItemsHash = (items: ReceiveIncomingInput["items"]) =>
    items.map((item) => ({
        po_item_slug: item.po_item_slug,
        received_qty: new Prisma.Decimal(item.received_qty).toFixed(2),
        over_receipt_reason: item.over_receipt_reason?.trim() || null,
        supplier_batch: item.supplier_batch?.trim() || null,
        ...(item.confirm_over_tolerance === true ? { confirm_over_tolerance: true } : {}),
        ...(item.supplier_batch_absent ? { supplier_batch_absent: true } : {}),
        ...(item.destination_warehouse_slug === undefined ? {} : { destination_warehouse_slug: item.destination_warehouse_slug }),
        ...(item.packing_lines === undefined ? {} : {
            packing_lines: item.packing_lines.map((line) => ({ box_content_qty: new Prisma.Decimal(line.box_content_qty).toFixed(2), box_count: line.box_count })),
        }),
    })).sort((left, right) =>
        `${left.po_item_slug}|${left.supplier_batch ?? ""}`.localeCompare(`${right.po_item_slug}|${right.supplier_batch ?? ""}`)
        || Number(left.supplier_batch_absent ?? false) - Number(right.supplier_batch_absent ?? false));

/** ASSUMPTION 3 (api.md → Internal batch number): a supplier batch equal to the internal number of the same request. The schema refuses it first. */
const assertBatchesApartFromInternal = (data: ReceiveIncomingInput, internalBatch: string): void => {
    const index = data.items.findIndex((item) => item.supplier_batch?.trim() === internalBatch);
    if (index < 0) return;
    throw new ValidationError(QC_BATCH_EQUALS_INTERNAL_MESSAGE, [{ path: ["items", index, "supplier_batch"], message: QC_BATCH_EQUALS_INTERNAL_MESSAGE }]);
};

/** The internal number that a mark needs (BR57, BR64): a mark without it answers 422 at the field, as the shared schema does (I20). */
const requiredInternalBatch = (internalBatch: string | undefined): string => {
    if (internalBatch !== undefined) return internalBatch;
    throw new ValidationError(QC_INTERNAL_BATCH_REQUIRED_MESSAGE, [{ path: ["internal_batch_number"], message: QC_INTERNAL_BATCH_REQUIRED_MESSAGE }]);
};

/**
 * The batch of the "Tidak ada batch" rows (BR56, BR57): the internal number, or null without a marked row. A marked row without a
 * number answers 422 at the field, as the shared schema does, before any write (I20).
 */
const markedRowsBatch = (data: ReceiveIncomingInput, internalBatch: string | undefined): string | null =>
    data.items.some((item) => item.supplier_batch_absent) ? requiredInternalBatch(internalBatch) : null;

/**
 * "Tidak ada nomor SJ" (BR63, BR64, AB32): the SJ number of the receipt is the internal number, or null without the mark. The mark on
 * an Incoming that stores an SJ number answers 400 at the mark; the mark with an SJ field or without a number answers 422 at the
 * field, as the shared schema does, before any write.
 */
const sjAbsentNumber = (data: ReceiveIncomingInput, internalBatch: string | undefined, storedSjNumber: string | null): string | null => {
    if (data.sj_number_absent !== true) return null;
    if (storedSjNumber) {
        const message = `Nomor SJ sudah tersimpan (${storedSjNumber})`;
        throw new ValidationError(message, [{ path: ["sj_number_absent"], message }], 400, "QC_STATE_INVALID");
    }
    const forged = [
        ...(data.sj_number === undefined ? [] : [{ path: ["sj_number"], message: QC_SJ_OR_ABSENT_MESSAGE }]),
        ...(data.sj_date === undefined ? [] : [{ path: ["sj_date"], message: QC_SJ_DATE_WITH_ABSENT_MESSAGE }]),
    ];
    if (forged.length > 0) throw new ValidationError(forged.map(({ message }) => message).join(". "), forged);
    return requiredInternalBatch(internalBatch);
};

/**
 * The SJ fields and the type and SHA-256 of each new file join the hash only when the request sends them (S11, L464). `sj_files`
 * keeps its name, so a key of an old request keeps its hash.
 */
const receiveDocumentHash = (data: ReceiveIncomingInput, files: readonly ArrivalFile[]) =>
    data.sj_number === undefined && data.sj_date === undefined && files.length === 0
        ? {}
        : { sj_number: data.sj_number?.trim() ?? null, sj_date: data.sj_date ?? null, sj_files: arrivalFilesHash(files) };

/** The PO category grant of the receive, checked before any file is read (api.md → Receive request, step 2). */
async function assertReceiveCategory(poId: string, actor: QCActor): Promise<void> {
    const po = await prisma.purchaseOrder.findUnique({ where: { id: poId }, select: { supplier: { select: { is_fragrance: true, source: true } } } });
    if (!po) throw qcNotFound("PO tidak ditemukan");
    assertPurchaseCategory(actor, po.supplier, "receive");
}

/**
 * receive-quantity-difference BR3: the user accepts a total above 110% of the reference first. `details.items` lists each
 * PO item with both quantities for the question (api.md → Errors). Same shape of refusal as QC_COUNT_CONFIRMATION_REQUIRED.
 */
const receiveConfirmationRequired = (items: Array<{ po_item_slug: string; reference_qty: number; received_qty: number }>) => new ValidationError(
    "Jumlah diterima lebih dari 110% jumlah dikirim. Konfirmasi dulu, lalu simpan lagi.",
    { items },
    422,
    "QC_RECEIVE_CONFIRMATION_REQUIRED",
);

/** final-decision BR24: Terima Fisik needs the number, the date, and a file of the Surat Jalan. */
const sjRequired = (missing: Array<{ path: string[]; message: string }>) =>
    new ValidationError(missing.map(({ message }) => message).join(". "), missing, 400, "QC_SJ_REQUIRED");

/**
 * Receives the physical arrival into HOLD at Gudang QC in one transaction (lot-release BR1): the PO receipt
 * (warehouse = QC warehouse, receipt_date = received_on), one lot and one receipt item per received row,
 * the HOLD posting, the consumed allocation, the PO status, and the audit event.
 */
export const receive = async (slug: string, data: ReceiveIncomingInput, actor: QCActor): Promise<IncomingResult> => {
    // api.md → Receive request, steps 1–7: counts and sizes, grants, read and hash, replay, store, transaction, discard.
    const wrongTotal = data.items.findIndex((item) => item.packing_lines?.some((line) => !QCPackingLineSchema.safeParse(line).success) || !matchesPackingTotal(item));
    if (wrongTotal >= 0) throw new ValidationError(QC_PACKING_TOTAL_MESSAGE, [{ path: ["items", wrongTotal, "packing_lines"], message: QC_PACKING_TOTAL_MESSAGE }]);
    const newFiles = checkArrivalFiles({ sj_files: data.sj_files ?? [], packing_list_files: data.packing_list_files }, { allowEmpty: true });
    const identity = await findIncomingIdentity(prisma, slug);
    await assertReceiveCategory(identity.po_id, actor);
    const files = await readArrivalFiles(newFiles);
    const internalBatch = data.internal_batch_number?.trim();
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
            ...(internalBatch === undefined ? {} : { internal_batch_number: internalBatch }),
            // BR63: the mark joins the hash only when present, so an older request keeps its hash (L464).
            ...(data.sj_number_absent === true ? { sj_number_absent: true } : {}),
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
        // final-decision BR59 (flow.md → Internal batch number): after the version checks, so a stale request answers 409 first (AB28),
        // and before the shipment arrival and the number sequences. The Incoming stores the number before its lots (I19, I20).
        // Step 1 is the first check of the block, after the replay lookup, so a resend of a saved request still replays (L578).
        // BR63 (flow.md → SJ number of goods without a Surat Jalan): the mark on a stored SJ number is refused before the number check.
        const internalSjNumber = sjAbsentNumber(data, internalBatch, incoming.sj_number);
        const markedBatch = markedRowsBatch(data, internalBatch);
        if (internalBatch !== undefined) {
            assertBatchesApartFromInternal(data, internalBatch);
            await assertInternalBatchFree(tx, incoming.id, internalBatch);
            await storeInternalBatch(tx, incoming.id, internalBatch);
        }
        // BR15, BR16: the receive date is not before the ship date; the shipment ATA becomes the receive date. A later refusal rolls both back.
        if (shipment) await recordShipmentArrival(tx, { shipment, receivedOn: receivedOn.date, actorEmail: actor.email });
        // final-decision BR24: the SJ number, date, and file are required. The request values win, or the stored ones stay.
        // BR64, BR65: with the mark, the number is the internal number, and the date the stored one, else Tanggal terima.
        const sjNumber = internalSjNumber ?? (data.sj_number?.trim() || incoming.sj_number);
        const sjDate = internalSjNumber !== null
            ? incoming.sj_date ?? receivedOn.date
            : data.sj_date ? new Date(`${data.sj_date}T00:00:00.000Z`) : incoming.sj_date;
        if (!sjNumber || !sjDate) {
            throw sjRequired([...(sjNumber ? [] : [{ path: ["sj_number"], message: "Nomor SJ wajib diisi" }]), ...(sjDate ? [] : [{ path: ["sj_date"], message: "Tanggal SJ wajib diisi" }])]);
        }
        if (receivedOn.date < sjDate) {
            throw new BadRequestError("Tanggal terima tidak boleh sebelum tanggal SJ", "STOCK_DATE_INVALID");
        }
        // The SJ data and the new files are written under the incoming lock. The deferred trigger and the check below count the
        // stored and the new files together. The guard of I23 reads the old status, so the SJ data go in while it still waits.
        await tx.qCIncoming.update({ where: { id: incoming.id }, data: { sj_number: sjNumber, sj_date: sjDate, sj_document_required: true } });
        const attachments = stored.length === 0 ? [] : await createIncomingAttachments(tx, {
            incomingId: incoming.id,
            files: stored,
            // api.md: with the mark the title holds the Incoming number, so it stays right after a replacement of the SJ number.
            title: (file) => `${file.kind === "SURAT_JALAN" ? "Surat Jalan" : "Packing List"} ${internalSjNumber === null ? sjNumber : incoming.incoming_number}`,
            uploadedBy: actor.email,
        });
        if (await tx.qCAttachment.count({ where: { incoming_id: incoming.id, document_type: "PACKING_LIST", deleted_at: null } }) === 0) {
            const message = "File Packing List wajib dilampirkan";
            throw new ValidationError(message, [{ path: ["packing_list_files"], message }], 400, "QC_PACKING_LIST_REQUIRED");
        }
        // BR66: with the mark the Surat Jalan file is optional.
        if (internalSjNumber === null && await tx.qCAttachment.count({ where: { incoming_id: incoming.id, document_type: "SURAT_JALAN", deleted_at: null } }) === 0) {
            throw sjRequired([{ path: ["sj_files"], message: "File Surat Jalan wajib dilampirkan" }]);
        }

        const incomingItems = await tx.qCIncomingItem.findMany({
            where: { incoming_id: incoming.id },
            select: {
                id: true, po_item_id: true, rm_id: true, sj_qty: true, allocated_qty: true,
                destination_warehouse_id: true, destination_kind: true, po_item: { select: { slug: true } },
            },
        });
        const itemBySlug = new Map(incomingItems.map((item) => [item.po_item.slug, item]));
        if (data.items.some((row) => !itemBySlug.has(row.po_item_slug))) {
            throw quantityMismatch("Item penerimaan tidak terdapat pada Incoming ini");
        }
        // BR14: each row of a DIRECT receive has its own destination (QC change or stored). The goods go there with a Penyerahan.
        const destinations = incoming.coverage_rule === "DIRECT"
            ? await resolveReceiveDestinations(tx, data.items.map((row, index) => {
                const item = itemBySlug.get(row.po_item_slug)!;
                return {
                    po_item_slug: row.po_item_slug,
                    rm_id: item.rm_id,
                    stored_warehouse_id: item.destination_warehouse_id,
                    stored_kind: item.destination_kind,
                    requested_slug: row.destination_warehouse_slug,
                    index,
                };
            }))
            : null;
        if (destinations) {
            for (const row of data.items) assertFgWholeQuantities(destinations.get(row.po_item_slug)!.kind, [row.received_qty]);
        } else {
            assertFgWholeQuantities(incoming.destination_kind, data.items.map((row) => row.received_qty));
        }

        // BR26: each item compares with the quantity of its own shipment, never with the PO remainder. A surplus of another
        // shipment does not refuse these goods. An Incoming without a shipment compares with its allocation.
        // receive-quantity-difference BR1-BR3: any quantity saves; above the reference it needs a reason, and above 110% every
        // batch row of the PO item needs the confirmation. One 422 lists every item without it, before the receipt.
        const referenceOf = (item: (typeof incomingItems)[number]) => (shipment ? item.sj_qty : item.allocated_qty);
        const unconfirmed: Array<{ po_item_slug: string; reference_qty: number; received_qty: number }> = [];
        for (const item of incomingItems) {
            const rows = data.items.filter((row) => row.po_item_slug === item.po_item.slug);
            if (rows.length === 0) continue;
            const total = sumDecimal(rows, (row) => row.received_qty);
            const check = classifyOverReceipt(referenceOf(item), total, rows.every((row) => Boolean(row.over_receipt_reason?.trim())));
            if (check === "NO_REMAINING") throw quantityMismatch(`Item PO ${item.po_item.slug} tidak memiliki jumlah kiriman pada Incoming ini`);
            if (check === "REASON_REQUIRED") throw quantityMismatch(`Alasan kelebihan terima wajib diisi untuk item PO ${item.po_item.slug}`);
            if (check === "OVER_TOLERANCE" && !rows.every((row) => row.confirm_over_tolerance === true)) {
                unconfirmed.push({ po_item_slug: item.po_item.slug, reference_qty: referenceOf(item).toNumber(), received_qty: total.toNumber() });
            }
        }
        if (unconfirmed.length > 0) throw receiveConfirmationRequired(unconfirmed);

        // Document locks (receipt sequence, lot numbers), then the warehouse share lock and the ledger.
        const receiptNumber = await nextPurchaseReceiptNumber(tx, receivedOn.period);
        const lotCodes = await nextQcNumbers(tx, "LOT", data.items.length);
        if ((await lockStockWarehouse(tx, incoming.qc_warehouse_id)) !== "QC_INCOMING") throw invalidQcWarehouse();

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
        const postingGroupId = crypto.randomUUID();
        const rows = data.items.map((row, index) => {
            const item = itemBySlug.get(row.po_item_slug)!;
            return { row, item, lotId: crypto.randomUUID(), receiptItemId: crypto.randomUUID(), lotCode: lotCodes[index]! };
        });
        // lot-release BR1: every received row is HOLD in Gudang QC. Nothing posts in the RM or FG warehouse.
        const postings = await postStockEntries(tx, rows.map(({ row, item }) => ({
            entity_type: "RM" as const, entity_id: item.rm_id, location_id: incoming.qc_warehouse_id, stock_condition: "HOLD" as const,
            period_month: receivedOn.period, delta: row.received_qty,
        })), { posting_group_id: postingGroupId, actor: actor.email, reason: `QC receive ${receiptNumber}` });
        await tx.purchaseReceiptItem.createMany({
            data: rows.map(({ row, item, receiptItemId }, index) => ({
                id: receiptItemId,
                slug: `receipt-item-${crypto.randomUUID()}`,
                receipt_id: receiptId,
                po_id: po.id,
                po_item_id: item.po_item_id,
                type: "RECEIPT",
                qty: row.received_qty,
                missing_qty: 0,
                over_receipt_reason: row.over_receipt_reason?.trim() || null,
                stock_movement_id: postings[index]!.movement_id,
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
                rm_id: item.rm_id,
                qc_warehouse_id: incoming.qc_warehouse_id,
                stock_place: "QC_WAREHOUSE" as const,
                // BR14: a DIRECT lot keeps the destination of its row for its Penyerahan.
                destination_warehouse_id: destinations ? destinations.get(row.po_item_slug)!.warehouse_id : incoming.destination_warehouse_id,
                // BR56: a marked row has the internal number with the mark; I20 checks it against the Incoming row.
                supplier_batch: row.supplier_batch_absent ? markedBatch : row.supplier_batch?.trim() || null,
                supplier_batch_internal: row.supplier_batch_absent === true,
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
        // Receive consumes the allocation of every item; items that did not arrive return to the PO remainder.
        // receive-quantity-difference BR1: the same statement keeps the reference the check used, received or absent.
        const receivedByItem = incomingItems.map((item) => Prisma.sql`(${item.id}::uuid, ${sumDecimal(
            rows.filter((entry) => entry.item.id === item.id), (entry) => entry.row.received_qty,
        ).toFixed(2)}::numeric, ${referenceOf(item).toFixed(2)}::numeric)`);
        await tx.$executeRaw`
            UPDATE qc_incoming_items AS item
            SET allocated_qty = 0, received_qty = item.received_qty + received.qty, receive_reference_qty = received.reference,
                updated_at = NOW() AT TIME ZONE 'UTC'
            FROM (VALUES ${Prisma.join(receivedByItem)}) AS received(id, qty, reference)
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
            // I22: the mark goes in with the receipt and the new status (flow.md → SJ number of goods without a Surat Jalan).
            data: {
                status: "QUANTITY_CHECK", received_on: receivedOn.date, receipt_id: receiptId, version: { increment: 1 },
                ...(internalSjNumber === null ? {} : { sj_number_internal: true }),
            },
        });
        // receive-quantity-difference BR4, BR8: an item whose received total differs from its reference, an absent item
        // included, tells Purchasing once per recipient, in this transaction. A replay never reaches this line (BR6).
        const hasDifference = incomingItems.some((item) =>
            !sumDecimal(rows.filter((entry) => entry.item.id === item.id), (entry) => entry.row.received_qty).equals(referenceOf(item)));
        if (hasDifference) {
            const category = purchaseCategoryOf(po);
            await notifyAccounts(tx, {
                type: "QC_RECEIVE_DIFFERENCE", po_id: po.id, source: { receipt_id: receiptId }, category, ...qcDifferenceRecipients(category, actor),
            });
        }
        const status = await loadPurchaseOrderCoverageStatus(tx, po.id);
        const poUpdate = await tx.purchaseOrder.updateMany({
            where: { id: po.id, version: data.expected_po_version },
            data: { status, version: { increment: 1 }, updated_by: actor.email },
        });
        if (poUpdate.count !== 1) throw staleVersion();
        await writeAuditEvents(tx, [
            {
                event_type: "INCOMING_RECEIVED",
                owner: { incoming_id: incoming.id },
                actor,
                idempotency,
                posting_group_id: postingGroupId,
                source_type: "PURCHASE_RECEIPT",
                source_id: receiptId,
                payload: {
                    receipt_number: receiptNumber,
                    received_on: receivedOn.value,
                    items: receiveItemsHash(data.items),
                    ...(internalBatch === undefined ? {} : { internal_batch_number: internalBatch }),
                    // AB1: the audit row keeps the SJ data and the type of each new file.
                    sj_number: sjNumber,
                    sj_date: sjDate?.toISOString().slice(0, 10) ?? null,
                    ...(internalSjNumber === null ? {} : { sj_number_internal: true }),
                    attachments: attachments.map((file) => ({ slug: file.slug, document_type: file.document_type })),
                },
            },
        ]);
        return storeResult(tx, idempotency, incoming.id);
    }, TX_OPTIONS)).catch(async (error: unknown) => {
        await discardArrivalObjects(storedKeys);
        throw error;
    });
    // A replay returns the first result, so the objects that this request stored are not used (api.md step 7).
    if (result.replayed) await discardArrivalObjects(storedKeys);
    return result;
};

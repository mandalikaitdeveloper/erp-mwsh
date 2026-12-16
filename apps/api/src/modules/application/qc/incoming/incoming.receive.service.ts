import { Prisma } from "@prisma/client";
import type { ResponsePurchaseTrackingDestinationWarehouseListDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import prisma from "../../../../config/prisma.js";
import { BadRequestError, ValidationError } from "../../../../lib/errors.js";
import { lockStockWarehouse, postStockEntries } from "../../../../lib/stock-ledger.js";
import { loadPurchaseOrderCoverageStatus, loadSupplierCoverageForItems, nextPurchaseReceiptNumber } from "../../purchase/internal/purchase.coverage.shared.js";
import { classifyOverReceipt } from "../../purchase/internal/purchase.coverage.utils.js";
import { listDestinationWarehouseOptions } from "../internal/destination-warehouse.shared.js";
import {
    assertFgWholeQuantities,
    assertPurchaseCategory,
    findQcReplay,
    nextQcNumbers,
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
import { resolvePairedFgs } from "../internal/fg-pair.shared.js";
import {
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
    checkReceiveSjFiles,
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
    }>;
    /** The SJ number and SJ date of the receive (BR4). A missing value keeps the stored one (N2). */
    sj_number?: string | undefined;
    sj_date?: string | undefined;
    /** New Surat Jalan files of the receive (BR3, multipart part `sj_files`). */
    sj_files?: File[] | undefined;
};

// FS01-B1 (BR14): the destination select of Terima Fisik. The same list as the Tandai Tiba lookup, read through the shared helper.
export const listDestinationWarehouses = (): Promise<ResponsePurchaseTrackingDestinationWarehouseListDTO> =>
    listDestinationWarehouseOptions(prisma);

// ─── Receive into QC HOLD (Q05) ──────────────────────────────────────────────
// S11: the QC destination of a row joins the hash only when the request sends it, so a key of an old request keeps its hash.
const receiveItemsHash = (items: ReceiveIncomingInput["items"]) =>
    items.map((item) => ({
        po_item_slug: item.po_item_slug,
        received_qty: new Prisma.Decimal(item.received_qty).toFixed(2),
        over_receipt_reason: item.over_receipt_reason?.trim() || null,
        supplier_batch: item.supplier_batch?.trim() || null,
        ...(item.destination_warehouse_slug === undefined ? {} : { destination_warehouse_slug: item.destination_warehouse_slug }),
    })).sort((left, right) => `${left.po_item_slug}|${left.supplier_batch ?? ""}`.localeCompare(`${right.po_item_slug}|${right.supplier_batch ?? ""}`));

/**
 * Receives the physical arrival into HOLD at the QC warehouse in one transaction: the PO receipt
 * (warehouse = QC warehouse, receipt_date = received_on), one lot and one receipt item per received row,
 * the HOLD posting, the consumed allocation, the PO status, and the audit event. The PO destination stays RM.
 */
/** The SJ fields and the SHA-256 of each new file join the hash only when the request sends them (S11, L464). */
const receiveSjHash = (data: ReceiveIncomingInput, files: readonly ArrivalFile[]) =>
    data.sj_number === undefined && data.sj_date === undefined && files.length === 0
        ? {}
        : { sj_number: data.sj_number?.trim() ?? null, sj_date: data.sj_date ?? null, sj_files: arrivalFilesHash(files) };

/** The PO category grant of the receive, checked before any file is read (api.md → Receive request, step 2). */
async function assertReceiveCategory(poId: string, actor: QCActor): Promise<void> {
    const po = await prisma.purchaseOrder.findUnique({ where: { id: poId }, select: { supplier: { select: { is_fragrance: true, source: true } } } });
    if (!po) throw qcNotFound("PO tidak ditemukan");
    assertPurchaseCategory(actor, po.supplier, "receive");
}

export const receive = async (slug: string, data: ReceiveIncomingInput, actor: QCActor): Promise<IncomingResult> => {
    // api.md → Receive request, steps 1–7: counts and sizes, grants, read and hash, replay, store, transaction, discard.
    const sjFiles = checkReceiveSjFiles(data.sj_files ?? []);
    const identity = await findIncomingIdentity(prisma, slug);
    await assertReceiveCategory(identity.po_id, actor);
    const files = await readArrivalFiles(sjFiles);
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
            ...receiveSjHash(data, files),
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
        assertReceivablePo(po);
        // BR15, BR16: the receive date is not before the ship date; the shipment ATA becomes the receive date. A later refusal rolls both back.
        if (shipment) await recordShipmentArrival(tx, { shipment, receivedOn: receivedOn.date, actorEmail: actor.email });
        // BR3, BR4: the effective SJ number and date are the request values, or the stored ones when the request omits them.
        const sjNumber = (data.sj_number ?? incoming.sj_number ?? "").trim();
        if (!sjNumber) throw new ValidationError("Nomor SJ wajib diisi", [{ path: ["sj_number"], message: "Nomor SJ wajib diisi" }]);
        const sjDate = data.sj_date ? new Date(`${data.sj_date}T00:00:00.000Z`) : incoming.sj_date;
        if (!sjDate) throw new ValidationError("Tanggal SJ wajib diisi", [{ path: ["sj_date"], message: "Tanggal SJ wajib diisi" }]);
        if (receivedOn.date < sjDate) {
            throw new BadRequestError("Tanggal terima tidak boleh sebelum tanggal SJ", "STOCK_DATE_INVALID");
        }
        // BR3, BR9: the SJ data and the new files are written under the incoming lock. The deferred trigger and the
        // check below count the stored and the new Surat Jalan files together.
        await tx.qCIncoming.update({ where: { id: incoming.id }, data: { sj_number: sjNumber, sj_date: sjDate, sj_document_required: true } });
        const sjAttachments = stored.length === 0 ? [] : await createIncomingAttachments(tx, {
            incomingId: incoming.id,
            files: stored,
            title: () => `Surat Jalan ${sjNumber}`,
            uploadedBy: actor.email,
        });
        const activeSj = await tx.qCAttachment.count({ where: { incoming_id: incoming.id, document_type: "SURAT_JALAN", deleted_at: null } });
        if (activeSj === 0) {
            const message = "File Surat Jalan wajib dilampirkan";
            throw new ValidationError(message, [{ path: ["sj_files"], message }], 400, "QC_SJ_DOCUMENT_REQUIRED");
        }

        const incomingItems = await tx.qCIncomingItem.findMany({
            where: { incoming_id: incoming.id },
            select: {
                id: true, po_item_id: true, rm_id: true, allocated_qty: true, received_qty: true,
                destination_warehouse_id: true, destination_kind: true, po_item: { select: { slug: true } },
            },
        });
        const itemBySlug = new Map(incomingItems.map((item) => [item.po_item.slug, item]));
        if (data.items.some((row) => !itemBySlug.has(row.po_item_slug))) {
            throw quantityMismatch("Item penerimaan tidak terdapat pada Incoming ini");
        }
        // BR14, BR15: a DIRECT receive posts each row on its own destination (QC change or stored). Other incomings keep HOLD.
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

        // Over-receipt guard per PO item: remaining = supplier open − allocations of other active Incoming − received
        // but not counted quantity of COUNT lots (BR5). The physical receipt of a COUNT incoming adds no coverage (BR3).
        const coverage = new Map((await loadSupplierCoverageForItems(tx, incomingItems.map((item) => item.po_item_id))).map((row) => [row.po_item_id, row]));
        for (const item of incomingItems) {
            const rows = data.items.filter((row) => row.po_item_slug === item.po_item.slug);
            if (rows.length === 0) continue;
            const line = coverage.get(item.po_item_id);
            const remaining = (line?.open_qty ?? new Prisma.Decimal(0))
                .minus((line?.active_incoming_qty ?? new Prisma.Decimal(0)).minus(item.allocated_qty))
                .minus(line?.uncounted_received_qty ?? 0);
            const total = sumDecimal(rows, (row) => row.received_qty);
            const check = classifyOverReceipt(remaining, total, rows.every((row) => Boolean(row.over_receipt_reason?.trim())));
            if (check === "NO_REMAINING") throw quantityMismatch(`Item PO ${item.po_item.slug} sudah tidak memiliki sisa yang dapat diterima`);
            if (check === "REASON_REQUIRED") throw quantityMismatch(`Alasan over-receipt wajib diisi untuk item PO ${item.po_item.slug}`);
            if (check === "OVER_TOLERANCE") throw quantityMismatch(`Qty over-receipt item PO ${item.po_item.slug} melebihi toleransi 10%`);
        }

        // Document locks (receipt sequence, lot numbers), then the warehouse share lock and the ledger.
        const receiptNumber = await nextPurchaseReceiptNumber(tx, receivedOn.period);
        const lotCodes = await nextQcNumbers(tx, "LOT", data.items.length);
        // A DIRECT receive posts no stock on the QC warehouse (BR15); its destinations are locked above.
        if (!destinations && (await lockStockWarehouse(tx, incoming.qc_warehouse_id)) !== "QC_INCOMING") throw invalidQcWarehouse();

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
        // Entity of a DIRECT posting: the RM, or the paired FG of the RM at an FG destination (BR15, 1:1).
        const pairedFgs = destinations
            ? await resolvePairedFgs(tx, rows.filter(({ row }) => destinations.get(row.po_item_slug)!.kind === "FG").map(({ item }) => item.rm_id))
            : new Map<string, string>();
        const postings = await postStockEntries(tx, rows.map(({ row, item }) => {
            const destination = destinations?.get(row.po_item_slug);
            if (!destination) {
                return { entity_type: "RM" as const, entity_id: item.rm_id, location_id: incoming.qc_warehouse_id, stock_condition: "HOLD" as const, period_month: receivedOn.period, delta: row.received_qty };
            }
            const fg = destination.kind === "FG";
            return {
                entity_type: fg ? ("FG" as const) : ("RM" as const),
                entity_id: fg ? pairedFgs.get(item.rm_id)! : item.rm_id,
                location_id: destination.warehouse_id,
                stock_condition: "GOOD" as const,
                period_month: receivedOn.period,
                delta: row.received_qty,
            };
        }), { posting_group_id: postingGroupId, actor: actor.email, reason: `QC receive ${receiptNumber}` });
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
                // BR14: a DIRECT lot keeps the destination of its row; `hold_qty` still waits for the QC decision (N7).
                destination_warehouse_id: destinations ? destinations.get(row.po_item_slug)!.warehouse_id : incoming.destination_warehouse_id,
                supplier_batch: row.supplier_batch?.trim() || null,
                receipt_item_id: receiptItemId,
                received_qty: row.received_qty,
                accepted_qty: row.received_qty,
                hold_qty: row.received_qty,
            })),
        });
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
                    // AB1: the audit row keeps the SJ data and the type of each new file.
                    sj_number: sjNumber,
                    sj_date: sjDate.toISOString().slice(0, 10),
                    sj_attachments: sjAttachments.map((file) => ({ slug: file.slug, document_type: file.document_type })),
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

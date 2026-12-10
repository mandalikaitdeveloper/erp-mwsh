import { Prisma, type PurchaseOrderStatus, type QCIncomingStatus } from "@prisma/client";
import { BadRequestError, ValidationError } from "../../../../../lib/errors.js";
import { lockStockWarehouse } from "../../../../../lib/stock-ledger.js";
import { arrivalRoomQty, loadSupplierCoverageForItems } from "../../../purchase/internal/purchase.coverage.shared.js";
import {
    nextQcNumbers,
    qcNotFound,
    stateInvalid,
    toQcAttachment,
    toQcResultJson,
    toQty,
    writeAuditEvents,
    type QCActor,
    type QCClient,
} from "../../internal/qc.shared.js";
import type { StoredArrivalFile } from "./incoming-arrival-files.shared.js";

// Internal primitive of the QC Incoming aggregate for the Tracking arrival (receipt flow N4, A02). The arrival
// (purchase) creates its QC incoming inside its own transaction through `createArrivalIncoming`; a QC cancel of that
// incoming reopens the shipment through `reopenArrivalShipment`. The PO lock helpers sit here because the incoming
// service shares them. Lock order: PO row, the shipment, then the incoming (plan N2, flow.md Locking D14).

// ─── PO lock and resolution (shared with incoming.service.ts) ────────────────
export type LockedPo = {
    id: string;
    slug: string;
    status: PurchaseOrderStatus;
    version: number;
    source: "LOCAL" | "IMPORT";
    is_fragrance: boolean;
    supplier_deleted_at: Date | null;
};

export async function lockPurchaseOrder(tx: QCClient, poId: string): Promise<LockedPo> {
    const [row] = await tx.$queryRaw<LockedPo[]>`
        SELECT po.id, po.slug, po.status, po.version,
            supplier.source, supplier.is_fragrance, supplier.deleted_at AS supplier_deleted_at
        FROM purchase_orders po
        JOIN suppliers supplier ON supplier.id = po.supplier_id
        WHERE po.id = ${poId}
        FOR UPDATE OF po, supplier
    `;
    if (!row) throw qcNotFound("PO tidak ditemukan");
    return row;
}

const RECEIVABLE_PO_STATUSES: readonly PurchaseOrderStatus[] = ["ORDERED", "PARTIALLY_RECEIVED"];

export function assertReceivablePo(po: LockedPo): void {
    if (!RECEIVABLE_PO_STATUSES.includes(po.status)) throw stateInvalid("Status PO tidak dapat menerima kedatangan");
    if (po.supplier_deleted_at !== null) throw stateInvalid("Supplier PO sudah tidak aktif");
}

export const invalidQcWarehouse = () => new BadRequestError("Gudang penerimaan wajib gudang QC_INCOMING bertipe RAW_MATERIAL", "WAREHOUSE_STOCK_ROLE_INVALID");

export type ResolvedPoItem = { id: string; slug: string; rm_id: string; rm_uom_snapshot: string | null; rm_code_snapshot: string | null; rm_name_snapshot: string };

export async function resolvePoItems(tx: QCClient, poId: string, slugs: readonly string[]): Promise<ResolvedPoItem[]> {
    const items = await tx.purchaseOrderItem.findMany({
        where: { po_id: poId, slug: { in: [...slugs] } },
        select: { id: true, slug: true, rm_id: true, rm_uom_snapshot: true, rm_code_snapshot: true, rm_name_snapshot: true, rm: { select: { deleted_at: true } } },
    });
    if (items.length !== new Set(slugs).size) throw qcNotFound("Item PO tidak ditemukan pada PO ini");
    if (items.some((item) => item.rm.deleted_at !== null)) throw stateInvalid("Raw Material PO sudah tidak aktif");
    return items.map(({ id, slug, rm_id, rm_uom_snapshot, rm_code_snapshot, rm_name_snapshot }) => ({ id, slug, rm_id, rm_uom_snapshot, rm_code_snapshot, rm_name_snapshot }));
}

// ─── Shipment lock ───────────────────────────────────────────────────────────
export type LockedArrivalShipment = {
    id: string;
    slug: string;
    po_id: string;
    reference: string | null;
    shipped_on: Date | null;
    arrived_on: Date | null;
    revision: number;
};

/** Locks one Tracking shipment row. The caller holds the PO lock first. */
export async function lockArrivalShipment(tx: QCClient, shipmentId: string): Promise<LockedArrivalShipment> {
    const [row] = await tx.$queryRaw<LockedArrivalShipment[]>`
        SELECT id, slug, po_id, reference, shipped_on, arrived_on, revision
        FROM purchase_tracking_shipments WHERE id = ${shipmentId} FOR UPDATE
    `;
    if (!row) throw qcNotFound("Pengiriman tidak ditemukan");
    return row;
}

// ─── Arrival ─────────────────────────────────────────────────────────────────
export const ARRIVAL_ERROR_CODE = {
    ROOM_EXCEEDED: "ARRIVAL_ROOM_EXCEEDED",
} as const;

export type ArrivalIncomingInput = {
    poId: string;
    shipment: Pick<LockedArrivalShipment, "id" | "slug" | "reference">;
    items: ReadonlyArray<{ po_item_slug: string; quantity: Prisma.Decimal }>;
    qc_warehouse_slug: string;
    /** The SJ number, or null when the arrival has none (BR2). */
    sj_number: string | null;
    /** The SJ date (YYYY-MM-DD), or null when the arrival has none (BR2). */
    sj_date: string | null;
    notes?: string | undefined;
    /** The ship date (YYYY-MM-DD) that the arrival itself set, or null when the shipment already had one. */
    shipped_on_set: string | null;
    actor: Pick<QCActor, "id" | "email">;
    /** Chosen before the transaction: the object keys of the files carry it (N10). */
    incomingId: string;
    /** The stored objects of the request, one Surat Jalan file at least (BR1). */
    files: readonly StoredArrivalFile[];
};

export type ArrivalIncoming = { id: string; slug: string; incoming_number: string; status: QCIncomingStatus };

/** The QC warehouse of an arrival, under the share lock: an active RAW_MATERIAL warehouse with the QC_INCOMING role. */
async function resolveArrivalQcWarehouse(tx: QCClient, slug: string): Promise<string> {
    const found = await tx.warehouse.findUnique({ where: { slug }, select: { id: true } });
    if (!found) throw qcNotFound("Gudang QC tidak ditemukan");
    await lockStockWarehouse(tx, found.id);
    const row = await tx.warehouse.findUnique({ where: { id: found.id }, select: { id: true, type: true, stock_role: true, deleted_at: true } });
    if (!row || row.deleted_at !== null) throw qcNotFound("Gudang QC tidak ditemukan");
    if (row.stock_role !== "QC_INCOMING" || !row.type.includes("RAW_MATERIAL")) {
        throw new ValidationError(invalidQcWarehouse().message, undefined, 422, "WAREHOUSE_STOCK_ROLE_INVALID");
    }
    return row.id;
}

/**
 * Arrival room per PO item: supplier open minus the active arrivals minus the received but not yet counted quantity
 * of COUNT lots (BR5). A quantity above the room is refused, never clamped (AC6).
 */
async function assertArrivalRoom(tx: QCClient, items: readonly ResolvedPoItem[], requested: ReadonlyMap<string, Prisma.Decimal>): Promise<void> {
    const coverage = new Map((await loadSupplierCoverageForItems(tx, items.map((item) => item.id))).map((row) => [row.po_item_id, row]));
    for (const item of items) {
        const room = arrivalRoomQty(coverage.get(item.id));
        if (requested.get(item.slug)!.greaterThan(room)) {
            throw new ValidationError(
                `Kuantitas ${item.rm_name_snapshot}${item.rm_code_snapshot ? ` (${item.rm_code_snapshot})` : ""} melebihi sisa yang dapat tiba (${toQty(room)})`,
                { po_item_slug: item.slug, room_qty: toQty(room) },
                422,
                ARRIVAL_ERROR_CODE.ROOM_EXCEEDED,
            );
        }
    }
}

/**
 * Inserts the stored files of one incoming as attachment rows in one statement (no N+1). The title comes from the
 * caller. Each file gets a later created_at, so the detail lists the files in upload order. Used by the arrival and by
 * the receive (plan N2).
 */
export async function createIncomingAttachments(
    tx: QCClient,
    input: { incomingId: string; files: readonly StoredArrivalFile[]; title: (file: StoredArrivalFile) => string; uploadedBy: string },
) {
    const uploadedAt = Date.now();
    return tx.qCAttachment.createManyAndReturn({
        data: input.files.map((item, index) => ({
            slug: `qcat-${crypto.randomUUID()}`,
            owner_type: "INCOMING" as const,
            incoming_id: input.incomingId,
            document_type: item.kind,
            title: input.title(item).slice(0, 120),
            file_key: item.key,
            original_name: item.name.slice(0, 255),
            mime_type: item.mime,
            size_bytes: item.size,
            uploaded_by: input.uploadedBy,
            // The incoming operation owns the replay; this key is never used again by the upload route.
            idempotency_key: crypto.randomUUID(),
            request_hash: item.sha256,
            created_at: new Date(uploadedAt + index),
        })),
    });
}

/**
 * Creates the QC incoming of one Tracking arrival: SJ qty and allocation equal the shipment quantity, no destination
 * (BR7), linked to the shipment (BR9). The caller holds the PO and shipment locks and writes the tracking rows.
 */
export async function createArrivalIncoming(tx: QCClient, input: ArrivalIncomingInput): Promise<ArrivalIncoming> {
    const po = await lockPurchaseOrder(tx, input.poId);
    assertReceivablePo(po);
    const items = await resolvePoItems(tx, po.id, input.items.map((item) => item.po_item_slug));
    const requested = new Map(input.items.map((item) => [item.po_item_slug, item.quantity]));
    const [incomingNumber] = await nextQcNumbers(tx, "QCI");
    const qcWarehouseId = await resolveArrivalQcWarehouse(tx, input.qc_warehouse_slug);
    await assertArrivalRoom(tx, items, requested);

    const sjNumber = input.sj_number?.trim() || null;
    const incoming = await tx.qCIncoming.create({
        data: {
            id: input.incomingId,
            slug: `qci-${crypto.randomUUID()}`,
            incoming_number: incomingNumber!,
            po_id: po.id,
            tracking_shipment_id: input.shipment.id,
            qc_warehouse_id: qcWarehouseId,
            sj_number: sjNumber,
            sj_date: input.sj_date ? new Date(`${input.sj_date}T00:00:00.000Z`) : null,
            notes: input.notes?.trim() || null,
            // BR1 at the database: the deferred trigger of the migration refuses a commit without an active Surat Jalan file (D13).
            sj_document_required: true,
            created_by: input.actor.email,
            created_by_id: input.actor.id,
        },
        select: { id: true, slug: true, incoming_number: true, status: true },
    });
    await tx.qCIncomingItem.createMany({
        data: items.map((item) => ({
            slug: `qcii-${crypto.randomUUID()}`,
            incoming_id: incoming.id,
            po_id: po.id,
            po_item_id: item.id,
            rm_id: item.rm_id,
            uom_snapshot: item.rm_uom_snapshot,
            sj_qty: requested.get(item.slug)!,
            allocated_qty: requested.get(item.slug)!,
        })),
    });
    const attachments = await createIncomingAttachments(tx, {
        incomingId: incoming.id,
        files: input.files,
        // api.md: the SJ number names the file; without one, the incoming number does.
        title: (item) => `${item.kind === "SURAT_JALAN" ? "Surat Jalan" : "Packing List"} ${sjNumber ?? incomingNumber!}`,
        uploadedBy: input.actor.email,
    });
    await writeAuditEvents(tx, [
        {
            event_type: "INCOMING_CREATED",
            owner: { incoming_id: incoming.id },
            actor: input.actor,
            payload: {
                po_slug: po.slug,
                sj_number: sjNumber,
                shipment_slug: input.shipment.slug,
                shipment_reference: input.shipment.reference,
                shipped_on_set: input.shipped_on_set,
                items: input.items.map((item) => ({ po_item_slug: item.po_item_slug, sj_qty: item.quantity.toFixed(2) })),
            },
        },
        ...attachments.map((attachment) => ({
            event_type: "ATTACHMENT_ADDED" as const,
            owner: { incoming_id: incoming.id },
            actor: input.actor,
            source_type: "QC_ATTACHMENT",
            source_id: attachment.id,
            payload: { title: attachment.title, mime_type: attachment.mime_type, size_bytes: attachment.size_bytes, result: toQcResultJson(toQcAttachment(attachment)) },
        })),
    ]);
    return incoming;
}

// ─── Cancel reopens the shipment ─────────────────────────────────────────────
const dayText = (value: Date | null): string | null => (value ? value.toISOString().slice(0, 10) : null);

/**
 * A QC cancel of an arrival incoming (AWAITING_RECEIPT only) clears the shipment arrival so it can arrive again (D1):
 * `arrived_on` always, `shipped_on` only when the arrival set it and nobody changed it since. The caller holds the PO,
 * shipment, and incoming locks, and unlinks the incoming (`tracking_shipment_id` null) in its own cancel update.
 * Returns the shipment reference for the audit event of the cancel.
 */
export async function reopenArrivalShipment(
    tx: QCClient,
    input: { incomingId: string; shipment: LockedArrivalShipment; actorEmail: string },
): Promise<{ shipment_slug: string; shipment_reference: string | null }> {
    const created = await tx.qCAuditEvent.findFirst({
        where: { incoming_id: input.incomingId, event_type: "INCOMING_CREATED" },
        orderBy: [{ created_at: "asc" }, { id: "asc" }],
        select: { payload: true },
    });
    const payload = created?.payload;
    const shippedOnSet = payload !== null && typeof payload === "object" && !Array.isArray(payload) ? payload.shipped_on_set : null;
    const clearShipped = typeof shippedOnSet === "string" && shippedOnSet === dayText(input.shipment.shipped_on);
    await tx.purchaseTrackingShipment.update({
        where: { id: input.shipment.id },
        data: {
            arrived_on: null,
            ...(clearShipped && { shipped_on: null }),
            revision: { increment: 1 },
            updated_by: input.actorEmail,
        },
    });
    return { shipment_slug: input.shipment.slug, shipment_reference: input.shipment.reference };
}

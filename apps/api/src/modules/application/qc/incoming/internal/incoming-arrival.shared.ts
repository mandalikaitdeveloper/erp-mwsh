import { Prisma, type ItemType, type PurchaseOrderStatus, type QCDestinationKind, type QCIncomingStatus } from "@prisma/client";
import { BadRequestError, ConflictError, ValidationError } from "../../../../../lib/errors.js";
import { lockItemStockWarehouse } from "../../../../../lib/item-stock-ledger.js";
import { findMainWarehouse } from "../../../../../lib/warehouse-destination.js";
import { loadSupplierCoverageForItems, shipmentRoomQty } from "../../../../../lib/purchase-coverage/coverage.js";
import {
    arrivalDocumentRequired,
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
// (purchase) creates its QC incoming inside its own transaction through `createArrivalIncoming`; the receive sets the
// ATA of the shipment through `recordShipmentArrival`. The PO lock helpers sit here because the incoming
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

/**
 * Locks the PO row with the supplier row first, each in its own statement (recommendation-approval flow.md → Lock order, item 4;
 * T32, N16, P2-R9-F1): the revise holds the supplier row before it asks for the PO row, so a writer that holds the PO row and then
 * asks for the supplier row would deadlock with it. The return value and the answers are those of the one-statement lock. The
 * supplier of a draft can change under the PO row lock, so the pair is taken again when the PO row names another supplier. The
 * same steps live in `lockPurchaseOrderSupplierFirst` of Purchase; QC has no import edge to that file (arch slices).
 */
export async function lockPurchaseOrder(tx: QCClient, poId: string): Promise<LockedPo> {
    for (let attempt = 0; attempt < 3; attempt += 1) {
        const [head] = await tx.$queryRaw<Array<{ supplier_id: number }>>`SELECT supplier_id FROM purchase_orders WHERE id = ${poId}`;
        if (!head) throw qcNotFound("PO tidak ditemukan");
        await tx.$queryRaw`SELECT id FROM suppliers WHERE id = ${head.supplier_id} FOR UPDATE`;
        const [row] = await tx.$queryRaw<Array<LockedPo & { locked_supplier_id: number }>>`
            SELECT po.id, po.slug, po.status, po.version,
                supplier.source, supplier.is_fragrance, supplier.deleted_at AS supplier_deleted_at, po.supplier_id AS locked_supplier_id
            FROM purchase_orders po
            JOIN suppliers supplier ON supplier.id = po.supplier_id
            WHERE po.id = ${poId}
            FOR UPDATE OF po
        `;
        if (!row) throw qcNotFound("PO tidak ditemukan");
        const { locked_supplier_id: lockedSupplierId, ...locked } = row;
        if (lockedSupplierId === head.supplier_id) return locked;
    }
    throw stateInvalid("Supplier PO berubah saat dikunci. Coba lagi.");
}

const RECEIVABLE_PO_STATUSES: readonly PurchaseOrderStatus[] = ["ORDERED", "PARTIALLY_RECEIVED"];

/**
 * Terima Fisik or a shipment edit of an existing Incoming: a count surplus of one shipment can complete the PO while
 * another shipment is on the way, and those goods still arrive (lot-inspection BR26). A new arrival needs an open PO.
 */
export const ARRIVED_GOODS_PO_STATUSES: readonly PurchaseOrderStatus[] = [...RECEIVABLE_PO_STATUSES, "RECEIVED"];

export function assertReceivablePo(po: LockedPo, allowed = RECEIVABLE_PO_STATUSES): void {
    if (!allowed.includes(po.status)) throw stateInvalid("Status PO tidak dapat menerima kedatangan");
    if (po.supplier_deleted_at !== null) throw stateInvalid("Supplier PO sudah tidak aktif");
}

export const invalidQcWarehouse = () => new BadRequestError("Gudang penerimaan wajib gudang QC_INCOMING bertipe RAW_MATERIAL", "WAREHOUSE_STOCK_ROLE_INVALID");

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
    /** The destination of every item (BR13): the main RM Warehouse, by slug. */
    destination_warehouse_slug: string;
    /** The FG option (BR13): an FG item line may name the main FG Warehouse. `index` is the request row, for the error path. */
    destination_overrides: ReadonlyArray<{ po_item_slug: string; destination_warehouse_slug: string; index?: number }>;
    /** The SJ number, or null when the arrival has none (BR2). */
    delivery_note_number: string | null;
    /** The SJ date (YYYY-MM-DD), or null when the arrival has none (BR2). */
    delivery_note_date: string | null;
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

type ArrivalDestination = { warehouse_id: string; kind: QCDestinationKind };

const destinationRefused = (path: Array<string | number>, message: string, code: string): ValidationError =>
    new ValidationError(message, [{ path, message }], 422, code);

/** BR34: the main Warehouse that a save needs has no holder. The save stores nothing. */
export const mainWarehouseNotSet = (): ConflictError => new ConflictError("Gudang utama belum diatur", "WAREHOUSE_MAIN_NOT_SET");

// ─── Item path: the QC Warehouse and the main destinations (S4-2b T8) ────────
/** What the arrival reads: the Warehouse rows, the PO lines, and (with the locks) the raw lock query. A plain `prisma` fits too. */
export type ArrivalReadClient = Pick<Prisma.TransactionClient, "warehouse" | "purchaseOrderItem" | "$queryRaw">;

export type ResolvedItemLine = {
    id: string;
    slug: string;
    item_id: string;
    item_type: ItemType;
    rm_uom_snapshot: string | null;
    rm_code_snapshot: string | null;
    rm_name_snapshot: string;
};

/** The item lines of a PO by slug (BR3: an old line is no line here). A slug outside the PO answers 404. */
export async function resolveItemLines(db: ArrivalReadClient, poId: string, slugs: readonly string[]): Promise<ResolvedItemLine[]> {
    const lines = await db.purchaseOrderItem.findMany({
        where: { po_id: poId, slug: { in: [...slugs] }, item_id: { not: null } },
        select: { id: true, slug: true, item_id: true, item_type: true, rm_uom_snapshot: true, rm_code_snapshot: true, rm_name_snapshot: true, item: { select: { deleted_at: true } } },
    });
    if (lines.length !== new Set(slugs).size) throw qcNotFound("Item PO tidak ditemukan pada PO ini");
    if (lines.some((line) => line.item !== null && line.item.deleted_at !== null)) throw stateInvalid("Item PO sudah tidak aktif");
    return lines.flatMap(({ item, ...line }) => (line.item_id === null || line.item_type === null ? [] : [{ ...line, item_id: line.item_id, item_type: line.item_type }]));
}

const findQcWarehouse = (db: Pick<ArrivalReadClient, "warehouse">) =>
    db.warehouse.findFirst({ where: { stock_role: "QC_INCOMING", deleted_at: null }, select: { id: true } });

/**
 * The QC Warehouse Q and the destination of every item (BR13, BR34, BR35). Q is the one live QC_INCOMING Warehouse (it holds RM and
 * FG items, BR36); a missing or trashed Q answers 404 QC_DOCUMENT_NOT_FOUND. The shipment destination must be the main RM holder, and
 * only an FG item line may name the main FG holder instead (its kind is FG; otherwise RM). A mark with no holder answers 409
 * WAREHOUSE_MAIN_NOT_SET; any other Warehouse answers 422 QC_DESTINATION_NOT_ALLOWED at the field. With `locks`, Q and the holders are
 * share-locked in id order, then read again under the locks, so a main mark move (FOR UPDATE) waits for the save, or the save waits
 * for the move and sees the new holder (L381, flow.md → Locks). Without it the call only reads: the pre-check of the save runs it
 * before any file is stored, and the transaction runs it again.
 */
export async function resolveItemArrivalDestinations(
    db: ArrivalReadClient,
    input: { items: readonly ResolvedItemLine[]; destinationSlug: string; overrides: ArrivalIncomingInput["destination_overrides"] },
    locks?: QCClient,
): Promise<{ qcWarehouseId: string; destinations: Map<string, ArrivalDestination> }> {
    const needsFg = input.overrides.length > 0;
    let qc = await findQcWarehouse(db);
    let rm = await findMainWarehouse(db, "RAW_MATERIAL");
    let fg = needsFg ? await findMainWarehouse(db, "FINISH_GOODS") : null;
    if (locks) {
        const ids = [...new Set([qc?.id, rm?.id, fg?.id].filter((id): id is string => id !== undefined))].sort();
        for (const id of ids) await lockItemStockWarehouse(locks, id);
        qc = await findQcWarehouse(locks);
        if (qc) await lockItemStockWarehouse(locks, qc.id);
        rm = await findMainWarehouse(locks, "RAW_MATERIAL", { lock: "share" });
        fg = needsFg ? await findMainWarehouse(locks, "FINISH_GOODS", { lock: "share" }) : null;
    }
    if (!qc) throw qcNotFound("Gudang QC tidak ditemukan");
    if (!rm) throw mainWarehouseNotSet();
    if (input.destinationSlug !== rm.slug) {
        throw destinationRefused(["destination_warehouse_slug"], "Gudang tujuan harus gudang utama RM", "QC_DESTINATION_NOT_ALLOWED");
    }
    const destinations = new Map<string, ArrivalDestination>(input.items.map((item) => [item.slug, { warehouse_id: rm.id, kind: "RM" }]));
    const itemBySlug = new Map(input.items.map((item) => [item.slug, item]));
    for (const [position, override] of input.overrides.entries()) {
        const index = override.index ?? position;
        const path = ["items", index, "destination_warehouse_slug"];
        const item = itemBySlug.get(override.po_item_slug);
        if (!item) throw destinationRefused(["items", index, "po_item_slug"], "Item PO tidak ada pada pengiriman ini", "QC_DESTINATION_NOT_ALLOWED");
        if (item.item_type !== "FG") throw destinationRefused(path, "Item ini bukan FG; tujuannya hanya gudang utama RM", "QC_DESTINATION_NOT_ALLOWED");
        if (!fg) throw mainWarehouseNotSet();
        if (override.destination_warehouse_slug !== fg.slug) throw destinationRefused(path, "Tujuan item FG harus gudang utama FG", "QC_DESTINATION_NOT_ALLOWED");
        destinations.set(item.slug, { warehouse_id: fg.id, kind: "FG" });
    }
    return { qcWarehouseId: qc.id, destinations };
}

/** One request row of `Terima Fisik`: the stored destination of its item and the QC change of BR13, when the row names one. */
export type ReceiveDestinationRow = {
    po_item_slug: string;
    item_type: ItemType;
    stored_warehouse_id: string | null;
    stored_kind: QCDestinationKind | null;
    requested_slug: string | undefined;
    // Index of the request row, for the error path `items.N.destination_warehouse_slug`.
    index: number;
};

/**
 * The QC Warehouse Q of the incoming and the destination of each received PO item (BR13, BR14, BR44, S4-2b T10). Q is
 * share-locked first and must hold the QC_INCOMING role; a Q in Trash passes here and the ledger refuses the posting with 400
 * STOCK_LOCATION_INVALID (BR35, AC47). A row without a change keeps its stored destination, even when the main mark moved
 * (BR44). A QC change names the main RM holder (any item) or the main FG holder (an FG item only); any other Warehouse, or a
 * type with no holder, answers 422 QC_DESTINATION_NOT_ALLOWED and never 409 WAREHOUSE_MAIN_NOT_SET (BR34). With a change, Q and
 * the holders are share-locked in id order and the holders are read again under the locks, so a main mark move (FOR UPDATE)
 * serializes with the receive (L381). Rows of one PO item must name one Warehouse.
 */
export async function resolveItemReceiveDestinations(
    tx: QCClient,
    qcWarehouseId: string,
    rows: readonly ReceiveDestinationRow[],
): Promise<Map<string, ArrivalDestination>> {
    const changes = rows.filter((row) => row.requested_slug !== undefined);
    let rm = null as Awaited<ReturnType<typeof findMainWarehouse>>;
    let fg = null as Awaited<ReturnType<typeof findMainWarehouse>>;
    if (changes.length > 0) {
        const read = [await findMainWarehouse(tx, "RAW_MATERIAL"), await findMainWarehouse(tx, "FINISH_GOODS")];
        const ids = [...new Set([qcWarehouseId, ...read.flatMap((holder) => (holder ? [holder.id] : []))])].sort();
        for (const id of ids) await lockItemStockWarehouse(tx, id);
        rm = await findMainWarehouse(tx, "RAW_MATERIAL", { lock: "share" });
        fg = await findMainWarehouse(tx, "FINISH_GOODS", { lock: "share" });
    }
    const qc = await lockItemStockWarehouse(tx, qcWarehouseId);
    if (!qc) throw qcNotFound("Gudang QC tidak ditemukan");
    if (qc.stock_role !== "QC_INCOMING") throw invalidQcWarehouse();
    const destinations = new Map<string, ArrivalDestination>();
    for (const row of rows) {
        const path = ["items", row.index, "destination_warehouse_slug"];
        let destination: ArrivalDestination;
        if (row.requested_slug === undefined) {
            // The arrival sets the destination of every item row (BR13); a missing value is a broken row, not a client error.
            if (row.stored_warehouse_id === null || row.stored_kind === null) throw new Error(`Item incoming row ${row.po_item_slug} has no destination warehouse`);
            destination = { warehouse_id: row.stored_warehouse_id, kind: row.stored_kind };
        } else if (rm !== null && row.requested_slug === rm.slug) {
            destination = { warehouse_id: rm.id, kind: "RM" };
        } else if (fg !== null && row.item_type === "FG" && row.requested_slug === fg.slug) {
            destination = { warehouse_id: fg.id, kind: "FG" };
        } else {
            throw destinationRefused(path, "Tujuan harus gudang utama RM, atau gudang utama FG untuk item FG", "QC_DESTINATION_NOT_ALLOWED");
        }
        const existing = destinations.get(row.po_item_slug);
        if (existing && existing.warehouse_id !== destination.warehouse_id) {
            throw destinationRefused(path, "Baris item yang sama harus memakai gudang tujuan yang sama", "QC_DESTINATION_NOT_ALLOWED");
        }
        destinations.set(row.po_item_slug, destination);
    }
    return destinations;
}

/**
 * Shipment room per PO item (lot-inspection BR27): the Incoming of a shipment accepts what the shipment save accepts. A
 * quantity above the room is refused, never clamped (AC6). `previous` holds the quantities of the edited Incoming by PO
 * item id: a kept or lowered quantity passes, as in the shipment save, also when a surplus took the Open quantity to 0.
 */
async function assertArrivalRoom(
    tx: QCClient,
    items: ReadonlyArray<Pick<ResolvedItemLine, "id" | "slug" | "rm_name_snapshot" | "rm_code_snapshot">>,
    requested: ReadonlyMap<string, Prisma.Decimal>,
    previous: ReadonlyMap<string, Prisma.Decimal> = new Map(),
): Promise<void> {
    const coverage = new Map((await loadSupplierCoverageForItems(tx, items.map((item) => item.id))).map((row) => [row.po_item_id, row]));
    for (const item of items) {
        const quantity = requested.get(item.slug)!;
        const before = previous.get(item.id);
        if (before && quantity.lessThanOrEqualTo(before)) continue;
        const room = shipmentRoomQty(coverage.get(item.id));
        if (quantity.greaterThan(room)) {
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
 * Writes the items of one arrival incoming: SJ quantity and allocation equal the shipment quantity (BR12, BR13). An item row names
 * its item and item type and keeps the line unit as the snapshot (BR27); it has no `rm_id`.
 */
async function writeIncomingItems(
    tx: QCClient,
    input: { incomingId: string; poId: string; items: readonly ResolvedItemLine[]; requested: ReadonlyMap<string, Prisma.Decimal>; destinations: ReadonlyMap<string, ArrivalDestination> },
): Promise<void> {
    await tx.qCIncomingItem.createMany({
        data: input.items.map((item) => {
            const destination = input.destinations.get(item.slug)!;
            return {
                slug: `qcii-${crypto.randomUUID()}`,
                incoming_id: input.incomingId,
                po_id: input.poId,
                po_item_id: item.id,
                item_id: item.item_id,
                item_type: item.item_type,
                uom_snapshot: item.rm_uom_snapshot,
                delivery_note_qty: input.requested.get(item.slug)!,
                allocated_qty: input.requested.get(item.slug)!,
                destination_warehouse_id: destination.warehouse_id,
                destination_kind: destination.kind,
            };
        }),
    });
}

/**
 * Creates the QC incoming of one Tracking arrival: SJ qty and allocation equal the shipment quantity, the destination of
 * every item (BR12, BR13), coverage rule DIRECT (part B), linked to the shipment (BR9). The caller holds the PO and
 * shipment locks and writes the tracking rows.
 */
export async function createArrivalIncoming(tx: QCClient, input: ArrivalIncomingInput): Promise<ArrivalIncoming> {
    const po = await lockPurchaseOrder(tx, input.poId);
    assertReceivablePo(po);
    const items = await resolveItemLines(tx, po.id, input.items.map((item) => item.po_item_slug));
    const requested = new Map(input.items.map((item) => [item.po_item_slug, item.quantity]));
    const [incomingNumber] = await nextQcNumbers(tx, "QCI");
    // Lock order (flow.md → Locks): PO, shipment, then the Warehouses Q and the main holders FOR SHARE in id order.
    const { qcWarehouseId, destinations } = await resolveItemArrivalDestinations(tx, {
        items,
        destinationSlug: input.destination_warehouse_slug,
        overrides: input.destination_overrides,
    }, tx);
    await assertArrivalRoom(tx, items, requested);

    const deliveryNoteNumber = input.delivery_note_number?.trim() || null;
    const incoming = await tx.qCIncoming.create({
        data: {
            id: input.incomingId,
            slug: `qci-${crypto.randomUUID()}`,
            incoming_number: incomingNumber!,
            po_id: po.id,
            tracking_shipment_id: input.shipment.id,
            qc_warehouse_id: qcWarehouseId,
            // Part B: the stock of a DIRECT arrival posts on the item destination at Terima Fisik (BR15).
            coverage_rule: "DIRECT",
            delivery_note_number: deliveryNoteNumber,
            delivery_note_date: input.delivery_note_date ? new Date(`${input.delivery_note_date}T00:00:00.000Z`) : null,
            notes: input.notes?.trim() || null,
            // BR1 at the database: the deferred trigger of the migration refuses a commit without an active Surat Jalan file (D13).
            delivery_note_document_required: true,
            created_by: input.actor.email,
            created_by_id: input.actor.id,
        },
        select: { id: true, slug: true, incoming_number: true, status: true },
    });
    await writeIncomingItems(tx, { incomingId: incoming.id, poId: po.id, items, requested, destinations });
    const attachments = await createIncomingAttachments(tx, {
        incomingId: incoming.id,
        files: input.files,
        // api.md: the SJ number names the file; without one, the incoming number does.
        title: (item) => `${item.kind === "DELIVERY_NOTE" ? "Surat Jalan" : "Packing List"} ${deliveryNoteNumber ?? incomingNumber!}`,
        uploadedBy: input.actor.email,
    });
    await writeAuditEvents(tx, [
        {
            event_type: "INCOMING_CREATED",
            owner: { incoming_id: incoming.id },
            actor: input.actor,
            payload: {
                po_slug: po.slug,
                delivery_note_number: deliveryNoteNumber,
                shipment_slug: input.shipment.slug,
                shipment_reference: input.shipment.reference,
                shipped_on_set: input.shipped_on_set,
                items: input.items.map((item) => ({ po_item_slug: item.po_item_slug, delivery_note_qty: item.quantity.toFixed(2) })),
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

/**
 * The QC incoming of a shipment save (shipment-arrival BR2, BR5, BR13). The caller holds the PO lock and the shipment
 * lock, in that order (flow.md → Lock order), and writes the shipment rows. Here the incoming row is locked last:
 * - no incoming yet: it is created (BR2) and needs at least one stored file;
 * - an AWAITING_RECEIPT incoming: its items, destinations, and SJ fields follow the shipment, the new files are added,
 *   and `version` goes up by one, so a receive that read the old version answers 409 STALE_VERSION;
 * - any other status: 400 QC_STATE_INVALID before any write (the shipment is posted, BR6).
 * The own quantity of the incoming leaves the room check: the items are replaced first, in the same transaction. A kept
 * or lowered quantity needs no room.
 */
export async function syncShipmentIncoming(tx: QCClient, input: ArrivalIncomingInput): Promise<{ incoming: ArrivalIncoming; created: boolean }> {
    const [existing] = await tx.$queryRaw<Array<{ id: string; status: QCIncomingStatus }>>`
        SELECT id, status FROM qc_incomings WHERE tracking_shipment_id = ${input.shipment.id} FOR UPDATE
    `;
    if (!existing) {
        if (input.files.length === 0) throw arrivalDocumentRequired();
        return { incoming: await createArrivalIncoming(tx, input), created: true };
    }
    if (existing.status !== "AWAITING_RECEIPT") throw stateInvalid("Incoming hanya dapat diubah sebelum diterima");

    const po = await lockPurchaseOrder(tx, input.poId);
    assertReceivablePo(po, ARRIVED_GOODS_PO_STATUSES);
    const items = await resolveItemLines(tx, po.id, input.items.map((item) => item.po_item_slug));
    const requested = new Map(input.items.map((item) => [item.po_item_slug, item.quantity]));
    // The destinations come first: a refusal leaves the stored items as they are.
    const { destinations } = await resolveItemArrivalDestinations(tx, {
        items,
        destinationSlug: input.destination_warehouse_slug,
        overrides: input.destination_overrides,
    }, tx);
    // No lot exists before the receive, so the item set is replaced (as the QC patch does). Done before the room
    // check, so the active quantity of this incoming does not count against itself.
    const previous = await tx.qCIncomingItem.findMany({ where: { incoming_id: existing.id }, select: { po_item_id: true, allocated_qty: true } });
    await tx.qCIncomingItem.deleteMany({ where: { incoming_id: existing.id } });
    await assertArrivalRoom(tx, items, requested, new Map(previous.map((row) => [row.po_item_id, row.allocated_qty])));
    await writeIncomingItems(tx, { incomingId: existing.id, poId: po.id, items, requested, destinations });

    const deliveryNoteNumber = input.delivery_note_number?.trim() || null;
    const incoming = await tx.qCIncoming.update({
        where: { id: existing.id },
        data: {
            delivery_note_number: deliveryNoteNumber,
            delivery_note_date: input.delivery_note_date ? new Date(`${input.delivery_note_date}T00:00:00.000Z`) : null,
            ...(input.notes !== undefined && { notes: input.notes.trim() || null }),
            version: { increment: 1 },
        },
        select: { id: true, slug: true, incoming_number: true, status: true },
    });
    const attachments = input.files.length === 0
        ? []
        : await createIncomingAttachments(tx, {
            incomingId: incoming.id,
            files: input.files,
            title: (item) => `${item.kind === "DELIVERY_NOTE" ? "Surat Jalan" : "Packing List"} ${deliveryNoteNumber ?? incoming.incoming_number}`,
            uploadedBy: input.actor.email,
        });
    await writeAuditEvents(tx, [
        {
            event_type: "INCOMING_UPDATED",
            owner: { incoming_id: incoming.id },
            actor: input.actor,
            payload: {
                po_slug: po.slug,
                delivery_note_number: deliveryNoteNumber,
                shipment_slug: input.shipment.slug,
                shipment_reference: input.shipment.reference,
                items: input.items.map((item) => ({ po_item_slug: item.po_item_slug, delivery_note_qty: item.quantity.toFixed(2) })),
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
    return { incoming, created: false };
}

// ─── Receive writes the ATA; QC change and cancel refuse a linked incoming ───
/** 409 for a QC `PATCH` or cancel of an incoming linked to a shipment: Purchasing changes it from PO Tracking (BR8, BR10, BR20). */
export const incomingFromShipment = () =>
    new ConflictError("Dokumen QC ini dibuat dari pengiriman PO Tracking. Ubah dari PO Tracking.", "INCOMING_FROM_SHIPMENT");

const dayText = (value: Date): string => value.toISOString().slice(0, 10);

/**
 * `Terima Fisik` of a shipment incoming (BR15, BR16): refuses a receive date before the ship date with a field error on
 * `received_on`, then sets the ATA of the shipment to the receive date. The caller holds the PO, shipment, and incoming
 * locks and runs this inside its receive transaction, so a later refusal rolls the ATA back.
 */
export async function recordShipmentArrival(
    tx: QCClient,
    input: { shipment: LockedArrivalShipment; receivedOn: Date; actorEmail: string },
): Promise<void> {
    const { shipment, receivedOn } = input;
    if (shipment.shipped_on !== null && receivedOn < shipment.shipped_on) {
        const message = `Tanggal terima tidak boleh sebelum tanggal kirim ${dayText(shipment.shipped_on)}.`;
        throw new ValidationError(message, [{ path: ["received_on"], message }]);
    }
    await tx.purchaseTrackingShipment.update({
        where: { id: shipment.id },
        data: { arrived_on: receivedOn, revision: { increment: 1 }, updated_by: input.actorEmail },
    });
}

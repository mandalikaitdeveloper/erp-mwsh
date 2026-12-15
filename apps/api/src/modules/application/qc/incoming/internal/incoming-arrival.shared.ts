import { Prisma, type ItemType, type PurchaseOrderStatus, type QCDestinationKind, type QCIncomingStatus } from "@prisma/client";
import { BadRequestError, ConflictError, ValidationError } from "../../../../../lib/errors.js";
import { lockItemStockWarehouse } from "../../../../../lib/item-stock-ledger.js";
import { lockStockWarehouse } from "../../../../../lib/stock-ledger.js";
import { findMainWarehouse, warehouseDestinationKind } from "../../../../../lib/warehouse-destination.js";
import { isActivePairFg } from "../../internal/destination-warehouse.shared.js";
import { arrivalRoomQty, loadSupplierCoverageForItems } from "../../../../../lib/purchase-coverage/coverage.js";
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
        // N4: the legacy arrival path serves old rows (rm_id set) only.
        where: { po_id: poId, slug: { in: [...slugs] }, rm_id: { not: null } },
        select: { id: true, slug: true, rm_id: true, rm_uom_snapshot: true, rm_code_snapshot: true, rm_name_snapshot: true, rm: { select: { deleted_at: true } } },
    });
    if (items.length !== new Set(slugs).size) throw qcNotFound("Item PO tidak ditemukan pada PO ini");
    if (items.some((item) => item.rm !== null && item.rm.deleted_at !== null)) throw stateInvalid("Raw Material PO sudah tidak aktif");
    return items.flatMap(({ id, slug, rm_id, rm_uom_snapshot, rm_code_snapshot, rm_name_snapshot }) => (
        rm_id === null ? [] : [{ id, slug, rm_id, rm_uom_snapshot, rm_code_snapshot, rm_name_snapshot }]
    ));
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
    /** The destination of every item (BR13): the main RM Warehouse, by slug. */
    destination_warehouse_slug: string;
    /** The FG option (BR13): an FG item line may name the main FG Warehouse. `index` is the request row, for the error path. */
    destination_overrides: ReadonlyArray<{ po_item_slug: string; destination_warehouse_slug: string; index?: number }>;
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

/** One request row of a DIRECT receive: its stored destination and the QC change of BR14, when the row names one. */
export type ReceiveDestinationRow = {
    po_item_slug: string;
    rm_id: string;
    stored_warehouse_id: string | null;
    stored_kind: QCDestinationKind | null;
    requested_slug: string | undefined;
    // Index of the request row, for the error path `items.N.destination_warehouse_slug`.
    index: number;
};

/**
 * The destination of each received PO item of a DIRECT receive (BR14, BR15, S10). A QC change names an active STANDARD
 * warehouse: RM for any item, FG only for a Kertas Tester item with an active FG pair. A row without a change keeps
 * its stored destination. The warehouses are share-locked in id order (D14), then read again under the locks. Rows of
 * one PO item must name one warehouse.
 */
export async function resolveReceiveDestinations(tx: QCClient, rows: readonly ReceiveDestinationRow[]): Promise<Map<string, ArrivalDestination>> {
    const slugs = [...new Set(rows.flatMap((row) => (row.requested_slug === undefined ? [] : [row.requested_slug])))];
    const idBySlug = new Map((await tx.warehouse.findMany({ where: { slug: { in: slugs } }, select: { id: true, slug: true } })).map((row) => [row.slug, row.id]));
    const warehouseIdOf = (row: ReceiveDestinationRow): string | null =>
        row.requested_slug === undefined ? row.stored_warehouse_id : idBySlug.get(row.requested_slug) ?? null;
    const ids = [...new Set(rows.flatMap((row) => { const id = warehouseIdOf(row); return id === null ? [] : [id]; }))].sort();
    for (const id of ids) await lockStockWarehouse(tx, id);
    const warehouses = new Map((await tx.warehouse.findMany({
        where: { id: { in: ids } },
        select: { id: true, type: true, stock_role: true, deleted_at: true },
    })).map((row) => [row.id, row]));
    const rms = await tx.rawMaterial.findMany({
        where: { id: { in: [...new Set(rows.map((row) => row.rm_id))] } },
        select: { id: true, paired_fg_id: true, paired_fg: { select: { status: true, deleted_at: true } } },
    });
    const pairedRmIds = new Set(rms.filter((rm) => rm.paired_fg_id !== null && isActivePairFg(rm.paired_fg)).map((rm) => rm.id));
    const destinations = new Map<string, ArrivalDestination>();
    for (const row of rows) {
        const path = ["items", row.index, "destination_warehouse_slug"];
        const warehouseId = warehouseIdOf(row);
        const warehouse = warehouseId === null ? undefined : warehouses.get(warehouseId);
        const kind = warehouse ? warehouseDestinationKind(warehouse) : null;
        if (!warehouse || kind === null) {
            throw destinationRefused(path, "Gudang tujuan harus gudang STANDARD aktif (tipe RAW_MATERIAL atau FINISH_GOODS)", "WAREHOUSE_STOCK_ROLE_INVALID");
        }
        // beb-s2 (D14): a row without a QC change keeps its stored kind. A warehouse that changed its type since the
        // arrival is refused, so the lot never posts on another kind than the arrival chose.
        if (row.requested_slug === undefined && kind !== row.stored_kind) {
            throw destinationRefused(path, "Tipe gudang tujuan berubah sejak kedatangan; pilih gudang tujuan lagi", "WAREHOUSE_STOCK_ROLE_INVALID");
        }
        if (kind === "FG" && !pairedRmIds.has(row.rm_id)) {
            throw destinationRefused(path, "Gudang FG hanya untuk RM Kertas Tester dengan FG pasangan aktif", "QC_DESTINATION_NOT_ALLOWED");
        }
        const existing = destinations.get(row.po_item_slug);
        if (existing && existing.warehouse_id !== warehouse.id) {
            throw destinationRefused(path, "Baris item yang sama harus memakai gudang tujuan yang sama", "QC_DESTINATION_NOT_ALLOWED");
        }
        destinations.set(row.po_item_slug, { warehouse_id: warehouse.id, kind });
    }
    return destinations;
}

/**
 * Arrival room per PO item: supplier open minus the active arrivals minus the received but not yet counted quantity
 * of COUNT lots (BR5). A quantity above the room is refused, never clamped (AC6).
 */
async function assertArrivalRoom(
    tx: QCClient,
    items: ReadonlyArray<Pick<ResolvedPoItem, "id" | "slug" | "rm_name_snapshot" | "rm_code_snapshot">>,
    requested: ReadonlyMap<string, Prisma.Decimal>,
): Promise<void> {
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
                sj_qty: input.requested.get(item.slug)!,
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

    const sjNumber = input.sj_number?.trim() || null;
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
    await writeIncomingItems(tx, { incomingId: incoming.id, poId: po.id, items, requested, destinations });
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

/**
 * The QC incoming of a shipment save (shipment-arrival BR2, BR5, BR13). The caller holds the PO lock and the shipment
 * lock, in that order (flow.md → Lock order), and writes the shipment rows. Here the incoming row is locked last:
 * - no incoming yet: it is created (BR2) and needs at least one stored file;
 * - an AWAITING_RECEIPT incoming: its items, destinations, and SJ fields follow the shipment, the new files are added,
 *   and `version` goes up by one, so a receive that read the old version answers 409 STALE_VERSION;
 * - any other status: 400 QC_STATE_INVALID before any write (the shipment is posted, BR6).
 * The own quantity of the incoming leaves the room check: the items are replaced first, in the same transaction.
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
    assertReceivablePo(po);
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
    await tx.qCIncomingItem.deleteMany({ where: { incoming_id: existing.id } });
    await assertArrivalRoom(tx, items, requested);
    await writeIncomingItems(tx, { incomingId: existing.id, poId: po.id, items, requested, destinations });

    const sjNumber = input.sj_number?.trim() || null;
    const incoming = await tx.qCIncoming.update({
        where: { id: existing.id },
        data: {
            sj_number: sjNumber,
            sj_date: input.sj_date ? new Date(`${input.sj_date}T00:00:00.000Z`) : null,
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
            title: (item) => `${item.kind === "SURAT_JALAN" ? "Surat Jalan" : "Packing List"} ${sjNumber ?? incoming.incoming_number}`,
            uploadedBy: input.actor.email,
        });
    await writeAuditEvents(tx, [
        {
            event_type: "INCOMING_UPDATED",
            owner: { incoming_id: incoming.id },
            actor: input.actor,
            payload: {
                po_slug: po.slug,
                sj_number: sjNumber,
                shipment_slug: input.shipment.slug,
                shipment_reference: input.shipment.reference,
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

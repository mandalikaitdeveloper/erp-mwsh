import { createHash } from "node:crypto";
import { Prisma, type QCAuditEventType, type QCDestinationKind, type QCIncomingStatus } from "@prisma/client";
import { PurchaseOrderCategory, type PurchaseOrderCategoryDTO } from "@erp/shared/enums";
import { PERMISSIONS, type PermissionKey } from "@erp/shared/rbac/permissions";
import { ResponseQCAttachmentSchema, type ResponseQCAttachmentDTO } from "@erp/shared/qc/attachment/attachment.schema";
import type { QCLotReferenceDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { AppError, BadRequestError, ConflictError, ForbiddenError, NotFoundError, ValidationError } from "../../../../lib/errors.js";
import { isPrismaUniqueError } from "../../../../lib/prisma-errors.js";
import type { RequestUser } from "../../../../types/index.js";

// Shared QC helpers for the incoming, issue, and attachment services.
// Helpers take the caller's Prisma.TransactionClient; only services import config/prisma.

export type QCClient = Prisma.TransactionClient;
export type QCActor = Pick<RequestUser, "id" | "email" | "perms" | "is_system">;

// ─── Errors (contract §12) ───────────────────────────────────────────────────
export const qcNotFound = (message = "Dokumen QC tidak ditemukan") => new NotFoundError(message, "QC_DOCUMENT_NOT_FOUND");
export const staleVersion = () => new ConflictError("Versi dokumen sudah berubah, muat ulang data", "STALE_VERSION");
// A count names a lot with an active count. The user corrects the last count first (BR7).
export const lotAlreadyCounted = (lotCode: string) =>
    new ConflictError(`Lot ${lotCode} sudah dihitung. Koreksi hitung terakhir untuk menghitung ulang.`, "QC_LOT_ALREADY_COUNTED");
// A receive, count, or decision correction of a lot with a `Penyerahan` that is not reversed (BR45).
export const lotHandedOver = (lotCode: string) =>
    new ConflictError(`Lot ${lotCode} sudah diserahkan ke gudang utama. Balik Penyerahan terlebih dahulu.`, "QC_LOT_HANDED_OVER");
export const idempotencyConflict = () => new ConflictError("Idempotency key sudah dipakai untuk payload lain", "IDEMPOTENCY_CONFLICT");
export const postingConflict = () => new ConflictError("Posting QC bentrok, coba lagi", "STOCK_POSTING_CONFLICT");
export const stateInvalid = (message: string) => new BadRequestError(message, "QC_STATE_INVALID");
export const quantityMismatch = (message: string) => new BadRequestError(message, "QC_QUANTITY_MISMATCH");
export const downstreamExists = (message: string) => new BadRequestError(message, "QC_DOWNSTREAM_EXISTS");
export const insufficientBalance = (message = "Saldo kondisi stok tidak mencukupi") => new BadRequestError(message, "STOCK_INSUFFICIENT");
export const destinationMismatch = (message: string) => new BadRequestError(message, "QC_DESTINATION_MISMATCH");
// Arrival Surat Jalan document (BR1, BR6, BR7): the file guards of an Incoming.
export const attachmentLocked = (message: string) => new ConflictError(message, "QC_ATTACHMENT_LOCKED");
export const sjDocumentRequired = (message = "Minimal satu file Surat Jalan wajib ada") => new BadRequestError(message, "QC_SJ_DOCUMENT_REQUIRED");
// Arrival document (BR1, BR5): one file of type Surat Jalan or Packing List must stay on an arrival before the receive.
export const arrivalDocumentRequired = (message = "Lampirkan minimal 1 file Surat Jalan atau Packing List") =>
    new BadRequestError(message, "QC_ARRIVAL_DOCUMENT_REQUIRED");
// A decision item names a sampling plan that is not the plan of its locked lot (sampling standard BR12, AB13).
export const samplingPlanChanged = () =>
    new ConflictError("Rencana sampling sudah berubah. Tampilkan rencana terbaru, lalu simpan lagi.", "SAMPLING_PLAN_CHANGED");

/**
 * Refuses a reversal that posts stock into a trashed warehouse. Call it after the warehouse row lock (FOR SHARE),
 * so an archive (FOR UPDATE) cannot run between this check and the posting.
 */
export async function assertWarehouseNotArchived(tx: QCClient, warehouseId: string): Promise<void> {
    const warehouse = await tx.warehouse.findUnique({ where: { id: warehouseId }, select: { deleted_at: true } });
    if (!warehouse || warehouse.deleted_at !== null) {
        throw new ConflictError("Gudang tujuan stok sudah diarsipkan; pulihkan gudang terlebih dahulu", "WAREHOUSE_ARCHIVED");
    }
}

/** A unique violation that is not an application error: a concurrent request committed first. */
export const isConcurrentUniqueViolation = (err: unknown): boolean => !(err instanceof AppError) && isPrismaUniqueError(err);

// ─── Purchase category access (contract §5) ─────────────────────────────────
// QC access that shows PO references needs the Purchase category key; QC keys never grant it.
export type PurchaseCategoryAction = "read" | "receive" | "reverse";
type SupplierCategory = { is_fragrance: boolean; source: "LOCAL" | "IMPORT" };

const CATEGORY_PERMISSIONS: Record<PurchaseOrderCategoryDTO, Record<PurchaseCategoryAction, PermissionKey>> = {
    FRAGRANCE: { read: PERMISSIONS.purchase.fragranceRead, receive: PERMISSIONS.purchase.fragranceReceive, reverse: PERMISSIONS.purchase.fragranceReverse },
    IMPORT: { read: PERMISSIONS.purchase.importRead, receive: PERMISSIONS.purchase.importReceive, reverse: PERMISSIONS.purchase.importReverse },
    LOCAL: { read: PERMISSIONS.purchase.localRead, receive: PERMISSIONS.purchase.localReceive, reverse: PERMISSIONS.purchase.localReverse },
};

export const purchaseCategoryOf = (supplier: SupplierCategory): PurchaseOrderCategoryDTO =>
    supplier.is_fragrance ? "FRAGRANCE" : supplier.source === "IMPORT" ? "IMPORT" : "LOCAL";

const holds = (actor: QCActor, key: PermissionKey) => actor.is_system || actor.perms.includes(key);

/** Every QC action shows the PO references, so receive and reverse also need the category read key. */
export function assertPurchaseCategory(actor: QCActor, supplier: SupplierCategory, action: PurchaseCategoryAction): void {
    const keys = CATEGORY_PERMISSIONS[purchaseCategoryOf(supplier)];
    for (const key of action === "read" ? [keys.read] : [keys.read, keys[action]]) {
        if (!holds(actor, key)) throw new ForbiddenError(`Permission required: ${key}`);
    }
}

export const hasPurchaseCategory = (actor: QCActor, supplier: SupplierCategory, action: PurchaseCategoryAction): boolean =>
    holds(actor, CATEGORY_PERMISSIONS[purchaseCategoryOf(supplier)][action]);

export const readablePurchaseCategories = (actor: QCActor): PurchaseOrderCategoryDTO[] =>
    (Object.keys(CATEGORY_PERMISSIONS) as PurchaseOrderCategoryDTO[]).filter((category) => holds(actor, CATEGORY_PERMISSIONS[category].read));

/** True when the actor reads every PO category, so a category filter on a list matches every row. */
export const readsEveryPurchaseCategory = (categories: readonly PurchaseOrderCategoryDTO[]): boolean =>
    PurchaseOrderCategory.every((category) => categories.includes(category));

export const supplierCategoryWhere = (categories: readonly PurchaseOrderCategoryDTO[]): Prisma.SupplierWhereInput => ({
    OR: categories.map((category): Prisma.SupplierWhereInput =>
        category === "FRAGRANCE"
            ? { is_fragrance: true }
            : category === "IMPORT"
              ? { is_fragrance: false, source: "IMPORT" }
              : { is_fragrance: false, source: "LOCAL" }),
});

// ─── Business dates (Asia/Jakarta) ───────────────────────────────────────────
// Same correction window as the stock adjustments: up to 6 months back, never a later month.
const MAX_CORRECTION_MONTHS_BACK = 6;

export type BusinessDate = { value: string; date: Date; period: Date };

export function jakartaToday(): string {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

/** A requested business date: not after today (WIB) and inside the correction window. */
export function resolveBusinessDate(value: string): BusinessDate {
    const today = jakartaToday();
    if (value > today) throw new BadRequestError("Tanggal tidak boleh melewati hari ini", "STOCK_DATE_INVALID");
    const date = new Date(`${value}T00:00:00.000Z`);
    const period = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
    const current = new Date(`${today.slice(0, 7)}-01T00:00:00.000Z`);
    const monthsBack = (current.getUTCFullYear() - period.getUTCFullYear()) * 12 + (current.getUTCMonth() - period.getUTCMonth());
    if (monthsBack < 0 || monthsBack > MAX_CORRECTION_MONTHS_BACK) {
        throw new BadRequestError("Bulan di luar jangkauan koreksi (maks 6 bulan ke belakang, tidak boleh bulan depan)", "STOCK_DATE_INVALID");
    }
    return { value, date, period };
}

/** The server posting date (WIB) for counts, decisions, issues, and corrections. */
export const serverBusinessDate = (): BusinessDate => resolveBusinessDate(jakartaToday());

export const dateOnly = (value: Date): string => value.toISOString().slice(0, 10);

// ─── Document numbers ────────────────────────────────────────────────────────
const NUMBER_TARGETS = {
    QCI: { table: Prisma.raw("qc_incomings"), column: Prisma.raw("incoming_number") },
    LOT: { table: Prisma.raw("qc_lots"), column: Prisma.raw("lot_code") },
    QCG: { table: Prisma.raw("qc_issues"), column: Prisma.raw("issue_number") },
    // S4-2b: the `Penyerahan` number, set at the submit (BR43).
    QCP: { table: Prisma.raw("qc_penyerahan"), column: Prisma.raw("penyerahan_number") },
} as const;
export type QCNumberPrefix = keyof typeof NUMBER_TARGETS;

/**
 * Monthly numbers per prefix (PREFIX-YYYYMM-00001). The advisory lock serializes the sequence;
 * the unique key guards it. Callers take it after their domain locks (lock order in lib/stock-ledger.ts).
 * The suffix has 5 digits or more; a longer number sorts first, so 100000 follows 99999.
 */
export async function nextQcNumbers(tx: QCClient, prefix: QCNumberPrefix, count = 1): Promise<string[]> {
    const target = NUMBER_TARGETS[prefix];
    const head = `${prefix}-${jakartaToday().slice(0, 7).replace("-", "")}-`;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${head}))`;
    const [last] = await tx.$queryRaw<Array<{ number: string }>>`
        SELECT ${target.column} AS number FROM ${target.table}
        WHERE ${target.column} LIKE ${`${head}%`}
        ORDER BY char_length(${target.column}) DESC, ${target.column} DESC
        LIMIT 1
    `;
    const start = last ? Number(last.number.slice(head.length)) + 1 : 1;
    return Array.from({ length: count }, (_value, index) => `${head}${String(start + index).padStart(5, "0")}`);
}

// ─── Idempotency and business audit ──────────────────────────────────────────
type CanonicalValue = string | number | boolean | null | CanonicalValue[] | { [key: string]: CanonicalValue | undefined };

const canonicalize = (value: CanonicalValue | undefined): CanonicalValue => {
    if (value === undefined || value === null) return null;
    if (Array.isArray(value)) return value.map(canonicalize);
    if (typeof value === "object") {
        return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonicalize(value[key])]));
    }
    return value;
};

/** SHA-256 of a canonical payload (sorted keys, undefined as null), including the expected versions. */
export const qcRequestHash = (payload: { [key: string]: CanonicalValue | undefined }): string =>
    createHash("sha256").update(JSON.stringify(canonicalize(payload))).digest("hex");

/** Idempotency scope per operation and actor (pattern of the stock reject documents). */
export const qcScope = (operation: string, actorId: string): string => `${operation}:${actorId}`;

export type QCIdempotency = { scope: string; key: string; hash: string };
export type QCAuditOwner = { incoming_id: string } | { issue_id: string };

export type QCAuditInput = {
    event_type: QCAuditEventType;
    owner: QCAuditOwner;
    actor: Pick<QCActor, "id" | "email">;
    lot_id?: string | null;
    source_type?: string | null;
    source_id?: string | null;
    posting_group_id?: string | null;
    idempotency?: QCIdempotency;
    payload?: Prisma.InputJsonValue;
};

/** Writes one immutable business event. The primary event of a mutation carries the idempotency key. */
export async function writeAuditEvents(tx: QCClient, events: readonly QCAuditInput[]): Promise<void> {
    if (events.length === 0) return;
    await tx.qCAuditEvent.createMany({
        data: events.map((event) => ({
            slug: `qca-${crypto.randomUUID()}`,
            event_type: event.event_type,
            incoming_id: "incoming_id" in event.owner ? event.owner.incoming_id : null,
            issue_id: "issue_id" in event.owner ? event.owner.issue_id : null,
            lot_id: event.lot_id ?? null,
            source_type: event.source_type ?? null,
            source_id: event.source_id ?? null,
            posting_group_id: event.posting_group_id ?? null,
            idempotency_scope: event.idempotency?.scope ?? null,
            idempotency_key: event.idempotency?.key ?? null,
            request_hash: event.idempotency?.hash ?? null,
            payload: event.payload ?? Prisma.JsonNull,
            actor_id: event.actor.id,
            actor_email: event.actor.email,
        })),
    });
}

export type QCReplay = {
    incoming_id: string | null; issue_id: string | null; source_id: string | null;
    /** The first response of the mutation, in its wire form (contract §4: a replay returns the first result). */
    result: Prisma.JsonValue | null;
};

const idempotencyWhere = (idempotency: QCIdempotency): Prisma.QCAuditEventWhereUniqueInput => ({
    idempotency_scope_idempotency_key: { idempotency_scope: idempotency.scope, idempotency_key: idempotency.key },
});

const jsonObject = (value: Prisma.JsonValue): Prisma.JsonObject =>
    value !== null && typeof value === "object" && !Array.isArray(value) ? value : {};

/** Returns the first result of an identical retry; the same key with another payload is a conflict. */
export async function findQcReplay(client: Pick<QCClient, "qCAuditEvent">, idempotency: QCIdempotency): Promise<QCReplay | null> {
    const event = await client.qCAuditEvent.findUnique({
        where: idempotencyWhere(idempotency),
        select: { request_hash: true, incoming_id: true, issue_id: true, source_id: true, payload: true },
    });
    if (!event) return null;
    if (event.request_hash !== idempotency.hash) throw idempotencyConflict();
    return {
        incoming_id: event.incoming_id, issue_id: event.issue_id, source_id: event.source_id,
        result: qcResultOf(event.payload),
    };
}

/** The wire form of a response (ISO dates, no undefined fields), as an audit payload stores it. */
export const toQcResultJson = (result: object): Prisma.InputJsonObject =>
    // reason: JSON.parse returns any; the round trip gives the wire form of the response.
    JSON.parse(JSON.stringify(result)) as Prisma.InputJsonObject;

/** The first response stored in an audit event payload, or null. */
export const qcResultOf = (payload: Prisma.JsonValue): Prisma.JsonValue | null => jsonObject(payload).result ?? null;

/**
 * Stores the first response on the event that carries the idempotency key, in the caller's transaction.
 * A replay returns this result, not the current aggregate.
 */
export async function storeQcResult(tx: QCClient, idempotency: QCIdempotency, result: object): Promise<void> {
    const where = idempotencyWhere(idempotency);
    const event = await tx.qCAuditEvent.findUniqueOrThrow({ where, select: { payload: true } });
    await tx.qCAuditEvent.update({ where, data: { payload: { ...jsonObject(event.payload), result: toQcResultJson(result) } } });
}

// ─── Quantities ──────────────────────────────────────────────────────────────
export const dec = (value: Prisma.Decimal.Value): Prisma.Decimal => new Prisma.Decimal(value);
// "+ 0" turns a negative zero into 0 on the wire.
export const toQty = (value: Prisma.Decimal.Value): number => Number(new Prisma.Decimal(value).toFixed(2)) + 0;
export const ZERO = new Prisma.Decimal(0);
export const sumDecimal = <T>(rows: readonly T[], pick: (row: T) => Prisma.Decimal.Value): Prisma.Decimal =>
    rows.reduce((total, row) => total.plus(pick(row)), new Prisma.Decimal(0));

// ─── Attachments on aggregate responses ──────────────────────────────────────
// owner_type is the Prisma enum, which keeps the dormant HANDOVER value. An owner query never returns such a row, and the response schema refuses it.
type AttachmentRow = {
    slug: string; owner_type: "INCOMING" | "ISSUE" | "HANDOVER"; document_type: "SURAT_JALAN" | "PACKING_LIST" | "OTHER";
    title: string; original_name: string; mime_type: string;
    size_bytes: number; uploaded_by: string; created_at: Date; deleted_at: Date | null;
};

/** Wire attachment metadata; the internal file_key never leaves the service. */
export const toQcAttachment = (row: AttachmentRow, ownerVersion?: number): ResponseQCAttachmentDTO => ResponseQCAttachmentSchema.parse({
    slug: row.slug, owner_type: row.owner_type, document_type: row.document_type, title: row.title, original_name: row.original_name, mime_type: row.mime_type,
    size_bytes: row.size_bytes, uploaded_by: row.uploaded_by, created_at: row.created_at, deleted_at: row.deleted_at,
    ...(ownerVersion !== undefined && { owner_version: ownerVersion }),
});

// ─── Lots and Incoming status ────────────────────────────────────────────────
/** Locks lots in id order (lock order: PO, Incoming, lots, documents, balances) and returns their current rows. */
export async function lockLots(tx: QCClient, ids: readonly string[]) {
    const unique = [...new Set(ids)];
    if (unique.length === 0) return [];
    await tx.$queryRaw`SELECT id FROM qc_lots WHERE id = ANY(${unique}::uuid[]) ORDER BY id FOR UPDATE`;
    // N4: the legacy QC path serves old rows (rm_id set) only; the guard keeps rm_id non-null in the type.
    const lots = await tx.qCLot.findMany({
        where: { id: { in: unique }, rm_id: { not: null } },
        include: { receive_corrections: { select: { id: true } }, incoming: { select: { destination_kind: true, coverage_rule: true } } },
        orderBy: { id: "asc" },
    });
    return lots.flatMap((lot) => (lot.rm_id === null ? [] : [{ ...lot, rm_id: lot.rm_id }]));
}

/**
 * The lots of the item flow (S4-2b, BR3): the same lock as `lockLots`, for rows with `item_id` set. The caller holds the PO and
 * the incoming locks first. Old rows (RM key) are not read.
 */
export async function lockItemLots(tx: QCClient, ids: readonly string[]) {
    const unique = [...new Set(ids)];
    if (unique.length === 0) return [];
    await tx.$queryRaw`SELECT id FROM qc_lots WHERE id = ANY(${unique}::uuid[]) ORDER BY id FOR UPDATE`;
    const lots = await tx.qCLot.findMany({
        where: { id: { in: unique }, item_id: { not: null } },
        include: { receive_corrections: { select: { id: true } }, incoming: { select: { destination_kind: true, coverage_rule: true } } },
        orderBy: { id: "asc" },
    });
    return lots.flatMap((lot) => (lot.item_id === null || lot.item_type === null ? [] : [{ ...lot, item_id: lot.item_id, item_type: lot.item_type }]));
}

/** What `qcItemFields` reads from the PO line of a QC row: the item with its unit, the line unit, and the frozen factor (BR8). */
export const qcItemLineSelect = {
    unit: { select: { id: true, name: true } },
    item_unit_ratio_n: true,
    item_unit_ratio_d: true,
    item: { select: { id: true, sku: true, name: true, type: true, unit: { select: { id: true, name: true } } } },
} satisfies Prisma.PurchaseOrderItemSelect;
export type QcItemLine = Prisma.PurchaseOrderItemGetPayload<{ select: typeof qcItemLineSelect }>;

/**
 * BR29, AC35: the item fields of an incoming item, a lot, or a lot reference: the item, the line unit, the frozen factor, the
 * item unit, and `qty` in the item unit (qty × n ÷ d, 2 decimals). `qty` is in the line unit. A line without its item or its
 * factor is a broken row: a plain Error (the generic 500).
 */
export function qcItemFields(line: QcItemLine, qty: Prisma.Decimal.Value) {
    if (line.item === null || line.unit === null || line.item_unit_ratio_n === null || line.item_unit_ratio_d === null) {
        throw new Error("QC_ITEM_LINE_EXPECTED: item QC path reached a PO line without item, unit, or factor");
    }
    const ratio = { n: line.item_unit_ratio_n.toFixed(), d: line.item_unit_ratio_d.toFixed() };
    return {
        item: { id: line.item.id, sku: line.item.sku, name: line.item.name, type: line.item.type },
        unit: { id: line.unit.id, name: line.unit.name },
        item_unit_ratio: ratio,
        item_unit: { id: line.item.unit.id, name: line.item.unit.name },
        item_unit_qty: toQty(new Prisma.Decimal(qty).mul(ratio.n).div(ratio.d)),
    };
}

/**
 * N4: the legacy QC path serves old rows only. A row of an item (no RM link) cannot exist before S4-2 (BR22),
 * so a null here breaks that rule: throw a plain Error. errorHandler logs it once and answers the generic 500.
 */
export function oldRowOf<T>(value: T | null | undefined): T {
    if (value === null || value === undefined) {
        throw new Error("QC_OLD_ROW_EXPECTED: legacy QC path reached a row without an RM link");
    }
    return value;
}

/**
 * README handover-to-fg BR6: a lot of an FG incoming becomes FG stock, which is whole, so every
 * quantity that moves it must be whole. No silent rounding.
 */
export function assertFgWholeQuantities(kind: QCDestinationKind | null,quantities: ReadonlyArray<Prisma.Decimal.Value>): void {
    if (kind !== "FG") return;
    if (quantities.some((value) => !new Prisma.Decimal(value).isInteger())) {
        throw new ValidationError(
            "Lot Kertas Tester ke gudang FG wajib berjumlah bulat",
            [{ path: ["qty"], message: "Jumlah harus bilangan bulat" }],
            422,
            "QC_FG_QTY_NOT_WHOLE",
        );
    }
}
export type LockedLot = Awaited<ReturnType<typeof lockLots>>[number];

/**
 * Custody outside HOLD (decision, Goods Issue, loan, allocation, or a handover made before the handover was removed) blocks a
 * recount or a correction. `handed_over_qty` is a dormant column: it stays 0 on every new lot and keeps its value on an old lot.
 */
export const hasDownstream = (lot: Pick<LockedLot, "good_qty" | "reject_qty" | "issued_permanent_qty" | "loan_outstanding_qty" | "handed_over_qty" | "allocated_good_qty">): boolean =>
    [lot.good_qty, lot.reject_qty, lot.issued_permanent_qty, lot.loan_outstanding_qty, lot.handed_over_qty, lot.allocated_good_qty]
        .some((value) => new Prisma.Decimal(value).gt(0));

type StatusLot = { counted_at: Date | null; hold_qty: Prisma.Decimal.Value; loan_outstanding_qty: Prisma.Decimal.Value; corrected: boolean };

/**
 * Incoming inspection status from its lots (spec §12): a lot without a count keeps QUANTITY_CHECK; HOLD or an
 * outstanding loan keeps QUALITY_CHECK; otherwise INSPECTION_COMPLETED. All lots corrected by RECEIVE → CANCELLED.
 */
export function deriveIncomingStatus(lots: readonly StatusLot[]): Exclude<QCIncomingStatus, "AWAITING_RECEIPT"> {
    const active = lots.filter((lot) => !lot.corrected);
    if (active.length === 0) return "CANCELLED";
    if (active.some((lot) => lot.counted_at === null)) return "QUANTITY_CHECK";
    if (active.some((lot) => new Prisma.Decimal(lot.hold_qty).gt(0) || new Prisma.Decimal(lot.loan_outstanding_qty).gt(0))) return "QUALITY_CHECK";
    return "INSPECTION_COMPLETED";
}

/** Recomputes the status of received Incoming documents and increments their version (caller holds their locks). */
export async function refreshIncomingStatuses(tx: QCClient, incomingIds: readonly string[], cancel?: { reason: string; actorEmail: string }): Promise<void> {
    const incomings = await tx.qCIncoming.findMany({
        where: { id: { in: [...new Set(incomingIds)] } },
        select: {
            id: true, status: true,
            lots: { select: { counted_at: true, hold_qty: true, loan_outstanding_qty: true, receive_corrections: { select: { id: true } } } },
        },
    });
    // D09: the Incomings are grouped by the update they get, then each group is one `updateMany`. A group is a status plus
    // the cancel data, so the number of statements depends on the number of statuses, never on the number of Incomings.
    const cancelledNow = new Date();
    const groups = new Map<string, { status: QCIncomingStatus; cancels: boolean; ids: string[] }>();
    for (const incoming of incomings) {
        const status = incoming.status === "AWAITING_RECEIPT"
            ? incoming.status
            : deriveIncomingStatus(incoming.lots.map((lot) => ({ ...lot, corrected: lot.receive_corrections.length > 0 })));
        const cancels = status === "CANCELLED" && incoming.status !== "CANCELLED" && cancel !== undefined;
        const key = `${status}:${cancels}`;
        const group = groups.get(key) ?? { status, cancels, ids: [] };
        group.ids.push(incoming.id);
        groups.set(key, group);
    }
    for (const group of groups.values()) {
        await tx.qCIncoming.updateMany({
            where: { id: { in: group.ids } },
            data: {
                status: group.status,
                version: { increment: 1 },
                ...(group.cancels && cancel && { cancel_reason: cancel.reason, cancelled_by: cancel.actorEmail, cancelled_at: cancelledNow }),
            },
        });
    }
}

export type LockedItemLot = Awaited<ReturnType<typeof lockItemLots>>[number];

/** The item-flow twin of `lockLotsWithIncomings` (S4-2b, BR3): the Incoming documents first, then the item lots. Old lots are not read. */
export async function lockItemLotsWithIncomings(tx: QCClient, lotIds: readonly string[]): Promise<LockedItemLot[]> {
    const unique = [...new Set(lotIds)];
    if (unique.length === 0) return [];
    const owners = await tx.qCLot.findMany({ where: { id: { in: unique } }, select: { incoming_id: true } });
    const incomingIds = [...new Set(owners.map((owner) => owner.incoming_id))].sort();
    await tx.$queryRaw`SELECT id FROM qc_incomings WHERE id = ANY(${incomingIds}::uuid[]) ORDER BY id FOR UPDATE`;
    return lockItemLots(tx, unique);
}

/** Locks the Incoming documents of the lots, then the lots (issue and status paths keep the global lock order). */
export async function lockLotsWithIncomings(tx: QCClient, lotIds: readonly string[]): Promise<LockedLot[]> {
    const unique = [...new Set(lotIds)];
    if (unique.length === 0) return [];
    const owners = await tx.qCLot.findMany({ where: { id: { in: unique } }, select: { incoming_id: true } });
    const incomingIds = [...new Set(owners.map((owner) => owner.incoming_id))].sort();
    await tx.$queryRaw`SELECT id FROM qc_incomings WHERE id = ANY(${incomingIds}::uuid[]) ORDER BY id FOR UPDATE`;
    return lockLots(tx, unique);
}

/**
 * SJ number and date of an incoming past the receive. The CHECK qc_incomings_sj_after_receipt_check refuses
 * a NULL here (data.md I1), so a NULL means a broken invariant: throw a plain Error. errorHandler logs it once
 * and answers the generic 500, so no internal text reaches the client (BE-SEC-02).
 */
export const receivedSjOf = (incoming: { sj_number: string | null; sj_date: Date | null }): { sj_number: string; sj_date: Date } => {
    if (incoming.sj_number === null || incoming.sj_date === null) {
        throw new Error("QC_SJ_DATA_MISSING: received incoming has no SJ number or SJ date");
    }
    return { sj_number: incoming.sj_number, sj_date: incoming.sj_date };
};

// ─── Lot reference for issue responses ──────────────────────────
export const lotReferenceSelect = {
    id: true,
    slug: true,
    lot_code: true,
    supplier_batch: true,
    version: true,
    incoming: {
        select: {
            slug: true, incoming_number: true, sj_number: true, sj_date: true, destination_kind: true,
            qc_warehouse: { select: { slug: true, name: true } },
            destination_warehouse: { select: { slug: true, name: true } },
            po: { select: { slug: true, po_number: true, supplier: { select: { slug: true, code: true, name: true, source: true, is_fragrance: true } } } },
        },
    },
    // S4-2b: an item lot reference reads the item key (BR29); `item_id` tells the two apart. The accepted quantity gives the item-unit quantity.
    item_id: true,
    accepted_qty: true,
    incoming_item: { select: { po_item: { select: qcItemLineSelect } } },
    // N3: the legacy lot reference reads the RM-key relations.
    incoming_item_rm: {
        select: {
            uom_snapshot: true,
            po_item_rm: { select: { rm_code_snapshot: true, rm_name_snapshot: true, rm: { select: { slug: true, barcode: true, name: true, unit: { select: { name: true } }, paired_fg: { select: { code: true, name: true } } } } } },
        },
    },
} satisfies Prisma.QCLotSelect;
export type LotReferenceRow = Prisma.QCLotGetPayload<{ select: typeof lotReferenceSelect }>;

export const toLotReference = (lot: LotReferenceRow): QCLotReferenceDTO => {
    if (lot.item_id !== null) {
        // BR29: no `rm`, `fg`, `uom`, or paired FG on an item lot; the identity is the item fields.
        const line = lot.incoming_item?.po_item;
        if (!line) throw new Error("QC_ITEM_LINE_EXPECTED: item lot without its PO line");
        return {
            slug: lot.slug,
            lot_code: lot.lot_code,
            supplier_batch: lot.supplier_batch,
            version: lot.version,
            incoming_slug: lot.incoming.slug,
            incoming_number: lot.incoming.incoming_number,
            po_slug: lot.incoming.po.slug,
            po_number: lot.incoming.po.po_number,
            sj_number: receivedSjOf(lot.incoming).sj_number,
            qc_warehouse: lot.incoming.qc_warehouse,
            destination_warehouse: lot.incoming.destination_warehouse,
            destination_kind: lot.incoming.destination_kind ?? undefined,
            ...qcItemFields(line, lot.accepted_qty),
        };
    }
    const incomingItem = oldRowOf(lot.incoming_item_rm);
    const poItem = oldRowOf(incomingItem.po_item_rm);
    const rmRow = oldRowOf(poItem.rm);
    return {
        slug: lot.slug,
        lot_code: lot.lot_code,
        supplier_batch: lot.supplier_batch,
        version: lot.version,
        incoming_slug: lot.incoming.slug,
        incoming_number: lot.incoming.incoming_number,
        po_slug: lot.incoming.po.slug,
        po_number: lot.incoming.po.po_number,
        sj_number: receivedSjOf(lot.incoming).sj_number,
        rm: {
            slug: rmRow.slug,
            code: poItem.rm_code_snapshot ?? rmRow.barcode,
            name: poItem.rm_name_snapshot || rmRow.name,
            uom: incomingItem.uom_snapshot ?? rmRow.unit?.name ?? null,
        },
        qc_warehouse: lot.incoming.qc_warehouse,
        destination_warehouse: lot.incoming.destination_warehouse,
        destination_kind: lot.incoming.destination_kind ?? undefined,
        fg: lot.incoming.destination_kind === "FG" && rmRow.paired_fg
            ? { code: rmRow.paired_fg.code, name: rmRow.paired_fg.name }
            : null,
    };
};

/** Category read for every PO behind the given lots (QC access that shows PO references, contract §5). */
export function assertLotCategories(actor: QCActor, lots: ReadonlyArray<{ incoming: { po: { supplier: SupplierCategory } } }>, action: PurchaseCategoryAction = "read"): void {
    for (const lot of lots) assertPurchaseCategory(actor, lot.incoming.po.supplier, action);
}

/** Permission check inside a service, for a key chosen by business state (is_system bypasses keys only). */
export function assertPermission(actor: QCActor, key: PermissionKey): void {
    if (!holds(actor, key)) throw new ForbiddenError(`Permission required: ${key}`);
}

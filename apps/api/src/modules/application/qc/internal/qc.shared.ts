import { createHash } from "node:crypto";
import { Prisma, type QCAttachmentDocumentType, type QCAttachmentOwnerType, type QCAuditEventType, type QCIncomingStatus } from "@prisma/client";
import { PurchaseOrderCategory, type PurchaseOrderCategoryDTO } from "@erp/shared/enums";
import { PERMISSIONS, type PermissionKey } from "@erp/shared/rbac/permissions";
import { ResponseQCAttachmentSchema, type ResponseQCAttachmentDTO } from "@erp/shared/qc/attachment/attachment.schema";
import { QC_MAX_RECHECKS } from "@erp/shared/qc/incoming/final-decision-calculation";
import type { QCLotReferenceDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { AppError, BadRequestError, ConflictError, ForbiddenError, NotFoundError } from "../../../../lib/errors.js";
import { isPrismaUniqueError } from "../../../../lib/prisma-errors.js";
import type { RequestUser } from "../../../../types/index.js";

// Shared QC helpers for the incoming, issue, and attachment services.
// Helpers take the caller's Prisma.TransactionClient; only services import config/prisma.

export type QCClient = Prisma.TransactionClient;
export type QCActor = Pick<RequestUser, "id" | "email" | "perms" | "is_system" | "act">;

// ─── Errors (contract §12) ───────────────────────────────────────────────────
export const qcNotFound = (message = "Dokumen QC tidak ditemukan") => new NotFoundError(message, "QC_DOCUMENT_NOT_FOUND");
export const staleVersion = (message = "Versi dokumen sudah berubah, muat ulang data") => new ConflictError(message, "STALE_VERSION");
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
// The file guard of a received Incoming (arrival-sj-document BR7).
export const attachmentLocked = (message: string) => new ConflictError(message, "QC_ATTACHMENT_LOCKED");
// Arrival document (BR1, BR5): one file of type Surat Jalan or Packing List must stay on an arrival before the receive.
export const arrivalDocumentRequired = (message = "Lampirkan minimal 1 file Surat Jalan atau Packing List") =>
    new BadRequestError(message, "QC_ARRIVAL_DOCUMENT_REQUIRED");
// A lot has at most QC_MAX_RECHECKS "Cek ulang" per check (final-decision BR5, BR12).
export const recheckLimit = (lotCode: string) =>
    new ConflictError(`Lot ${lotCode} sudah dicek ulang ${QC_MAX_RECHECKS} kali. Pilih hold atau release.`, "QC_RECHECK_LIMIT");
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

// ─── QC category access (qc/category-scope BR2, BR3) ─────────────────────────
// QC access to a PO category needs the QC category key; receive and reverse also need the Purchase key of the category.
export type QcCategoryAction = "read" | "receive" | "reverse";
type SupplierCategory = { is_fragrance: boolean; source: "LOCAL" | "IMPORT" };

const CATEGORY_PERMISSIONS: Record<PurchaseOrderCategoryDTO, Record<QcCategoryAction, PermissionKey>> = {
    FRAGRANCE: { read: PERMISSIONS.qc.categoryFragranceRead, receive: PERMISSIONS.purchase.fragranceReceive, reverse: PERMISSIONS.purchase.fragranceReverse },
    IMPORT: { read: PERMISSIONS.qc.categoryImportRead, receive: PERMISSIONS.purchase.importReceive, reverse: PERMISSIONS.purchase.importReverse },
    LOCAL: { read: PERMISSIONS.qc.categoryLocalRead, receive: PERMISSIONS.purchase.localReceive, reverse: PERMISSIONS.purchase.localReverse },
};

export const purchaseCategoryOf = (supplier: SupplierCategory): PurchaseOrderCategoryDTO =>
    supplier.is_fragrance ? "FRAGRANCE" : supplier.source === "IMPORT" ? "IMPORT" : "LOCAL";

/** True when the actor has the key (is_system bypasses keys only). */
export const holdsPermission = (actor: QCActor, key: PermissionKey): boolean => actor.is_system || actor.perms.includes(key);

/** Every QC action needs the QC category read key; receive and reverse also need the Purchase key of the action. */
export function assertQcCategory(actor: QCActor, supplier: SupplierCategory, action: QcCategoryAction): void {
    const keys = CATEGORY_PERMISSIONS[purchaseCategoryOf(supplier)];
    for (const key of action === "read" ? [keys.read] : [keys.read, keys[action]]) {
        if (!holdsPermission(actor, key)) throw new ForbiddenError(`Permission required: ${key}`);
    }
}

export const readableQcCategories = (actor: QCActor): PurchaseOrderCategoryDTO[] =>
    (Object.keys(CATEGORY_PERMISSIONS) as PurchaseOrderCategoryDTO[]).filter((category) => holdsPermission(actor, CATEGORY_PERMISSIONS[category].read));

/** True when the actor reads every PO category, so a category filter on a list matches every row. */
export const readsEveryQcCategory = (categories: readonly PurchaseOrderCategoryDTO[]): boolean =>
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
    // Berita Acara of a HOLD (lot-inspection BR51).
    BAH: { table: Prisma.raw("qc_decisions"), column: Prisma.raw("ba_number") },
    // Berita Acara of a quantity HOLD (final-decision BR7).
    BAK: { table: Prisma.raw("qc_counts"), column: Prisma.raw("ba_number") },
    // Penyerahan (lot-release BR18).
    QCH: { table: Prisma.raw("qc_handovers"), column: Prisma.raw("handover_number") },
} as const;
export type QCNumberPrefix = keyof typeof NUMBER_TARGETS;

/**
 * Monthly numbers per prefix (PREFIX-YYYYMM-00001). The advisory lock serializes the sequence;
 * the unique key guards it. Callers take it after their domain locks (lock order in lib/stock-ledger.ts).
 * The suffix has 5 digits or more; a longer number sorts first, so 100000 follows 99999.
 */
export async function nextQcNumbers(tx: QCClient, prefix: Exclude<QCNumberPrefix, BaKind>, count = 1): Promise<string[]> {
    return nextInSequence(tx, prefix, `${prefix}-${jakartaToday().slice(0, 7).replace("-", "")}-`, 5, count);
}

type BaKind = "BAH" | "BAK";
// The type code of a Berita Acara in the number of form FRM-QC-11 (final-decision BR48): quality and quantity.
const BA_TYPE_CODES: Record<BaKind, string> = { BAH: "KUA", BAK: "KTS" };

/**
 * The number of a new Berita Acara: BA-QC-<type>-YY-MM-DD-001, daily per type (final-decision BR48). The date is the business date
 * that the caller stores on the check, so the number and the check date agree (AC74). The suffix grows past 999. An older number
 * (BAH-YYYYMM-00001) keeps its form and does not share the head (BR49).
 */
export async function nextBaNumber(tx: QCClient, kind: BaKind, businessDate: string): Promise<string> {
    const [year, month, day] = businessDate.split("-");
    const [number] = await nextInSequence(tx, kind, `BA-QC-${BA_TYPE_CODES[kind]}-${year!.slice(2)}-${month}-${day}-`, 3, 1);
    return number!;
}

async function nextInSequence(tx: QCClient, prefix: QCNumberPrefix, head: string, width: number, count: number): Promise<string[]> {
    const target = NUMBER_TARGETS[prefix];
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${head}))`;
    const [last] = await tx.$queryRaw<Array<{ number: string }>>`
        SELECT ${target.column} AS number FROM ${target.table}
        WHERE ${target.column} LIKE ${`${head}%`}
        ORDER BY char_length(${target.column}) DESC, ${target.column} DESC
        LIMIT 1
    `;
    const start = last ? Number(last.number.slice(head.length)) + 1 : 1;
    return Array.from({ length: count }, (_value, index) => `${head}${String(start + index).padStart(width, "0")}`);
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
export type QCAuditOwner = { incoming_id: string } | { issue_id: string } | { handover_id: string };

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
            handover_id: "handover_id" in event.owner ? event.owner.handover_id : null,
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
    incoming_id: string | null; issue_id: string | null; handover_id: string | null; source_id: string | null;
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
        select: { request_hash: true, incoming_id: true, issue_id: true, handover_id: true, source_id: true, payload: true },
    });
    if (!event) return null;
    if (event.request_hash !== idempotency.hash) throw idempotencyConflict();
    return {
        incoming_id: event.incoming_id, issue_id: event.issue_id, handover_id: event.handover_id, source_id: event.source_id,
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

/**
 * Settles one mutation. `run` gives null when it finds that a concurrent identical request committed first; a unique
 * violation means the same. Both answer with the stored result of that request.
 */
export async function settleQcMutation<R>(run: () => Promise<R | null>, storedReplay: () => Promise<R | null>): Promise<R> {
    try {
        const result = await run();
        if (result) return result;
    } catch (err) {
        if (!isConcurrentUniqueViolation(err)) throw err;
    }
    const replay = await storedReplay();
    if (!replay) throw postingConflict();
    return replay;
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
    slug: string; owner_type: QCAttachmentOwnerType; document_type: QCAttachmentDocumentType;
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
/**
 * Locks the lots in id order (lock order: PO, Incoming, lots, documents, balances) and returns their current rows (S4-2b, BR3):
 * rows with `item_id` set. The caller holds the PO and the incoming locks first. Old rows (RM key) are not read.
 */
export async function lockItemLots(tx: QCClient, ids: readonly string[]) {
    const unique = [...new Set(ids)];
    if (unique.length === 0) return [];
    await tx.$queryRaw`SELECT id FROM qc_lots WHERE id = ANY(${unique}::uuid[]) ORDER BY id FOR UPDATE`;
    const lots = await tx.qCLot.findMany({
        where: { id: { in: unique }, item_id: { not: null } },
        include: {
            receive_corrections: { select: { id: true } },
            incoming: { select: { destination_kind: true, coverage_rule: true } },
            incoming_item: { select: { destination_kind: true } },
        },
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
 * Custody outside HOLD (decision, Goods Issue, loan, allocation, or a Penyerahan) blocks a recount or a correction.
 */
export const hasDownstream = (lot: Pick<LockedItemLot,"good_qty" | "reject_qty" | "issued_permanent_qty" | "loan_outstanding_qty" | "handed_over_qty" | "allocated_good_qty">): boolean =>
    [lot.good_qty, lot.reject_qty, lot.issued_permanent_qty, lot.loan_outstanding_qty, lot.handed_over_qty, lot.allocated_good_qty]
        .some((value) => new Prisma.Decimal(value).gt(0));

/**
 * BR20 (lot-release): a lot with a Penyerahan that is not taken back keeps its receive, count, and decisions, also while the
 * document waits for its warehouse. The caller holds the lot lock.
 */
export async function assertNotHandedOver(tx: QCClient, lot: Pick<LockedItemLot, "id" | "handed_over_qty" | "allocated_good_qty">): Promise<void> {
    if (!lot.handed_over_qty.gt(0) && !lot.allocated_good_qty.gt(0)) return;
    const documents = await tx.qCHandover.findMany({
        where: { status: { in: ["SENT", "RECEIVED"] }, items: { some: { lot_id: lot.id } } }, orderBy: { handover_number: "asc" }, select: { handover_number: true },
    });
    // GOOD that only a draft of the old handover reserves; the balance checks of the caller refuse it.
    if (documents.length === 0 && !lot.handed_over_qty.gt(0)) return;
    throw downstreamExists(`Lot sudah diserahkan dengan ${documents.map((row) => row.handover_number).join(", ")}. Batalkan penyerahan itu dulu.`);
}

/**
 * A correction of the count or of the receipt needs the whole lot undecided. A Penyerahan refuses it with its number (lot-release
 * BR20). An active decision refuses it also when the balances do not show it: a HOLD moves no quantity (lot-inspection flow.md,
 * Koreksi Hitung), and the loan of an older lot returns as HOLD. The caller holds the lot lock.
 */
export async function assertUndecided(tx: QCClient, lot: LockedItemLot): Promise<void> {
    await assertNotHandedOver(tx, lot);
    if (hasDownstream(lot) || (await tx.qCDecision.count({ where: { lot_id: lot.id, corrections: { none: {} } } })) > 0) throw downstreamExists("Lot sudah memiliki keputusan atau pengeluaran; selesaikan dokumen terkait");
}

/**
 * A quality check moves no stock, so it does not block the correction of the count (final-decision BR28). A decision that gave GOOD or
 * REJECT does, and so does the result of "Sortir 100%": its checked quantity comes from the count (full-inspection A1, AC28). The
 * caller holds the lot lock.
 */
export async function assertCountCorrectable(tx: QCClient, lot: LockedItemLot): Promise<void> {
    await assertNotHandedOver(tx, lot);
    const blocker = hasDownstream(lot) ? null : await tx.qCDecision.findFirst({
        where: { lot_id: lot.id, corrections: { none: {} }, OR: [{ result: "DECIDED" }, { checked_qty: { not: null } }] },
        orderBy: [{ created_at: "desc" }, { id: "desc" }], select: { result: true },
    });
    if (blocker?.result === "RELEASED") throw downstreamExists(`Lot ${lot.lot_code} sudah punya hasil Sortir 100%. Koreksi hasil sortir dulu`);
    if (blocker || hasDownstream(lot)) throw downstreamExists("Lot sudah memiliki keputusan atau pengeluaran; selesaikan dokumen terkait");
}

/**
 * The time of a new check: now, but at least 1 ms after `newest`, the newest check of the same kind and lot (full-inspection data.md →
 * Data rules). Two checks of the same millisecond would have no sure order. The caller holds the lock of the lot. A corrected check
 * counts too.
 */
export const nextCheckTime = (newest: Date | null): Date => new Date(Math.max(Date.now(), newest === null ? 0 : newest.getTime() + 1));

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

/** Locks the Incoming documents of the lots, then the item lots (S4-2b, BR3; issue and status paths keep the global lock order). Old lots are not read. */
export async function lockItemLotsWithIncomings(tx: QCClient, lotIds: readonly string[]): Promise<LockedItemLot[]> {
    const unique = [...new Set(lotIds)];
    if (unique.length === 0) return [];
    const owners = await tx.qCLot.findMany({ where: { id: { in: unique } }, select: { incoming_id: true } });
    const incomingIds = [...new Set(owners.map((owner) => owner.incoming_id))].sort();
    await tx.$queryRaw`SELECT id FROM qc_incomings WHERE id = ANY(${incomingIds}::uuid[]) ORDER BY id FOR UPDATE`;
    return lockItemLots(tx, unique);
}

// ─── Lot reference for issue responses ──────────────────────────
export const lotReferenceSelect = {
    id: true,
    slug: true,
    lot_code: true,
    supplier_batch: true,
    version: true,
    incoming: {
        select: {
            slug: true, incoming_number: true, delivery_note_number: true, delivery_note_number_internal: true, destination_kind: true,
            qc_warehouse: { select: { slug: true, name: true } },
            destination_warehouse: { select: { slug: true, name: true } },
            po: { select: { slug: true, po_number: true, supplier: { select: { slug: true, code: true, name: true, source: true, is_fragrance: true } } } },
        },
    },
    // S4-2b: an item lot reference reads the item key (BR29); `item_id` tells the two apart. The accepted quantity gives the item-unit quantity.
    item_id: true,
    accepted_qty: true,
    incoming_item: { select: { po_item: { select: qcItemLineSelect } } },
} satisfies Prisma.QCLotSelect;
export type LotReferenceRow = Prisma.QCLotGetPayload<{ select: typeof lotReferenceSelect }>;

/** BR29: no `rm`, `fg`, `uom`, or paired FG on an item lot; the identity is the item fields. An old lot is never read (BR3). */
export const toLotReference = (lot: LotReferenceRow): QCLotReferenceDTO => {
    const line = lot.incoming_item?.po_item;
    if (lot.item_id === null || !line) throw new Error("QC_ITEM_LINE_EXPECTED: item lot without its PO line");
    return {
        slug: lot.slug,
        lot_code: lot.lot_code,
        supplier_batch: lot.supplier_batch,
        version: lot.version,
        incoming_slug: lot.incoming.slug,
        incoming_number: lot.incoming.incoming_number,
        po_slug: lot.incoming.po.slug,
        po_number: lot.incoming.po.po_number,
        delivery_note_number: lot.incoming.delivery_note_number,
        delivery_note_number_internal: lot.incoming.delivery_note_number_internal,
        qc_warehouse: lot.incoming.qc_warehouse,
        destination_warehouse: lot.incoming.destination_warehouse,
        destination_kind: lot.incoming.destination_kind ?? undefined,
        ...qcItemFields(line, lot.accepted_qty),
    };
};

/** Category read for every PO behind the given lots (QC access that shows PO references, contract §5). */
export function assertLotCategories(actor: QCActor, lots: ReadonlyArray<{ incoming: { po: { supplier: SupplierCategory } } }>, action: QcCategoryAction = "read"): void {
    for (const lot of lots) assertQcCategory(actor, lot.incoming.po.supplier, action);
}

/** Permission check inside a service, for a key chosen by business state (is_system bypasses keys only). */
export function assertPermission(actor: QCActor, key: PermissionKey): void {
    if (!holdsPermission(actor, key)) throw new ForbiddenError(`Permission required: ${key}`);
}

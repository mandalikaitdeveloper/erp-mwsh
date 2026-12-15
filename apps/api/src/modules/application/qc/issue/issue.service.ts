import { Prisma, type QCIssueStatus, type QCIssueType, type StockCondition } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { BadRequestError, ConflictError, ValidationError } from "../../../../lib/errors.js";
import type { ItemStockEntry } from "../../../../lib/item-stock-ledger.js";
import { itemQtyOfLine, postItemQcGroups, readItemLines } from "../internal/direct-stock.shared.js";
import { syncPenyerahanDrafts } from "../internal/penyerahan-draft.shared.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import type { PaginatedResponse } from "../../../../types/index.js";
import {
    assertLotCategories,
    assertWarehouseNotArchived,
    dateOnly,
    downstreamExists,
    findQcReplay,
    insufficientBalance,
    isConcurrentUniqueViolation,
    lockItemLotsWithIncomings,
    lotReferenceSelect,
    nextQcNumbers,
    postingConflict,
    qcNotFound,
    qcRequestHash,
    qcScope,
    quantityMismatch,
    readablePurchaseCategories,
    readsEveryPurchaseCategory,
    refreshIncomingStatuses,
    resolveBusinessDate,
    serverBusinessDate,
    staleVersion,
    stateInvalid,
    storeQcResult,
    sumDecimal,
    supplierCategoryWhere,
    toLotReference,
    toQcAttachment,
    toQty,
    writeAuditEvents,
    ZERO,
    type LockedItemLot,
    type QCActor,
    type QCClient,
    type QCIdempotency,
    type QCReplay,
} from "../internal/qc.shared.js";
import { ResponseQCIssueSchema, type QueryQCIssueDTO, type ResponseQCIssueDTO } from "./issue.schema.js";

// Goods Issue: permanent consumption or loan from QC custody, without a mandatory approval.
// S4-2b: it serves item lots at the QC Warehouse Q only (BR3). An issue line moves GOOD to REJECT at Q in the item unit, one posting
// group per line (BR32, BR33); a LOAN return moves no stock; a settlement removes REJECT; each reversal posts the opposite entries.
// Lock order: Incoming documents of the lots, lots, the issue document, the number lock, the warehouse
// share lock, then the item rows (the ledger helper takes the last two, N4).

export type IssueResult = { issue: ResponseQCIssueDTO; replayed: boolean };
type IssueItemInput = { lot_slug: string; expected_lot_version: number; source_condition: StockCondition; qty: number };
type EventItemInput = { issue_item_slug: string; qty: number; expected_lot_version: number };
export type CreateIssueInput = {
    type: QCIssueType;
    purpose: "SAMPLING" | "CUSTOMS" | "OTHER";
    purpose_detail?: string | undefined;
    occurred_on: string;
    recipient_name: string;
    custodian_location?: string | undefined;
    due_date?: string | undefined;
    reason?: string | undefined;
    notes?: string | undefined;
    idempotency_key: string;
    items: IssueItemInput[];
};
export type ReturnIssueInput = { expected_version: number; idempotency_key: string; notes?: string | undefined; event_items: EventItemInput[] };
export type SettleIssueInput = { expected_version: number; idempotency_key: string; reason: string; event_items: EventItemInput[] };
export type ReverseIssueInput = { expected_version: number; idempotency_key: string; reason: string };
export type ReleaseIssueInput = { expected_version: number; idempotency_key: string; issue_item_slug: string; qty: number; reason: string };

// S4-2c (BR48): release errors of the contract (api.md → Error codes). 422 for a quantity the line cannot release.
const releaseQtyInvalid = (message: string) => new ValidationError(message, undefined, 422, "QC_RELEASE_QTY_INVALID");
const releaseAlreadyReversed = () => new ConflictError("Rilis sudah dibalik", "QC_RELEASE_ALREADY_REVERSED");
const releaseExists = () => new ConflictError("Balik rilis ke Good terlebih dahulu", "QC_RELEASE_EXISTS");

const TX_OPTIONS = { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 30_000 } as const;

// ─── Response projection ─────────────────────────────────────────────────────
const issueInclude = {
    qc_warehouse: { select: { slug: true, name: true } },
    items: {
        orderBy: [{ created_at: "asc" }, { id: "asc" }],
        include: {
            lot: { select: lotReferenceSelect },
            returns: { orderBy: [{ created_at: "asc" }, { id: "asc" }], include: { corrections: { select: { id: true } } } },
            settlements: { orderBy: [{ created_at: "asc" }, { id: "asc" }], include: { corrections: { select: { id: true } } } },
            releases: { orderBy: [{ created_at: "asc" }, { id: "asc" }] },
        },
    },
    corrections: {
        orderBy: [{ created_at: "asc" }, { id: "asc" }],
        include: { source_return: { select: { slug: true } }, source_settlement: { select: { slug: true } } },
    },
    audit_events: {
        orderBy: [{ created_at: "asc" }, { id: "asc" }],
        select: { slug: true, event_type: true, actor_email: true, created_at: true, lot: { select: { slug: true } } },
    },
    attachments: { orderBy: [{ created_at: "asc" }, { id: "asc" }] },
} satisfies Prisma.QCIssueInclude;
type IssueRow = Prisma.QCIssueGetPayload<{ include: typeof issueInclude }>;

// The list row reads only the columns it shows plus the item quantities of its summary: no lot chain, returns, settlements, corrections, audit events, or attachments.
const issueListSelect = {
    slug: true, issue_number: true, type: true, purpose: true, purpose_detail: true, status: true, version: true, occurred_on: true,
    recipient_name: true, custodian_location: true, due_date: true, reason: true, notes: true, reversed_by: true, reversed_at: true,
    reverse_reason: true, created_by: true, created_at: true, updated_at: true,
    qc_warehouse: { select: { slug: true, name: true } },
    items: { select: { issued_qty: true, returned_qty: true, settled_qty: true } },
} satisfies Prisma.QCIssueSelect;
type IssueListRow = Prisma.QCIssueGetPayload<{ select: typeof issueListSelect }>;

const outstandingOf = (item: { issued_qty: Prisma.Decimal; returned_qty: Prisma.Decimal; settled_qty: Prisma.Decimal }, type: QCIssueType) =>
    type === "LOAN" ? item.issued_qty.minus(item.returned_qty).minus(item.settled_qty) : new Prisma.Decimal(0);

// A reversed issue has no outstanding loan; the issued, returned, and settled quantities stay as history.
const itemOutstanding = (row: Pick<IssueListRow, "status" | "type">, item: IssueListRow["items"][number]) =>
    row.status === "REVERSED" ? ZERO : outstandingOf(item, row.type);

function mapIssueListRow(row: IssueListRow): ResponseQCIssueDTO {
    return {
        slug: row.slug,
        issue_number: row.issue_number,
        type: row.type,
        purpose: row.purpose,
        purpose_detail: row.purpose_detail,
        status: row.status,
        version: row.version,
        qc_warehouse: row.qc_warehouse,
        occurred_on: dateOnly(row.occurred_on),
        recipient_name: row.recipient_name,
        custodian_location: row.custodian_location,
        due_date: row.due_date ? dateOnly(row.due_date) : null,
        reason: row.reason,
        notes: row.notes,
        reversed_by: row.reversed_by,
        reversed_at: row.reversed_at,
        reverse_reason: row.reverse_reason,
        created_by: row.created_by,
        created_at: row.created_at,
        updated_at: row.updated_at,
        summary: {
            issued_qty: toQty(sumDecimal(row.items, (item) => item.issued_qty)),
            returned_qty: toQty(sumDecimal(row.items, (item) => item.returned_qty)),
            settled_qty: toQty(sumDecimal(row.items, (item) => item.settled_qty)),
            outstanding_qty: toQty(sumDecimal(row.items, (item) => itemOutstanding(row, item))),
            item_count: row.items.length,
        },
    };
}

// qc_issue_items refuses RETURN (database CHECK qc_issue_items_no_return_check, migration 20261205100100); the guard narrows the type.
function issueCondition(condition: StockCondition): "GOOD" | "HOLD" | "REJECT" {
    if (condition === "RETURN") throw new Error("QC issue item holds RETURN");
    return condition;
}

function mapIssue(row: IssueRow): ResponseQCIssueDTO {
    const outstanding = (item: IssueRow["items"][number]) => itemOutstanding(row, item);
    return {
        ...mapIssueListRow(row),
        items: row.items.map((item) => {
            const lot = toLotReference(item.lot);
            return {
                slug: item.slug,
                lot,
                source_condition: issueCondition(item.source_condition),
                issued_qty: toQty(item.issued_qty),
                returned_qty: toQty(item.returned_qty),
                settled_qty: toQty(item.settled_qty),
                released_qty: toQty(item.released_qty),
                outstanding_qty: toQty(outstanding(item)),
                // BR29, AC35: issued_qty in the item unit of the lot (qty × n ÷ d, the frozen line factor).
                item_unit_qty: toQty(item.issued_qty.mul(lot.item_unit_ratio.n).div(lot.item_unit_ratio.d)),
                returns: item.returns.map((entry) => ({
                    slug: entry.slug, qty: toQty(entry.qty), notes: entry.notes, occurred_on: dateOnly(entry.occurred_on),
                    created_by: entry.created_by, created_at: entry.created_at, reversed: entry.corrections.length > 0,
                })),
                settlements: item.settlements.map((entry) => ({
                    slug: entry.slug, qty: toQty(entry.qty), reason: entry.reason, occurred_on: dateOnly(entry.occurred_on),
                    created_by: entry.created_by, created_at: entry.created_at, reversed: entry.corrections.length > 0,
                })),
                releases: item.releases.map((entry) => ({
                    slug: entry.slug, qty: toQty(entry.qty), reason: entry.reason, occurred_on: dateOnly(entry.occurred_on),
                    created_by: entry.created_by, created_at: entry.created_at,
                    reversed_by: entry.reversed_by, reversed_at: entry.reversed_at, reverse_reason: entry.reverse_reason,
                })),
            };
        }),
        corrections: row.corrections.map((correction) => ({
            slug: correction.slug,
            kind: correction.kind,
            source_event_slug: correction.source_return?.slug ?? correction.source_settlement?.slug ?? null,
            reason: correction.reason,
            occurred_on: dateOnly(correction.occurred_on),
            created_by: correction.created_by,
            created_at: correction.created_at,
        })),
        timeline: row.audit_events.map((event) => ({
            slug: event.slug, event_type: event.event_type, lot_slug: event.lot?.slug ?? null,
            actor_email: event.actor_email, created_at: event.created_at,
        })),
        attachments: row.attachments.map((attachment) => toQcAttachment(attachment)),
    };
}

async function loadIssue(client: QCClient, id: string): Promise<ResponseQCIssueDTO> {
    const row = await client.qCIssue.findUnique({ where: { id }, include: issueInclude });
    if (!row) throw qcNotFound("Goods Issue tidak ditemukan");
    return mapIssue(row);
}

/** LOAN status from the item quantities (contract §8); CONSUMPTION stays POSTED until it is reversed. */
function deriveIssueStatus(type: QCIssueType, items: ReadonlyArray<{ issued_qty: Prisma.Decimal; returned_qty: Prisma.Decimal; settled_qty: Prisma.Decimal }>): QCIssueStatus {
    if (type === "CONSUMPTION") return "POSTED";
    const issued = sumDecimal(items, (item) => item.issued_qty);
    const outstanding = sumDecimal(items, (item) => outstandingOf(item, type));
    if (outstanding.equals(issued)) return "POSTED";
    if (outstanding.gt(0)) return "PARTIALLY_RETURNED";
    return sumDecimal(items, (item) => item.settled_qty).gt(0) ? "SETTLED" : "RETURNED";
}

// ─── Transaction helpers ─────────────────────────────────────────────────────
/** The first result of the mutation, or null when a concurrent identical request committed first. */
type Outcome = ResponseQCIssueDTO | null;

/** Loads the result in the mutation transaction and stores it with the idempotency key (contract §4). */
async function storeResult(tx: QCClient, idempotency: QCIdempotency, id: string): Promise<Outcome> {
    const result = await loadIssue(tx, id);
    await storeQcResult(tx, idempotency, result);
    return result;
}

/** The stored first result returns only while the actor still holds the Purchase category read key of its lots. */
async function loadReplay(replay: QCReplay & { issue_id: string }, actor: QCActor): Promise<IssueResult> {
    const row = await prisma.qCIssue.findUnique({
        where: { id: replay.issue_id },
        select: { items: { select: { lot: { select: { incoming: { select: { po: { select: { supplier: { select: { is_fragrance: true, source: true } } } } } } } } } } },
    });
    if (!row) throw qcNotFound("Goods Issue tidak ditemukan");
    assertLotCategories(actor, row.items.map((item) => item.lot));
    return { issue: ResponseQCIssueSchema.parse(replay.result), replayed: true };
}

/** Settles one mutation; a concurrent identical request that committed first becomes a replay of its stored result. */
async function settleMutation(idempotency: QCIdempotency, actor: QCActor, run: () => Promise<Outcome>): Promise<IssueResult> {
    let issue: Outcome;
    try {
        issue = await run();
    } catch (err) {
        if (!isConcurrentUniqueViolation(err)) throw err;
        issue = null;
    }
    if (issue) return { issue, replayed: false };
    const replay = await storedReplay(idempotency, actor);
    if (!replay) throw postingConflict();
    return replay;
}

async function storedReplay(idempotency: QCIdempotency, actor: QCActor): Promise<IssueResult | null> {
    const replay = await findQcReplay(prisma, idempotency);
    return replay?.issue_id ? loadReplay({ ...replay, issue_id: replay.issue_id }, actor) : null;
}

type LockedIssue = { id: string; type: QCIssueType; status: QCIssueStatus; version: number; qc_warehouse_id: string };

/** Locks the Incoming documents and lots of an issue, then the issue row (global lock order). */
async function lockIssueWithLots(tx: QCClient, issueId: string): Promise<{ issue: LockedIssue; lots: Map<string, LockedItemLot> }> {
    const items = await tx.qCIssueItem.findMany({ where: { issue_id: issueId }, select: { lot_id: true } });
    const lots = await lockItemLotsWithIncomings(tx, items.map((item) => item.lot_id));
    const [issue] = await tx.$queryRaw<LockedIssue[]>`
        SELECT id, type, status, version, qc_warehouse_id FROM qc_issues WHERE id = ${issueId}::uuid FOR UPDATE
    `;
    if (!issue) throw qcNotFound("Goods Issue tidak ditemukan");
    return { issue, lots: new Map(lots.map((lot) => [lot.id, lot])) };
}

/** BR3: a goods issue of item lots only. An issue of old lots (RM key) never shows, counts, or changes. */
const itemIssueWhere = { items: { some: { lot: { item_id: { not: null } } } } } satisfies Prisma.QCIssueWhereInput;

async function findIssueIdentity(slug: string): Promise<{ id: string }> {
    const identity = await prisma.qCIssue.findFirst({ where: { slug, ...itemIssueWhere }, select: { id: true } });
    if (!identity) throw qcNotFound("Goods Issue tidak ditemukan");
    return identity;
}

async function assertIssueCategories(tx: QCClient, issueId: string, actor: QCActor): Promise<void> {
    const items = await tx.qCIssueItem.findMany({ where: { issue_id: issueId }, select: { lot: { select: lotReferenceSelect } } });
    assertLotCategories(actor, items.map((item) => item.lot));
}

const conditionChange = (condition: StockCondition, delta: Prisma.Decimal) =>
    condition === "GOOD" ? { good: delta } : condition === "HOLD" ? { hold: delta } : { reject: delta };

/** Free quantity of one condition: GOOD that is allocated (reserved) is not free (QC-14). */
const freeOf = (lot: LockedItemLot, condition: StockCondition): Prisma.Decimal =>
    condition === "GOOD" ? lot.good_qty.minus(lot.allocated_good_qty) : condition === "HOLD" ? lot.hold_qty : lot.reject_qty;

/**
 * The two item-ledger entries of one issue line at Q (BR33): GOOD leaves and REJECT arrives by `itemQty` (the opposite pair for a
 * reversal). The ledger holds no HOLD at Q: an undecided lot stays GOOD there, so a HOLD line moves the same entries.
 */
const issuePair = (lot: LockedItemLot, qcWarehouseId: string, itemQty: Prisma.Decimal): ItemStockEntry[] => [
    { item_id: lot.item_id, item_type: lot.item_type, warehouse_id: qcWarehouseId, stock_condition: "GOOD", delta: itemQty.negated() },
    { item_id: lot.item_id, item_type: lot.item_type, warehouse_id: qcWarehouseId, stock_condition: "REJECT", delta: itemQty },
];
const reversePair = (lot: LockedItemLot, qcWarehouseId: string, itemQty: Prisma.Decimal): ItemStockEntry[] => issuePair(lot, qcWarehouseId, itemQty.negated());

type LotChange = { lotId: string; good?: Prisma.Decimal; hold?: Prisma.Decimal; reject?: Prisma.Decimal; issued?: Prisma.Decimal; loan?: Prisma.Decimal };
const LOT_COLUMNS = ["good", "hold", "reject", "issued", "loan"] as const;

/**
 * Updates lot balances with one statement: signed changes per column, version + 1. Changes are summed per lot
 * first, because UPDATE … FROM applies only one source row to a target row (one issue can hold GOOD and HOLD of a lot).
 */
async function applyLotChanges(tx: QCClient, changes: readonly LotChange[]): Promise<void> {
    const totals = new Map<string, Record<(typeof LOT_COLUMNS)[number], Prisma.Decimal>>();
    for (const change of changes) {
        const total = totals.get(change.lotId) ?? { good: ZERO, hold: ZERO, reject: ZERO, issued: ZERO, loan: ZERO };
        for (const column of LOT_COLUMNS) total[column] = total[column].plus(change[column] ?? ZERO);
        totals.set(change.lotId, total);
    }
    const rows = [...totals].map(([lotId, total]) => Prisma.sql`(${lotId}::uuid, ${total.good.toFixed(2)}::numeric,
        ${total.hold.toFixed(2)}::numeric, ${total.reject.toFixed(2)}::numeric,
        ${total.issued.toFixed(2)}::numeric, ${total.loan.toFixed(2)}::numeric)`);
    await tx.$executeRaw`
        UPDATE qc_lots AS lot
        SET good_qty = lot.good_qty + change.good, hold_qty = lot.hold_qty + change.hold, reject_qty = lot.reject_qty + change.reject,
            issued_permanent_qty = lot.issued_permanent_qty + change.issued, loan_outstanding_qty = lot.loan_outstanding_qty + change.loan,
            version = lot.version + 1, updated_at = NOW() AT TIME ZONE 'UTC'
        FROM (VALUES ${Prisma.join(rows)}) AS change(id, good, hold, reject, issued, loan)
        WHERE lot.id = change.id
    `;
}

async function refreshIssueStatus(tx: QCClient, issue: LockedIssue): Promise<void> {
    const items = await tx.qCIssueItem.findMany({ where: { issue_id: issue.id }, select: { issued_qty: true, returned_qty: true, settled_qty: true } });
    await tx.qCIssue.update({ where: { id: issue.id }, data: { status: deriveIssueStatus(issue.type, items), version: { increment: 1 } } });
}

// ─── Read ────────────────────────────────────────────────────────────────────
export const list = async (query: QueryQCIssueDTO, actor: QCActor): Promise<PaginatedResponse<ResponseQCIssueDTO, QueryQCIssueDTO>> => {
    const { skip, take } = GetPagination(query.page, query.take);
    const categories = readablePurchaseCategories(actor);
    if (categories.length === 0) return { items: [], total: 0, page: query.page, take, query };
    const and: Prisma.QCIssueWhereInput[] = [itemIssueWhere];
    // ADR 0026 §3 (Q1): with every category readable the filter is a tautology, so skip it.
    if (!readsEveryPurchaseCategory(categories)) {
        and.push({ items: { every: { lot: { incoming: { po: { supplier: supplierCategoryWhere(categories) } } } } } });
    }
    if (query.type) and.push({ type: query.type });
    if (query.purpose) and.push({ purpose: query.purpose });
    if (query.status) and.push({ status: query.status });
    if (query.qc_warehouse_slug) and.push({ qc_warehouse: { slug: query.qc_warehouse_slug } });
    if (query.incoming_slug) and.push({ items: { some: { lot: { incoming: { slug: query.incoming_slug } } } } });
    if (query.lot_slug) and.push({ items: { some: { lot: { slug: query.lot_slug } } } });
    if (query.due_before) and.push({ due_date: { lte: new Date(`${query.due_before}T00:00:00.000Z`) } });
    if (query.date_from || query.date_to) {
        and.push({ occurred_on: {
            ...(query.date_from && { gte: new Date(`${query.date_from}T00:00:00.000Z`) }),
            ...(query.date_to && { lte: new Date(`${query.date_to}T00:00:00.000Z`) }),
        } });
    }
    if (query.search) and.push({ issue_number: { startsWith: query.search.toUpperCase() } });
    const where: Prisma.QCIssueWhereInput = { AND: and };
    const [rows, total] = await Promise.all([
        prisma.qCIssue.findMany({ where, select: issueListSelect, skip, take, orderBy: [{ [query.sortBy]: query.sortOrder }, { id: "asc" }] }),
        prisma.qCIssue.count({ where }),
    ]);
    return { items: rows.map(mapIssueListRow), total, page: query.page, take, query };
};

export const detail = async (slug: string, actor: QCActor): Promise<ResponseQCIssueDTO> => {
    const row = await prisma.qCIssue.findFirst({ where: { slug, ...itemIssueWhere }, include: issueInclude });
    if (!row) throw qcNotFound("Goods Issue tidak ditemukan");
    assertLotCategories(actor, row.items.map((item) => item.lot));
    return mapIssue(row);
};

// ─── Create ──────────────────────────────────────────────────────────────────
export const create = async (data: CreateIssueInput, actor: QCActor): Promise<IssueResult> => {
    // Goods Issue takes GOOD or HOLD stock only; REJECT stays in QC custody (user decision 19 October 2026).
    // The route schema refuses REJECT first; this check also covers a caller that skips the route.
    if (data.items.some((item) => item.source_condition === "REJECT")) {
        throw new BadRequestError("Goods Issue hanya mengambil stok GOOD atau HOLD", "QC_ISSUE_CONDITION_INVALID");
    }
    const reason = data.reason?.trim() || null;
    const idempotency: QCIdempotency = {
        scope: qcScope("QC_ISSUE_CREATE", actor.id),
        key: data.idempotency_key,
        hash: qcRequestHash({
            type: data.type, purpose: data.purpose, purpose_detail: data.purpose_detail?.trim() || null,
            occurred_on: data.occurred_on, recipient_name: data.recipient_name.trim(),
            custodian_location: data.custodian_location?.trim() || null, due_date: data.due_date ?? null,
            reason, notes: data.notes?.trim() || null,
            items: data.items.map((item) => ({
                lot_slug: item.lot_slug, expected_lot_version: item.expected_lot_version, source_condition: item.source_condition,
                qty: new Prisma.Decimal(item.qty).toFixed(2),
            })).sort((left, right) => `${left.lot_slug}|${left.source_condition}`.localeCompare(`${right.lot_slug}|${right.source_condition}`)),
        }),
    };
    const replay = await storedReplay(idempotency, actor);
    if (replay) return replay;
    const documentDate = resolveBusinessDate(data.occurred_on);
    const posting = serverBusinessDate();
    if (data.type === "CONSUMPTION" && !reason) throw stateInvalid("Alasan wajib diisi untuk pengeluaran permanen");
    // BR3: a lot of an old row (RM key) is not found.
    const identities = await prisma.qCLot.findMany({ where: { slug: { in: data.items.map((item) => item.lot_slug) }, item_id: { not: null } }, select: { id: true, slug: true } });
    if (identities.length !== new Set(data.items.map((item) => item.lot_slug)).size) throw qcNotFound("Lot tidak ditemukan");
    const lotIdBySlug = new Map(identities.map((lot) => [lot.slug, lot.id]));

    return settleMutation(idempotency, actor, () => prisma.$transaction(async (tx): Promise<Outcome> => {
        const locked = new Map((await lockItemLotsWithIncomings(tx, identities.map((lot) => lot.id))).map((lot) => [lot.id, lot]));
        const references = await tx.qCLot.findMany({ where: { id: { in: [...locked.keys()] } }, select: lotReferenceSelect });
        assertLotCategories(actor, references);
        const concurrent = await findQcReplay(tx, idempotency);
        if (concurrent?.issue_id) return null;

        const lines = await readItemLines(tx, [...locked.values()].map((lot) => lot.po_item_id));
        const rows = data.items.map((item, index) => {
            const lot = locked.get(lotIdBySlug.get(item.lot_slug)!)!;
            if (lot.receive_corrections.length > 0) throw stateInvalid(`Lot ${lot.lot_code} sudah dikoreksi penerimaannya`);
            // Spec A3: Goods Issue starts after the quantity count, so a sample never looks like a supplier shortage.
            if (lot.counted_at === null) throw stateInvalid(`Lot ${lot.lot_code} belum selesai dihitung`);
            if (lot.version !== item.expected_lot_version) throw staleVersion();
            const qty = new Prisma.Decimal(item.qty);
            // BR15: the item-unit quantity is whole for an FG item and has at most 2 decimals for an RM item; checked before the ledger.
            const itemQty = itemQtyOfLine(lines.get(lot.po_item_id)!, qty, ["items", index, "qty"]);
            if (qty.gt(freeOf(lot, item.source_condition))) {
                throw insufficientBalance(`Saldo ${item.source_condition} bebas lot ${lot.lot_code} tidak mencukupi`);
            }
            return { item, lot, qty, itemQty };
        });
        // BR35: every lot sits at the one QC Warehouse Q.
        if (new Set(rows.map((row) => row.lot.qc_warehouse_id)).size !== 1) throw stateInvalid("Satu Goods Issue hanya memakai lot dari satu gudang QC");
        const qcWarehouseId = rows[0]!.lot.qc_warehouse_id;

        const [issueNumber] = await nextQcNumbers(tx, "QCG");
        // BR32, BR33: one posting group per issue line, GOOD − and REJECT + at Q (the ledger helper locks the Warehouse, then the item rows).
        const postings = await postItemQcGroups(tx, rows.map(({ lot, itemQty }) => issuePair(lot, qcWarehouseId, itemQty)), {
            actor: actor.email, reason: () => `QC Goods Issue ${issueNumber}`,
        });
        const issue = await tx.qCIssue.create({
            data: {
                slug: `qcg-${crypto.randomUUID()}`,
                issue_number: issueNumber!,
                type: data.type,
                purpose: data.purpose,
                purpose_detail: data.purpose_detail?.trim() || null,
                qc_warehouse_id: qcWarehouseId,
                occurred_on: documentDate.date,
                recipient_name: data.recipient_name.trim(),
                custodian_location: data.custodian_location?.trim() || null,
                due_date: data.type === "LOAN" && data.due_date ? new Date(`${data.due_date}T00:00:00.000Z`) : null,
                reason,
                notes: data.notes?.trim() || null,
                created_by: actor.email,
                created_by_id: actor.id,
            },
            select: { id: true },
        });
        await tx.qCIssueItem.createMany({
            data: rows.map(({ item, lot, qty }, index) => ({
                slug: `qcgi-${crypto.randomUUID()}`, issue_id: issue.id, lot_id: lot.id, qc_warehouse_id: qcWarehouseId,
                source_condition: item.source_condition, issued_qty: qty, posting_group_id: postings[index]!.posting_group_id,
            })),
        });
        await applyLotChanges(tx, rows.map(({ item, lot, qty }) => ({
            lotId: lot.id,
            ...conditionChange(item.source_condition, qty.negated()),
            ...(data.type === "LOAN" ? { loan: qty } : { issued: qty }),
        })));
        // BR40, N7: the lot GOOD fell, so its DRAFT line follows the new remaining GOOD (or goes at 0).
        await syncPenyerahanDrafts(tx, rows.map((row) => row.lot.id));
        await refreshIncomingStatuses(tx, [...new Set(rows.map((row) => row.lot.incoming_id))]);
        // One event per issue line keeps its posting group on the audit trail (BR32); the idempotency key rides the first event.
        await writeAuditEvents(tx, rows.map(({ lot, item, qty }, index) => ({
            event_type: "ISSUE_POSTED" as const, owner: { issue_id: issue.id }, actor, lot_id: lot.id,
            posting_group_id: postings[index]!.posting_group_id,
            ...(index === 0 && { idempotency }),
            payload: { type: data.type, purpose: data.purpose, lot: lot.lot_code, condition: item.source_condition, qty: qty.toFixed(2) },
        })));
        return storeResult(tx, idempotency, issue.id);
    }, TX_OPTIONS));
};

// ─── Returns and settlements (LOAN only) ─────────────────────────────────────
type EventKind = "RETURN" | "SETTLEMENT";

const eventItemsHash = (items: readonly EventItemInput[]) =>
    items.map((item) => ({ issue_item_slug: item.issue_item_slug, qty: new Prisma.Decimal(item.qty).toFixed(2), expected_lot_version: item.expected_lot_version }))
        .sort((left, right) => left.issue_item_slug.localeCompare(right.issue_item_slug));

async function recordLoanEvents(kind: EventKind, slug: string, data: ReturnIssueInput | SettleIssueInput, reason: string | null, actor: QCActor): Promise<IssueResult> {
    const idempotency: QCIdempotency = {
        scope: qcScope(kind === "RETURN" ? "QC_ISSUE_RETURN" : "QC_ISSUE_SETTLE", actor.id),
        key: data.idempotency_key,
        hash: qcRequestHash({
            slug, expected_version: data.expected_version, reason,
            notes: "notes" in data ? data.notes?.trim() || null : null, items: eventItemsHash(data.event_items),
        }),
    };
    const replay = await storedReplay(idempotency, actor);
    if (replay) return replay;
    const posting = serverBusinessDate();
    const identity = await findIssueIdentity(slug);

    return settleMutation(idempotency, actor, () => prisma.$transaction(async (tx): Promise<Outcome> => {
        const { issue, lots } = await lockIssueWithLots(tx, identity.id);
        await assertIssueCategories(tx, issue.id, actor);
        const concurrent = await findQcReplay(tx, idempotency);
        if (concurrent?.issue_id) return null;
        if (issue.type !== "LOAN") throw stateInvalid("Pengembalian dan penyelesaian hanya berlaku untuk pinjaman");
        if (issue.status !== "POSTED" && issue.status !== "PARTIALLY_RETURNED") throw stateInvalid("Pinjaman sudah selesai atau dibalik");
        if (issue.version !== data.expected_version) throw staleVersion();
        const items = await tx.qCIssueItem.findMany({ where: { issue_id: issue.id, slug: { in: data.event_items.map((row) => row.issue_item_slug) } } });
        if (items.length !== data.event_items.length) throw qcNotFound("Item Goods Issue tidak ditemukan");
        const lines = await readItemLines(tx, [...lots.values()].map((lot) => lot.po_item_id));
        const rows = data.event_items.map((row, index) => {
            const item = items.find((entry) => entry.slug === row.issue_item_slug)!;
            const lot = lots.get(item.lot_id)!;
            if (lot.version !== row.expected_lot_version) throw staleVersion();
            const qty = new Prisma.Decimal(row.qty);
            // BR15: the item-unit quantity of the event is valid before anything posts.
            const itemQty = itemQtyOfLine(lines.get(lot.po_item_id)!, qty, ["event_items", index, "qty"]);
            // returned + settled never exceeds issued (QC-12).
            if (qty.gt(outstandingOf(item, issue.type))) throw quantityMismatch("Jumlah melebihi sisa pinjaman yang belum kembali");
            return { item, lot, qty, itemQty, id: crypto.randomUUID() };
        });

        // BR33: a return moves no stock (the quantity stays REJECT at Q and moves to the lot REJECT bucket); a settlement removes
        // REJECT at Q in its own posting group (BR32).
        let settlementGroups: string[] = [];
        if (kind === "SETTLEMENT") {
            const postings = await postItemQcGroups(tx, rows.map(({ lot, itemQty }) => [
                { item_id: lot.item_id, item_type: lot.item_type, warehouse_id: issue.qc_warehouse_id, stock_condition: "REJECT" as const, delta: itemQty.negated() },
            ]), { actor: actor.email, reason: () => "QC loan settlement" });
            settlementGroups = postings.map((entry) => entry.posting_group_id);
        }
        if (kind === "RETURN") {
            await tx.qCReturn.createMany({
                data: rows.map(({ id, item, qty }) => ({
                    id, slug: `qcr-${crypto.randomUUID()}`, issue_id: issue.id, issue_item_id: item.id, qty,
                    notes: "notes" in data ? data.notes?.trim() || null : null,
                    occurred_on: posting.date, created_by: actor.email, created_by_id: actor.id,
                })),
            });
        } else {
            await tx.qCLoanSettlement.createMany({
                data: rows.map(({ id, item, qty }, index) => ({
                    id, slug: `qcs-${crypto.randomUUID()}`, issue_id: issue.id, issue_item_id: item.id, qty, reason: reason!,
                    posting_group_id: settlementGroups[index]!,
                    occurred_on: posting.date, created_by: actor.email, created_by_id: actor.id,
                })),
            });
        }
        const itemChanges = rows.map(({ item, qty }) => Prisma.sql`(${item.id}::uuid, ${qty.toFixed(2)}::numeric)`);
        if (kind === "RETURN") {
            await tx.$executeRaw`
                UPDATE qc_issue_items AS item SET returned_qty = item.returned_qty + change.qty, updated_at = NOW() AT TIME ZONE 'UTC'
                FROM (VALUES ${Prisma.join(itemChanges)}) AS change(id, qty) WHERE item.id = change.id
            `;
        } else {
            await tx.$executeRaw`
                UPDATE qc_issue_items AS item SET settled_qty = item.settled_qty + change.qty, updated_at = NOW() AT TIME ZONE 'UTC'
                FROM (VALUES ${Prisma.join(itemChanges)}) AS change(id, qty) WHERE item.id = change.id
            `;
        }
        await applyLotChanges(tx, rows.map(({ lot, qty }) => ({
            lotId: lot.id,
            loan: qty.negated(),
            // BR33: a returned quantity stays REJECT in QC custody until a release; a settled quantity becomes consumption.
            ...(kind === "RETURN" ? { reject: qty } : { issued: qty }),
        })));
        await refreshIssueStatus(tx, issue);
        await refreshIncomingStatuses(tx, [...new Set(rows.map((row) => row.lot.incoming_id))]);
        await writeAuditEvents(tx, rows.map(({ id, lot, qty }, index) => ({
            event_type: kind === "RETURN" ? "ISSUE_RETURNED" as const : "ISSUE_SETTLED" as const,
            owner: { issue_id: issue.id }, actor, lot_id: lot.id,
            source_type: kind === "RETURN" ? "QC_RETURN" : "QC_LOAN_SETTLEMENT", source_id: id,
            posting_group_id: kind === "SETTLEMENT" ? settlementGroups[index]! : null,
            ...(index === 0 && { idempotency }),
            payload: { qty: qty.toFixed(2) },
        })));
        return storeResult(tx, idempotency, issue.id);
    }, TX_OPTIONS));
}

export const recordReturns = (slug: string, data: ReturnIssueInput, actor: QCActor): Promise<IssueResult> =>
    recordLoanEvents("RETURN", slug, data, null, actor);

export const recordSettlements = (slug: string, data: SettleIssueInput, actor: QCActor): Promise<IssueResult> =>
    recordLoanEvents("SETTLEMENT", slug, data, data.reason.trim(), actor);

// ─── Reversals ───────────────────────────────────────────────────────────────
/** Reverses the whole issue once; active returns or settlements must be reversed first. */
export const reverse = async (slug: string, data: ReverseIssueInput, actor: QCActor): Promise<IssueResult> => {
    const reason = data.reason.trim();
    const idempotency: QCIdempotency = {
        scope: qcScope("QC_ISSUE_REVERSE", actor.id),
        key: data.idempotency_key,
        hash: qcRequestHash({ slug, expected_version: data.expected_version, reason }),
    };
    const replay = await storedReplay(idempotency, actor);
    if (replay) return replay;
    const posting = serverBusinessDate();
    const identity = await findIssueIdentity(slug);

    return settleMutation(idempotency, actor, () => prisma.$transaction(async (tx): Promise<Outcome> => {
        const { issue, lots } = await lockIssueWithLots(tx, identity.id);
        await assertIssueCategories(tx, issue.id, actor);
        const concurrent = await findQcReplay(tx, idempotency);
        if (concurrent?.issue_id) return null;
        if (issue.status === "REVERSED") throw stateInvalid("Goods Issue sudah dibalik");
        if (issue.version !== data.expected_version) throw staleVersion();
        const items = await tx.qCIssueItem.findMany({
            where: { issue_id: issue.id },
            include: {
                returns: { where: { corrections: { none: {} } }, select: { id: true } },
                settlements: { where: { corrections: { none: {} } }, select: { id: true } },
            },
        });
        if (items.some((item) => item.returns.length > 0 || item.settlements.length > 0)) {
            throw downstreamExists("Balik pengembalian dan penyelesaian pinjaman terlebih dahulu");
        }
        await assertWarehouseNotArchived(tx, issue.qc_warehouse_id);
        // BR33, BR32: GOOD comes back and REJECT leaves at Q, one posting group per issue line (the opposite entries of its issue).
        const lines = await readItemLines(tx, [...lots.values()].map((lot) => lot.po_item_id));
        const postings = await postItemQcGroups(tx, items.map((item) => {
            const lot = lots.get(item.lot_id)!;
            return reversePair(lot, issue.qc_warehouse_id, itemQtyOfLine(lines.get(lot.po_item_id)!, item.issued_qty, ["issued_qty"]));
        }), { actor: actor.email, reason: () => "QC Goods Issue reversal" });
        await tx.$executeRaw`
            UPDATE qc_issue_items AS item SET reverse_posting_group_id = change.group_id, updated_at = NOW() AT TIME ZONE 'UTC'
            FROM (VALUES ${Prisma.join(items.map((item, index) => Prisma.sql`(${item.id}::uuid, ${postings[index]!.posting_group_id}::uuid)`))}) AS change(id, group_id)
            WHERE item.id = change.id
        `;
        await applyLotChanges(tx, items.map((item) => ({
            lotId: item.lot_id,
            ...conditionChange(item.source_condition, item.issued_qty),
            ...(issue.type === "LOAN" ? { loan: item.issued_qty.negated() } : { issued: item.issued_qty.negated() }),
        })));
        // BR40, N7: GOOD came back to the lot, so the open DRAFT of its incoming gets its line again (or its quantity rises).
        await syncPenyerahanDrafts(tx, items.map((item) => item.lot_id));
        const correctionId = crypto.randomUUID();
        await tx.qCIssueCorrection.create({
            data: {
                // The groups sit on the lines (`qc_issue_items.reverse_posting_group_id`, BR32); the header correction has none.
                id: correctionId, slug: `qcgx-${crypto.randomUUID()}`, issue_id: issue.id, kind: "ISSUE", reason,
                occurred_on: posting.date, created_by: actor.email, created_by_id: actor.id,
            },
        });
        await tx.qCIssue.update({
            where: { id: issue.id },
            data: { status: "REVERSED", reversed_by: actor.email, reversed_at: new Date(), reverse_reason: reason, version: { increment: 1 } },
        });
        await refreshIncomingStatuses(tx, [...new Set([...lots.values()].map((lot) => lot.incoming_id))]);
        await writeAuditEvents(tx, [{
            event_type: "ISSUE_REVERSED", owner: { issue_id: issue.id }, actor, idempotency,
            source_type: "QC_ISSUE_CORRECTION", source_id: correctionId,
            payload: { reason, posting_groups: postings.map((entry) => entry.posting_group_id) },
        }]);
        return storeResult(tx, idempotency, issue.id);
    }, TX_OPTIONS));
};

async function reverseLoanEvent(kind: EventKind, slug: string, eventSlug: string, data: ReverseIssueInput, actor: QCActor): Promise<IssueResult> {
    const reason = data.reason.trim();
    const idempotency: QCIdempotency = {
        scope: qcScope(kind === "RETURN" ? "QC_ISSUE_RETURN_REVERSE" : "QC_ISSUE_SETTLE_REVERSE", actor.id),
        key: data.idempotency_key,
        hash: qcRequestHash({ slug, event_slug: eventSlug, expected_version: data.expected_version, reason }),
    };
    const replay = await storedReplay(idempotency, actor);
    if (replay) return replay;
    const posting = serverBusinessDate();
    const identity = await findIssueIdentity(slug);

    return settleMutation(idempotency, actor, () => prisma.$transaction(async (tx): Promise<Outcome> => {
        const { issue, lots } = await lockIssueWithLots(tx, identity.id);
        await assertIssueCategories(tx, issue.id, actor);
        const concurrent = await findQcReplay(tx, idempotency);
        if (concurrent?.issue_id) return null;
        if (issue.status === "REVERSED") throw stateInvalid("Goods Issue sudah dibalik");
        if (issue.version !== data.expected_version) throw staleVersion();
        const source = kind === "RETURN"
            ? await tx.qCReturn.findFirst({ where: { issue_id: issue.id, slug: eventSlug }, include: { corrections: { select: { id: true } }, issue_item: true } })
            : await tx.qCLoanSettlement.findFirst({ where: { issue_id: issue.id, slug: eventSlug }, include: { corrections: { select: { id: true } }, issue_item: true } });
        if (!source) throw qcNotFound(kind === "RETURN" ? "Pengembalian tidak ditemukan" : "Penyelesaian tidak ditemukan");
        if (source.corrections.length > 0) throw stateInvalid("Event sudah dibalik");
        const lot = lots.get(source.issue_item.lot_id)!;

        let postingGroupId: string | null = null;
        if (kind === "RETURN") {
            // BR48: the returned quantity never falls below the released quantity (the issue row lock serializes this read with a release;
            // the CHECK qc_issue_items_release_check stays the backstop).
            if (source.issue_item.returned_qty.minus(source.qty).lt(source.issue_item.released_qty)) throw releaseExists();
            // BR33: a return moved no stock, so its reversal moves none; the quantity leaves the lot REJECT bucket (it must not be released yet).
            if (lot.reject_qty.lt(source.qty)) throw insufficientBalance("REJECT hasil pengembalian sudah dipakai atau dilepas");
            await applyLotChanges(tx, [{ lotId: lot.id, reject: source.qty.negated(), loan: source.qty }]);
            await tx.qCIssueItem.update({ where: { id: source.issue_item.id }, data: { returned_qty: { decrement: source.qty } } });
        } else {
            // BR33, BR32: a settlement removed REJECT at Q; its reversal puts it back in its own posting group and reopens the loan.
            const [line] = (await readItemLines(tx, [lot.po_item_id])).values();
            const itemQty = itemQtyOfLine(line!, source.qty, ["settled_qty"]);
            const [posted] = await postItemQcGroups(tx, [[
                { item_id: lot.item_id, item_type: lot.item_type, warehouse_id: issue.qc_warehouse_id, stock_condition: "REJECT", delta: itemQty },
            ]], { actor: actor.email, reason: () => "QC loan settlement reversal" });
            postingGroupId = posted!.posting_group_id;
            await applyLotChanges(tx, [{ lotId: lot.id, issued: source.qty.negated(), loan: source.qty }]);
            await tx.qCIssueItem.update({ where: { id: source.issue_item.id }, data: { settled_qty: { decrement: source.qty } } });
        }
        const correctionId = crypto.randomUUID();
        await tx.qCIssueCorrection.create({
            data: {
                id: correctionId, slug: `qcgx-${crypto.randomUUID()}`, issue_id: issue.id, kind,
                ...(kind === "RETURN" ? { return_id: source.id } : { settlement_id: source.id }),
                reason, posting_group_id: postingGroupId, occurred_on: posting.date, created_by: actor.email, created_by_id: actor.id,
            },
        });
        await refreshIssueStatus(tx, issue);
        await refreshIncomingStatuses(tx, [lot.incoming_id]);
        await writeAuditEvents(tx, [{
            event_type: kind === "RETURN" ? "ISSUE_RETURN_REVERSED" : "ISSUE_SETTLEMENT_REVERSED",
            owner: { issue_id: issue.id }, actor, lot_id: lot.id, idempotency, posting_group_id: postingGroupId,
            source_type: "QC_ISSUE_CORRECTION", source_id: correctionId, payload: { event_slug: eventSlug, reason },
        }]);
        return storeResult(tx, idempotency, issue.id);
    }, TX_OPTIONS));
}

export const reverseReturn = (slug: string, eventSlug: string, data: ReverseIssueInput, actor: QCActor): Promise<IssueResult> =>
    reverseLoanEvent("RETURN", slug, eventSlug, data, actor);

export const reverseSettlement = (slug: string, eventSlug: string, data: ReverseIssueInput, actor: QCActor): Promise<IssueResult> =>
    reverseLoanEvent("SETTLEMENT", slug, eventSlug, data, actor);

// ─── Release "Lepas ke Good" and its reversal (S4-2c, BR48) ──────────────────
// The release is the only writer of `released_qty` (L216). It moves the quantity from the lot REJECT bucket to the lot GOOD bucket and
// REJECT to GOOD of the item at Q in one posting group (BR32), then runs the DRAFT sync (BR40, N5). The issue row lock serializes it
// with a return reversal of the same line; the CHECK qc_issue_items_release_check stays the backstop.
export const release = async (slug: string, data: ReleaseIssueInput, actor: QCActor): Promise<IssueResult> => {
    const reason = data.reason.trim();
    const idempotency: QCIdempotency = {
        scope: qcScope("QC_ISSUE_RELEASE", actor.id),
        key: data.idempotency_key,
        hash: qcRequestHash({ slug, expected_version: data.expected_version, issue_item_slug: data.issue_item_slug, qty: new Prisma.Decimal(data.qty).toFixed(2), reason }),
    };
    const replay = await storedReplay(idempotency, actor);
    if (replay) return replay;
    const posting = serverBusinessDate();
    const identity = await findIssueIdentity(slug);

    return settleMutation(idempotency, actor, () => prisma.$transaction(async (tx): Promise<Outcome> => {
        const { issue, lots } = await lockIssueWithLots(tx, identity.id);
        await assertIssueCategories(tx, issue.id, actor);
        const concurrent = await findQcReplay(tx, idempotency);
        if (concurrent?.issue_id) return null;
        if (issue.status === "REVERSED") throw stateInvalid("Goods Issue sudah dibalik");
        if (issue.version !== data.expected_version) throw staleVersion();
        const item = await tx.qCIssueItem.findFirst({ where: { issue_id: issue.id, slug: data.issue_item_slug } });
        if (!item) throw qcNotFound("Item Goods Issue tidak ditemukan");
        if (issue.type !== "LOAN") throw releaseQtyInvalid("Rilis ke Good hanya berlaku untuk pinjaman");
        const qty = new Prisma.Decimal(data.qty);
        if (qty.gt(item.returned_qty.minus(item.released_qty))) throw releaseQtyInvalid("Jumlah melebihi pengembalian yang belum dirilis");
        const lot = lots.get(item.lot_id)!;
        const [line] = (await readItemLines(tx, [lot.po_item_id])).values();
        // BR15: the item-unit quantity of the release is valid before anything posts.
        const itemQty = itemQtyOfLine(line!, qty, ["qty"]);
        if (lot.reject_qty.lt(qty)) throw insufficientBalance(`Saldo REJECT lot ${lot.lot_code} tidak mencukupi`);
        await assertWarehouseNotArchived(tx, issue.qc_warehouse_id);

        // BR48, BR32: REJECT leaves and GOOD arrives at Q, the opposite entries of an issue line, in one posting group.
        const [posted] = await postItemQcGroups(tx, [reversePair(lot, issue.qc_warehouse_id, itemQty)], { actor: actor.email, reason: () => "QC release to GOOD" });
        const releaseId = crypto.randomUUID();
        await tx.qCIssueRelease.create({
            data: {
                id: releaseId, slug: `qcrl-${crypto.randomUUID()}`, issue_id: issue.id, issue_item_id: item.id, qty, reason,
                posting_group_id: posted!.posting_group_id, occurred_on: posting.date, created_by: actor.email, created_by_id: actor.id,
            },
        });
        await tx.qCIssueItem.update({ where: { id: item.id }, data: { released_qty: { increment: qty } } });
        await applyLotChanges(tx, [{ lotId: lot.id, reject: qty.negated(), good: qty }]);
        // BR40, N5: the lot GOOD rose, so its DRAFT line follows the new remaining GOOD (or appears).
        await syncPenyerahanDrafts(tx, [lot.id]);
        await tx.qCIssue.update({ where: { id: issue.id }, data: { version: { increment: 1 } } });
        await refreshIncomingStatuses(tx, [lot.incoming_id]);
        await writeAuditEvents(tx, [{
            event_type: "ISSUE_RELEASED", owner: { issue_id: issue.id }, actor, lot_id: lot.id, idempotency,
            source_type: "QC_ISSUE_RELEASE", source_id: releaseId, posting_group_id: posted!.posting_group_id,
            payload: { qty: qty.toFixed(2), reason },
        }]);
        return storeResult(tx, idempotency, issue.id);
    }, TX_OPTIONS));
};

/** Reverses one release, once and whole (BR48): the opposite entries in their own posting group, the quantity leaves the lot GOOD. */
export const reverseRelease = async (slug: string, releaseSlug: string, data: ReverseIssueInput, actor: QCActor): Promise<IssueResult> => {
    const reason = data.reason.trim();
    const idempotency: QCIdempotency = {
        scope: qcScope("QC_ISSUE_RELEASE_REVERSE", actor.id),
        key: data.idempotency_key,
        hash: qcRequestHash({ slug, release_slug: releaseSlug, expected_version: data.expected_version, reason }),
    };
    const replay = await storedReplay(idempotency, actor);
    if (replay) return replay;
    const posting = serverBusinessDate();
    const identity = await findIssueIdentity(slug);

    return settleMutation(idempotency, actor, () => prisma.$transaction(async (tx): Promise<Outcome> => {
        const { issue, lots } = await lockIssueWithLots(tx, identity.id);
        await assertIssueCategories(tx, issue.id, actor);
        const concurrent = await findQcReplay(tx, idempotency);
        if (concurrent?.issue_id) return null;
        const source = await tx.qCIssueRelease.findFirst({ where: { issue_id: issue.id, slug: releaseSlug }, include: { issue_item: true } });
        if (!source) throw qcNotFound("Rilis tidak ditemukan");
        // D12: the state check comes before the version check, so a second reversal from a stale screen still names the cause.
        if (source.reversed_at !== null) throw releaseAlreadyReversed();
        if (issue.version !== data.expected_version) throw staleVersion();
        const lot = lots.get(source.issue_item.lot_id)!;
        const [line] = (await readItemLines(tx, [lot.po_item_id])).values();
        const itemQty = itemQtyOfLine(line!, source.qty, ["qty"]);
        // The quantity must still sit in the remaining GOOD of the lot (a goods issue or a `Penyerahan` may have taken it).
        if (freeOf(lot, "GOOD").lt(source.qty)) throw insufficientBalance(`Saldo GOOD bebas lot ${lot.lot_code} tidak mencukupi untuk membalik rilis`);
        await assertWarehouseNotArchived(tx, issue.qc_warehouse_id);

        // GOOD at Q must cover it too: the ledger refuses a shortfall with 400 STOCK_INSUFFICIENT.
        const [posted] = await postItemQcGroups(tx, [issuePair(lot, issue.qc_warehouse_id, itemQty)], { actor: actor.email, reason: () => "QC release reversal" });
        const marked = await tx.qCIssueRelease.updateMany({
            where: { id: source.id, reversed_at: null },
            data: {
                reversed_by: actor.email, reversed_by_id: actor.id, reversed_at: new Date(), reverse_reason: reason,
                reverse_posting_group_id: posted!.posting_group_id,
            },
        });
        if (marked.count !== 1) throw releaseAlreadyReversed();
        await tx.qCIssueItem.update({ where: { id: source.issue_item.id }, data: { released_qty: { decrement: source.qty } } });
        await applyLotChanges(tx, [{ lotId: lot.id, good: source.qty.negated(), reject: source.qty }]);
        // BR40, N5: the lot GOOD fell, so its DRAFT line follows the new remaining GOOD (or goes at 0).
        await syncPenyerahanDrafts(tx, [lot.id]);
        await tx.qCIssue.update({ where: { id: issue.id }, data: { version: { increment: 1 } } });
        await refreshIncomingStatuses(tx, [lot.incoming_id]);
        await writeAuditEvents(tx, [{
            event_type: "ISSUE_RELEASE_REVERSED", owner: { issue_id: issue.id }, actor, lot_id: lot.id, idempotency,
            source_type: "QC_ISSUE_RELEASE", source_id: source.id, posting_group_id: posted!.posting_group_id,
            payload: { release_slug: releaseSlug, qty: source.qty.toFixed(2), reason, occurred_on: dateOnly(posting.date) },
        }]);
        return storeResult(tx, idempotency, issue.id);
    }, TX_OPTIONS));
};

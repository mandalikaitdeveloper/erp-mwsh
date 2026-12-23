import { Prisma, type QCIssuePurpose, type QCIssueStatus, type QCIssueType, type StockCondition } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { BadRequestError, ConflictError } from "../../../../lib/errors.js";
import { postQcLotStock } from "../internal/qc-item-stock.shared.js";
import {
    applyLotChanges,
    assertHoldRemains,
    assertItemUnitQuantities,
    assertNoFinalDecisionWaits,
    assertQcWarehouse,
    conditionChange,
    destinationTargets,
    freeOf,
    ledgerEntry,
    postGoodsIssue,
    returnCondition,
} from "../internal/goods-issue.shared.js";
import { assertWaitingIssuesRemain } from "../internal/recheck-issue.shared.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import type { PaginatedResponse } from "../../../../types/index.js";
import {
    assertLotCategories,
    assertWarehouseNotArchived,
    dateOnly,
    downstreamExists,
    findQcReplay,
    insufficientBalance,
    lockItemLotsWithIncomings,
    lotReferenceSelect,
    nextQcNumbers,
    qcItemFields,
    qcNotFound,
    qcRequestHash,
    qcScope,
    quantityMismatch,
    readableQcCategories,
    readsEveryQcCategory,
    refreshIncomingStatuses,
    resolveBusinessDate,
    serverBusinessDate,
    settleQcMutation,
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
import { ResponseQCIssueSchema, type QCIssueReversalBlockedDTO, type QueryQCIssueDTO, type ResponseQCIssueDTO } from "./issue.schema.js";

// Goods Issue: permanent consumption or loan from QC custody, without a mandatory approval.
// Lock order: Incoming documents of the lots, lots, the issue document, the number lock, the warehouse
// share lock, then the ledger. Stock posts on the item ledger through the QC adapter (BR2): the lot names the item and the line unit
// converts to the item unit (BR15). A lot has no FG pair (BR13). The S4-2c exits (release, return without a stock move, settlement
// REJECT exit) do not exist here (BR5).

export type IssueResult = { issue: ResponseQCIssueDTO; replayed: boolean };
type IssueItemInput = { lot_slug: string; expected_lot_version: number; source_condition: StockCondition; qty: number };
type EventItemInput = { issue_item_slug: string; qty: number; expected_lot_version: number };
export type CreateIssueInput = {
    type: QCIssueType;
    purpose: QCIssuePurpose;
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

const TX_OPTIONS = { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 30_000 } as const;

// ─── Response projection ─────────────────────────────────────────────────────
// special-test BR11: the destructive special test whose destroyed units the Goods Issue posts, read with the page (no per-row read).
const specialTestSelect = { select: { name: true } } as const;

const issueInclude = {
    qc_warehouse: { select: { slug: true, name: true } },
    special_test: specialTestSelect,
    items: {
        orderBy: [{ created_at: "asc" }, { id: "asc" }],
        include: {
            lot: { select: lotReferenceSelect },
            returns: { orderBy: [{ created_at: "asc" }, { id: "asc" }], include: { corrections: { select: { id: true } } } },
            settlements: { orderBy: [{ created_at: "asc" }, { id: "asc" }], include: { corrections: { select: { id: true } } } },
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

// The list row reads only the columns it shows plus the item quantities of its summary and the lot code of each item: no lot chain,
// returns, settlements, corrections, audit events, or attachments.
const issueListSelect = {
    slug: true, issue_number: true, type: true, purpose: true, purpose_detail: true, status: true, version: true, occurred_on: true,
    recipient_name: true, custodian_location: true, due_date: true, reason: true, notes: true, reversed_by: true, reversed_at: true,
    reverse_reason: true, created_by: true, created_at: true, updated_at: true,
    qc_warehouse: { select: { slug: true, name: true } },
    special_test: specialTestSelect,
    items: { select: { issued_qty: true, returned_qty: true, settled_qty: true, lot: { select: { lot_code: true } } } },
} satisfies Prisma.QCIssueSelect;
type IssueListRow = Prisma.QCIssueGetPayload<{ select: typeof issueListSelect }>;

const outstandingOf = (item: { issued_qty: Prisma.Decimal; returned_qty: Prisma.Decimal; settled_qty: Prisma.Decimal }, type: QCIssueType) =>
    type === "LOAN" ? item.issued_qty.minus(item.returned_qty).minus(item.settled_qty) : new Prisma.Decimal(0);

/** The lot code of the items, or null when they hold more than one lot (special-test api.md → Goods Issue list). */
const lotCodeOf = (items: ReadonlyArray<{ lot: { lot_code: string } }>): string | null => {
    const codes = new Set(items.map((item) => item.lot.lot_code));
    return codes.size === 1 ? [...codes][0]! : null;
};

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
        lot_code: lotCodeOf(row.items),
        special_test: row.special_test,
    };
}

/** An issue line never holds the RETURN condition of the item ledger; a stored one is a broken row (the generic 500). */
function issueCondition(condition: StockCondition): "GOOD" | "HOLD" | "REJECT" {
    if (condition === "RETURN") throw new Error("QC_ISSUE_CONDITION_UNEXPECTED: issue line with condition RETURN");
    return condition;
}

/** BR29: the issued quantity in the item unit (× the frozen factor of the PO line). A lot without its line is a broken row. */
function itemUnitQtyOf(item: IssueRow["items"][number]): number {
    const line = item.lot.incoming_item?.po_item;
    if (!line) throw new Error("QC_ITEM_LINE_EXPECTED: item lot without its PO line");
    return qcItemFields(line, item.issued_qty).item_unit_qty;
}

function mapIssue(row: IssueRow, reversalBlocked: QCIssueReversalBlockedDTO | null): ResponseQCIssueDTO {
    const outstanding = (item: IssueRow["items"][number]) => itemOutstanding(row, item);
    return {
        ...mapIssueListRow(row),
        reversal_blocked: reversalBlocked,
        items: row.items.map((item) => ({
            slug: item.slug,
            lot: toLotReference(item.lot),
            source_condition: issueCondition(item.source_condition),
            issued_qty: toQty(item.issued_qty),
            returned_qty: toQty(item.returned_qty),
            settled_qty: toQty(item.settled_qty),
            outstanding_qty: toQty(outstanding(item)),
            item_unit_qty: itemUnitQtyOf(item),
            returns: item.returns.map((entry) => ({
                slug: entry.slug, qty: toQty(entry.qty), notes: entry.notes, occurred_on: dateOnly(entry.occurred_on),
                created_by: entry.created_by, created_at: entry.created_at, reversed: entry.corrections.length > 0,
            })),
            settlements: item.settlements.map((entry) => ({
                slug: entry.slug, qty: toQty(entry.qty), reason: entry.reason, occurred_on: dateOnly(entry.occurred_on),
                created_by: entry.created_by, created_at: entry.created_at, reversed: entry.corrections.length > 0,
            })),
        })),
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

/**
 * special-test BR23: the lot of a destructive Goods Issue that is no longer undecided: no undecided quantity left, a final decision or
 * "Tolak seluruh lot" (an active DECIDED decision), or a Penyerahan. Undefined while every lot is undecided. The reversal calls it
 * under the lot locks. One statement for the lots and one for their final decisions (D09).
 */
async function decidedLotOf(client: QCClient, lotIds: readonly string[]): Promise<{ lot_code: string } | undefined> {
    const lots = await client.qCLot.findMany({
        where: { id: { in: [...lotIds] } },
        select: {
            lot_code: true, hold_qty: true, handed_over_qty: true,
            decisions: { where: { result: "DECIDED", corrections: { none: {} } }, select: { id: true } },
        },
    });
    return lots.find((lot) => lot.hold_qty.lte(0) || lot.handed_over_qty.gt(0) || lot.decisions.length > 0);
}

const specialSampleLotDecided = (lotCode: string) => new ConflictError(
    `Lot ${lotCode} sudah diputuskan atau tidak punya jumlah yang belum diputuskan. Goods Issue uji khusus tidak bisa dibalik`,
    "QC_SPECIAL_SAMPLE_LOT_DECIDED",
);

/**
 * full-inspection A5: a lot with an active result of "Sortir 100%" among the lines that credit HOLD. Nobody sorted those units, and the
 * final decision would count them as GOOD. The final decision keeps the result active. One statement, and none without such a line (D09).
 * A mutation calls it under the lot locks. The reversal of a return debits HOLD, and a settlement moves no stock, so neither needs it.
 */
async function creditsSortedLot(client: QCClient, lines: ReadonlyArray<{ lot_id: string; condition: StockCondition }>): Promise<boolean> {
    const lotIds = lines.filter((line) => line.condition === "HOLD").map((line) => line.lot_id);
    if (lotIds.length === 0) return false;
    return (await client.qCDecision.count({ where: { lot_id: { in: lotIds }, checked_qty: { not: null }, corrections: { none: {} } } })) > 0;
}

/** The lines of a reversal: each one goes back to the condition that the Goods Issue took. */
const reversalLines = (items: ReadonlyArray<{ lot_id: string; source_condition: StockCondition }>) =>
    items.map((item) => ({ lot_id: item.lot_id, condition: item.source_condition }));

/** The text of full-inspection ui.md → Goods Issue detail; the return dialog shows it too. */
const lotSorted = () => new ConflictError("Lot sudah disortir. Koreksi hasil sortir dulu.", "QC_LOT_SORTED");

/**
 * Why "Balik" is refused now, in the order of `reverse`: the decided lot of a special test (special-test api.md → Goods Issue detail),
 * then the sorted lot of any Goods Issue from HOLD (full-inspection A5).
 */
async function reversalBlockedOf(client: QCClient, row: Pick<IssueRow, "status" | "special_test" | "items">): Promise<QCIssueReversalBlockedDTO | null> {
    if (row.status === "REVERSED") return null;
    if (row.special_test !== null && (await decidedLotOf(client, row.items.map((item) => item.lot_id)))) return "LOT_DECIDED";
    return (await creditsSortedLot(client, reversalLines(row.items))) ? "LOT_SORTED" : null;
}

async function loadIssue(client: QCClient, id: string): Promise<ResponseQCIssueDTO> {
    const row = await client.qCIssue.findUnique({ where: { id }, include: issueInclude });
    if (!row) throw qcNotFound("Goods Issue tidak ditemukan");
    return mapIssue(row, await reversalBlockedOf(client, row));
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

/** The stored first result returns only while the actor still holds the QC category read key of its lots. */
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
    return settleQcMutation(async () => {
        const issue = await run();
        return issue && { issue, replayed: false };
    }, () => storedReplay(idempotency, actor));
}

async function storedReplay(idempotency: QCIdempotency, actor: QCActor): Promise<IssueResult | null> {
    const replay = await findQcReplay(prisma, idempotency);
    return replay?.issue_id ? loadReplay({ ...replay, issue_id: replay.issue_id }, actor) : null;
}

type LockedIssue = { id: string; type: QCIssueType; status: QCIssueStatus; version: number; qc_warehouse_id: string; special_test_id: string | null };

/** Locks the Incoming documents and lots of an issue, then the issue row (global lock order). */
async function lockIssueWithLots(tx: QCClient, issueId: string): Promise<{ issue: LockedIssue; lots: Map<string, LockedItemLot> }> {
    const items = await tx.qCIssueItem.findMany({ where: { issue_id: issueId }, select: { lot_id: true } });
    const lots = await lockItemLotsWithIncomings(tx, items.map((item) => item.lot_id));
    const [issue] = await tx.$queryRaw<LockedIssue[]>`
        SELECT id, type, status, version, qc_warehouse_id, special_test_id FROM qc_issues WHERE id = ${issueId}::uuid FOR UPDATE
    `;
    if (!issue) throw qcNotFound("Goods Issue tidak ditemukan");
    return { issue, lots: new Map(lots.map((lot) => [lot.id, lot])) };
}

/** BR3: a Goods Issue of item lots only. An issue of old lots (RM key) never shows, counts, or changes. */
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

async function refreshIssueStatus(tx: QCClient, issue: LockedIssue): Promise<void> {
    const items = await tx.qCIssueItem.findMany({ where: { issue_id: issue.id }, select: { issued_qty: true, returned_qty: true, settled_qty: true } });
    await tx.qCIssue.update({ where: { id: issue.id }, data: { status: deriveIssueStatus(issue.type, items), version: { increment: 1 } } });
}

// ─── Read ────────────────────────────────────────────────────────────────────
export const list = async (query: QueryQCIssueDTO, actor: QCActor): Promise<PaginatedResponse<ResponseQCIssueDTO, QueryQCIssueDTO>> => {
    const { skip, take } = GetPagination(query.page, query.take);
    const categories = readableQcCategories(actor);
    if (categories.length === 0) return { items: [], total: 0, page: query.page, take, query };
    const and: Prisma.QCIssueWhereInput[] = [itemIssueWhere];
    // ADR 0026 §3 (Q1): with every category readable the filter is a tautology, so skip it.
    if (!readsEveryQcCategory(categories)) {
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
    return mapIssue(row, await reversalBlockedOf(prisma, row));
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
    const identities = await prisma.qCLot.findMany({ where: { slug: { in: data.items.map((item) => item.lot_slug) }, item_id: { not: null } }, select: { id: true, slug: true } });
    if (identities.length !== new Set(data.items.map((item) => item.lot_slug)).size) throw qcNotFound("Lot tidak ditemukan");
    const lotIdBySlug = new Map(identities.map((lot) => [lot.slug, lot.id]));

    return settleMutation(idempotency, actor, () => prisma.$transaction(async (tx): Promise<Outcome> => {
        const locked = new Map((await lockItemLotsWithIncomings(tx, identities.map((lot) => lot.id))).map((lot) => [lot.id, lot]));
        const references = await tx.qCLot.findMany({ where: { id: { in: [...locked.keys()] } }, select: lotReferenceSelect });
        assertLotCategories(actor, references);
        const concurrent = await findQcReplay(tx, idempotency);
        if (concurrent?.issue_id) return null;

        const lines = data.items.map((item) => ({
            lot: locked.get(lotIdBySlug.get(item.lot_slug)!)!, expected_version: item.expected_lot_version,
            source_condition: item.source_condition, qty: new Prisma.Decimal(item.qty),
        }));
        const [issueNumber] = await nextQcNumbers(tx, "QCG");
        const issue = await postGoodsIssue(tx, {
            issue_number: issueNumber!,
            type: data.type,
            purpose: data.purpose,
            purpose_detail: data.purpose_detail?.trim() || null,
            occurred_on: documentDate.date,
            recipient_name: data.recipient_name.trim(),
            custodian_location: data.custodian_location?.trim() || null,
            due_date: data.type === "LOAN" && data.due_date ? new Date(`${data.due_date}T00:00:00.000Z`) : null,
            reason,
            notes: data.notes?.trim() || null,
        }, lines, { period: posting.period, actor, idempotency });
        await refreshIncomingStatuses(tx, [...new Set(lines.map((line) => line.lot.incoming_id))]);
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
        const matched = data.event_items.map((row) => {
            const item = items.find((entry) => entry.slug === row.issue_item_slug)!;
            const lot = lots.get(item.lot_id)!;
            if (lot.version !== row.expected_lot_version) throw staleVersion();
            return { item, lot, qty: new Prisma.Decimal(row.qty) };
        });
        // BR15: the item-unit rule (whole for an FG item) also covers a settlement, which moves no stock.
        await assertItemUnitQuantities(tx, matched.map(({ lot, qty }, index) => ({ lot, qty, path: ["event_items", index, "qty"] })));
        if (kind === "RETURN" && (await creditsSortedLot(tx, matched.map(({ lot }) => ({ lot_id: lot.id, condition: returnCondition(lot) }))))) throw lotSorted();
        const rows = matched.map(({ item, lot, qty }) => {
            // returned + settled never exceeds issued (QC-12).
            if (qty.gt(outstandingOf(item, issue.type))) throw quantityMismatch("Jumlah melebihi sisa pinjaman yang belum kembali");
            return { item, lot, qty, id: crypto.randomUUID() };
        });

        const postingGroupId = kind === "RETURN" ? crypto.randomUUID() : null;
        if (kind === "RETURN") {
            // A return refills the place of the lot (BR17), in the item ledger (BR2).
            const targets = destinationTargets(rows.map((row) => row.lot));
            if (targets.size === 0) await assertQcWarehouse(tx, issue.qc_warehouse_id);
            await postQcLotStock(
                tx,
                rows.map(({ lot, qty }) => ledgerEntry(lot, returnCondition(lot), qty, targets)),
                { posting_group_id: postingGroupId!, actor: actor.email, reason: "QC loan return" },
            );
            await tx.qCReturn.createMany({
                data: rows.map(({ id, item, qty }) => ({
                    id, slug: `qcr-${crypto.randomUUID()}`, issue_id: issue.id, issue_item_id: item.id, qty,
                    notes: "notes" in data ? data.notes?.trim() || null : null, posting_group_id: postingGroupId!,
                    occurred_on: posting.date, created_by: actor.email, created_by_id: actor.id,
                })),
            });
        } else {
            // A settlement turns the loan into consumption; QC stock does not change a second time (QC-13).
            await tx.qCLoanSettlement.createMany({
                data: rows.map(({ id, item, qty }) => ({
                    id, slug: `qcs-${crypto.randomUUID()}`, issue_id: issue.id, issue_item_id: item.id, qty, reason: reason!,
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
            ...(kind === "RETURN" ? conditionChange(returnCondition(lot), qty) : { issued: qty }),
        })));
        await refreshIssueStatus(tx, issue);
        await refreshIncomingStatuses(tx, [...new Set(rows.map((row) => row.lot.incoming_id))]);
        await writeAuditEvents(tx, rows.map(({ id, lot, qty }, index) => ({
            event_type: kind === "RETURN" ? "ISSUE_RETURNED" as const : "ISSUE_SETTLED" as const,
            owner: { issue_id: issue.id }, actor, lot_id: lot.id,
            source_type: kind === "RETURN" ? "QC_RETURN" : "QC_LOAN_SETTLEMENT", source_id: id,
            posting_group_id: postingGroupId,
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
        // special-test BR23, AB10: the destroyed units come back only while the lot is undecided. The lots are locked, so a final
        // decision or "Tolak seluruh lot" that waits for them reads this reversal, and the other way around.
        const decided = issue.special_test_id === null ? undefined : await decidedLotOf(tx, [...lots.keys()]);
        if (decided) throw specialSampleLotDecided(decided.lot_code);
        const items = await tx.qCIssueItem.findMany({
            where: { issue_id: issue.id },
            include: {
                returns: { where: { corrections: { none: {} } }, select: { id: true } },
                settlements: { where: { corrections: { none: {} } }, select: { id: true } },
            },
        });
        // Before the returns: a return cannot be reversed while the lot waits for its final decision, so the result goes first (A5).
        if (await creditsSortedLot(tx, reversalLines(items))) throw lotSorted();
        if (items.some((item) => item.returns.length > 0 || item.settlements.length > 0)) {
            throw downstreamExists("Balik pengembalian dan penyelesaian pinjaman terlebih dahulu");
        }
        const targets = destinationTargets(lots.values());
        if (targets.size === 0) await assertQcWarehouse(tx, issue.qc_warehouse_id);
        await assertWarehouseNotArchived(tx, issue.qc_warehouse_id);
        const postingGroupId = crypto.randomUUID();
        await postQcLotStock(
            tx,
            items.map((item) => ledgerEntry(lots.get(item.lot_id)!, item.source_condition, item.issued_qty, targets)),
            { posting_group_id: postingGroupId, actor: actor.email, reason: "QC Goods Issue reversal" },
        );
        await applyLotChanges(tx, items.map((item) => ({
            lotId: item.lot_id,
            ...conditionChange(item.source_condition, item.issued_qty),
            ...(issue.type === "LOAN" ? { loan: item.issued_qty.negated() } : { issued: item.issued_qty.negated() }),
            // special-test BR22: the special balance counts only the posted special-test Goods Issues (deferred balance trigger).
            ...(issue.special_test_id !== null && { special: item.issued_qty.negated() }),
        })));
        const correctionId = crypto.randomUUID();
        await tx.qCIssueCorrection.create({
            data: {
                id: correctionId, slug: `qcgx-${crypto.randomUUID()}`, issue_id: issue.id, kind: "ISSUE", reason,
                posting_group_id: postingGroupId, occurred_on: posting.date, created_by: actor.email, created_by_id: actor.id,
            },
        });
        await tx.qCIssue.update({
            where: { id: issue.id },
            data: { status: "REVERSED", reversed_by: actor.email, reversed_at: new Date(), reverse_reason: reason, version: { increment: 1 } },
        });
        await refreshIncomingStatuses(tx, [...new Set([...lots.values()].map((lot) => lot.incoming_id))]);
        await writeAuditEvents(tx, [{
            event_type: "ISSUE_REVERSED", owner: { issue_id: issue.id }, actor, idempotency, posting_group_id: postingGroupId,
            source_type: "QC_ISSUE_CORRECTION", source_id: correctionId, payload: { reason },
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
        const eventInclude = { corrections: { select: { id: true } }, issue_item: true } as const;
        // The kind names the table. Both rows carry `posting_group_id` in the merged schema, so the row shape cannot tell them apart.
        const returned = kind === "RETURN" ? await tx.qCReturn.findFirst({ where: { issue_id: issue.id, slug: eventSlug }, include: eventInclude }) : null;
        const settled = kind === "SETTLEMENT" ? await tx.qCLoanSettlement.findFirst({ where: { issue_id: issue.id, slug: eventSlug }, include: eventInclude }) : null;
        const source = returned ?? settled;
        if (!source) throw qcNotFound(kind === "RETURN" ? "Pengembalian tidak ditemukan" : "Penyelesaian tidak ditemukan");
        if (source.corrections.length > 0) throw stateInvalid("Event sudah dibalik");
        const lot = lots.get(source.issue_item.lot_id)!;

        let postingGroupId: string | null = null;
        if (returned) {
            // The returned quantity must still be free where the return put it (BR19).
            const targets = destinationTargets([lot]);
            const condition = returnCondition(lot);
            if (freeOf(lot, condition).lt(source.qty)) {
                throw insufficientBalance(condition === "GOOD" ? "GOOD hasil pengembalian sudah dipakai" : "HOLD hasil pengembalian sudah dipakai atau diputuskan");
            }
            if (condition === "HOLD") {
                assertHoldRemains(lot, source.qty);
                await assertNoFinalDecisionWaits(tx, [lot]);
                await assertWaitingIssuesRemain(tx, [{ lot, left: lot.hold_qty.minus(source.qty) }]);
            }
            postingGroupId = crypto.randomUUID();
            if (targets.size === 0) await assertQcWarehouse(tx, issue.qc_warehouse_id);
            await postQcLotStock(
                tx,
                [ledgerEntry(lot, condition, source.qty.negated(), targets)],
                { posting_group_id: postingGroupId, actor: actor.email, reason: "QC loan return reversal" },
            );
            await applyLotChanges(tx, [{ lotId: lot.id, ...conditionChange(condition, source.qty.negated()), loan: source.qty }]);
            await tx.qCIssueItem.update({ where: { id: source.issue_item.id }, data: { returned_qty: { decrement: source.qty } } });
        } else {
            // A settlement reversal reopens the loan without a stock movement.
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

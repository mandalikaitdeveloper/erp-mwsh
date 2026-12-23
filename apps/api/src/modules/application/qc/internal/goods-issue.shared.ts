import { Prisma, type QCIssuePurpose, type QCIssueType, type StockCondition } from "@prisma/client";
import { BadRequestError } from "../../../../lib/errors.js";
import { lockItemStockWarehouse } from "../../../../lib/item-stock-ledger.js";
import { DIRECT_STOCK_SHORT_MESSAGE, directEntry, directTargets, itemQtyOfLine, readItemLines, type DirectTarget } from "./direct-stock.shared.js";
import { postQcLotStock, type QcLotStockEntry } from "./qc-item-stock.shared.js";
import { assertWaitingIssuesRemain } from "./recheck-issue.shared.js";
import {
    insufficientBalance,
    staleVersion,
    stateInvalid,
    writeAuditEvents,
    ZERO,
    type LockedItemLot,
    type QCActor,
    type QCClient,
    type QCIdempotency,
} from "./qc.shared.js";

// Goods Issue posting, shared by `qc/issue` and by the samples of a quality decision (lot-inspection BR55). The caller holds
// the locks of the Incoming documents and the lots, and it gives the document number. Stock posts on the item ledger through
// `postQcLotStock` (BR2): the lot names the item, and a quantity in the PO line unit becomes the item unit (BR15). There is no FG pair (BR13).

type LockedLot = LockedItemLot;

export const conditionChange = (condition: StockCondition, delta: Prisma.Decimal) =>
    condition === "GOOD" ? { good: delta } : condition === "HOLD" ? { hold: delta } : { reject: delta };

/**
 * The condition that a loan gives back. A lot of a DIRECT incoming issues GOOD only, so its loan returns as GOOD, also in Gudang
 * QC (lot-release BR12). The loan of an older lot returns as HOLD, so that its release is an explicit decision (spec A6).
 */
export const returnCondition = (lot: LockedLot): "GOOD" | "HOLD" => (isDirect(lot) ? "GOOD" : "HOLD");

const isDirect = (lot: LockedLot): boolean => lot.incoming.coverage_rule === "DIRECT";

/**
 * The destination Warehouse of each lot whose stock is there. A lot in Gudang QC has no entry (lot-release BR1, BR5). The item of the
 * lot is the stock key at the destination too (BR13: no FG pair).
 */
export const destinationTargets = (lots: Iterable<LockedLot>): Map<string, DirectTarget> =>
    directTargets([...new Map([...lots].map((lot) => [lot.id, lot])).values()].filter((lot) => lot.stock_place === "DESTINATION"));

/** Free quantity of one condition: GOOD that is allocated (reserved) is not free (QC-14). */
export const freeOf = (lot: Pick<LockedLot, "good_qty" | "allocated_good_qty" | "hold_qty" | "reject_qty">, condition: StockCondition): Prisma.Decimal =>
    condition === "GOOD" ? lot.good_qty.minus(lot.allocated_good_qty) : condition === "HOLD" ? lot.hold_qty : lot.reject_qty;

/** A lot on HOLD keeps an undecided quantity (lot-inspection I13), so its last undecided units stay in Gudang QC. */
export function assertHoldRemains(lot: LockedLot, taken: Prisma.Decimal): void {
    if (lot.quality_status === "HOLD" && lot.hold_qty.lte(taken)) {
        throw stateInvalid(`Lot ${lot.lot_code} berstatus HOLD. Putuskan HOLD itu dulu sebelum mengeluarkan seluruh sisanya`);
    }
}

/**
 * A lot that the quality check released waits for its final decision, which takes the samples and posts the rejects (final-decision
 * BR14, BR16). Undecided goods that leave before it would skip that decision. The caller holds the locks of the lots.
 */
export async function assertNoFinalDecisionWaits(tx: QCClient, lots: readonly Pick<LockedLot, "id" | "lot_code">[]): Promise<void> {
    if (lots.length === 0) return;
    const newest = await tx.qCDecision.findMany({
        where: { lot_id: { in: lots.map((lot) => lot.id) }, corrections: { none: {} } },
        orderBy: [{ created_at: "desc" }, { id: "desc" }], distinct: ["lot_id"], select: { lot_id: true, result: true },
    });
    const waiting = newest.find((decision) => decision.result === "RELEASED");
    if (!waiting) return;
    const lot = lots.find(({ id }) => id === waiting.lot_id)!;
    throw stateInvalid(`Lot ${lot.lot_code} menunggu Keputusan Akhir. Simpan Keputusan Akhir dulu, atau koreksi cek kualitasnya`);
}

/** One adapter entry of a lot: the QC warehouse, or the destination of a lot found in `targets`. `delta` is in the PO line unit. */
export const ledgerEntry = (
    lot: LockedLot,
    condition: StockCondition,
    delta: Prisma.Decimal,
    targets: ReadonlyMap<string, DirectTarget>,
): QcLotStockEntry => directEntry(lot.id, targets.get(lot.id) ?? { warehouse_id: lot.qc_warehouse_id }, condition, delta);

export async function assertQcWarehouse(tx: QCClient, warehouseId: string): Promise<void> {
    if ((await lockItemStockWarehouse(tx, warehouseId))?.stock_role !== "QC_INCOMING") {
        throw new BadRequestError("Gudang Goods Issue wajib gudang QC_INCOMING", "WAREHOUSE_STOCK_ROLE_INVALID");
    }
}

/**
 * BR15: the quantity of a lot line must be a valid item-unit quantity (whole for an FG item, at most 2 decimals for an RM item), else
 * 422 QC_ITEM_UNIT_QTY_INVALID at `path`. It replaces the old whole-unit rule of the Kertas Tester lot. The loan events that move no stock check it too.
 */
export async function assertItemUnitQuantities(
    tx: QCClient,
    checks: ReadonlyArray<{ lot: Pick<LockedLot, "po_item_id">; qty: Prisma.Decimal; path: Array<string | number> }>,
): Promise<void> {
    const lines = await readItemLines(tx, checks.map(({ lot }) => lot.po_item_id));
    for (const { lot, qty, path } of checks) itemQtyOfLine(lines.get(lot.po_item_id)!, qty, path);
}

// `special`: the posted special-test Goods Issues of the lot (special-test BR22, `special_sample_qty`).
const LOT_COLUMNS = ["good", "hold", "reject", "issued", "loan", "handed_over", "allocated", "special"] as const;
export type LotChange = { lotId: string } & Partial<Record<(typeof LOT_COLUMNS)[number], Prisma.Decimal>>;

/**
 * Updates lot balances with one statement: signed changes per column, version + 1. Changes are summed per lot
 * first, because UPDATE … FROM applies only one source row to a target row (one issue can hold GOOD and HOLD of a lot).
 * The loan of an older lot returns as HOLD. A RELEASE lot with nothing but undecided and REJECT units loses that status
 * (lot-inspection I13), and it gets the status back when the return is reversed. The posted special-test units are out of the whole
 * (special-test BR22), as in `statusOf` of the decision posting: the new `special_sample_qty` leaves the accepted quantity first.
 */
export async function applyLotChanges(tx: QCClient, changes: readonly LotChange[]): Promise<void> {
    const totals = new Map<string, Record<(typeof LOT_COLUMNS)[number], Prisma.Decimal>>();
    for (const change of changes) {
        const total = totals.get(change.lotId) ?? { good: ZERO, hold: ZERO, reject: ZERO, issued: ZERO, loan: ZERO, handed_over: ZERO, allocated: ZERO, special: ZERO };
        for (const column of LOT_COLUMNS) total[column] = total[column].plus(change[column] ?? ZERO);
        totals.set(change.lotId, total);
    }
    const rows = [...totals].map(([lotId, total]) => Prisma.sql`(${lotId}::uuid, ${total.good.toFixed(2)}::numeric,
        ${total.hold.toFixed(2)}::numeric, ${total.reject.toFixed(2)}::numeric,
        ${total.issued.toFixed(2)}::numeric, ${total.loan.toFixed(2)}::numeric, ${total.handed_over.toFixed(2)}::numeric, ${total.allocated.toFixed(2)}::numeric,
        ${total.special.toFixed(2)}::numeric)`);
    await tx.$executeRaw`
        UPDATE qc_lots AS lot
        SET good_qty = lot.good_qty + change.good, hold_qty = lot.hold_qty + change.hold, reject_qty = lot.reject_qty + change.reject,
            issued_permanent_qty = lot.issued_permanent_qty + change.issued, loan_outstanding_qty = lot.loan_outstanding_qty + change.loan,
            handed_over_qty = lot.handed_over_qty + change.handed_over, allocated_good_qty = lot.allocated_good_qty + change.allocated,
            special_sample_qty = lot.special_sample_qty + change.special,
            quality_status = CASE
                WHEN lot.quality_status IN ('HOLD', 'REJECT') THEN lot.quality_status
                WHEN lot.accepted_qty - (lot.special_sample_qty + change.special) > lot.hold_qty + change.hold + lot.reject_qty + change.reject AND EXISTS (
                    SELECT 1 FROM qc_decisions AS decision
                    WHERE decision.lot_id = lot.id AND decision.good_qty > 0
                      AND NOT EXISTS (SELECT 1 FROM qc_incoming_corrections AS correction WHERE correction.decision_id = decision.id)
                ) THEN 'RELEASE'::"QCLotQualityStatus"
            END,
            version = lot.version + 1, updated_at = NOW() AT TIME ZONE 'UTC'
        FROM (VALUES ${Prisma.join(rows)}) AS change(id, good, hold, reject, issued, loan, handed_over, allocated, special)
        WHERE lot.id = change.id
    `;
}

export type GoodsIssueDocument = {
    issue_number: string;
    type: QCIssueType;
    purpose: QCIssuePurpose;
    purpose_detail: string | null;
    occurred_on: Date;
    recipient_name: string;
    custodian_location: string | null;
    due_date: Date | null;
    reason: string | null;
    notes: string | null;
    /** The decision that made this sample (lot-inspection BR55). */
    decision_id?: string;
    /** The destructive special test whose destroyed units this Goods Issue posts (special-test BR11). Raises `special_sample_qty`. */
    special_test_id?: string;
};
export type GoodsIssueLine = { lot: LockedLot; expected_version: number; source_condition: StockCondition; qty: Prisma.Decimal };

export type GoodsIssueInput = { document: GoodsIssueDocument; lines: readonly GoodsIssueLine[] };

/** `period` is not read: the item ledger has no stock month. The caller of the decision samples still passes it. */
type PostingContext = { period?: Date; actor: QCActor; idempotency?: QCIdempotency };

/**
 * The destroyed units of the quality check that the caller is saving (special-test BR11, plan N3). Internal only: the decision
 * service passes it, a Goods Issue route never does. It skips the wait for the final decision, because the newest decision is the
 * check itself, and it lets a DIRECT lot in Gudang QC give HOLD. Every other guard stays.
 */
type SpecialTestHold = { specialTestHold?: true };

/** A4: a DIRECT lot issues GOOD only. The destroyed units of a check take HOLD of a DIRECT lot in Gudang QC (special-test BR12). */
const holdAllowed = (lot: LockedLot, { specialTestHold }: SpecialTestHold): boolean =>
    !isDirect(lot) || (specialTestHold === true && lot.stock_place === "QC_WAREHOUSE");

/**
 * Checks the lines, posts their stock, and writes each Goods Issue with its items, the lot balances, and its audit event.
 * One call writes every document with one statement per table (D09), and each document has its own posting group, so that it can
 * be reversed alone. All lines take their stock from one warehouse. A lot raises its version once per call.
 * The caller refreshes the status of the Incoming documents.
 */
async function postGoodsIssues(
    tx: QCClient,
    issues: readonly GoodsIssueInput[],
    context: PostingContext & SpecialTestHold,
): Promise<Array<{ id: string }>> {
    const { actor } = context;
    const lines = issues.flatMap((issue) => issue.lines);
    const targets = destinationTargets(lines.map(({ lot }) => lot));
    if (!context.specialTestHold) {
        await assertNoFinalDecisionWaits(tx, lines.filter((line) => line.source_condition === "HOLD" && !isDirect(line.lot)).map(({ lot }) => lot));
    }
    const taken = new Map<string, Prisma.Decimal>();
    await assertItemUnitQuantities(tx, lines.map(({ lot, qty }, index) => ({ lot, qty, path: ["items", index, "qty"] })));
    for (const { lot, expected_version, source_condition, qty } of lines) {
        const target = targets.get(lot.id);
        // A4: a DIRECT lot issues GOOD only; its undecided quantity waits for the QC decision.
        if (source_condition !== "GOOD" && !holdAllowed(lot, context)) {
            throw new BadRequestError(target ? "Lot gudang tujuan hanya dikeluarkan dari stok GOOD" : `Lot ${lot.lot_code} hanya dikeluarkan dari stok GOOD`, "QC_ISSUE_CONDITION_INVALID");
        }
        if (lot.receive_corrections.length > 0) throw stateInvalid(`Lot ${lot.lot_code} sudah dikoreksi penerimaannya`);
        // Spec A3: Goods Issue starts after the quantity count, so a sample never looks like a supplier shortage.
        if (lot.counted_at === null) throw stateInvalid(`Lot ${lot.lot_code} belum selesai dihitung`);
        if (lot.version !== expected_version) throw staleVersion();
        // The documents of one call can take from the same balance, so the check adds them up.
        const key = `${lot.id}|${source_condition}`;
        const total = (taken.get(key) ?? ZERO).plus(qty);
        taken.set(key, total);
        if (total.gt(freeOf(lot, source_condition))) {
            throw insufficientBalance(target ? DIRECT_STOCK_SHORT_MESSAGE : `Saldo ${source_condition} bebas lot ${lot.lot_code} tidak mencukupi`);
        }
        if (source_condition === "HOLD") assertHoldRemains(lot, total);
    }
    if (!context.specialTestHold) {
        // full-inspection A10, AC46: the balance after all lines of the call. The samples of a check keep the waiting issues by their bound.
        const held = new Map(lines.filter((line) => line.source_condition === "HOLD").map(({ lot }) => [lot.id, lot]));
        await assertWaitingIssuesRemain(tx, [...held.values()].map((lot) => ({ lot, left: lot.hold_qty.minus(taken.get(`${lot.id}|HOLD`)!) })));
    }
    if (targets.size > 0) {
        // A Goods Issue at a destination takes GOOD from one warehouse; the header keeps the QC warehouse of its first lot.
        if (lines.some((line) => !targets.has(line.lot.id))) throw stateInvalid("Goods Issue tidak boleh mencampur lot gudang tujuan dan lot lama");
        if (new Set([...targets.values()].map((target) => target.warehouse_id)).size !== 1) throw stateInvalid("Satu Goods Issue hanya memakai lot dari satu gudang tujuan");
    } else if (new Set(lines.map((line) => line.lot.qc_warehouse_id)).size !== 1) {
        throw stateInvalid("Satu Goods Issue hanya memakai lot dari satu gudang QC");
    }
    if (targets.size === 0) await assertQcWarehouse(tx, lines[0]!.lot.qc_warehouse_id);

    const rows = issues.map((issue) => ({
        ...issue,
        id: crypto.randomUUID(),
        qc_warehouse_id: issue.lines[0]!.lot.qc_warehouse_id,
        posting: { posting_group_id: crypto.randomUUID(), reason: `QC Goods Issue ${issue.document.issue_number}` },
    }));
    // One posting group per document, so that a document can be reversed alone (the adapter sums entries of one group). The loop is the
    // shape of the ledger key: one `postQcLotStock` call per posting group, the same D09 exception as `postItemQcGroups`.
    for (const { lines: own, posting } of rows) {
        await postQcLotStock(
            tx,
            own.map(({ lot, source_condition, qty }) => ledgerEntry(lot, source_condition, qty.negated(), targets)),
            { ...posting, actor: actor.email },
        );
    }
    await tx.qCIssue.createMany({
        data: rows.map(({ id, qc_warehouse_id, document }) => ({
            ...document, id, qc_warehouse_id, slug: `qcg-${crypto.randomUUID()}`, created_by: actor.email, created_by_id: actor.id,
        })),
    });
    await tx.qCIssueItem.createMany({
        data: rows.flatMap(({ id, qc_warehouse_id, lines: own }) => own.map(({ lot, source_condition, qty }) => ({
            slug: `qcgi-${crypto.randomUUID()}`, issue_id: id, lot_id: lot.id, qc_warehouse_id, source_condition, issued_qty: qty,
        }))),
    });
    await applyLotChanges(tx, rows.flatMap(({ document, lines: own }) => own.map(({ lot, source_condition, qty }) => ({
        lotId: lot.id,
        ...conditionChange(source_condition, qty.negated()),
        ...(document.type === "LOAN" ? { loan: qty } : { issued: qty }),
        ...(document.special_test_id !== undefined && { special: qty }),
    }))));
    await writeAuditEvents(tx, rows.map(({ id, document, lines: own, posting }) => ({
        event_type: "ISSUE_POSTED", owner: { issue_id: id }, actor, ...(context.idempotency && { idempotency: context.idempotency }), posting_group_id: posting.posting_group_id,
        payload: { type: document.type, purpose: document.purpose, items: own.map(({ lot, source_condition, qty }) => ({ lot: lot.lot_code, condition: source_condition, qty: qty.toFixed(2) })) },
    })));
    return rows.map(({ id }) => ({ id }));
}

/** One Goods Issue of the user. Its audit event carries the idempotency key. */
export async function postGoodsIssue(
    tx: QCClient,
    document: GoodsIssueDocument,
    lines: readonly GoodsIssueLine[],
    context: PostingContext & { idempotency: QCIdempotency },
): Promise<{ id: string }> {
    const [issue] = await postGoodsIssues(tx, [{ document, lines }], context);
    return issue!;
}

/**
 * The Goods Issues that one command writes together. The command owns the idempotency key. Only the save of a quality check passes
 * `specialTestHold`, for the destroyed units of its own special tests (special-test plan N3).
 */
export const postGoodsIssueBatch = (tx: QCClient, issues: readonly GoodsIssueInput[], context: PostingContext & SpecialTestHold) =>
    postGoodsIssues(tx, issues, context);

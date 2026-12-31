import { Prisma, type RMWorkOrderPriority } from "@prisma/client";
import { RECOMMENDATION_APPROVAL_ERROR_CODE } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { ConflictError, NotFoundError, ValidationError } from "../../../../../lib/errors.js";
import { mapRecommendationAllocationConflict, poActionBlocked, poActionBlocker } from "./draft-action.blockers.shared.js";
import {
    assertPurchaseTotalsWithinBounds,
    calculatePurchaseOrderPaymentTerms,
    calculatePurchaseOrderTotals,
    chargeInputsFromRows,
    derivePurchaseOrderSource,
    lineSnapshot,
} from "../../internal/purchase-order.shared.js";

// The line effects of the three PU2 draft actions (plan N5; README BR12, BR14, BR24, D5): move a line with its allocations,
// join two lines, divide a line, and recompute the totals, the supplier payable, and the term amounts of a draft.
// The planners are pure. The writers take the caller's transaction: the caller holds the PO, item, and WO locks (N6), writes the
// history (`draft-action.history.shared.ts`), and runs the WO sum guard (`assertWorkOrderSumsUnchanged`) after the writes.
// An allocation moves between lines by its `po_item_id` and keeps its `recommendation_sign_off_id` and `work_order_priority`.

export type PlanAllocation = {
    id: string;
    work_order_id: number;
    /** In the item unit, as stored. */
    allocated_qty: Prisma.Decimal;
    cancelled_qty: Prisma.Decimal;
    cancelled_line_qty: Prisma.Decimal;
    recommendation_sign_off_id: string | null;
    work_order_priority: RMWorkOrderPriority | null;
    created_at: Date;
    created_by: string;
    updated_by: string | null;
};

export type PlanLine = {
    id: string;
    slug: string;
    /** In the line unit. */
    ordered_qty: Prisma.Decimal;
    cancelled_qty: Prisma.Decimal;
    manual_qty: Prisma.Decimal;
    manual_reason: string | null;
    manual_priority: RMWorkOrderPriority | null;
    unit_price: Prisma.Decimal;
    notes: string | null;
    allocations: readonly PlanAllocation[];
};

export type LineRatio = { n: number; d: number };

const ZERO = new Prisma.Decimal(0);
const round2 = (value: Prisma.Decimal): Prisma.Decimal => value.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

const sameItemOtherWorkOrder = (lineSlug: string, workOrderId: number | null): ValidationError => poActionBlocked([poActionBlocker("SAME_ITEM_OTHER_WO", {
    itemSlugs: [lineSlug], details: workOrderId === null ? null : { work_order_id: workOrderId },
})], "RM sama dari WO berbeda. Pisahkan draft per WO");

/** Flow → Failure paths: a legacy WO meets a Recommendation allocation. */
const recommendationAllocationLocked = (): ConflictError => new ConflictError(
    "Alokasi Rekomendasi tidak dapat digabung dengan alokasi WO lama", RECOMMENDATION_APPROVAL_ERROR_CODE.RECOMMENDATION_ALLOCATION_LOCKED,
);

const quantityMismatch = (lineSlug: string, expected: Prisma.Decimal, actual: Prisma.Decimal): ValidationError => poActionBlocked([poActionBlocker("QUANTITY_MISMATCH", {
    itemSlugs: [lineSlug], details: { expected: expected.toFixed(2), actual: actual.toFixed(2) },
})], "Jumlah bagian harus sama dengan jumlah baris awal");

/** The manual quantity of a line. An old manual line without allocation holds its whole quantity as manual (PU1 BR6). */
const manualOf = (line: PlanLine): Prisma.Decimal => (line.allocations.length === 0 ? line.ordered_qty : line.manual_qty);

const compareCreation = (left: PlanAllocation, right: PlanAllocation): number =>
    left.created_at.getTime() - right.created_at.getTime() || (left.id < right.id ? -1 : left.id > right.id ? 1 : 0);

/* ----------------------------------- join ----------------------------------- */

/**
 * BR24: the line that survives a join. The line of the main draft first, else the WO line, else the first selected line.
 * It keeps its slug, unit price, note, and manual Priority. Candidates come in the order of the selected drafts.
 */
export const pickJoinWinner = (candidates: ReadonlyArray<{ line: PlanLine; inMainDraft: boolean }>): PlanLine => {
    const chosen = candidates.find((candidate) => candidate.inMainDraft) ?? candidates.find((candidate) => candidate.line.allocations.length > 0) ?? candidates[0];
    if (!chosen) throw new Error("pickJoinWinner needs at least one line");
    return chosen.line;
};

export type AllocationWrite = {
    id: string;
    allocated_qty: Prisma.Decimal;
    cancelled_qty: Prisma.Decimal;
    cancelled_line_qty: Prisma.Decimal;
    /** The allocation sits on the other line and moves to the winner line. */
    moveToWinner: boolean;
};

export type JoinPlan = {
    ordered_qty: Prisma.Decimal;
    cancelled_qty: Prisma.Decimal;
    manual_qty: Prisma.Decimal;
    manual_reason: string | null;
    manual_priority: RMWorkOrderPriority | null;
    allocationWrites: AllocationWrite[];
    deleteAllocationIds: string[];
};

/**
 * BR24, D5: the result of a join. Quantities add up. A manual line joins a WO line as manual quantity. Two parts of one WO join
 * into one allocation row when the sign-off and the Priority are equal, else the join refuses with SAME_ITEM_OTHER_WO. A line
 * holds at most one Recommendation allocation and never mixes it with a legacy one (BR12), so another mix refuses the same way.
 */
export const planJoin = (winner: PlanLine, other: PlanLine): JoinPlan => {
    const allocationWrites: AllocationWrite[] = winner.allocations.map((allocation) => ({
        id: allocation.id, allocated_qty: allocation.allocated_qty, cancelled_qty: allocation.cancelled_qty, cancelled_line_qty: allocation.cancelled_line_qty, moveToWinner: false,
    }));
    const deleteAllocationIds: string[] = [];
    const resultAllocations: PlanAllocation[] = [...winner.allocations];
    for (const allocation of [...other.allocations].sort(compareCreation)) {
        const twin = winner.allocations.find((candidate) => candidate.work_order_id === allocation.work_order_id);
        if (!twin) {
            allocationWrites.push({ id: allocation.id, allocated_qty: allocation.allocated_qty, cancelled_qty: allocation.cancelled_qty, cancelled_line_qty: allocation.cancelled_line_qty, moveToWinner: true });
            resultAllocations.push(allocation);
            continue;
        }
        if ((twin.recommendation_sign_off_id === null) !== (allocation.recommendation_sign_off_id === null)) throw recommendationAllocationLocked();
        if (twin.recommendation_sign_off_id !== allocation.recommendation_sign_off_id || twin.work_order_priority !== allocation.work_order_priority) {
            throw sameItemOtherWorkOrder(winner.slug, allocation.work_order_id);
        }
        const write = allocationWrites.find((candidate) => candidate.id === twin.id) as AllocationWrite;
        write.allocated_qty = write.allocated_qty.plus(allocation.allocated_qty);
        write.cancelled_qty = write.cancelled_qty.plus(allocation.cancelled_qty);
        write.cancelled_line_qty = write.cancelled_line_qty.plus(allocation.cancelled_line_qty);
        deleteAllocationIds.push(allocation.id);
    }
    const recommendation = resultAllocations.filter((allocation) => allocation.recommendation_sign_off_id !== null);
    if (recommendation.length > 0 && recommendation.length !== resultAllocations.length) throw recommendationAllocationLocked();
    // Rows that joined count once: the twin stays, the other row is deleted.
    if (new Set(recommendation.map((allocation) => allocation.id)).size > 1) throw sameItemOtherWorkOrder(winner.slug, recommendation[1]?.work_order_id ?? null);

    const manual = manualOf(winner).plus(manualOf(other));
    const manualReason = manual.greaterThan(0)
        ? ((winner.manual_reason?.trim() ? winner.manual_reason : null) ?? (other.manual_reason?.trim() ? other.manual_reason : null))
        : null;
    return {
        ordered_qty: winner.ordered_qty.plus(other.ordered_qty),
        cancelled_qty: winner.cancelled_qty.plus(other.cancelled_qty),
        manual_qty: manual,
        manual_reason: manualReason,
        manual_priority: resultAllocations.length > 0 ? null : winner.manual_priority,
        allocationWrites,
        deleteAllocationIds,
    };
};

/* ---------------------------------- divide ---------------------------------- */

export type DividePiece = {
    source_id: string;
    work_order_id: number;
    allocated_qty: Prisma.Decimal;
    recommendation_sign_off_id: string | null;
    work_order_priority: RMWorkOrderPriority | null;
};

export type DividePartPlan = {
    ordered_qty: Prisma.Decimal;
    manual_qty: Prisma.Decimal;
    manual_reason: string | null;
    allocations: DividePiece[];
};

/**
 * BR14, AC23: divide a line into parts (quantities in the line unit, in part order; part 0 is the origin). The allocated
 * quantity (item unit) goes to the parts first, in part order, taken from the allocations in creation order. The manual quantity
 * goes to the last parts, and each part with manual quantity copies `manual_reason`. The parts must add up to the line quantity.
 */
export const planDivide = (line: PlanLine, ratio: LineRatio | null, partQtys: readonly Prisma.Decimal[]): DividePartPlan[] => {
    const total = partQtys.reduce((sum, value) => sum.plus(value), ZERO);
    if (partQtys.length === 0 || partQtys.some((value) => value.lessThanOrEqualTo(0)) || !total.equals(line.ordered_qty)) {
        throw quantityMismatch(line.slug, line.ordered_qty, total);
    }
    if (line.allocations.some((allocation) => allocation.cancelled_qty.greaterThan(0) || allocation.cancelled_line_qty.greaterThan(0))) {
        throw new Error("A draft allocation never holds a cancelled quantity");
    }
    const n = new Prisma.Decimal(ratio?.n ?? 1);
    const d = new Prisma.Decimal(ratio?.d ?? 1);
    const queue = [...line.allocations].sort(compareCreation).map((allocation) => ({ allocation, left: allocation.allocated_qty }));
    let remaining = queue.reduce((sum, entry) => sum.plus(entry.left), ZERO);
    let manualTotal = ZERO;
    const parts = partQtys.map((qty): DividePartPlan => {
        const fullItemQty = round2(qty.mul(n).div(d));
        const take = Prisma.Decimal.min(remaining, fullItemQty);
        remaining = remaining.minus(take);
        const manual = take.equals(fullItemQty) ? ZERO : qty.minus(round2(take.mul(d).div(n)));
        manualTotal = manualTotal.plus(manual);
        const pieces: DividePiece[] = [];
        let needed = take;
        for (const entry of queue) {
            if (needed.lessThanOrEqualTo(0)) break;
            const piece = Prisma.Decimal.min(entry.left, needed);
            if (piece.lessThanOrEqualTo(0)) continue;
            entry.left = entry.left.minus(piece);
            needed = needed.minus(piece);
            pieces.push({
                source_id: entry.allocation.id, work_order_id: entry.allocation.work_order_id, allocated_qty: piece,
                recommendation_sign_off_id: entry.allocation.recommendation_sign_off_id, work_order_priority: entry.allocation.work_order_priority,
            });
        }
        return { ordered_qty: qty, manual_qty: manual, manual_reason: manual.greaterThan(0) ? line.manual_reason : null, allocations: pieces };
    });
    if (!manualTotal.equals(manualOf(line)) || !remaining.equals(0)) throw quantityMismatch(line.slug, manualOf(line), manualTotal);
    return parts;
};

/** The line as it is after a division: the quantities of the part, and only its allocation pieces. */
export const linePart = <T extends PlanLine>(line: T, part: DividePartPlan): T => {
    const pieceQty = new Map(part.allocations.map((piece) => [piece.source_id, piece.allocated_qty] as const));
    const allocations = line.allocations.flatMap((allocation) => {
        const allocated = pieceQty.get(allocation.id);
        return allocated === undefined ? [] : [{ ...allocation, allocated_qty: allocated }];
    });
    return { ...line, ordered_qty: part.ordered_qty, manual_qty: part.manual_qty, manual_reason: part.manual_reason, allocations };
};

export type PartMovePlan = {
    /** What stays on the origin line. */
    keep: DividePartPlan;
    /** What leaves it. */
    moved: DividePartPlan;
    /** The join into the destination line with the same item and unit; null when the part becomes a new line. */
    twin: { lineId: string; join: JoinPlan; newPieces: DividePiece[] } | null;
};

/**
 * draft-move-panel flow.md → Writes of one line: a part of a line leaves for another draft. The origin keeps the allocated quantity
 * first (BR14). With a twin the part joins it by the rules of `planJoin` (BR24). The allocation row of the origin stays on the
 * origin line, so the twin takes the piece as a quantity on its own row, or as a new row (`newPieces`).
 */
export const planPartMove = (line: PlanLine, ratio: LineRatio | null, movedQty: Prisma.Decimal, twin: PlanLine | null): PartMovePlan => {
    const [keep, moved] = planDivide(line, ratio, [line.ordered_qty.minus(movedQty), movedQty]) as [DividePartPlan, DividePartPlan];
    if (twin === null) return { keep, moved, twin: null };
    const join = planJoin(twin, linePart(line, moved));
    const comesIn = new Set(join.allocationWrites.filter((write) => write.moveToWinner).map((write) => write.id));
    return { keep, moved, twin: { lineId: twin.id, join, newPieces: moved.allocations.filter((piece) => comesIn.has(piece.source_id)) } };
};

/* ---------------------------------- writers ---------------------------------- */

const lineWithAllocations = { allocations: true } as const;

const toPlanLine = (row: Prisma.PurchaseOrderItemGetPayload<{ include: typeof lineWithAllocations }>): PlanLine => ({
    id: row.id, slug: row.slug, ordered_qty: row.ordered_qty, cancelled_qty: row.cancelled_qty, manual_qty: row.manual_qty, manual_reason: row.manual_reason,
    manual_priority: row.manual_priority, unit_price: row.unit_price, notes: row.notes, allocations: row.allocations,
});

const loadLine = async (tx: Prisma.TransactionClient, lineId: string) => {
    const row = await tx.purchaseOrderItem.findUnique({ where: { id: lineId }, include: lineWithAllocations });
    if (!row) throw new NotFoundError("Baris Purchase Order tidak ditemukan");
    return row;
};

/** flow.md → Failure paths: a unique violation on the Recommendation key of a line (a race past the planner) answers 409. */
const withAllocationKeyMapping = async <T>(write: () => Promise<T>): Promise<T> => {
    try {
        return await write();
    } catch (error) {
        throw mapRecommendationAllocationConflict(error);
    }
};

/** One statement for the changed allocation rows (D09): quantities and, for a moved row, the new line. */
const updateAllocations = async (
    tx: Prisma.TransactionClient,
    rows: ReadonlyArray<{ id: string; poItemId: string | null; allocated_qty: Prisma.Decimal; cancelled_qty: Prisma.Decimal; cancelled_line_qty: Prisma.Decimal }>,
    actorEmail: string,
): Promise<void> => {
    if (rows.length === 0) return;
    const values = rows.map((row) => Prisma.sql`(${row.id}::text, ${row.poItemId}::text, ${row.allocated_qty.toFixed(2)}::numeric, ${row.cancelled_qty.toFixed(2)}::numeric, ${row.cancelled_line_qty.toFixed(2)}::numeric)`);
    await withAllocationKeyMapping(() => tx.$executeRaw(Prisma.sql`
        UPDATE po_work_order_allocations AS a
        SET po_item_id = COALESCE(v.po_item_id, a.po_item_id), allocated_qty = v.allocated_qty, cancelled_qty = v.cancelled_qty,
            cancelled_line_qty = v.cancelled_line_qty, updated_by = ${actorEmail}, updated_at = NOW() AT TIME ZONE 'UTC'
        FROM (VALUES ${Prisma.join(values)}) AS v(id, po_item_id, allocated_qty, cancelled_qty, cancelled_line_qty)
        WHERE a.id = v.id
    `));
};

type LineQuantities = Pick<JoinPlan, "ordered_qty" | "cancelled_qty" | "manual_qty" | "manual_reason" | "manual_priority">;

/** One statement for the changed quantities of the lines (D09). The totals follow in `recomputeDraft`. */
const updateLineQuantities = async (tx: Prisma.TransactionClient, rows: ReadonlyArray<LineQuantities & { id: string }>): Promise<void> => {
    if (rows.length === 0) return;
    const values = rows.map((row) =>
        Prisma.sql`(${row.id}::text, ${row.ordered_qty.toFixed()}::numeric, ${row.cancelled_qty.toFixed()}::numeric, ${row.manual_qty.toFixed()}::numeric, ${row.manual_reason}::text, ${row.manual_priority}::"RMWorkOrderPriority")`);
    await tx.$executeRaw(Prisma.sql`
        UPDATE purchase_order_items AS i
        SET ordered_qty = v.ordered_qty, cancelled_qty = v.cancelled_qty, manual_qty = v.manual_qty, manual_reason = v.manual_reason,
            manual_priority = v.manual_priority, updated_at = NOW() AT TIME ZONE 'UTC'
        FROM (VALUES ${Prisma.join(values)}) AS v(id, ordered_qty, cancelled_qty, manual_qty, manual_reason, manual_priority)
        WHERE i.id = v.id
    `);
};

/** N5: moves a line, with its allocations, to another draft. The line keeps its slug and every value. Totals follow in `recomputeDraft`. */
export const moveLine = async (tx: Prisma.TransactionClient, input: { lineId: string; toPoId: string }): Promise<void> => {
    await loadLine(tx, input.lineId);
    await tx.purchaseOrderItem.update({ where: { id: input.lineId }, data: { po_id: input.toPoId } });
};

/**
 * BR24, D5: joins `otherId` into `winnerId` and deletes the other line. The allocations of the other line move to the winner or
 * join a twin row. The caller recomputes the totals of the draft of the winner (`recomputeDraft`).
 */
export const joinLines = async (tx: Prisma.TransactionClient, input: { winnerId: string; otherId: string; actorEmail: string }): Promise<void> => {
    const winner = await loadLine(tx, input.winnerId);
    const other = await loadLine(tx, input.otherId);
    await writeLineJoins(tx, [{ winnerId: winner.id, otherId: other.id, plan: planJoin(toPlanLine(winner), toPlanLine(other)) }], input.actorEmail);
};

/**
 * The writes of the join plans of `planJoin`, in one batch per kind (D09, no statement per row): the deletes of joined twin
 * allocation rows first, so a twin frees the (WO, line) pair before a moved row takes the line; then the allocation updates, the
 * delete of the other lines, and the quantities of the winner lines. The caller holds the locks and recomputes the totals.
 */
export const writeLineJoins = async (
    tx: Prisma.TransactionClient,
    joins: ReadonlyArray<{ winnerId: string; otherId: string; plan: JoinPlan }>,
    actorEmail: string,
): Promise<void> => {
    if (joins.length === 0) return;
    const deleteAllocationIds = joins.flatMap(({ plan }) => plan.deleteAllocationIds);
    if (deleteAllocationIds.length > 0) await tx.pOWorkOrderAllocation.deleteMany({ where: { id: { in: deleteAllocationIds } } });
    await updateAllocations(tx, joins.flatMap(({ winnerId, plan }) => plan.allocationWrites.map((write) => ({ ...write, poItemId: write.moveToWinner ? winnerId : null }))), actorEmail);
    await tx.purchaseOrderItem.deleteMany({ where: { id: { in: joins.map(({ otherId }) => otherId) } } });
    await updateLineQuantities(tx, joins.map(({ winnerId, plan }) => ({ id: winnerId, ...plan })));
};

type LineRow = Prisma.PurchaseOrderItemGetPayload<{ include: typeof lineWithAllocations }>;

/** The new line of a part: the item, unit, price, note, and Priority of the origin line, with the quantities of the part. */
const partLineRow = (origin: LineRow, target: { id: string; slug: string; poId: string }, plan: DividePartPlan, rate: Prisma.Decimal): Prisma.PurchaseOrderItemCreateManyInput => ({
    id: target.id, slug: target.slug, po_id: target.poId, item_id: origin.item_id, item_type: origin.item_type, unit_id: origin.unit_id,
    item_unit_ratio_n: origin.item_unit_ratio_n, item_unit_ratio_d: origin.item_unit_ratio_d,
    rm_code_snapshot: origin.rm_code_snapshot, rm_name_snapshot: origin.rm_name_snapshot, rm_uom_snapshot: origin.rm_uom_snapshot,
    ordered_qty: plan.ordered_qty, cancelled_qty: ZERO, manual_qty: plan.manual_qty, manual_reason: plan.manual_reason, manual_priority: origin.manual_priority,
    unit_price: origin.unit_price, expected_delivery_date: origin.expected_delivery_date, notes: origin.notes, override_reason: origin.override_reason,
    ...lineSnapshot(plan.ordered_qty, origin.unit_price, rate),
});

/** The allocation rows of the pieces of `origin` on another line. Each piece keeps its sign-off, Priority, and creator. */
const pieceRows = (origin: LineRow, lineId: string, pieces: readonly DividePiece[], actorEmail: string): Prisma.POWorkOrderAllocationCreateManyInput[] => {
    const creators = new Map(origin.allocations.map((allocation) => [allocation.id, allocation.created_by] as const));
    return pieces.map((piece) => ({
        work_order_id: piece.work_order_id, po_item_id: lineId, allocated_qty: piece.allocated_qty, cancelled_qty: ZERO, cancelled_line_qty: ZERO,
        created_by: creators.get(piece.source_id) ?? actorEmail, updated_by: actorEmail,
        recommendation_sign_off_id: piece.recommendation_sign_off_id, work_order_priority: piece.work_order_priority,
    }));
};

export type DividePartInput = { qty: Prisma.Decimal; poId: string; slug: string };

/**
 * BR14, AC23, BR12: divides a line. Part 0 stays on the origin line (same draft, same slug); each other part becomes a new line in
 * its draft with the item, unit, price, notes, and Priority of the origin. The allocation pieces keep the sign-off and Priority.
 * Returns the ids of the new lines in part order.
 */
export const divideLine = async (
    tx: Prisma.TransactionClient,
    input: { lineId: string; parts: readonly DividePartInput[]; actorEmail: string },
): Promise<{ newLineIds: string[] }> => {
    const origin = await loadLine(tx, input.lineId);
    const first = input.parts[0];
    if (!first || first.poId !== origin.po_id || first.slug !== origin.slug) {
        throw new ValidationError("Bagian pertama harus baris asal", undefined, 400);
    }
    const ratio = origin.item_unit_ratio_n === null || origin.item_unit_ratio_d === null ? null : { n: origin.item_unit_ratio_n.toNumber(), d: origin.item_unit_ratio_d.toNumber() };
    const parts = planDivide(toPlanLine(origin), ratio, input.parts.map((part) => part.qty));
    const rates = new Map((await tx.purchaseOrder.findMany({
        where: { id: { in: [...new Set(input.parts.map((part) => part.poId))] } }, select: { id: true, exchange_rate: true },
    })).map((po) => [po.id, po.exchange_rate] as const));
    const rateOf = (poId: string): Prisma.Decimal => {
        const rate = rates.get(poId);
        if (!rate) throw new NotFoundError("Purchase Order tidak ditemukan");
        return rate;
    };

    // Part 0: the allocation rows that keep a piece are updated, the others are deleted.
    const firstPart = parts[0] as DividePartPlan;
    const keptIds = new Set(firstPart.allocations.map((piece) => piece.source_id));
    const dropIds = origin.allocations.filter((allocation) => !keptIds.has(allocation.id)).map((allocation) => allocation.id);
    if (dropIds.length > 0) await tx.pOWorkOrderAllocation.deleteMany({ where: { id: { in: dropIds } } });
    await updateAllocations(tx, firstPart.allocations.map((piece) => ({ id: piece.source_id, poItemId: null, allocated_qty: piece.allocated_qty, cancelled_qty: ZERO, cancelled_line_qty: ZERO })), input.actorEmail);
    await tx.purchaseOrderItem.update({
        where: { id: origin.id },
        data: { ordered_qty: firstPart.ordered_qty, manual_qty: firstPart.manual_qty, manual_reason: firstPart.manual_reason, ...lineSnapshot(firstPart.ordered_qty, origin.unit_price, rateOf(origin.po_id)) },
    });

    const createdLines = input.parts.slice(1).map((part, index) => ({ part, plan: parts[index + 1] as DividePartPlan, id: crypto.randomUUID() }));
    if (createdLines.length > 0) {
        await tx.purchaseOrderItem.createMany({
            data: createdLines.map(({ part, plan, id }) => partLineRow(origin, { id, slug: part.slug, poId: part.poId }, plan, rateOf(part.poId))),
        });
        const pieces = createdLines.flatMap(({ plan, id }) => pieceRows(origin, id, plan.allocations, input.actorEmail));
        if (pieces.length > 0) await withAllocationKeyMapping(() => tx.pOWorkOrderAllocation.createMany({ data: pieces }));
    }
    return { newLineIds: createdLines.map((created) => created.id) };
};

/**
 * draft-move-panel flow.md → Writes of one line: writes the part moves of `planPartMove` into one draft, in one batch per kind (D09).
 * A part with a twin goes straight into it: a new line beside the twin would break the unique key on PO, item, and unit. `newSlug` is
 * the slug of the new line of a part without a twin. The caller holds the locks and recomputes both drafts.
 */
export const writePartMoves = async (
    tx: Prisma.TransactionClient,
    input: { toPoId: string; moves: ReadonlyArray<{ lineId: string; newSlug: string; plan: PartMovePlan }>; actorEmail: string },
): Promise<void> => {
    if (input.moves.length === 0) return;
    const origins = new Map((await tx.purchaseOrderItem.findMany({ where: { id: { in: input.moves.map((move) => move.lineId) } }, include: lineWithAllocations })).map((row) => [row.id, row] as const));
    const { exchange_rate: rate } = await tx.purchaseOrder.findUniqueOrThrow({ where: { id: input.toPoId }, select: { exchange_rate: true } });
    const moves = input.moves.map((move) => {
        const origin = origins.get(move.lineId);
        if (!origin) throw new NotFoundError("Baris Purchase Order tidak ditemukan");
        return { ...move, origin, newId: crypto.randomUUID() };
    });

    const dropIds = moves.flatMap(({ origin, plan }) => {
        const kept = new Set(plan.keep.allocations.map((piece) => piece.source_id));
        return origin.allocations.filter((allocation) => !kept.has(allocation.id)).map((allocation) => allocation.id);
    });
    if (dropIds.length > 0) await tx.pOWorkOrderAllocation.deleteMany({ where: { id: { in: dropIds } } });
    await updateAllocations(tx, moves.flatMap(({ plan }) => [
        ...plan.keep.allocations.map((piece) => ({ id: piece.source_id, poItemId: null, allocated_qty: piece.allocated_qty, cancelled_qty: ZERO, cancelled_line_qty: ZERO })),
        ...(plan.twin?.join.allocationWrites ?? []).filter((write) => !write.moveToWinner).map((write) => ({ ...write, poItemId: null })),
    ]), input.actorEmail);
    await updateLineQuantities(tx, moves.flatMap(({ origin, plan }) => [
        { id: origin.id, ordered_qty: plan.keep.ordered_qty, cancelled_qty: ZERO, manual_qty: plan.keep.manual_qty, manual_reason: plan.keep.manual_reason, manual_priority: origin.manual_priority },
        ...(plan.twin === null ? [] : [{ id: plan.twin.lineId, ...plan.twin.join }]),
    ]));
    const newLines = moves.filter(({ plan }) => plan.twin === null);
    if (newLines.length > 0) await tx.purchaseOrderItem.createMany({ data: newLines.map(({ origin, plan, newId, newSlug }) => partLineRow(origin, { id: newId, slug: newSlug, poId: input.toPoId }, plan.moved, rate)) });
    const pieces = moves.flatMap(({ origin, plan, newId }) => (plan.twin === null
        ? pieceRows(origin, newId, plan.moved.allocations, input.actorEmail)
        : pieceRows(origin, plan.twin.lineId, plan.twin.newPieces, input.actorEmail)));
    if (pieces.length > 0) await withAllocationKeyMapping(() => tx.pOWorkOrderAllocation.createMany({ data: pieces }));
};

export type RecomputedDraft = { version: number; source: "MANUAL" | "FORECAST_WORK_ORDER" | "MIXED"; totals: ReturnType<typeof calculatePurchaseOrderTotals> };

/**
 * Recomputes the line snapshots, the charge amounts, the totals, the supplier payable, the term amounts (the kept percents and
 * due dates), and the source of one draft, then bumps its version once (D12), unless `bumpVersion` is false. The calculators are the
 * ones of the draft save.
 * `linePrices` (by line slug) sets new unit prices first, for a supplier change. The caller holds the PO row lock.
 */
export const recomputeDraft = async (
    tx: Prisma.TransactionClient,
    input: { poId: string; actorEmail: string; linePrices?: ReadonlyMap<string, Prisma.Decimal>; bumpVersion?: boolean },
): Promise<RecomputedDraft> => {
    const po = await tx.purchaseOrder.findUniqueOrThrow({ where: { id: input.poId }, select: { id: true, version: true, exchange_rate: true } });
    // One transaction holds one connection: the reads run in sequence (pg warns, and pg 9 fails, on parallel queries on one client).
    const lines = await tx.purchaseOrderItem.findMany({ where: { po_id: po.id }, select: { id: true, slug: true, ordered_qty: true, unit_price: true, item_unit_ratio_n: true, item_unit_ratio_d: true, allocations: { select: { allocated_qty: true } } } });
    const chargeRows = await tx.purchaseOrderCharge.findMany({ where: { po_id: po.id }, orderBy: { sort_order: "asc" } });
    const termRows = await tx.purchaseOrderPaymentTerm.findMany({ where: { po_id: po.id }, orderBy: { sort_order: "asc" } });
    const priced = lines.map((line) => ({ ...line, price: input.linePrices?.get(line.slug) ?? line.unit_price }));
    const totals = calculatePurchaseOrderTotals(priced.map((line) => ({ orderedQty: line.ordered_qty, unitPrice: line.price })), po.exchange_rate, chargeInputsFromRows(chargeRows));
    assertPurchaseTotalsWithinBounds(totals);
    const terms = calculatePurchaseOrderPaymentTerms(
        { amount: totals.supplierPayableAmount, amountIdr: totals.supplierPayableAmountIdr },
        termRows.map((term) => ({ percent_of_total: term.percent_of_total.toNumber(), due_date: term.due_date })),
    );

    if (priced.length > 0) {
        const values = priced.map((line) => {
            const snapshot = lineSnapshot(line.ordered_qty, line.price, po.exchange_rate);
            return Prisma.sql`(${line.id}::text, ${line.price.toFixed(4)}::numeric, ${snapshot.unit_price_idr.toFixed(4)}::numeric, ${snapshot.line_total.toFixed(2)}::numeric, ${snapshot.line_total_idr.toFixed(2)}::numeric)`;
        });
        await tx.$executeRaw(Prisma.sql`
            UPDATE purchase_order_items AS i
            SET unit_price = v.unit_price, unit_price_idr = v.unit_price_idr, line_total = v.line_total, line_total_idr = v.line_total_idr, updated_at = NOW() AT TIME ZONE 'UTC'
            FROM (VALUES ${Prisma.join(values)}) AS v(id, unit_price, unit_price_idr, line_total, line_total_idr)
            WHERE i.id = v.id
        `);
    }
    if (chargeRows.length > 0) {
        const values = totals.resolvedCharges.map((charge) => Prisma.sql`(${charge.sortOrder}::int, ${charge.amount.toFixed(2)}::numeric, ${charge.amountIdr.toFixed(2)}::numeric)`);
        await tx.$executeRaw(Prisma.sql`
            UPDATE purchase_order_charges AS c SET amount = v.amount, amount_idr = v.amount_idr, updated_at = NOW() AT TIME ZONE 'UTC'
            FROM (VALUES ${Prisma.join(values)}) AS v(sort_order, amount, amount_idr)
            WHERE c.po_id = ${po.id} AND c.sort_order = v.sort_order
        `);
    }
    if (termRows.length > 0) {
        const values = terms.map((term) => Prisma.sql`(${term.sortOrder}::int, ${term.amount.toFixed(2)}::numeric, ${term.amountIdr.toFixed(2)}::numeric)`);
        await tx.$executeRaw(Prisma.sql`
            UPDATE purchase_order_payment_terms AS t
            SET amount = v.amount, amount_idr = v.amount_idr, planned_amount = v.amount, planned_amount_idr = v.amount_idr, updated_at = NOW() AT TIME ZONE 'UTC'
            FROM (VALUES ${Prisma.join(values)}) AS v(sort_order, amount, amount_idr)
            WHERE t.po_id = ${po.id} AND t.sort_order = v.sort_order
        `);
    }

    const source = derivePurchaseOrderSource(lines.map((line) => ({
        ordered: (line.item_unit_ratio_n === null || line.item_unit_ratio_d === null ? line.ordered_qty : line.ordered_qty.mul(line.item_unit_ratio_n).div(line.item_unit_ratio_d)).toDecimalPlaces(2).toFixed(),
        allocated: line.allocations.reduce((sum, allocation) => sum.plus(allocation.allocated_qty), ZERO).toFixed(),
    })));
    // A draft created in the same transaction starts at version 1 (PU1) and passes `bumpVersion: false`: no second write of the version.
    const version = input.bumpVersion === false ? po.version : po.version + 1;
    await tx.purchaseOrder.update({
        where: { id: po.id },
        data: {
            source, version, updated_by: input.actorEmail,
            subtotal_amount: totals.subtotalAmount, subtotal_amount_idr: totals.subtotalAmountIdr, total_amount: totals.totalAmount, total_amount_idr: totals.totalAmountIdr,
            supplier_payable_amount: totals.supplierPayableAmount, supplier_payable_amount_idr: totals.supplierPayableAmountIdr,
        },
    });
    return { version, source, totals };
};

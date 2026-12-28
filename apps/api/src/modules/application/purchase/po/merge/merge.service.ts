import { Prisma, type RMWorkOrderPriority } from "@prisma/client";
import type { z } from "zod";
import { RECOMMENDATION_APPROVAL_ERROR_CODE } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { PoActionBlockedDetailsSchema, type PoActionBlockerDTO } from "@erp/shared/purchase/po/po-action.schema";
import prisma from "../../../../../config/prisma.js";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "../../../../../lib/errors.js";
import type { RequestUser } from "../../../../../types/index.js";
import {
    assertPurchaseOrderPermission,
    calculatePurchaseOrderPaymentTerms,
    calculatePurchaseOrderTotals,
    chargeInputsFromRows,
} from "../../internal/purchase-order.shared.js";
import { linePriority, prioritySummary } from "../../internal/purchase-order-priority.shared.js";
import { removeDraftInTransaction, collectDeletedDraftSnapshot } from "../deleted-draft/deleted-draft.service.js";
import { assertNoActivePoLineForItem } from "../po.service.js";
import { assertNoRefusingBlockers, poActionBlocked, poActionBlocker } from "../draft-action/draft-action.blockers.shared.js";
import { draftMergedNote, signOffIdsByPo, writeDraftMergedHistory, writeUnitEvents } from "../draft-action/draft-action.history.shared.js";
import { joinLines, moveLine, pickJoinWinner, planJoin, recomputeDraft, type JoinPlan, type PlanAllocation, type PlanLine } from "../draft-action/draft-action.lines.shared.js";
import { assertWorkOrderSumsUnchanged, lockDraftActionResources } from "../draft-action/draft-action.locks.shared.js";
import { poActionRequestKey, runPoAction } from "../draft-action/draft-action.request.shared.js";
import { RequestMergePreviewSchema, RequestMergeSchema, ResponseMergeSchema, type ResponseMergeDTO, type ResponseMergePreviewDTO } from "./merge.schema.js";

// The merge of 2 to 10 draft POs into the main draft (README BR7, BR8, BR9, BR12, BR13, BR15, BR16, BR19, BR22–BR24; flow.md → Merge).
// The preview and the write share one pure evaluation (`evaluate`). The preview reads without locks and writes nothing. The write
// repeats every check under the locks of the draft action core (N5, N6), moves and joins the lines, removes the other drafts with
// the merge option of `removeDraftInTransaction` (N7), recomputes the main draft, and writes the history and the unit events.

export type MergeRequest = z.output<typeof RequestMergeSchema>;
export type MergePreviewRequest = z.output<typeof RequestMergePreviewSchema>;

const LINES_MAX = 100;
const NOT_DRAFT_MESSAGE = "Hanya draft yang dapat diganti";
const MAIN_MISSING_MESSAGE = "Draft utama harus salah satu draft yang dipilih";
const ALLOCATION_LOCKED_MESSAGE = "Alokasi Rekomendasi tidak dapat digabung dengan alokasi WO lama";

/* ----------------------------------- loading ----------------------------------- */

const draftInclude = {
    supplier: { select: { id: true, slug: true, name: true, source: true, is_fragrance: true } },
    items: {
        orderBy: [{ created_at: "asc" }, { id: "asc" }],
        include: {
            allocations: { orderBy: [{ created_at: "asc" }, { id: "asc" }], include: { work_order: { select: { month: true, year: true } } } },
        },
    },
    charges: { orderBy: { sort_order: "asc" } },
    payment_terms: { orderBy: { sort_order: "asc" } },
} as const satisfies Prisma.PurchaseOrderInclude;
type DraftRow = Prisma.PurchaseOrderGetPayload<{ include: typeof draftInclude }>;

type MergeAllocation = PlanAllocation & { month: number; year: number };
type MergeLine = Omit<PlanLine, "allocations"> & {
    allocations: readonly MergeAllocation[];
    draftSlug: string;
    itemId: string | null;
    unitId: number | null;
    itemName: string;
    unitName: string;
};
type MergeDraft = { row: DraftRow; label: string; lines: MergeLine[] };

const toMergeLine = (row: DraftRow, line: DraftRow["items"][number]): MergeLine => ({
    id: line.id, slug: line.slug, ordered_qty: line.ordered_qty, cancelled_qty: line.cancelled_qty, manual_qty: line.manual_qty, manual_reason: line.manual_reason,
    manual_priority: line.manual_priority, unit_price: line.unit_price, notes: line.notes,
    allocations: line.allocations.map((allocation) => ({
        id: allocation.id, work_order_id: allocation.work_order_id, allocated_qty: allocation.allocated_qty, cancelled_qty: allocation.cancelled_qty,
        cancelled_line_qty: allocation.cancelled_line_qty, recommendation_sign_off_id: allocation.recommendation_sign_off_id,
        work_order_priority: allocation.work_order_priority, created_at: allocation.created_at, created_by: allocation.created_by, updated_by: allocation.updated_by,
        month: allocation.work_order.month, year: allocation.work_order.year,
    })),
    draftSlug: row.slug, itemId: line.item_id, unitId: line.unit_id, itemName: line.rm_name_snapshot, unitName: line.rm_uom_snapshot ?? "",
});

/** The drafts of the request, in the request order. An unknown slug answers 404. */
const loadDrafts = async (db: Prisma.TransactionClient, slugs: readonly string[]): Promise<MergeDraft[]> => {
    const rows = await db.purchaseOrder.findMany({ where: { slug: { in: [...slugs] } }, include: draftInclude });
    const bySlug = new Map(rows.map((row) => [row.slug, row] as const));
    return slugs.map((slug) => {
        const row = bySlug.get(slug);
        if (!row) throw new NotFoundError("Purchase Order tidak ditemukan");
        return { row, label: row.po_number ?? row.slug, lines: row.items.map((line) => toMergeLine(row, line)) };
    });
};

/**
 * AB4, S05: a draft of a category that the actor cannot write answers 404, as an unknown slug does. The check reads without locks and
 * runs before the idempotency row, any lock, and any write, so a refusal changes nothing. The locked core repeats the 403 as a guard.
 */
const assertDraftsInWriteScope = async (slugs: readonly string[], actor: RequestUser): Promise<void> => {
    const rows = await prisma.purchaseOrder.findMany({ where: { slug: { in: [...slugs] } }, select: { supplier: { select: { source: true, is_fragrance: true } } } });
    for (const row of rows) {
        try {
            assertPurchaseOrderPermission(actor, row.supplier, "write");
        } catch (error) {
            if (error instanceof ForbiddenError) throw new NotFoundError("Purchase Order tidak ditemukan");
            throw error;
        }
    }
};

/* --------------------------------- evaluation (pure) --------------------------------- */

const compareText = (left: string, right: string): number => (left < right ? -1 : left > right ? 1 : 0);
const monthKey = (year: number, month: number): string => `${year}-${String(month).padStart(2, "0")}`;
const isoDay = (value: Date | null): string | null => (value === null ? null : value.toISOString().slice(0, 10));

const allocationLocked = (): ConflictError => new ConflictError(ALLOCATION_LOCKED_MESSAGE, RECOMMENDATION_APPROVAL_ERROR_CODE.RECOMMENDATION_ALLOCATION_LOCKED);

/** The line after a join: the winner with the summed quantities and the allocation rows that the plan keeps (BR24, D5). */
const afterJoin = (winner: MergeLine, other: MergeLine, plan: JoinPlan): MergeLine => {
    const sources = new Map([...winner.allocations, ...other.allocations].map((allocation) => [allocation.id, allocation] as const));
    return {
        ...winner,
        ordered_qty: plan.ordered_qty, cancelled_qty: plan.cancelled_qty, manual_qty: plan.manual_qty, manual_reason: plan.manual_reason, manual_priority: plan.manual_priority,
        allocations: plan.allocationWrites.map((write) => ({
            ...(sources.get(write.id) as MergeAllocation),
            allocated_qty: write.allocated_qty, cancelled_qty: write.cancelled_qty, cancelled_line_qty: write.cancelled_line_qty,
        })),
    };
};

type MergeGroup = { key: string; lines: MergeLine[]; winner: MergeLine; merged: MergeLine | null };
type Evaluation = { main: MergeDraft; ordered: MergeDraft[]; groups: MergeGroup[]; blockers: PoActionBlockerDTO[] };

/** The `details` keys of a draft cause (ARC decision 2026-12-29: one row per draft). */
const draftDetails = (draft: MergeDraft): { draft_slug: string; draft_label: string } => ({ draft_slug: draft.row.slug, draft_label: draft.label });

const refusalRows = (error: unknown): PoActionBlockerDTO[] | null => {
    if (!(error instanceof ValidationError)) return null;
    const parsed = PoActionBlockedDetailsSchema.safeParse(error.details);
    return parsed.success ? parsed.data.blockers : null;
};

/** BR22: the lines of one RM and unit must hold the same WO set; the cause names the months when they differ. */
const otherWorkOrderBlocker = (lines: readonly MergeLine[]): PoActionBlockerDTO | null => {
    const workOrderLines = lines.filter((line) => line.allocations.length > 0);
    const setOf = (line: MergeLine): string => [...new Set(line.allocations.map((allocation) => allocation.work_order_id))].sort((left, right) => left - right).join(",");
    if (new Set(workOrderLines.map(setOf)).size <= 1) return null;
    const itemName = (workOrderLines[0] as MergeLine).itemName;
    const periods = periodsOf(workOrderLines);
    const itemSlugs = workOrderLines.map((line) => line.slug);
    return periods.length > 1
        ? poActionBlocker("SAME_ITEM_OTHER_MONTH_WO", { itemSlugs, details: { item_name: itemName, periods } })
        : poActionBlocker("SAME_ITEM_OTHER_WO", { itemSlugs, details: { item_name: itemName, work_order_ids: workOrderIdsOf(workOrderLines) } });
};

/**
 * Checks of BR7 and BR22 over the loaded drafts (`drafts` is the request order). It throws the 409 of BR12 and returns the blocker
 * rows (BR20: every cause at once), the line groups, and for each group the line that a join leaves (`merged`, null when it fails).
 */
const evaluate = (drafts: readonly MergeDraft[], mainSlug: string): Evaluation => {
    const main = drafts.find((draft) => draft.row.slug === mainSlug);
    if (!main) throw new ValidationError(MAIN_MISSING_MESSAGE, [{ path: ["main_slug"], message: MAIN_MISSING_MESSAGE }], 400);
    const ordered = [main, ...drafts.filter((draft) => draft !== main)];
    const blockers: PoActionBlockerDTO[] = [];

    // BR12, BR7: a legacy WO allocation never meets a Recommendation allocation. This is a 409, not a blocker row (api.md → Blockers).
    const allocations = drafts.flatMap((draft) => draft.lines.flatMap((line) => line.allocations));
    if (allocations.some((row) => row.recommendation_sign_off_id === null) && allocations.some((row) => row.recommendation_sign_off_id !== null)) throw allocationLocked();

    for (const draft of drafts) {
        if (draft.row.status === "PENDING_APPROVAL") blockers.push(poActionBlocker("IN_APPROVAL"));
        else if (draft.row.status !== "DRAFT") throw new ValidationError(NOT_DRAFT_MESSAGE);
    }
    if (new Set(drafts.map((draft) => draft.row.supplier_id)).size > 1) blockers.push(poActionBlocker("INCOMPATIBLE_SUPPLIER"));
    if (new Set(drafts.map((draft) => draft.row.currency)).size > 1) {
        for (const draft of drafts) blockers.push(poActionBlocker("CURRENCY_MISMATCH", { details: { ...draftDetails(draft), currency: draft.row.currency } }));
    }
    for (const draft of drafts) if (draft.row.payment_terms.some((term) => term.status === "PAID")) blockers.push(poActionBlocker("PAID_TERM", { details: draftDetails(draft) }));
    for (const draft of drafts) if (draft.lines.some((line) => line.itemId === null)) blockers.push(poActionBlocker("LEGACY_LINE", { details: draftDetails(draft) }));

    // The groups: one per item and unit, in the order of the first line (main draft first). A line without an item never joins.
    const grouped = new Map<string, MergeLine[]>();
    for (const draft of ordered) {
        for (const line of draft.lines) {
            const key = line.itemId === null ? `legacy:${line.id}` : `${line.itemId}:${line.unitId}`;
            grouped.set(key, [...(grouped.get(key) ?? []), line]);
        }
    }
    const groups: MergeGroup[] = [...grouped].map(([key, lines]) => ({
        key, lines, winner: pickJoinWinner(lines.map((line) => ({ line, inMainDraft: line.draftSlug === mainSlug }))) as MergeLine, merged: null,
    }));
    for (const group of groups) {
        if (group.lines.length === 1) {
            group.merged = group.winner;
            continue;
        }
        const refusal = otherWorkOrderBlocker(group.lines);
        if (refusal) {
            blockers.push(refusal);
            continue;
        }
        try {
            group.merged = group.lines.filter((line) => line !== group.winner).reduce((merged, other) => afterJoin(merged, other, planJoin(merged, other)), group.winner);
        } catch (error) {
            const rows = refusalRows(error);
            if (rows === null) throw error;
            blockers.push(...rows);
        }
    }
    if (groups.length > LINES_MAX) blockers.push(poActionBlocker("RESULT_OVER_LIMIT", { details: { line_count: groups.length, limit: LINES_MAX } }));
    return { main, ordered, groups, blockers };
};

/* ----------------------------------- preview ----------------------------------- */

const periodsOf = (lines: readonly MergeLine[]): Array<{ year: number; month: number }> => {
    const keys = new Map(lines.flatMap((line) => line.allocations.map((allocation) => [monthKey(allocation.year, allocation.month), { year: allocation.year, month: allocation.month }] as const)));
    return [...keys].sort(([left], [right]) => compareText(left, right)).map(([, period]) => period);
};
const workOrderIdsOf = (lines: readonly MergeLine[]): number[] =>
    [...new Set(lines.flatMap((line) => line.allocations.map((allocation) => allocation.work_order_id)))].sort((left, right) => left - right);
const priorityOfLine = (line: MergeLine): RMWorkOrderPriority => linePriority({ manual_priority: line.manual_priority, allocations: line.allocations });
const manualQtyOf = (line: MergeLine): Prisma.Decimal => (line.allocations.length === 0 ? line.ordered_qty : line.manual_qty);

type DifferenceValue = string | number | boolean | null;
type Difference = ResponseMergePreviewDTO["differences"][number];

/** One row per header field or line value that differs between the drafts, with the value the merge keeps (BR8, BR24). */
const differencesOf = (drafts: readonly MergeDraft[], evaluation: Evaluation): Difference[] => {
    const rows: Difference[] = [];
    const slugs = drafts.map((draft) => draft.row.slug);
    const header = (field: string, valueOf: (draft: MergeDraft) => DifferenceValue): void => {
        const values = drafts.map((draft) => ({ slug: draft.row.slug, value: valueOf(draft) }));
        if (new Set(values.map((value) => value.value)).size > 1) rows.push({ field, line_slug: null, values, result: valueOf(evaluation.main) });
    };
    // The JSON forms of the ARC decision of 2026-12-29 (arc-keys.md → Merge differences[].field keys).
    header("exchange_rate", (draft) => draft.row.exchange_rate.toNumber());
    header("po_date", (draft) => isoDay(draft.row.po_date));
    header("expected_delivery_date", (draft) => isoDay(draft.row.expected_delivery_date));
    header("payment_terms", (draft) => draft.row.payment_terms.map((term) => `${term.percent_of_total.toNumber()}% ${isoDay(term.due_date)}`).join("; "));
    header("charges", (draft) => draft.row.charges.reduce((sum, charge) => (charge.treatment === "DISCOUNT" ? sum.minus(charge.amount) : sum.plus(charge.amount)), new Prisma.Decimal(0)).toNumber());
    header("vat", (draft) => draft.row.charges.some((charge) => charge.treatment === "INPUT_VAT"));
    header("notes", (draft) => draft.row.notes);
    for (const group of evaluation.groups.filter((candidate) => candidate.lines.length > 1)) {
        const merged = group.merged;
        const line = (field: string, valueOf: (line: MergeLine) => DifferenceValue): void => {
            // The values follow the order of the request, not the order of the groups (the main draft first).
            const values = [...group.lines].sort((left, right) => slugs.indexOf(left.draftSlug) - slugs.indexOf(right.draftSlug)).map((member) => ({ slug: member.draftSlug, value: valueOf(member) }));
            if (new Set(values.map((value) => value.value)).size > 1) rows.push({ field, line_slug: group.winner.slug, values, result: valueOf(merged ?? group.winner) });
        };
        line("unit_price", (member) => member.unit_price.toNumber());
        line("manual_priority", (member) => member.manual_priority);
        line("notes", (member) => member.notes);
    }
    return rows;
};

const resultOf = (evaluation: Evaluation): NonNullable<ResponseMergePreviewDTO["result"]> => {
    const lines = evaluation.groups.map((group) => group.merged as MergeLine);
    const { main } = evaluation;
    const totals = calculatePurchaseOrderTotals(lines.map((line) => ({ orderedQty: line.ordered_qty, unitPrice: line.unit_price })), main.row.exchange_rate, chargeInputsFromRows(main.row.charges));
    const terms = calculatePurchaseOrderPaymentTerms(
        { amount: totals.supplierPayableAmount, amountIdr: totals.supplierPayableAmountIdr },
        main.row.payment_terms.map((term) => ({ percent_of_total: term.percent_of_total.toNumber(), due_date: term.due_date })),
    );
    return {
        lines: evaluation.groups.map((group) => {
            const merged = group.merged as MergeLine;
            return {
                item_name: merged.itemName, unit: merged.unitName, ordered_qty: merged.ordered_qty.toNumber(),
                allocated_qty: merged.allocations.reduce((sum, allocation) => sum.plus(allocation.allocated_qty), new Prisma.Decimal(0)).toNumber(),
                manual_qty: manualQtyOf(merged).toNumber(), origin_slugs: [...new Set(group.lines.map((line) => line.draftSlug))],
                work_order_ids: workOrderIdsOf([merged]), priority: priorityOfLine(merged),
            };
        }),
        total_amount: totals.totalAmount.toNumber(),
        supplier_payable_amount: totals.supplierPayableAmount.toNumber(),
        payment_terms: terms.map((term) => ({ percent_of_total: term.percentOfTotal.toNumber(), due_date: term.dueDate, amount: term.amount.toNumber() })),
        priority_summary: prioritySummary(lines.map(priorityOfLine)),
        periods: periodsOf(lines),
    };
};

/**
 * BR9: the preview of a merge. It reads without locks and writes nothing: no row, no key, no log. The write repeats every check
 * under the locks, so this answer is a hint. A refusing cause is a blocker row, not an error; a stale version is not checked here.
 */
export const previewMerge = async (body: MergePreviewRequest, actor: RequestUser): Promise<ResponseMergePreviewDTO> => {
    const slugs = body.drafts.map((draft) => draft.slug);
    const drafts = await loadDrafts(prisma, slugs);
    await assertDraftsInWriteScope(slugs, actor);
    const evaluation = evaluate(drafts, body.main_slug);
    return {
        drafts: drafts.map((draft) => ({
            slug: draft.row.slug, label: draft.label, version: draft.row.version,
            priority_summary: prioritySummary(draft.lines.map(priorityOfLine)), item_count: draft.lines.length,
            total_amount: draft.row.total_amount.toNumber(), periods: periodsOf(draft.lines), work_order_ids: workOrderIdsOf(draft.lines),
        })),
        differences: differencesOf(drafts, evaluation),
        result: evaluation.blockers.length === 0 ? resultOf(evaluation) : null,
        blockers: evaluation.blockers,
    };
};

/* ------------------------------------ write ------------------------------------ */

type MergeResult = Omit<ResponseMergeDTO, "replayed">;
const StoredMergeSchema = ResponseMergeSchema.omit({ replayed: true });

/** BR19: the S4-1 BR11 rule of the saved draft, as a blocker row. BR26: a line with a Recommendation allocation is outside it. */
const assertOneActivePoPerItem = async (tx: Prisma.TransactionClient, main: MergeDraft, source: string, lines: readonly MergeLine[]): Promise<void> => {
    if (source === "MANUAL") return;
    const itemIds = lines.flatMap((line) => (line.itemId === null || line.allocations.some((allocation) => allocation.recommendation_sign_off_id !== null) ? [] : [line.itemId]));
    try {
        await assertNoActivePoLineForItem(tx, itemIds, main.row.po_date, main.row.id);
    } catch (error) {
        if (!(error instanceof ValidationError)) throw error;
        // ARC keys: one row, no item; `details` carries the S4-1 text as it is (the helper reports the first conflict only).
        throw poActionBlocked([poActionBlocker("ONE_ACTIVE_PO_PER_MONTH", { details: { message: error.message } })], error.message);
    }
};

const termsOf = (terms: ReadonlyArray<{ percent_of_total: Prisma.Decimal; due_date: Date; amount: Prisma.Decimal }>) =>
    terms.map((term) => ({ percent_of_total: term.percent_of_total.toFixed(2), due_date: isoDay(term.due_date), amount: term.amount.toFixed(2) }));
const chargesOf = (charges: ReadonlyArray<{ label: string; amount: Prisma.Decimal }>) => charges.map((charge) => ({ label: charge.label, amount: charge.amount.toFixed(2) }));

/**
 * BR17: a draft that exists when the action starts and is gone when its lock comes was removed by a parallel action (a merge or a
 * delete). The user saw an old state, so the answer is the 409 of a stale version, not a 404. A slug that never existed stays a 404.
 */
const lockDraftsOrStale = async (tx: Prisma.TransactionClient, body: MergeRequest, actor: RequestUser): Promise<Awaited<ReturnType<typeof lockDraftActionResources>>> => {
    const slugs = body.drafts.map((draft) => draft.slug);
    const existing = new Set((await tx.purchaseOrder.findMany({ where: { slug: { in: slugs } }, select: { slug: true } })).map((row) => row.slug));
    if (slugs.some((slug) => !existing.has(slug))) throw new NotFoundError("Purchase Order tidak ditemukan");
    try {
        return await lockDraftActionResources(tx, { actor, drafts: body.drafts.map((draft) => ({ slug: draft.slug, expectedVersion: draft.expected_version })) });
    } catch (error) {
        if (!(error instanceof NotFoundError)) throw error;
        const remaining = new Set((await tx.purchaseOrder.findMany({ where: { slug: { in: slugs } }, select: { slug: true } })).map((row) => row.slug));
        throw new ConflictError("Versi Purchase Order sudah berubah; muat ulang data", "STALE_PURCHASE_ORDER_VERSION", { slugs: slugs.filter((slug) => !remaining.has(slug)).sort() });
    }
};

const runMergeAction = async (tx: Prisma.TransactionClient, body: MergeRequest, actor: RequestUser, actorEmail: string): Promise<MergeResult> => {
    const locked = await lockDraftsOrStale(tx, body, actor);
    const drafts = await loadDrafts(tx, body.drafts.map((draft) => draft.slug));
    const evaluation = evaluate(drafts, body.main_slug);
    assertNoRefusingBlockers(evaluation.blockers);
    const { main, groups } = evaluation;
    const removed = drafts.filter((draft) => draft !== main);

    // Before the first move: the audit snapshots, the units of the removed drafts, and the state that the history row compares.
    const unitsByPo = await signOffIdsByPo(tx, removed.map((draft) => draft.row.id));
    const snapshots = new Map(await Promise.all(removed.map(async (draft) => [draft.row.id, await collectDeletedDraftSnapshot(tx, draft.row.id)] as const)));
    const mainBefore = new Map(main.lines.map((line) => [line.slug, line.ordered_qty] as const));

    // BR8, BR24: a line without a twin moves with its slug; lines of one RM and unit join into the line of the winner.
    const received: Array<{ slug: string; before: Prisma.Decimal | null; after: Prisma.Decimal; origin: string }> = [];
    for (const group of groups) {
        const others = group.lines.filter((line) => line !== group.winner);
        if (group.winner.draftSlug !== main.row.slug) await moveLine(tx, { lineId: group.winner.id, toPoId: main.row.id });
        for (const other of others) await joinLines(tx, { winnerId: group.winner.id, otherId: other.id, actorEmail });
        const origin = group.winner.draftSlug !== main.row.slug ? group.winner.draftSlug : others[0]?.draftSlug;
        if (origin !== undefined) received.push({ slug: group.winner.slug, before: mainBefore.get(group.winner.slug) ?? null, after: (group.merged as MergeLine).ordered_qty, origin });
    }

    // BR8, D7: the other drafts leave as a draft delete with the note "Digabung ke <main label>". Their lines are in the main draft now.
    const mainRef = { po_id: main.row.id, slug: main.row.slug, label: main.label };
    for (const draft of removed) {
        await removeDraftInTransaction(
            tx,
            { slug: draft.row.slug, expectedVersion: draft.row.version, reason: null, actor, actorEmail },
            { mode: "MERGE", main: mainRef, snapshot: snapshots.get(draft.row.id) },
        );
    }

    // BR8: totals, supplier payable, and term amounts follow the main draft; the version bumps once (D12).
    const recomputed = await recomputeDraft(tx, { poId: main.row.id, actorEmail });
    await assertOneActivePoPerItem(tx, main, recomputed.source, groups.map((group) => group.merged as MergeLine));

    // BR15, BR16: the history row of the main draft and one unit event per removed draft and unit.
    const [termsAfter, chargesAfter] = await Promise.all([
        tx.purchaseOrderPaymentTerm.findMany({ where: { po_id: main.row.id }, orderBy: { sort_order: "asc" } }),
        tx.purchaseOrderCharge.findMany({ where: { po_id: main.row.id }, orderBy: { sort_order: "asc" } }),
    ]);
    const header: NonNullable<Parameters<typeof writeDraftMergedHistory>[1]["header"]> = {};
    if (JSON.stringify(termsOf(main.row.payment_terms)) !== JSON.stringify(termsOf(termsAfter))) header.payment_terms = { before: termsOf(main.row.payment_terms), after: termsOf(termsAfter) };
    if (JSON.stringify(chargesOf(main.row.charges)) !== JSON.stringify(chargesOf(chargesAfter))) header.charges = { before: chargesOf(main.row.charges), after: chargesOf(chargesAfter) };
    await writeDraftMergedHistory(tx, {
        poId: main.row.id, actorEmail, reason: body.reason, version: { before: main.row.version, after: recomputed.version },
        mergedFrom: removed.map((draft) => ({ po_id: draft.row.id, slug: draft.row.slug, po_label: draft.label })),
        lines: received.map((line) => ({ slug: line.slug, ordered_qty_before: line.before, ordered_qty_after: line.after, origin_slug: line.origin })),
        header,
    });
    await writeUnitEvents(tx, actorEmail, removed.map((draft) => ({
        eventType: "DRAFT_PO_MERGED" as const, signOffIds: unitsByPo.get(draft.row.id) ?? [], poSlug: draft.row.slug, poNumber: draft.row.po_number,
        supplierName: draft.row.supplier.name, note: draftMergedNote(main.row.slug),
    })));

    // BR12: the sum of each touched WO is equal before and after.
    await assertWorkOrderSumsUnchanged(tx, locked.workOrderSums);
    return {
        main: { slug: main.row.slug, version: recomputed.version, line_count: await tx.purchaseOrderItem.count({ where: { po_id: main.row.id } }) },
        removed: removed.map((draft) => ({ slug: draft.row.slug, po_label: draft.label })),
    };
};

/**
 * BR7, BR8: merges the drafts into the main draft in one transaction with the idempotency key of the action (S11, BR18).
 * A replay returns the first result with `replayed: true`. The controller writes the activity log only when `replayed` is false.
 */
export const mergeDrafts = async (body: MergeRequest, actor: RequestUser, actorEmail: string): Promise<ResponseMergeDTO> => {
    await assertDraftsInWriteScope(body.drafts.map((draft) => draft.slug), actor);
    const request = poActionRequestKey({ action: "merge", actorId: actor.id, idempotencyKey: body.idempotency_key, request: body });
    const outcome = await runPoAction(prisma, {
        request,
        parse: (stored) => StoredMergeSchema.parse(stored),
        run: (tx) => runMergeAction(tx, body, actor, actorEmail),
    });
    return { ...outcome.result, replayed: outcome.replayed };
};

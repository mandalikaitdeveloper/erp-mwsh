import { Prisma } from "@prisma/client";
import type { PurchaseOrderCategoryDTO } from "@erp/shared/enums";
import { RECOMMENDATION_APPROVAL_ERROR_CODE } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { ConflictError } from "../../../../../lib/errors.js";
import { notifyAccounts } from "../../../../../lib/notification.js";
import { chunk } from "../../../../../lib/utils/chunk.js";
import { stageMessages } from "../../../forecast/internal/sign-off/recommendation-gate.shared.js";
import type { SignOffUnit } from "../../../forecast/internal/sign-off/sign-off-content.shared.js";
import { unitKeyOf } from "../../../forecast/internal/sign-off/recommendation-stage.shared.js";
import { decimalString } from "../../internal/purchase-order-history.shared.js";
import { PURCHASE_ORDER_PERMISSIONS, derivePurchaseOrderCategory } from "../../internal/purchase-order.shared.js";
import { readWorkOrderSums, type WorkOrderSums } from "../../internal/work-order-sums.shared.js";
import { ADJUST_REASON, removeDraftInTransaction } from "../deleted-draft/deleted-draft.service.js";
import { writeUnitEvents } from "../draft-action/draft-action.history.shared.js";
import { recomputeDraft } from "../draft-action/draft-action.lines.shared.js";
import { assertWorkOrderSumsUnchanged } from "../draft-action/draft-action.locks.shared.js";

// The draft adjustment of the approve of a revised unit (transaction-control README BR16, BR17, BR18, BR27; flow.md → Draft adjustment at
// the approve). The classification calls `planWorkOrderAdjustment` on the locked data (and the preview on a snapshot), so a change that
// does not convert exactly makes the unit SKIPPED before anything is written. The approve calls `applyDraftAdjustments` after the new
// APPROVER rows exist. The caller holds the locks 1 to 7; this file never takes a lock except the one of the draft rows (step 4).

export type WorkOrderPriority = "PRIORITY" | "NON_PRIORITY";
const ZERO = new Prisma.Decimal(0);
const CHUNK = 1000;
const REASON_PREFIX = "Revisi Recommendation ";
const REASON_MAX = 500;
const ADJUSTED_SOURCE = "RECOMMENDATION_REVISION";

/** One allocation on a line of a Draft PO, with what the adjustment needs of its line and its draft. */
export type DraftAllocation = {
    id: string;
    workOrderId: number;
    /** Item unit. */
    allocatedQty: Prisma.Decimal;
    priority: WorkOrderPriority | null;
    signOffId: string | null;
    lineId: string;
    lineSlug: string;
    lineCreatedAt: Date;
    /** Line unit. */
    lineOrderedQty: Prisma.Decimal;
    ratio: { n: Prisma.Decimal; d: Prisma.Decimal } | null;
    itemId: string | null;
    poId: string;
    poSlug: string;
    supplierId: number;
};

/** The change of one allocation: `after` is its new item-unit quantity (0 removes it), `priorityAfter` the Priority that it keeps. */
export type AllocationChange = {
    allocation: DraftAllocation;
    after: Prisma.Decimal;
    priorityAfter: WorkOrderPriority | null;
};

/** What the classification stores for a unit that passes: the changes of every draft allocation of its WOs (also the unchanged ones). */
export type UnitDraftAdjustment = {
    changes: AllocationChange[];
    /** The approved quantity of each WO of the unit that holds a draft allocation: the defect guard compares the sum with it. */
    approvedByWorkOrder: Map<number, Prisma.Decimal>;
};

/* --------------------------------- reading --------------------------------- */

/** The allocations of the WOs on Draft POs, grouped by WO. A plain read: the caller holds the locks when it must be stable. */
export const readDraftAllocations = async (
    db: Prisma.TransactionClient,
    workOrderIds: readonly number[],
): Promise<Map<number, DraftAllocation[]>> => {
    const byWorkOrder = new Map<number, DraftAllocation[]>();
    for (const part of chunk([...new Set(workOrderIds)], CHUNK)) {
        const rows = await db.pOWorkOrderAllocation.findMany({
            where: { work_order_id: { in: part }, po_item: { po: { status: "DRAFT" } } },
            select: {
                id: true, work_order_id: true, allocated_qty: true, work_order_priority: true, recommendation_sign_off_id: true,
                po_item: {
                    select: {
                        id: true, slug: true, created_at: true, ordered_qty: true, item_unit_ratio_n: true, item_unit_ratio_d: true, item_id: true,
                        po: { select: { id: true, slug: true, supplier_id: true } },
                    },
                },
            },
        });
        for (const row of rows) {
            const { po_item: line } = row;
            const list = byWorkOrder.get(row.work_order_id) ?? [];
            list.push({
                id: row.id, workOrderId: row.work_order_id, allocatedQty: row.allocated_qty, priority: row.work_order_priority, signOffId: row.recommendation_sign_off_id,
                lineId: line.id, lineSlug: line.slug, lineCreatedAt: line.created_at, lineOrderedQty: line.ordered_qty,
                ratio: line.item_unit_ratio_n === null || line.item_unit_ratio_d === null ? null : { n: line.item_unit_ratio_n, d: line.item_unit_ratio_d },
                itemId: line.item_id, poId: line.po.id, poSlug: line.po.slug, supplierId: line.po.supplier_id,
            });
            byWorkOrder.set(row.work_order_id, list);
        }
    }
    return byWorkOrder;
};

export type DraftAdjustScope = { poIds: string[]; supplierIds: number[]; itemIds: string[]; workOrderIds: number[] };

/** Step 2 of flow.md → Draft adjustment: the drafts, suppliers, and items of the draft allocations of the WOs of the units, read without a lock. */
export const readDraftAdjustScope = async (db: Prisma.TransactionClient, workOrderIds: readonly number[]): Promise<DraftAdjustScope> => {
    const found = await readDraftAllocations(db, workOrderIds);
    const all = [...found.values()].flat();
    return {
        poIds: [...new Set(all.map((row) => row.poId))].sort(),
        supplierIds: [...new Set(all.map((row) => row.supplierId))],
        itemIds: [...new Set(all.flatMap((row) => (row.itemId === null ? [] : [row.itemId])))],
        workOrderIds: [...found.keys()],
    };
};

/**
 * Lock 4 of the global order: the draft rows `FOR UPDATE` in ascending id, after the supplier rows (3) and before the items (5). A draft
 * that is gone, no longer a DRAFT, or moved to a supplier outside the locked set changed after the first read: 409 STALE_RM_WORK_ORDER.
 */
export const lockDraftPurchaseOrders = async (
    tx: Prisma.TransactionClient,
    poIds: readonly string[],
    lockedSupplierIds: ReadonlySet<number>,
): Promise<void> => {
    const sorted = [...new Set(poIds)].sort();
    for (const part of chunk(sorted, CHUNK)) {
        const rows = await tx.$queryRaw<Array<{ id: string; status: string; supplier_id: number }>>(Prisma.sql`
            SELECT id, status::text AS status, supplier_id FROM "purchase_orders" WHERE id IN (${Prisma.join(part)}) ORDER BY id FOR UPDATE
        `);
        if (rows.length !== part.length || rows.some((row) => row.status !== "DRAFT" || !lockedSupplierIds.has(row.supplier_id))) {
            throw new ConflictError(stageMessages.changed, "STALE_RM_WORK_ORDER");
        }
    }
};

/* --------------------------------- planning --------------------------------- */

const compareOldestFirst = (left: DraftAllocation, right: DraftAllocation): number =>
    left.lineCreatedAt.getTime() - right.lineCreatedAt.getTime() || (left.lineId < right.lineId ? -1 : left.lineId > right.lineId ? 1 : 0);

/** The line-unit quantity of an item-unit quantity through the frozen ratio of the line: line = item × d ÷ n (flow.md step 3). */
const lineQuantityRaw = (allocation: DraftAllocation, itemQuantity: Prisma.Decimal): Prisma.Decimal =>
    allocation.ratio === null ? itemQuantity : itemQuantity.mul(allocation.ratio.d).div(allocation.ratio.n);

const isExactLineQuantity = (allocation: DraftAllocation, itemQuantity: Prisma.Decimal): boolean => {
    const raw = lineQuantityRaw(allocation, itemQuantity);
    return raw.equals(raw.toDecimalPlaces(2));
};

export type WorkOrderAdjustInput = {
    /** The approved (revised) quantity of the WO. */
    quantity: Prisma.Decimal;
    priority: WorkOrderPriority;
    /** The draft allocations of the WO. */
    allocations: readonly DraftAllocation[];
    /** Σ(allocated − cancelled) on every non-CANCELLED PO that is not a draft: the floor of BR12 (the revise keeps the quantity above it). */
    nonDraftReserved: Prisma.Decimal;
    /** The cut of the item unit: whole units for an FG item, 2 decimals for an RM item (`floorToItemUnit`). */
    floor: (quantity: Prisma.Decimal) => Prisma.Decimal;
};

/**
 * BR16: the target of the drafts is the approved quantity minus what the other POs hold, never below 0. A lower target cuts the
 * allocations, newest draft line first (the line `created_at`, then the line id); a higher target raises the oldest draft line. The
 * Priority of every allocation that carries a sign-off follows the WO. `null` when a changed quantity does not convert exactly into the
 * line unit (the unit is then SKIPPED with `DRAFT_ADJUSTMENT_NOT_EXACT`).
 */
export const planWorkOrderAdjustment = (input: WorkOrderAdjustInput): AllocationChange[] | null => {
    const oldestFirst = [...input.allocations].sort(compareOldestFirst);
    const current = oldestFirst.reduce((sum, allocation) => sum.plus(allocation.allocatedQty), ZERO);
    const target = input.floor(Prisma.Decimal.max(input.quantity.minus(input.nonDraftReserved), ZERO));
    const after = new Map(oldestFirst.map((allocation) => [allocation.id, allocation.allocatedQty]));
    if (target.lessThan(current)) {
        let remaining = current.minus(target);
        for (const allocation of [...oldestFirst].reverse()) {
            if (remaining.lessThanOrEqualTo(0)) break;
            const taken = Prisma.Decimal.min(allocation.allocatedQty, remaining);
            after.set(allocation.id, allocation.allocatedQty.minus(taken));
            remaining = remaining.minus(taken);
        }
    } else if (target.greaterThan(current)) {
        const [oldest] = oldestFirst;
        if (oldest) after.set(oldest.id, oldest.allocatedQty.plus(target.minus(current)));
    }
    const changes = oldestFirst.map((allocation): AllocationChange => ({
        allocation, after: after.get(allocation.id) as Prisma.Decimal, priorityAfter: allocation.signOffId === null ? allocation.priority : input.priority,
    }));
    return changes.every((change) => change.after.equals(change.allocation.allocatedQty) || isExactLineQuantity(change.allocation, change.after.minus(change.allocation.allocatedQty).abs()))
        ? changes
        : null;
};

/* --------------------------------- the write --------------------------------- */

/** A unit that the approve adjusts: its label for the history reason, its new APPROVER row, and its allocation changes. */
export type AdjustUnit = UnitDraftAdjustment & {
    unit: SignOffUnit;
    label: string;
    signOffId: string;
};

export type AdjustActor = { id: string; email: string };
export type DraftAdjustOutcome = { adjusted: Array<{ poSlug: string; supplierId: number }>; deleted: string[] };

const changedQuantity = (change: AllocationChange): boolean => !change.after.equals(change.allocation.allocatedQty);
const changedPriority = (change: AllocationChange): boolean => change.allocation.signOffId !== null && change.priorityAfter !== change.allocation.priority;

const lineDeltaOf = (change: AllocationChange): Prisma.Decimal => {
    const delta = change.after.minus(change.allocation.allocatedQty);
    const line = lineQuantityRaw(change.allocation, delta.abs()).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
    return delta.isNegative() ? line.negated() : line;
};

type LineEffect = {
    allocation: DraftAllocation;
    before: Prisma.Decimal;
    after: Prisma.Decimal;
    removed: boolean;
    priorityBefore: WorkOrderPriority | null;
    priorityAfter: WorkOrderPriority | null;
    units: Set<string>;
};

const qty = (value: Prisma.Decimal): string => decimalString(value, 2);

/** One statement per table and chunk: the new quantity of every changed allocation. */
const writeAllocationQuantities = async (tx: Prisma.TransactionClient, rows: ReadonlyArray<{ id: string; after: Prisma.Decimal }>, actorEmail: string): Promise<void> => {
    for (const part of chunk(rows, CHUNK)) {
        await tx.$executeRaw(Prisma.sql`
            UPDATE po_work_order_allocations AS a
            SET allocated_qty = v.allocated_qty, updated_by = ${actorEmail}, updated_at = NOW() AT TIME ZONE 'UTC'
            FROM (VALUES ${Prisma.join(part.map((row) => Prisma.sql`(${row.id}::text, ${row.after.toFixed()}::numeric)`))}) AS v(id, allocated_qty)
            WHERE a.id = v.id
        `);
    }
};

const writeLineQuantities = async (tx: Prisma.TransactionClient, rows: ReadonlyArray<{ id: string; after: Prisma.Decimal }>): Promise<void> => {
    for (const part of chunk(rows, CHUNK)) {
        await tx.$executeRaw(Prisma.sql`
            UPDATE purchase_order_items AS i
            SET ordered_qty = v.ordered_qty, updated_at = NOW() AT TIME ZONE 'UTC'
            FROM (VALUES ${Prisma.join(part.map((row) => Prisma.sql`(${row.id}::text, ${row.after.toFixed()}::numeric)`))}) AS v(id, ordered_qty)
            WHERE i.id = v.id
        `);
    }
};

/** Step 4: the allocation that stays names the new APPROVER row and keeps the Priority of its WO. A draft row of the old flow (no sign-off) is left. */
const repointAllocations = async (tx: Prisma.TransactionClient, changes: ReadonlyArray<{ change: AllocationChange; signOffId: string }>): Promise<void> => {
    const groups = new Map<string, { signOffId: string; priority: WorkOrderPriority; ids: string[] }>();
    for (const { change, signOffId } of changes) {
        if (change.allocation.signOffId === null || change.priorityAfter === null) continue;
        const key = `${signOffId}|${change.priorityAfter}`;
        const group = groups.get(key) ?? { signOffId, priority: change.priorityAfter, ids: [] };
        group.ids.push(change.allocation.id);
        groups.set(key, group);
    }
    for (const group of groups.values()) {
        for (const part of chunk(group.ids, CHUNK)) {
            await tx.pOWorkOrderAllocation.updateMany({ where: { id: { in: part } }, data: { recommendation_sign_off_id: group.signOffId, work_order_priority: group.priority } });
        }
    }
};

/**
 * Steps 3 to 6 of flow.md → Draft adjustment, after the locks and after the new APPROVER rows. The changes come from the plan that the
 * classification made under the same locks. A draft that keeps a line is recomputed (totals, terms, version) and gets one `DRAFT_ADJUSTED`
 * row, one `DRAFT_PO_ADJUSTED` unit event per unit, and the bells (BR18). A draft with no line left goes through `removeDraftInTransaction`
 * in mode `ADJUST`. Every WO of a touched draft that the approve did not adjust keeps its sum (N16), and an adjusted WO never holds more
 * than its approved quantity (BR17, the defect guard).
 */
export const applyDraftAdjustments = async (
    tx: Prisma.TransactionClient,
    units: readonly AdjustUnit[],
    actor: AdjustActor,
): Promise<Map<string, DraftAdjustOutcome>> => {
    const outcome = new Map<string, DraftAdjustOutcome>(units.map((one) => [unitKeyOf(one.unit), { adjusted: [], deleted: [] }]));
    const entries = units.flatMap((one) => one.changes.map((change) => ({ change, unit: one })));
    if (entries.length === 0) return outcome;

    const poIds = [...new Set(entries.map((entry) => entry.change.allocation.poId))].sort();
    const adjustedWorkOrderIds = new Set(entries.map((entry) => entry.change.allocation.workOrderId));
    const draftHeads = new Map<string, { id: string; slug: string; version: number; created_by: string; supplier: { id: number; name: string; source: "LOCAL" | "IMPORT"; is_fragrance: boolean } }>();
    const lineIdsOfPo = new Map<string, string[]>();
    const otherWorkOrderIds = new Set<number>();
    for (const part of chunk(poIds, CHUNK)) {
        for (const head of await tx.purchaseOrder.findMany({
            where: { id: { in: part } },
            select: { id: true, slug: true, version: true, created_by: true, supplier: { select: { id: true, name: true, source: true, is_fragrance: true } } },
        })) draftHeads.set(head.id, head);
        for (const line of await tx.purchaseOrderItem.findMany({ where: { po_id: { in: part } }, select: { id: true, po_id: true, allocations: { select: { work_order_id: true } } } })) {
            lineIdsOfPo.set(line.po_id, [...(lineIdsOfPo.get(line.po_id) ?? []), line.id]);
            for (const allocation of line.allocations) if (!adjustedWorkOrderIds.has(allocation.work_order_id)) otherWorkOrderIds.add(allocation.work_order_id);
        }
    }
    // N16: the sums of the other WOs of the touched drafts, before the writes.
    const sumsBefore: WorkOrderSums = await readWorkOrderSums(tx, [...otherWorkOrderIds]);

    // The effect on each line, with the units that touched it. A line can hold allocations of two units of one request.
    const lineEffects = new Map<string, LineEffect>();
    for (const { change, unit } of entries) {
        const { allocation } = change;
        const effect = lineEffects.get(allocation.lineId) ?? {
            allocation, before: allocation.lineOrderedQty, after: allocation.lineOrderedQty, removed: false,
            priorityBefore: allocation.priority, priorityAfter: allocation.priority, units: new Set<string>(),
        };
        effect.after = effect.after.plus(lineDeltaOf(change));
        if (changedPriority(change)) effect.priorityAfter = change.priorityAfter;
        if (changedQuantity(change) || changedPriority(change)) effect.units.add(unitKeyOf(unit.unit));
        lineEffects.set(allocation.lineId, effect);
    }
    for (const effect of lineEffects.values()) effect.removed = effect.after.lessThanOrEqualTo(0);
    const removedLineIds = new Set([...lineEffects].filter(([, effect]) => effect.removed).map(([id]) => id));
    const emptiedPoIds = new Set(poIds.filter((id) => (lineIdsOfPo.get(id) ?? []).every((lineId) => removedLineIds.has(lineId))));

    // The allocations that stay name the new APPROVER row first, so an emptied draft deletes with the units of the new row.
    await repointAllocations(tx, entries.filter((entry) => !entry.change.after.equals(ZERO) || emptiedPoIds.has(entry.change.allocation.poId)).map((entry) => ({ change: entry.change, signOffId: entry.unit.signOffId })));

    const changedAllocations = entries.filter((entry) => !entry.change.after.equals(ZERO) && changedQuantity(entry.change) && !emptiedPoIds.has(entry.change.allocation.poId));
    const cutAllocations = entries.filter((entry) => entry.change.after.equals(ZERO) && !emptiedPoIds.has(entry.change.allocation.poId));
    for (const part of chunk(cutAllocations.map((entry) => entry.change.allocation.id), CHUNK)) await tx.pOWorkOrderAllocation.deleteMany({ where: { id: { in: part } } });
    await writeAllocationQuantities(tx, changedAllocations.map((entry) => ({ id: entry.change.allocation.id, after: entry.change.after })), actor.email);
    const keptRemoved = [...lineEffects].filter(([id, effect]) => effect.removed && !emptiedPoIds.has(effect.allocation.poId) && removedLineIds.has(id)).map(([id]) => id);
    for (const part of chunk(keptRemoved, CHUNK)) await tx.purchaseOrderItem.deleteMany({ where: { id: { in: part } } });
    await writeLineQuantities(tx, [...lineEffects].filter(([, effect]) => !effect.removed && !emptiedPoIds.has(effect.allocation.poId) && !effect.after.equals(effect.before)).map(([id, effect]) => ({ id, after: effect.after })));

    const unitOfKey = new Map(units.map((one) => [unitKeyOf(one.unit), one]));
    const adjustedEvents: Array<{ poSlug: string; supplierName: string; signOffId: string; lines: number; category: PurchaseOrderCategoryDTO; createdBy: string }> = [];
    const historyRows: Prisma.PurchaseOrderChangeCreateManyInput[] = [];
    for (const poId of poIds) {
        const head = draftHeads.get(poId);
        if (!head) throw new Error(`The draft ${poId} of an adjustment does not exist under its lock`);
        const ofPo = entries.filter((entry) => entry.change.allocation.poId === poId);
        const touchedUnits = [...new Set(ofPo.filter((entry) => changedQuantity(entry.change) || changedPriority(entry.change)).map((entry) => unitKeyOf(entry.unit.unit)))];
        if (emptiedPoIds.has(poId)) {
            await removeDraftInTransaction(tx, {
                slug: head.slug, expectedVersion: head.version, reason: ADJUST_REASON,
                actor: { id: actor.id, role: "", perms: [], email: actor.email, is_system: false }, actorEmail: actor.email,
            }, { mode: "ADJUST" });
            for (const key of new Set(ofPo.map((entry) => unitKeyOf(entry.unit.unit)))) outcome.get(key)?.deleted.push(head.slug);
            continue;
        }
        if (touchedUnits.length === 0) continue;
        const lines = [...lineEffects.values()].filter((effect) => effect.allocation.poId === poId && effect.units.size > 0);
        const recomputed = await recomputeDraft(tx, { poId, actorEmail: actor.email });
        const labels = [...new Set(touchedUnits.map((key) => (unitOfKey.get(key) as AdjustUnit).label))].join(", ");
        const side = (pick: (effect: LineEffect) => Record<string, string> | null) => Object.fromEntries(lines.map((effect) => [effect.allocation.lineSlug, pick(effect)]));
        const priorityOf = (value: WorkOrderPriority | null): Record<string, string> => (value === null ? {} : { work_order_priority: value });
        const priorityChanged = (effect: LineEffect): boolean => effect.priorityBefore !== effect.priorityAfter;
        historyRows.push({
            po_id: poId, type: "DRAFT_ADJUSTED", reason: `${REASON_PREFIX}${labels}`.slice(0, REASON_MAX), created_by: actor.email,
            before: {
                version: head.version,
                lines: side((effect) => ({ ordered_qty: qty(effect.before), ...(priorityChanged(effect) ? priorityOf(effect.priorityBefore) : {}) })),
            },
            after: {
                version: recomputed.version,
                lines: side((effect) => (effect.removed ? null : { ordered_qty: qty(effect.after), ...(priorityChanged(effect) ? priorityOf(effect.priorityAfter) : {}) })),
                removed_lines: lines.filter((effect) => effect.removed).map((effect) => effect.allocation.lineSlug),
                source: ADJUSTED_SOURCE,
            },
        });
        const category = derivePurchaseOrderCategory(head.supplier);
        for (const key of touchedUnits) {
            const one = unitOfKey.get(key) as AdjustUnit;
            adjustedEvents.push({
                poSlug: head.slug, supplierName: head.supplier.name, signOffId: one.signOffId, category, createdBy: head.created_by,
                lines: lines.filter((effect) => effect.units.has(key)).length,
            });
            outcome.get(key)?.adjusted.push({ poSlug: head.slug, supplierId: head.supplier.id });
        }
    }
    if (historyRows.length > 0) await tx.purchaseOrderChange.createMany({ data: historyRows });
    await writeUnitEvents(tx, actor.email, adjustedEvents.map((event) => ({
        eventType: "DRAFT_PO_ADJUSTED" as const, signOffIds: [event.signOffId], poSlug: event.poSlug, poNumber: null, supplierName: event.supplierName, note: `Disesuaikan: ${event.lines} baris`,
    })));
    await notifyAdjusted(tx, adjustedEvents, actor);

    // BR17: an adjusted WO never holds more than its approved quantity. Every other WO of the touched drafts keeps its sum (N16).
    const approved = new Map(units.flatMap((one) => [...one.approvedByWorkOrder]));
    const after = await readWorkOrderSums(tx, [...adjustedWorkOrderIds]);
    const exceeded = [...adjustedWorkOrderIds].filter((id) => (after.get(id) ?? ZERO).greaterThan(approved.get(id) ?? ZERO));
    if (exceeded.length > 0) {
        throw new ConflictError("Total alokasi Work Order melebihi kuantitas yang disetujui", RECOMMENDATION_APPROVAL_ERROR_CODE.RECOMMENDATION_WO_ALLOCATION_EXCEEDED, { work_order_ids: exceeded });
    }
    await assertWorkOrderSumsUnchanged(tx, sumsBefore);
    return outcome;
};

/**
 * BR18: one bell per new `DRAFT_PO_ADJUSTED` event for the account of the PO creator and every account that holds the order key of the
 * category. The actor never receives. The creator of a draft that the approve made is the system actor and has no account.
 */
const notifyAdjusted = async (
    tx: Prisma.TransactionClient,
    events: ReadonlyArray<{ poSlug: string; signOffId: string; category: PurchaseOrderCategoryDTO; createdBy: string }>,
    actor: AdjustActor,
): Promise<void> => {
    if (events.length === 0) return;
    const created = await tx.recommendationUnitEvent.findMany({
        where: { event_type: "DRAFT_PO_ADJUSTED", sign_off_id: { in: [...new Set(events.map((event) => event.signOffId))] }, po_slug: { in: [...new Set(events.map((event) => event.poSlug))] } },
        select: { id: true, po_slug: true },
        orderBy: { id: "asc" },
    });
    const info = new Map(events.map((event) => [event.poSlug, event]));
    const creators = new Map((await tx.account.findMany({ where: { email: { in: [...new Set(events.map((event) => event.createdBy))] } }, select: { id: true, email: true } })).map((row) => [row.email, row.id]));
    for (const event of created) {
        const source = info.get(event.po_slug ?? "");
        if (!source) continue;
        const creatorId = creators.get(source.createdBy);
        await notifyAccounts(tx, {
            type: "DRAFT_PO_ADJUSTED", po_id: null, source: { unit_event_id: event.id }, category: source.category,
            required_keys: [PURCHASE_ORDER_PERMISSIONS[source.category].order],
            ...(creatorId === undefined ? {} : { extra_account_ids: [creatorId] }), excluded_account_ids: [actor.id],
        });
    }
};

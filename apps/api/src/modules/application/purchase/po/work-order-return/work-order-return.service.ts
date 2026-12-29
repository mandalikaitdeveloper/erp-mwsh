import { Prisma } from "@prisma/client";
import type { z } from "zod";
import {
    ResponsePurchaseOrderWorkOrderReturnSchema,
    type RequestPurchaseOrderWorkOrderReturnPreviewSchema,
    type RequestPurchaseOrderWorkOrderReturnSchema,
    type ResponsePurchaseOrderWorkOrderReturnDTO,
    type ResponsePurchaseOrderWorkOrderReturnPreviewDTO,
} from "@erp/shared/purchase/po/work-order-return/work-order-return.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { prisma } from "../../../../../config/prisma.js";
import { ConflictError, NotFoundError, ValidationError } from "../../../../../lib/errors.js";
import { SUPPLIER_CATEGORY, takeSharedDomainLock } from "../../../../../lib/locks.js";
import { notifyAccounts } from "../../../../../lib/notification.js";
import type { RequestUser } from "../../../../../types/index.js";
import { decimalString } from "../../internal/purchase-order-history.shared.js";
import { derivePurchaseOrderCategory, stalePurchaseOrder, supplierFromLockedPo } from "../../internal/purchase-order.shared.js";
import { assertCategoryPermissionBeforeLocks } from "../po.service.js";
import { removeDraftInTransaction } from "../deleted-draft/deleted-draft.service.js";
import { writeUnitEvents } from "../draft-action/draft-action.history.shared.js";
import { recomputeDraft } from "../draft-action/draft-action.lines.shared.js";
import { assertWorkOrderSumsUnchanged, lockDraftActionResources } from "../draft-action/draft-action.locks.shared.js";
import { poActionRequestKey, runPoAction } from "../draft-action/draft-action.request.shared.js";

// The return of WOs of a draft PO to PPIC (transaction-control README BR9, BR10, BR11, BR17, BR27; flow.md → Work order return).
// The write runs in the action transaction of the shared core (`draft-action/`): the key row first, the lock steps 1–7 of N6, the
// checks, the writes, the unit events, the bells, the WO sum guard, and the stored response. The preview reads the same plan without
// locks and writes nothing (BR10). Only the Recommendation allocations of the named WOs leave the draft; every other allocation and
// every manual quantity stays. A draft with no line left goes through `removeDraftInTransaction` in mode `RETURN`.

export type WorkOrderReturnBody = z.output<typeof RequestPurchaseOrderWorkOrderReturnSchema>;
export type WorkOrderReturnPreviewBody = z.output<typeof RequestPurchaseOrderWorkOrderReturnPreviewSchema>;
type WorkOrderReturnResult = Omit<ResponsePurchaseOrderWorkOrderReturnDTO, "replayed">;

const ZERO = new Prisma.Decimal(0);
/** The text of the 422 of the lock helper for a PO that is not a draft (`draft-action.locks.shared.ts`). A test pins it. */
const NOT_DRAFT_MESSAGE = "Hanya draft yang dapat diganti";
const INVALID_STATUS_MESSAGE = "Hanya draft yang dapat mengembalikan WO ke PPIC";
const BAD_WORK_ORDER_MESSAGE = "WO tidak memiliki alokasi Rekomendasi di draft ini";

/* --------------------------------- reading --------------------------------- */

type LoadedAllocation = { id: string; work_order_id: number; allocated_qty: Prisma.Decimal; recommendation_sign_off_id: string | null };
type LoadedLine = {
    id: string;
    slug: string;
    itemName: string;
    unitName: string;
    /** In the line unit. */
    ordered_qty: Prisma.Decimal;
    manual_qty: Prisma.Decimal;
    ratio: { n: Prisma.Decimal; d: Prisma.Decimal } | null;
    allocations: LoadedAllocation[];
};

const loadLines = async (db: Prisma.TransactionClient, poId: string): Promise<LoadedLine[]> => {
    const rows = await db.purchaseOrderItem.findMany({
        where: { po_id: poId },
        orderBy: { id: "asc" },
        select: {
            id: true, slug: true, rm_name_snapshot: true, ordered_qty: true, manual_qty: true, item_unit_ratio_n: true, item_unit_ratio_d: true,
            item: { select: { unit: { select: { name: true } } } },
            allocations: { select: { id: true, work_order_id: true, allocated_qty: true, recommendation_sign_off_id: true } },
        },
    });
    return rows.map((row) => ({
        id: row.id, slug: row.slug, itemName: row.rm_name_snapshot, unitName: row.item?.unit.name ?? "", ordered_qty: row.ordered_qty, manual_qty: row.manual_qty,
        ratio: row.item_unit_ratio_n === null || row.item_unit_ratio_d === null ? null : { n: row.item_unit_ratio_n, d: row.item_unit_ratio_d },
        allocations: row.allocations,
    }));
};

/* --------------------------------- planning --------------------------------- */

type ReturnedAllocation = { allocation: LoadedAllocation; line: LoadedLine; signOffId: string };
type PlannedLine = { line: LoadedLine; before: Prisma.Decimal; after: Prisma.Decimal; removed: boolean };
type ReturnPlan = {
    returned: ReturnedAllocation[];
    /** Only the lines that lose an allocation. */
    lines: PlannedLine[];
    /** Every WO that holds an allocation on the draft, by id. */
    allocatedByWorkOrder: Map<number, { quantity: Prisma.Decimal; line: LoadedLine }>;
    draftDeleted: boolean;
};

const compareNumber = (left: number, right: number): number => left - right;

/** The line quantity that an item-unit quantity takes: item = line × n ÷ d, so line = item × d ÷ n, 2 decimals (the frozen ratio). */
const lineQuantityOf = (line: LoadedLine, itemQuantity: Prisma.Decimal): Prisma.Decimal =>
    (line.ratio === null ? itemQuantity : itemQuantity.mul(line.ratio.d).div(line.ratio.n)).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

/**
 * BR9: each named WO must hold a Recommendation allocation on this draft (400 on `work_order_ids` otherwise). The line of a returned
 * allocation goes down by its quantity through the frozen ratio. A line with no allocation left keeps only its manual quantity, so a
 * line with no manual quantity leaves. The draft is deleted when no line stays.
 */
const planReturn = (lines: readonly LoadedLine[], workOrderIds: readonly number[]): ReturnPlan => {
    const wanted = new Set(workOrderIds);
    const returned: ReturnedAllocation[] = [];
    const allocatedByWorkOrder = new Map<number, { quantity: Prisma.Decimal; line: LoadedLine }>();
    for (const line of lines) {
        for (const allocation of line.allocations) {
            const known = allocatedByWorkOrder.get(allocation.work_order_id);
            allocatedByWorkOrder.set(allocation.work_order_id, { quantity: (known?.quantity ?? ZERO).plus(allocation.allocated_qty), line: known?.line ?? line });
            if (wanted.has(allocation.work_order_id) && allocation.recommendation_sign_off_id !== null) {
                returned.push({ allocation, line, signOffId: allocation.recommendation_sign_off_id });
            }
        }
    }
    const found = new Set(returned.map((row) => row.allocation.work_order_id));
    const missing = workOrderIds.filter((id) => !found.has(id));
    if (missing.length > 0) {
        throw new ValidationError(BAD_WORK_ORDER_MESSAGE, missing.map((id) => ({ path: ["work_order_ids"], message: `WO ${id}: ${BAD_WORK_ORDER_MESSAGE}` })), 400);
    }
    const returnedIds = new Set(returned.map((row) => row.allocation.id));
    const planned: PlannedLine[] = [];
    for (const line of lines) {
        const leaving = line.allocations.filter((allocation) => returnedIds.has(allocation.id));
        if (leaving.length === 0) continue;
        const stays = line.allocations.length > leaving.length;
        const leavingQuantity = leaving.reduce((sum, allocation) => sum.plus(allocation.allocated_qty), ZERO);
        const after = stays ? line.ordered_qty.minus(lineQuantityOf(line, leavingQuantity)) : line.manual_qty;
        planned.push({ line, before: line.ordered_qty, after, removed: after.lessThanOrEqualTo(0) });
    }
    const draftDeleted = lines.length > 0 && lines.every((line) => planned.some((row) => row.line.id === line.id && row.removed));
    return { returned, lines: planned, allocatedByWorkOrder, draftDeleted };
};

/* --------------------------------- the write --------------------------------- */

/** The lock helper refuses a PO that is not a draft with its own 400 or 422; the WO return answers one 409 (api.md → Errors). */
const mapInvalidStatus = (error: unknown): unknown => {
    if (error instanceof ValidationError) {
        const blockers = typeof error.details === "object" && error.details !== null && "blockers" in error.details && Array.isArray(error.details.blockers) ? error.details.blockers : [];
        const inApproval = error.code === "PO_ACTION_BLOCKED" && blockers.some((blocker: unknown) => typeof blocker === "object" && blocker !== null && "cause" in blocker && blocker.cause === "IN_APPROVAL");
        if (inApproval || error.message === NOT_DRAFT_MESSAGE) {
            return new ConflictError(INVALID_STATUS_MESSAGE, "WORK_ORDER_RETURN_INVALID_STATUS");
        }
    }
    return error;
};

/** One statement for the new quantity of every kept line (D09). The caller recomputes the totals after it. */
const writeLineQuantities = async (tx: Prisma.TransactionClient, lines: readonly PlannedLine[]): Promise<void> => {
    if (lines.length === 0) return;
    const values = lines.map((row) => Prisma.sql`(${row.line.id}::text, ${row.after.toFixed()}::numeric)`);
    await tx.$executeRaw(Prisma.sql`
        UPDATE purchase_order_items AS i
        SET ordered_qty = v.ordered_qty, updated_at = NOW() AT TIME ZONE 'UTC'
        FROM (VALUES ${Prisma.join(values)}) AS v(id, ordered_qty)
        WHERE i.id = v.id
    `);
};

type DraftHead = { id: string; slug: string; po_number: string | null; version: number };

/** data.md → History row shape: the `WORK_ORDERS_RETURNED` row of a draft that stays. Slugs and decimal strings only (L648, D07). */
const writeReturnedHistory = async (
    tx: Prisma.TransactionClient,
    input: { po: DraftHead; version: number; reason: string; actorEmail: string; plan: ReturnPlan },
): Promise<void> => {
    const quantityByWorkOrder = new Map<number, Prisma.Decimal>();
    for (const row of input.plan.returned) {
        quantityByWorkOrder.set(row.allocation.work_order_id, (quantityByWorkOrder.get(row.allocation.work_order_id) ?? ZERO).plus(row.allocation.allocated_qty));
    }
    const qty = (value: Prisma.Decimal): string => decimalString(value, 2);
    await tx.purchaseOrderChange.create({
        data: {
            po_id: input.po.id, type: "WORK_ORDERS_RETURNED", reason: input.reason, created_by: input.actorEmail,
            before: {
                version: input.po.version,
                lines: Object.fromEntries(input.plan.lines.map((row) => [row.line.slug, { ordered_qty: qty(row.before) }])),
            },
            after: {
                version: input.version,
                work_orders: [...quantityByWorkOrder.entries()].sort(([left], [right]) => compareNumber(left, right)).map(([id, quantity]) => ({ work_order_id: id, quantity: qty(quantity) })),
                lines: Object.fromEntries(input.plan.lines.map((row) => [row.line.slug, row.removed ? null : { ordered_qty: qty(row.after) }])),
                removed_lines: input.plan.lines.filter((row) => row.removed).map((row) => row.line.slug),
            },
        },
    });
};

/** BR11, data.md → Unit event rows: one `PO_RETURNED` row per returned WO, with the unit of its APPROVER row. */
const writeWorkOrderChanges = async (
    tx: Prisma.TransactionClient,
    input: { po: DraftHead; reason: string; actorEmail: string; plan: ReturnPlan },
): Promise<void> => {
    const workOrders = new Map((await tx.rMWorkOrder.findMany({
        where: { id: { in: input.plan.returned.map((row) => row.allocation.work_order_id) } },
        select: { id: true, item_id: true, item_type: true, rm_id: true, month: true, year: true },
    })).map((row) => [row.id, row] as const));
    const signOffs = new Map((await tx.recommendationSignOff.findMany({
        where: { id: { in: [...new Set(input.plan.returned.map((row) => row.signOffId))] } },
        select: { id: true, scope: true, planning_group: true, prodev_projection_id: true },
    })).map((row) => [row.id, row] as const));
    await tx.rMWorkOrderChange.createMany({
        data: input.plan.returned.map((row) => {
            const workOrder = workOrders.get(row.allocation.work_order_id);
            const signOff = signOffs.get(row.signOffId);
            if (!workOrder || !signOff) throw new Error("A returned allocation names a WO or a sign-off that does not exist");
            return {
                item_id: workOrder.item_id, item_type: workOrder.item_type, rm_id: workOrder.rm_id, month: workOrder.month, year: workOrder.year,
                work_order_id: workOrder.id, type: "PO_RETURNED" as const,
                before: { po_slug: input.po.slug, po_label: input.po.po_number ?? input.po.slug, quantity: decimalString(row.allocation.allocated_qty, 2) },
                after: { quantity: "0" },
                reason: input.reason, created_by: input.actorEmail,
                unit_scope: signOff.scope, unit_planning_group: signOff.planning_group, unit_prodev_projection_id: signOff.prodev_projection_id,
            };
        }),
    });
};

/**
 * BR11: the unit event of each unit, then one bell per holder of `forecast:rm:submit` for each new event. The actor and the act-as
 * target never receive (A16). The events of a draft are few (one per unit of the returned WOs), so the bells run one fan-out per event.
 */
const writeEventsAndBells = async (
    tx: Prisma.TransactionClient,
    input: { po: DraftHead; supplierName: string; category: string; reason: string; actor: RequestUser; actorEmail: string; signOffIds: readonly string[] },
): Promise<void> => {
    const where = { event_type: "DRAFT_PO_WO_RETURNED" as const, po_slug: input.po.slug, sign_off_id: { in: [...input.signOffIds] } };
    const known = (await tx.recommendationUnitEvent.findMany({ where, select: { id: true } })).map((row) => row.id);
    await writeUnitEvents(tx, input.actorEmail, [{
        eventType: "DRAFT_PO_WO_RETURNED", signOffIds: input.signOffIds, poSlug: input.po.slug, poNumber: input.po.po_number, supplierName: input.supplierName, note: input.reason,
    }]);
    const created = await tx.recommendationUnitEvent.findMany({ where: { ...where, id: { notIn: known } }, select: { id: true }, orderBy: { id: "asc" } });
    const excluded = input.actor.act === undefined ? [input.actor.id] : [input.actor.id, input.actor.act.id];
    for (const event of created) {
        await notifyAccounts(tx, {
            type: "RECOMMENDATION_WO_RETURNED", po_id: null, source: { unit_event_id: event.id }, category: input.category,
            required_keys: [PERMISSIONS.forecastRm.submit], excluded_account_ids: excluded,
        });
    }
};

const runReturn = async (
    tx: Prisma.TransactionClient,
    slug: string,
    body: WorkOrderReturnBody,
    actor: RequestUser,
    actorEmail: string,
): Promise<WorkOrderReturnResult> => {
    // N6 step 1: the shared domain lock is the first statement, then the category permission (S05). The return needs the delete key.
    await takeSharedDomainLock(tx, SUPPLIER_CATEGORY);
    await assertCategoryPermissionBeforeLocks(tx, slug, actor, "delete");
    const locked = await lockDraftActionResources(tx, { actor, drafts: [{ slug, expectedVersion: body.expected_version }] }).catch((error: unknown) => {
        throw mapInvalidStatus(error);
    });
    const po = locked.purchaseOrders[0]!;
    const plan = planReturn(await loadLines(tx, po.id), body.work_order_ids);
    const head: DraftHead = { id: po.id, slug: po.slug, po_number: po.po_number, version: po.version };
    const supplier = await tx.supplier.findUniqueOrThrow({ where: { id: po.supplier_id }, select: { name: true } });
    const category = derivePurchaseOrderCategory(supplierFromLockedPo(po));
    const returnedIds = [...new Set(plan.returned.map((row) => row.allocation.work_order_id))].sort(compareNumber);

    await writeWorkOrderChanges(tx, { po: head, reason: body.reason, actorEmail, plan });
    await writeEventsAndBells(tx, {
        po: head, supplierName: supplier.name, category, reason: body.reason, actor, actorEmail, signOffIds: [...new Set(plan.returned.map((row) => row.signOffId))],
    });

    let version: number | null = null;
    if (plan.draftDeleted) {
        // The allocations stay until this call: the deletion audit snapshot holds the lines, and the `DRAFT_PO_DELETED` event names the units from them.
        await removeDraftInTransaction(tx, { slug, expectedVersion: po.version, reason: body.reason, actor, actorEmail }, { mode: "RETURN" });
    } else {
        await tx.pOWorkOrderAllocation.deleteMany({ where: { id: { in: plan.returned.map((row) => row.allocation.id) } } });
        const leaving = plan.lines.filter((row) => row.removed);
        if (leaving.length > 0) await tx.purchaseOrderItem.deleteMany({ where: { id: { in: leaving.map((row) => row.line.id) } } });
        await writeLineQuantities(tx, plan.lines.filter((row) => !row.removed));
        // D12: the totals, terms, and source follow the lines, and the version goes up once.
        version = (await recomputeDraft(tx, { poId: po.id, actorEmail })).version;
        await writeReturnedHistory(tx, { po: head, version, reason: body.reason, actorEmail, plan });
    }
    // BR17, N16: every WO that is not returned keeps its sum. A returned WO falls by its draft allocation, so it is outside the guard.
    const returned = new Set(returnedIds);
    await assertWorkOrderSumsUnchanged(tx, new Map([...locked.workOrderSums.entries()].filter(([id]) => !returned.has(id))));

    return { po: { slug, version, deleted: plan.draftDeleted }, returned_work_order_ids: returnedIds };
};

/**
 * POST /:slug/work-order-returns. A stored first result of the same actor and key returns with `replayed: true` before any state check
 * (also after the draft was deleted); another body answers 409 IDEMPOTENCY_CONFLICT (AB2, S11). The caller (controller) logs the
 * activity only when `replayed` is false.
 */
export const returnWorkOrders = async (slug: string, body: WorkOrderReturnBody, actor: RequestUser, actorEmail: string): Promise<ResponsePurchaseOrderWorkOrderReturnDTO> => {
    const request = poActionRequestKey({
        action: "wo-return", actorId: actor.id, idempotencyKey: body.idempotency_key,
        // api.md → Idempotency: the hash covers { slug, expected_version, work_order_ids sorted, reason }.
        request: { slug, expected_version: body.expected_version, work_order_ids: [...body.work_order_ids].sort(compareNumber), reason: body.reason },
    });
    const outcome = await runPoAction<WorkOrderReturnResult>(prisma, {
        request,
        parse: (stored) => ResponsePurchaseOrderWorkOrderReturnSchema.omit({ replayed: true }).parse(stored),
        run: (tx) => runReturn(tx, slug, body, actor, actorEmail),
    });
    return { ...outcome.result, replayed: outcome.replayed };
};

/* --------------------------------- the preview --------------------------------- */

/**
 * POST /:slug/work-order-returns/preview: the impact without locks and without a write (BR10). It answers the refusals of the write
 * (404, 403, 409 status and version, 400 on `work_order_ids`); the write repeats every check under the locks.
 */
export const previewWorkOrderReturn = async (slug: string, body: WorkOrderReturnPreviewBody, actor: RequestUser): Promise<ResponsePurchaseOrderWorkOrderReturnPreviewDTO> =>
    prisma.$transaction(async (tx) => {
        await assertCategoryPermissionBeforeLocks(tx, slug, actor, "delete");
        // The write also needs the `:write` key (N6 step 1, ARC decision): the preview answers the same 403 before it shows an impact.
        await assertCategoryPermissionBeforeLocks(tx, slug, actor, "write");
        const po = await tx.purchaseOrder.findUnique({ where: { slug }, select: { id: true, status: true, version: true } });
        if (!po) throw new NotFoundError("Purchase Order tidak ditemukan");
        if (po.status !== "DRAFT") throw new ConflictError(INVALID_STATUS_MESSAGE, "WORK_ORDER_RETURN_INVALID_STATUS");
        if (po.version !== body.expected_version) stalePurchaseOrder();
        const lines = await loadLines(tx, po.id);
        const plan = planReturn(lines, body.work_order_ids);
        const returnedIds = new Set(plan.returned.map((row) => row.allocation.work_order_id));
        return {
            work_orders: [...plan.allocatedByWorkOrder.entries()].sort(([left], [right]) => compareNumber(left, right)).map(([id, row]) => ({
                work_order_id: id, item_name: row.line.itemName, unit: row.line.unitName, allocated_qty: row.quantity.toString(),
                outcome: returnedIds.has(id) ? "RETURNED" as const : "KEPT" as const,
            })),
            lines: plan.lines.map((row) => ({
                line_slug: row.line.slug, item_name: row.line.itemName, ordered_qty_before: row.before.toString(), ordered_qty_after: (row.removed ? ZERO : row.after).toString(), removed: row.removed,
            })),
            draft_deleted: plan.draftDeleted,
        };
    });

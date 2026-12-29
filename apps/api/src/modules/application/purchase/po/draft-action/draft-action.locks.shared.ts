import { Prisma } from "@prisma/client";
import { ConflictError, NotFoundError, ValidationError } from "../../../../../lib/errors.js";
import { SUPPLIER_CATEGORY, takeSharedDomainLock } from "../../../../../lib/locks.js";
import type { RequestUser } from "../../../../../types/index.js";
import { assertLockedWorkOrderUnits, lockUnitsOfWorkOrderIds, type LockedWorkOrderUnits } from "../../../forecast/internal/sign-off/recommendation-gate.shared.js";
import {
    assertPurchaseOrderPermission,
    lockPurchaseOrder,
    lockWorkOrders,
    supplierFromLockedPo,
    type LockedPurchaseOrderRow,
    type LockedWorkOrderRow,
} from "../../internal/purchase-order.shared.js";
import { assertCategoryPermissionBeforeLocks, lockDraftResourceSet, type LockedDraftSet, type LockedDraftSupplier } from "../po.service.js";
import { poActionBlocked, poActionBlocker } from "./draft-action.blockers.shared.js";

// The lock steps of the three PU2 draft actions (plan N5, N6; docs/modules/purchase/draft-flexibility/flow.md → Lock order).
// This is the order of the draft delete (`deleted-draft.service.ts`) and of the replace (`po.service.ts`):
// 1. the `SUPPLIER_CATEGORY` shared domain lock, then the category permission of every draft (S05);
// 2. the WO ids of the allocations of the touched drafts, read without a lock, then the unit locks (`lockUnitsOfWorkOrderIds`:
//    EXCLUSIVE on a legacy unit, SHARED on a new-flow unit, one ascending order; L660);
// 3. the supplier rows `FOR UPDATE`, ascending id: the suppliers of the drafts and the new supplier;
// 4. the PO rows `FOR UPDATE`, ascending id, then the status and the `expected_version` of each draft (BR17);
// 5. the item rows `FOR UPDATE` and the `item_suppliers` links, ascending (`lockDraftResourceSet`);
// 6. the WO rows `FOR UPDATE`, ascending id;
// 7. the allocations again: a WO or a unit that step 2 did not see rolls back with 409 STALE_RM_WORK_ORDER (L659).
// The sums of Σ(allocated − cancelled) per touched WO are read after step 7 and again after the writes (BR12).

export type DraftActionLockStep = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type DraftActionDraft = { slug: string; expectedVersion: number };

export type DraftActionLockInput = {
    actor: RequestUser;
    /** Every draft that the action touches, including the target draft of a line move. */
    drafts: readonly DraftActionDraft[];
    /** Suppliers beyond those of the drafts: the new supplier of a supplier change. */
    extraSupplierIds?: readonly number[];
    /** Items beyond the items of the lines of the drafts. */
    extraItemIds?: readonly string[];
    /** Called after each step with its number. A test uses it to record the order and to act between two steps. */
    onStep?: (step: DraftActionLockStep) => Promise<void> | void;
};

/** Σ(allocated − cancelled) over all PO lines, per Work Order id. */
export type WorkOrderSums = Map<number, Prisma.Decimal>;

export type LockedDraftAction = {
    /** The touched drafts, locked in ascending id order. */
    purchaseOrders: LockedPurchaseOrderRow[];
    suppliers: LockedDraftSupplier[];
    /** The item rows and links, locked in step 5. */
    resources: LockedDraftSet;
    workOrders: LockedWorkOrderRow[];
    units: LockedWorkOrderUnits | null;
    /** The sums before the writes: pass them to `assertWorkOrderSumsUnchanged` after the writes. */
    workOrderSums: WorkOrderSums;
};

/** A merge of 10 drafts, or a line move with its target draft, never needs more than this many drafts. */
const DRAFTS_MAX = 11;
const STALE_WORK_ORDER_MESSAGE = "Rekomendasi berubah. Muat ulang, lalu coba lagi.";
const NOT_DRAFT_MESSAGE = "Hanya draft yang dapat diganti";
const SUM_MISMATCH_MESSAGE = "Total quantity Work Order berubah oleh aksi ini. Aksi dibatalkan.";

const compareText = (left: string, right: string): number => (left < right ? -1 : left > right ? 1 : 0);

const distinctWorkOrderIds = (rows: ReadonlyArray<{ work_order_id: number }>): number[] =>
    [...new Set(rows.map((row) => row.work_order_id))].sort((left, right) => left - right);

const allocationsOfDrafts = (tx: Prisma.TransactionClient, where: Prisma.POWorkOrderAllocationWhereInput) =>
    tx.pOWorkOrderAllocation.findMany({ where, select: { work_order_id: true } });

/** Σ(allocated − cancelled) over every PO line, per Work Order. A WO without a row reads 0. */
export const readWorkOrderSums = async (tx: Prisma.TransactionClient, workOrderIds: readonly number[]): Promise<WorkOrderSums> => {
    const sums: WorkOrderSums = new Map(workOrderIds.map((id) => [id, new Prisma.Decimal(0)]));
    if (workOrderIds.length === 0) return sums;
    const rows = await tx.pOWorkOrderAllocation.groupBy({
        by: ["work_order_id"],
        where: { work_order_id: { in: [...workOrderIds] } },
        _sum: { allocated_qty: true, cancelled_qty: true },
    });
    for (const row of rows) {
        sums.set(row.work_order_id, (row._sum.allocated_qty ?? new Prisma.Decimal(0)).minus(row._sum.cancelled_qty ?? new Prisma.Decimal(0)));
    }
    return sums;
};

/**
 * The WO sum guard (BR12, data.md → Allocation invariants). Call it after the writes and before the commit, with the sums that
 * `lockDraftActionResources` returned. A WO whose sum differs rolls the transaction back with 422 PO_ACTION_BLOCKED and one
 * `QUANTITY_MISMATCH` row per WO.
 */
export const assertWorkOrderSumsUnchanged = async (tx: Prisma.TransactionClient, before: WorkOrderSums): Promise<void> => {
    const after = await readWorkOrderSums(tx, [...before.keys()]);
    const changed = [...before.entries()].filter(([id, sum]) => !sum.equals(after.get(id) ?? new Prisma.Decimal(0)));
    if (changed.length === 0) return;
    throw poActionBlocked(changed.map(([id, sum]) => poActionBlocker("QUANTITY_MISMATCH", {
        details: { work_order_id: id, before: sum.toString(), after: (after.get(id) ?? new Prisma.Decimal(0)).toString() },
    })), SUM_MISMATCH_MESSAGE);
};

/** BR17 under the PO locks: the status first, then the versions. A refusal writes nothing. */
const assertDraftsOpen = (rows: readonly LockedPurchaseOrderRow[], drafts: readonly DraftActionDraft[]): void => {
    if (rows.some((row) => row.status !== "DRAFT" && row.status !== "PENDING_APPROVAL")) throw new ValidationError(NOT_DRAFT_MESSAGE);
    if (rows.some((row) => row.status === "PENDING_APPROVAL")) {
        throw poActionBlocked([poActionBlocker("IN_APPROVAL")], "PO sedang dalam proses Approval");
    }
    const expected = new Map(drafts.map((draft) => [draft.slug, draft.expectedVersion]));
    const stale = rows.filter((row) => row.version !== expected.get(row.slug)).map((row) => row.slug).sort(compareText);
    if (stale.length > 0) {
        throw new ConflictError("Versi Purchase Order sudah berubah; muat ulang data", "STALE_PURCHASE_ORDER_VERSION", { slugs: stale });
    }
};

/**
 * Takes the lock steps 1–7 of N6 for the drafts of one action and checks the status and version of each draft. It returns the
 * locked rows and the WO sums before the writes. The caller runs it inside its action transaction, after the key row.
 */
export const lockDraftActionResources = async (tx: Prisma.TransactionClient, input: DraftActionLockInput): Promise<LockedDraftAction> => {
    const slugs = [...new Set(input.drafts.map((draft) => draft.slug))];
    // S22, D09: steps 1 and 4 run one statement group per draft, so the helper bounds the set itself (a merge holds 10 drafts at most).
    if (slugs.length > DRAFTS_MAX) throw new ValidationError(`Jumlah draft melebihi batas ${DRAFTS_MAX}`, undefined, 400);
    const existingSlugs = async (): Promise<Set<string>> => new Set((await tx.purchaseOrder.findMany({ where: { slug: { in: slugs } }, select: { slug: true } })).map((row) => row.slug));
    // D14: the shared domain lock is the first statement; the slug check reads draft state only after it.
    await takeSharedDomainLock(tx, SUPPLIER_CATEGORY);
    // BR17: a slug that never existed answers 404 before any row lock. A draft that exists now and is gone when its lock comes was
    // removed by a parallel action (a merge, a split or a delete): the user saw an old state, so the answer is the 409 of a stale version.
    const existing = await existingSlugs();
    if (slugs.some((slug) => !existing.has(slug))) throw new NotFoundError("Purchase Order tidak ditemukan");
    try {
        return await takeDraftActionLocks(tx, input);
    } catch (error) {
        if (!(error instanceof NotFoundError)) throw error;
        const remaining = await existingSlugs();
        const gone = slugs.filter((slug) => !remaining.has(slug)).sort(compareText);
        if (gone.length === 0) throw error;
        throw new ConflictError("Versi Purchase Order sudah berubah; muat ulang data", "STALE_PURCHASE_ORDER_VERSION", { slugs: gone });
    }
};

const takeDraftActionLocks = async (tx: Prisma.TransactionClient, input: DraftActionLockInput): Promise<LockedDraftAction> => {
    const { actor, drafts, onStep } = input;
    const slugs = [...new Set(drafts.map((draft) => draft.slug))];
    const step = async (number: DraftActionLockStep): Promise<void> => { await onStep?.(number); };

    // 1. The shared domain lock is already held (`lockDraftActionResources` takes it first; a second take in the same transaction is a no-op).
    //    The category permission comes before any read of allocations and any unit lock.
    for (const slug of slugs) await assertCategoryPermissionBeforeLocks(tx, slug, actor, "write");
    await step(1);

    // 2. The first read has no lock; the unit locks come before every supplier and PO row.
    const firstWorkOrderIds = distinctWorkOrderIds(await allocationsOfDrafts(tx, { po_item: { po: { slug: { in: slugs } } } }));
    const units = await lockUnitsOfWorkOrderIds(tx, firstWorkOrderIds);
    await step(2);

    // 3. The supplier rows: the suppliers of the drafts and the new supplier, one ascending order.
    const heads = await tx.purchaseOrder.findMany({ where: { slug: { in: slugs } }, select: { id: true, slug: true, supplier_id: true } });
    const supplierIds = [...new Set([...heads.map((head) => head.supplier_id), ...(input.extraSupplierIds ?? [])])].sort((left, right) => left - right);
    const suppliers = supplierIds.length === 0 ? [] : await tx.$queryRaw<LockedDraftSupplier[]>(Prisma.sql`
        SELECT id, slug, currency, source, is_fragrance, deleted_at
        FROM "suppliers"
        WHERE id IN (${Prisma.join(supplierIds)})
        ORDER BY id
        FOR UPDATE
    `);
    await step(3);

    // 4. The PO rows in ascending id order (supplier first inside `lockPurchaseOrder`), then the checks of BR17.
    const purchaseOrders: LockedPurchaseOrderRow[] = [];
    // A slug without a PO is locked last and answers 404 (`lockPurchaseOrder`).
    const known = new Set(heads.map((head) => head.slug));
    const orderedSlugs = [...[...heads].sort((left, right) => compareText(left.id, right.id)).map((head) => head.slug), ...slugs.filter((slug) => !known.has(slug))];
    for (const slug of orderedSlugs) {
        const po = await lockPurchaseOrder(tx, slug);
        assertPurchaseOrderPermission(actor, supplierFromLockedPo(po), "write");
        purchaseOrders.push(po);
    }
    purchaseOrders.sort((left, right) => compareText(left.id, right.id));
    assertDraftsOpen(purchaseOrders, drafts);
    await step(4);

    // 5. The item rows and the supplier links, ascending. The lines are stable under the PO locks.
    const poIds = purchaseOrders.map((po) => po.id);
    const lineItems = await tx.purchaseOrderItem.findMany({ where: { po_id: { in: poIds } }, select: { item_id: true } });
    const itemIds = [...new Set([...lineItems.flatMap((line) => (line.item_id === null ? [] : [line.item_id])), ...(input.extraItemIds ?? [])])].sort();
    const resources = await lockDraftResourceSet(tx, { supplierIds: [], requestedItemIds: itemIds, unitIds: [] });
    await step(5);

    // 6. The WO rows of the WO set that step 2 read.
    const workOrders = await lockWorkOrders(tx, firstWorkOrderIds, "ANY");
    await step(6);

    // 7. The allocations again, under the locks. A WO that is not in the locked set came in after step 2.
    const currentWorkOrderIds = distinctWorkOrderIds(await allocationsOfDrafts(tx, { po_item: { po_id: { in: poIds } } }));
    if (units) {
        await assertLockedWorkOrderUnits(tx, units.refs, units.units, currentWorkOrderIds);
    } else if (currentWorkOrderIds.length > 0) {
        throw new ConflictError(STALE_WORK_ORDER_MESSAGE, "STALE_RM_WORK_ORDER");
    }
    await step(7);

    return { purchaseOrders, suppliers, resources, workOrders, units, workOrderSums: await readWorkOrderSums(tx, firstWorkOrderIds) };
};

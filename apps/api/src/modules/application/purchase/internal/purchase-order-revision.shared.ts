import { Prisma, type PurchaseOrderRevisionType } from "@prisma/client";
import { PURCHASE_ORDER_REVISION_MAX } from "@erp/shared/purchase/po/revision/revision.schema";
import { PURCHASE_ORDER_ERROR_CODE } from "@erp/shared/purchase/po/po.schema";
import type { RequestUser } from "../../../../types/index.js";
import { ConflictError, NotFoundError, ValidationError } from "../../../../lib/errors.js";
import { SUPPLIER_CATEGORY, takeSharedDomainLock } from "../../../../lib/locks.js";
import { isPrismaUniqueViolationOn } from "../../../../lib/prisma-errors.js";
import { assertLockedWorkOrderUnits, lockUnitsOfWorkOrderIds, type LockedWorkOrderUnits } from "../../forecast/internal/sign-off/recommendation-gate.shared.js";
// Type only: `draft-action.locks.shared.ts` imports `po.service.ts`, and `po.service.ts` reads the pending revision through this
// file, so a value import would close a cycle. The callers import `assertWorkOrderSumsUnchanged` from there themselves.
import type { WorkOrderSums } from "../po/draft-action/draft-action.locks.shared.js";
import {
    PURCHASE_ORDER_PERMISSIONS,
    assertPurchaseOrderPermission,
    derivePurchaseOrderCategory,
    lockPurchaseOrder,
    lockWorkOrders,
    makeSlug,
    supplierFromLockedPo,
    type LockedPurchaseOrderRow,
    type LockedWorkOrderRow,
    type PurchaseOrderAction,
    type PurchaseOrderSupplierCategory,
} from "./purchase-order.shared.js";

// The shared core of the PO Revision writers (transaction-control README BR19, BR21, BR29; plan N6; data.md → Request shape).
// T12 (request), T31, T32 (approve), T34 (split approve), and T14 (cancel request) call these helpers; none of them copies a lock.

// ---------------------------------------------------------------------------------------------------------------------------
// The lock helper for Ordered POs (N6)
// ---------------------------------------------------------------------------------------------------------------------------

/**
 * The lock steps of N6, the same numbers as the PU2 draft actions (`draft-action.locks.shared.ts`):
 * 1 the `SUPPLIER_CATEGORY` shared domain lock, then the category permission; 2 the unit locks; 3 the supplier rows;
 * 4 the PO rows in ascending id, then the status and the version; 5 the item rows and their supplier links; 6 the WO rows;
 * 7 the allocations again.
 */
export type RevisionLockStep = 1 | 2 | 3 | 4 | 5 | 6 | 7;

/** The PO statuses that a revision, a split, or a cancel of the open quantity can touch (BR19). */
const REVISION_PO_STATUSES: readonly string[] = ["ORDERED", "PARTIALLY_RECEIVED"];
/** A split family holds at most 26 POs (suffix A–Z); the lock set stays far below this bound (S22). */
const PURCHASE_ORDERS_MAX = 30;
const STALE_WORK_ORDER_MESSAGE = "Rekomendasi berubah. Muat ulang, lalu coba lagi.";
const STATUS_MESSAGE = "Revisi hanya untuk PO yang berstatus Ordered atau Partially Received";

export type RevisionLockInput = {
    actor: RequestUser;
    /** The key family of the caller in the PO category: `amend` for a request, `order` for a cancel request, `approve` for a decision. */
    action: Extract<PurchaseOrderAction, "amend" | "order" | "approve">;
    /** Every PO that the action touches. A request passes `expectedVersion`; the approve of a waiting revision passes none (BR21). */
    purchaseOrders: ReadonlyArray<{ slug: string; expectedVersion?: number }>;
    /** Called after each step with its number. A test uses it to record the order and to act between two steps. */
    onStep?: (step: RevisionLockStep) => Promise<void> | void;
};

export type LockedRevisionTarget = {
    /** The touched POs, locked in ascending id order. */
    purchaseOrders: LockedPurchaseOrderRow[];
    workOrders: LockedWorkOrderRow[];
    units: LockedWorkOrderUnits | null;
    /** Σ(allocated − cancelled) per touched WO before the writes: pass it to `assertWorkOrderSumsUnchanged` (N16). */
    workOrderSums: WorkOrderSums;
};

const compareText = (left: string, right: string): number => (left < right ? -1 : left > right ? 1 : 0);
const distinctWorkOrderIds = (rows: ReadonlyArray<{ work_order_id: number }>): number[] =>
    [...new Set(rows.map((row) => row.work_order_id))].sort((left, right) => left - right);
const allocationsOf = (tx: Prisma.TransactionClient, where: Prisma.POWorkOrderAllocationWhereInput) =>
    tx.pOWorkOrderAllocation.findMany({ where, select: { work_order_id: true } });

/** Σ(allocated − cancelled) per WO id, read once under the locks. Same rule as `readWorkOrderSums` of the draft actions. */
const readLockedWorkOrderSums = async (tx: Prisma.TransactionClient, workOrderIds: readonly number[]): Promise<WorkOrderSums> => {
    const sums: WorkOrderSums = new Map(workOrderIds.map((id) => [id, new Prisma.Decimal(0)]));
    if (workOrderIds.length === 0) return sums;
    const rows = await tx.pOWorkOrderAllocation.groupBy({
        by: ["work_order_id"],
        where: { work_order_id: { in: [...workOrderIds] } },
        _sum: { allocated_qty: true, cancelled_qty: true },
    });
    for (const row of rows) sums.set(row.work_order_id, (row._sum.allocated_qty ?? new Prisma.Decimal(0)).minus(row._sum.cancelled_qty ?? new Prisma.Decimal(0)));
    return sums;
};

/** The item rows `FOR UPDATE` in id order, then the `item_suppliers` rows of those items in item and row order (N6 step 5). */
const lockItemsAndLinks = async (tx: Prisma.TransactionClient, itemIds: readonly string[]): Promise<void> => {
    if (itemIds.length === 0) return;
    await tx.$queryRaw(Prisma.sql`SELECT id FROM "items" WHERE id IN (${Prisma.join(itemIds)}) ORDER BY id FOR UPDATE`);
    await tx.$queryRaw(Prisma.sql`SELECT id FROM "item_suppliers" WHERE item_id IN (${Prisma.join(itemIds)}) ORDER BY item_id, id FOR UPDATE`);
};

/**
 * Takes the lock steps 1–7 of N6 for the Ordered POs of one revision action, checks the status (`ORDERED` or `PARTIALLY_RECEIVED`)
 * and, when the caller passes one, the version (stale → 409 `STALE_PURCHASE_ORDER_VERSION`). It never accepts a Draft PO: the
 * draft actions use `lockDraftActionResources`. The caller runs it inside its transaction, after the key row.
 */
export const lockOrderedPurchaseOrders = async (tx: Prisma.TransactionClient, input: RevisionLockInput): Promise<LockedRevisionTarget> => {
    const { actor, action, onStep } = input;
    const slugs = [...new Set(input.purchaseOrders.map((po) => po.slug))];
    if (slugs.length === 0 || slugs.length > PURCHASE_ORDERS_MAX) throw new ValidationError(`Jumlah PO harus 1 sampai ${PURCHASE_ORDERS_MAX}`, undefined, 400);
    const step = async (number: RevisionLockStep): Promise<void> => { await onStep?.(number); };

    // 1. The shared domain lock is the first statement (D14); the category permission comes before any lock of a row (S05).
    await takeSharedDomainLock(tx, SUPPLIER_CATEGORY);
    const heads = await tx.purchaseOrder.findMany({
        where: { slug: { in: slugs } },
        select: { id: true, slug: true, supplier_id: true, supplier: { select: { source: true, is_fragrance: true } } },
    });
    if (heads.length !== slugs.length) throw new NotFoundError("Purchase Order tidak ditemukan");
    for (const head of heads) assertPurchaseOrderPermission(actor, head.supplier, action);
    await step(1);

    // 2. The first read has no lock; the unit locks come before every supplier and PO row.
    const firstWorkOrderIds = distinctWorkOrderIds(await allocationsOf(tx, { po_item: { po: { slug: { in: slugs } } } }));
    const units = await lockUnitsOfWorkOrderIds(tx, firstWorkOrderIds);
    await step(2);

    // 3. The supplier rows, ascending id.
    const supplierIds = [...new Set(heads.map((head) => head.supplier_id))].sort((left, right) => left - right);
    await tx.$queryRaw(Prisma.sql`SELECT id FROM "suppliers" WHERE id IN (${Prisma.join(supplierIds)}) ORDER BY id FOR UPDATE`);
    await step(3);

    // 4. The PO rows in ascending id (the supplier row first inside `lockPurchaseOrder`), then the status and the version.
    const purchaseOrders: LockedPurchaseOrderRow[] = [];
    for (const head of [...heads].sort((left, right) => compareText(left.id, right.id))) {
        const po = await lockPurchaseOrder(tx, head.slug);
        assertPurchaseOrderPermission(actor, supplierFromLockedPo(po), action);
        purchaseOrders.push(po);
    }
    if (purchaseOrders.some((po) => !REVISION_PO_STATUSES.includes(po.status))) throw new ValidationError(STATUS_MESSAGE);
    const expected = new Map(input.purchaseOrders.map((po) => [po.slug, po.expectedVersion] as const));
    const stale = purchaseOrders.filter((po) => expected.get(po.slug) !== undefined && expected.get(po.slug) !== po.version).map((po) => po.slug).sort(compareText);
    if (stale.length > 0) throw new ConflictError("Versi Purchase Order sudah berubah; muat ulang data", "STALE_PURCHASE_ORDER_VERSION", { slugs: stale });
    await step(4);

    // 5. The item rows and their supplier links. The lines are stable under the PO locks.
    const poIds = purchaseOrders.map((po) => po.id);
    const lineItems = await tx.purchaseOrderItem.findMany({ where: { po_id: { in: poIds } }, select: { item_id: true } });
    await lockItemsAndLinks(tx, [...new Set(lineItems.flatMap((line) => (line.item_id === null ? [] : [line.item_id])))].sort());
    await step(5);

    // 6. The WO rows of the set that step 2 read.
    const workOrders = await lockWorkOrders(tx, firstWorkOrderIds, "ANY");
    await step(6);

    // 7. The allocations again, under the locks: a WO that step 2 did not see came in after it.
    const currentWorkOrderIds = distinctWorkOrderIds(await allocationsOf(tx, { po_item: { po_id: { in: poIds } } }));
    if (units) await assertLockedWorkOrderUnits(tx, units.refs, units.units, currentWorkOrderIds);
    else if (currentWorkOrderIds.length > 0) throw new ConflictError(STALE_WORK_ORDER_MESSAGE, "STALE_RM_WORK_ORDER");
    await step(7);

    return { purchaseOrders, workOrders, units, workOrderSums: await readLockedWorkOrderSums(tx, firstWorkOrderIds) };
};

// ---------------------------------------------------------------------------------------------------------------------------
// The pending reader and the viewer flags (api.md → Revision read, Response fields)
// ---------------------------------------------------------------------------------------------------------------------------

type ViewerFlagsRow = {
    type: PurchaseOrderRevisionType;
    requested_by: string;
    po_created_by: string;
    supplier_source: PurchaseOrderSupplierCategory["source"];
    supplier_is_fragrance: boolean;
};

const sameEmail = (left: string, right: string): boolean => left.trim().toLowerCase() === right.trim().toLowerCase();

/**
 * The display flags of a waiting revision. The decision endpoints stay the authority.
 * `viewer_can_decide`: `:approve` of the category, not an act-as session, not the requester, not the PO creator (SoD, BR21).
 * `viewer_can_withdraw`: the request key of the type in the category: `:order` for a cancel, `:amend` for an amend and a split
 * (BR29). An act-as session may withdraw, as it may request.
 */
export const revisionViewerFlags = (actor: RequestUser, row: ViewerFlagsRow): { viewer_can_decide: boolean; viewer_can_withdraw: boolean } => {
    const permissions = PURCHASE_ORDER_PERMISSIONS[derivePurchaseOrderCategory({ is_fragrance: row.supplier_is_fragrance, source: row.supplier_source })];
    const holds = (key: string): boolean => actor.is_system || actor.perms.includes(key);
    const requestKey = row.type === "CANCEL_REMAINDER" ? permissions.order : permissions.amend;
    return {
        viewer_can_decide: actor.act === undefined && holds(permissions.approve) && !sameEmail(actor.email, row.requested_by) && !sameEmail(actor.email, row.po_created_by),
        viewer_can_withdraw: holds(requestKey),
    };
};

export type PendingRevisionRow = ViewerFlagsRow & {
    id: string;
    slug: string;
    po_id: string;
    reason: string;
    requested_at: Date;
    po_version_at_request: number;
    viewer_can_decide: boolean;
    viewer_can_withdraw: boolean;
};

/** One query for any set of POs (D09): the `PENDING` row of each PO (at most one, BR21) with its viewer flags, by PO id. */
export const readPendingRevisions = async (
    db: Pick<Prisma.TransactionClient, "$queryRaw">,
    poIds: readonly string[],
    actor: RequestUser,
): Promise<Map<string, PendingRevisionRow>> => {
    const result = new Map<string, PendingRevisionRow>();
    if (poIds.length === 0) return result;
    const rows = await db.$queryRaw<Array<Omit<PendingRevisionRow, "viewer_can_decide" | "viewer_can_withdraw">>>(Prisma.sql`
        SELECT r.id, r.slug, r.po_id, r.type, r.reason, r.requested_by, r.requested_at, r.po_version_at_request,
               po.created_by AS po_created_by, supplier.source AS supplier_source, supplier.is_fragrance AS supplier_is_fragrance
        FROM "purchase_order_revisions" r
        JOIN "purchase_orders" po ON po.id = r.po_id
        JOIN "suppliers" supplier ON supplier.id = po.supplier_id
        WHERE r.status = 'PENDING' AND r.po_id IN (${Prisma.join([...poIds])})
    `);
    for (const row of rows) result.set(row.po_id, { ...row, ...revisionViewerFlags(actor, row) });
    return result;
};

// ---------------------------------------------------------------------------------------------------------------------------
// The split family reader
// ---------------------------------------------------------------------------------------------------------------------------

export type SplitFamily = {
    base_number: string;
    suffix: string;
    family: Array<{ slug: string; po_number: string | null; status: string }>;
};

/** The family of a split PO ordered by suffix (BR26), or `null` for a PO that no split touched. */
export const readSplitFamily = async (db: Pick<Prisma.TransactionClient, "purchaseOrder">, poId: string): Promise<SplitFamily | null> => {
    const own = await db.purchaseOrder.findUnique({ where: { id: poId }, select: { split_base_number: true, split_suffix: true } });
    if (!own || own.split_base_number === null || own.split_suffix === null) return null;
    const family = await db.purchaseOrder.findMany({
        where: { split_base_number: own.split_base_number },
        orderBy: { split_suffix: "asc" },
        select: { slug: true, po_number: true, status: true },
    });
    return { base_number: own.split_base_number, suffix: own.split_suffix, family };
};

// ---------------------------------------------------------------------------------------------------------------------------
// The pending row writer and the history row (flow.md → Revision lifecycle → Request, steps 4, 5, and 7)
// ---------------------------------------------------------------------------------------------------------------------------

const PENDING_KEY = "purchase_order_revisions_pending_key";
const PENDING_MESSAGE = "PO sudah punya revisi yang menunggu persetujuan";
const LIMIT_MESSAGE = "Batas revisi PO tercapai";

type PendingRevisionBase = {
    /** The PO row, locked by `lockOrderedPurchaseOrders`. */
    po: LockedPurchaseOrderRow;
    actor: RequestUser;
    reason: string;
};

/**
 * The canonical request, written by the server (S10). An amend names the changed fields: `after` holds their new values and
 * `before` the stored value of each at request time; a key without a before value is a defect. A split and a cancel pass the
 * resolved request, and its keys are the changed fields.
 */
export type PendingRevisionInput = PendingRevisionBase & (
    | { type: "AMEND"; after: Record<string, unknown>; before: Record<string, unknown> }
    | { type: "SPLIT" | "CANCEL_REMAINDER"; request: Record<string, unknown> }
);

const canonicalRequest = (input: PendingRevisionInput): { request: Prisma.InputJsonObject; fields: string[] } => {
    if (input.type !== "AMEND") return { request: input.request as Prisma.InputJsonObject, fields: Object.keys(input.request).sort() };
    const fields = Object.keys(input.after).sort();
    const missing = fields.filter((field) => !Object.hasOwn(input.before, field));
    if (missing.length > 0) throw new Error(`The amend request has no before value for ${missing.join(", ")}`);
    return {
        request: { after: input.after, before: Object.fromEntries(fields.map((field) => [field, input.before[field] ?? null])) } as Prisma.InputJsonObject,
        fields,
    };
};

/** The PO-level `REVISION_REQUESTED` row: `after` holds `{ revision_slug, type, fields[] }` (data.md → History row shape). */
export const writeRevisionRequested = async (
    tx: Prisma.TransactionClient,
    row: { poId: string; reason: string; revisionSlug: string; type: PurchaseOrderRevisionType; fields: readonly string[]; actor: RequestUser },
): Promise<void> => {
    await tx.purchaseOrderChange.create({
        data: {
            po_id: row.poId,
            po_item_id: null,
            type: "REVISION_REQUESTED",
            reason: row.reason,
            before: {},
            after: { revision_slug: row.revisionSlug, type: row.type, fields: [...row.fields] },
            created_by: row.actor.email,
        },
    });
};

/**
 * Stores one `PENDING` revision of a locked PO and its `REVISION_REQUESTED` row. The PO version does not change, so a receipt or a
 * payment that holds the old version still runs (BR21). Call it under the PO row lock. The checks run in this order: the 100-row
 * limit (422 `PO_REVISION_LIMIT`), then the waiting row (409 `PO_REVISION_PENDING`). A parallel insert that passed the check meets
 * the partial unique index, and its P2002 gives the same 409 (E03).
 */
export const writePendingRevision = async (tx: Prisma.TransactionClient, input: PendingRevisionInput): Promise<{ id: string; slug: string }> => {
    const existing = await tx.purchaseOrderRevision.findMany({ where: { po_id: input.po.id }, select: { status: true } });
    if (existing.length >= PURCHASE_ORDER_REVISION_MAX) {
        throw new ValidationError(LIMIT_MESSAGE, undefined, 422, PURCHASE_ORDER_ERROR_CODE.PO_REVISION_LIMIT);
    }
    if (existing.some((row) => row.status === "PENDING")) throw new ConflictError(PENDING_MESSAGE, PURCHASE_ORDER_ERROR_CODE.PO_REVISION_PENDING);
    const { request, fields } = canonicalRequest(input);
    let created: { id: string; slug: string };
    try {
        created = await tx.purchaseOrderRevision.create({
            data: {
                slug: makeSlug("rev"),
                po_id: input.po.id,
                type: input.type,
                status: "PENDING",
                needs_approval: true,
                reason: input.reason,
                request,
                po_version_at_request: input.po.version,
                requested_by: input.actor.email,
            },
            select: { id: true, slug: true },
        });
    } catch (error) {
        if (isPrismaUniqueViolationOn(error, PENDING_KEY)) throw new ConflictError(PENDING_MESSAGE, PURCHASE_ORDER_ERROR_CODE.PO_REVISION_PENDING);
        throw error;
    }
    await writeRevisionRequested(tx, { poId: input.po.id, reason: input.reason, revisionSlug: created.slug, type: input.type, fields, actor: input.actor });
    return created;
};

import { prisma } from "../../../../../config/prisma.js";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import type { RequestPurchaseOrderDeleteDTO } from "@erp/shared/purchase/po/po.schema";
import type { PurchaseOrderCategoryDTO } from "@erp/shared/enums";
import type { PaginatedResponse, RequestUser } from "../../../../../types/index.js";
import { ForbiddenError, NotFoundError, ValidationError } from "../../../../../lib/errors.js";
import { GetPagination } from "../../../../../lib/utils/pagination.js";
import { PurchaseOrderCategory } from "@erp/shared/enums";
import { ResponsePurchaseOrderDeletionAuditSchema, type ResponsePurchaseOrderDeletionAuditDTO, type QueryPurchaseOrderDeletionAuditDTO } from "@erp/shared/purchase/po/po-deletion-audit.schema";
import { stalePurchaseOrder, derivePurchaseOrderCategory, assertPurchaseOrderPermission, purchaseOrderCategoriesForAction, supplierFromLockedPo, lockPurchaseOrder, lockAllocatedWorkOrders } from "../../internal/purchase-order.shared.js";
import { loadProdevProjectionLabels } from "../../internal/prodev-projection.shared.js";
import { SUPPLIER_CATEGORY, takeSharedDomainLock } from "../../../../../lib/locks.js";
import { assertLockedWorkOrderUnits, lockUnitsOfWorkOrderIds } from "../../../forecast/internal/sign-off/recommendation-gate.shared.js";
import { unitKeyOfShape } from "../../../forecast/internal/sign-off/sign-off-content.shared.js";
import { assertCategoryPermissionBeforeLocks, assertDraftPaymentTermsMutable } from "../po.service.js";
import { withoutControlText } from "@erp/shared/lib/control-text";
import { recommendationUnitLabel } from "../recommendation-approval/recommendation-approval.label.shared.js";

const auditMetadataSchema = z.object({
    category: z.enum(PurchaseOrderCategory).optional(),
    supplier_name: z.string().optional(),
});
// H06: `cancelled_line_qty` (D9, the running line-unit cancel total of an allocation) stays in the stored snapshot, never in the public read.
const publicAuditSnapshot = (value: Prisma.JsonValue): Prisma.JsonValue => {
    if (value === null || typeof value !== "object") return value;
    if (Array.isArray(value)) return value.map(publicAuditSnapshot);
    return Object.fromEntries(Object.entries(value)
        .filter(([key]) => key !== "id" && !key.endsWith("_id") && key !== "deleted_at" && key !== "cancelled_line_qty")
        .map(([key, entry]) => [key, entry === undefined ? null : publicAuditSnapshot(entry)]));
};
const deletionAuditScope = (actor: RequestUser, category?: PurchaseOrderCategoryDTO): Prisma.PurchaseOrderDeletionAuditWhereInput => {
    const readable = purchaseOrderCategoriesForAction(actor, "read");
    if (category && !readable.includes(category)) throw new ForbiddenError("Tidak memiliki akses kategori PO ini");
    if (actor.is_system && !category) return {};
    return { OR: (category ? [category] : readable).map(value => ({ snapshot: { path: ["category"], equals: value } })) };
};
const mapDeletionAudit = (
    row: Prisma.PurchaseOrderDeletionAuditGetPayload<Record<string, never>>,
    includeSnapshot: boolean,
): ResponsePurchaseOrderDeletionAuditDTO => {
    const metadata = auditMetadataSchema.safeParse(row.snapshot);
    return ResponsePurchaseOrderDeletionAuditSchema.parse({
        id: row.id, po_slug: row.po_slug, po_number: row.po_number, po_version: row.po_version,
        actor_email: row.actor_email, reason: row.reason, created_at: row.created_at,
        category: metadata.success ? metadata.data.category ?? null : null,
        supplier_name: metadata.success ? metadata.data.supplier_name ?? null : null,
        ...(includeSnapshot ? { snapshot: publicAuditSnapshot(row.snapshot) } : {}),
    });
};
export const listDeletedDrafts = async (
    query: QueryPurchaseOrderDeletionAuditDTO,
    actor: RequestUser,
): Promise<PaginatedResponse<ResponsePurchaseOrderDeletionAuditDTO, QueryPurchaseOrderDeletionAuditDTO>> => {
    const where: Prisma.PurchaseOrderDeletionAuditWhereInput = {
        AND: [deletionAuditScope(actor, query.category), ...(query.search ? [{ po_slug: { contains: query.search, mode: "insensitive" as const } }] : [])],
    };
    const [rows, total] = await Promise.all([
        prisma.purchaseOrderDeletionAudit.findMany({ where, ...GetPagination(query.page, query.take), orderBy: [{ created_at: "desc" }, { id: "desc" }] }),
        prisma.purchaseOrderDeletionAudit.count({ where }),
    ]);
    return { items: rows.map(row => mapDeletionAudit(row, false)), total, page: query.page, take: query.take, query };
};
export const deletedDraftDetail = async (id: string, actor: RequestUser): Promise<ResponsePurchaseOrderDeletionAuditDTO> => {
    const row = await prisma.purchaseOrderDeletionAudit.findFirst({ where: { AND: [{ id }, deletionAuditScope(actor)] } });
    if (!row) throw new NotFoundError("Riwayat draft PO tidak ditemukan");
    return mapDeletionAudit(row, true);
};
export type DeletedDraftSnapshot = {
    category: PurchaseOrderCategoryDTO;
    supplier_name: string;
    po: Prisma.InputJsonValue;
    items: Prisma.InputJsonValue;
    charges: Prisma.InputJsonValue;
    payment_terms: Prisma.InputJsonValue;
    changes: Prisma.InputJsonValue;
    approvals: Prisma.InputJsonValue;
};
const serializeAuditValue = (value: unknown): Prisma.InputJsonValue | null => {
    if (value === null) return null;
    if (value instanceof Date) return value.toISOString();
    if (value instanceof Prisma.Decimal) return value.toFixed();
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return value;
    if (Array.isArray(value)) return value.map((item) => serializeAuditValue(item));
    if (typeof value === "object") {
        return Object.entries(value as Record<string, unknown>).reduce<Prisma.InputJsonObject>(
            (result, [key, item]) => ({ ...result, [key]: serializeAuditValue(item) }),
            {},
        );
    }
    return String(value);
};
const serializeAuditRoot = (value: unknown): Prisma.InputJsonValue => {
    const serialized = serializeAuditValue(value);
    return serialized ?? { value: null };
};
/** The audit snapshot of a draft: header, lines with allocations, charges, terms, change rows, and approvals. */
export const collectDeletedDraftSnapshot = async (
    tx: Prisma.TransactionClient,
    poId: string,
): Promise<DeletedDraftSnapshot> => {
    const [po, items, charges, paymentTerms, changes, approvals] = await Promise.all([
        tx.purchaseOrder.findUniqueOrThrow({ where: { id: poId }, include: { supplier: true } }),
        tx.purchaseOrderItem.findMany({ where: { po_id: poId }, include: { allocations: true }, orderBy: { created_at: "asc" } }),
        tx.purchaseOrderCharge.findMany({ where: { po_id: poId }, orderBy: { sort_order: "asc" } }),
        tx.purchaseOrderPaymentTerm.findMany({ where: { po_id: poId }, orderBy: { sort_order: "asc" } }),
        tx.purchaseOrderChange.findMany({ where: { po_id: poId }, orderBy: { created_at: "asc" } }),
        tx.purchaseApproval.findMany({ where: { purchase_order_id: poId }, include: { corrections: true }, orderBy: { submission_no: "asc" } }),
    ]);
    const { supplier, ...header } = po;
    return {
        category: derivePurchaseOrderCategory(supplier),
        supplier_name: supplier.name,
        po: serializeAuditRoot(header),
        items: serializeAuditRoot(items),
        charges: serializeAuditRoot(charges),
        payment_terms: serializeAuditRoot(paymentTerms),
        changes: serializeAuditRoot(changes),
        approvals: serializeAuditRoot(approvals),
    };
};
const MERGE_REASON_PREFIX = "Digabung ke ";
const RETURN_REASON_PREFIX = "Dikembalikan ke PPIC: ";
/** The audit reason and the `DRAFT_PO_DELETED` note of a draft that a revision approve left with no line (mode `ADJUST`, data.md → Unit event rows). */
export const ADJUST_REASON = "Disesuaikan oleh revisi Rekomendasi";
/** `purchase_order_deletion_audits.reason` is VarChar(500). */
const MERGE_REASON_MAX = 500;
const DELETE_REASON_REQUIRED ="Catatan penghapusan wajib diisi untuk draft dari Rekomendasi RM";

/** The unit of a Recommendation allocation: the unit of the APPROVER row that the allocation carries (BR22, A25). */
type DeletedDraftUnitRow = Prisma.RecommendationSignOffGetPayload<{
    select: { id: true; scope: true; planning_group: true; prodev_projection_id: true; month: true; year: true };
}>;

/** One unit of the deleted draft: the APPROVER row of its allocations and the name that the activity log shows. */
export type DeletedDraftUnit = { signOff: DeletedDraftUnitRow; label: string };

/**
 * The result of the delete: the response, the units of the Recommendation lines for the controller (one log row per unit), and the
 * reason as stored, without control characters (null when there is none). The log uses this reason, not the request one.
 */
export type DeleteDraftResult = { data: { deleted_slug: string; matched_version: number }; units: DeletedDraftUnit[]; reason: string | null };

/** The unit name of the delete log: the shared label with the period as `MM/YYYY`. */
const unitLabelOf = (row: DeletedDraftUnitRow, prodevNames: ReadonlyMap<string, string>): string => recommendationUnitLabel({
    scope: row.scope,
    group: row.planning_group,
    projectionName: row.prodev_projection_id ? prodevNames.get(row.prodev_projection_id) ?? null : null,
    month: row.month,
    year: row.year,
}, "NUMBER");

/**
 * The units of the Recommendation allocations of a draft, one per unit and in the order of the first APPROVER row (`seq`).
 * The unit is the one that approved the allocation, the same unit that holds its `DRAFT_PO_CREATED` row. An ordinary draft
 * has no such allocation, so it has no unit.
 */
const deletedDraftUnits = async (
    tx: Prisma.TransactionClient,
    allocations: ReadonlyArray<{ recommendation_sign_off_id: string | null }>,
): Promise<DeletedDraftUnit[]> => {
    const signOffIds = [...new Set(allocations.flatMap((allocation) => (allocation.recommendation_sign_off_id ? [allocation.recommendation_sign_off_id] : [])))];
    if (signOffIds.length === 0) return [];
    const rows = await tx.recommendationSignOff.findMany({
        where: { id: { in: signOffIds } },
        select: { id: true, scope: true, planning_group: true, prodev_projection_id: true, month: true, year: true },
        orderBy: { seq: "asc" },
    });
    const firstOfUnit = new Map<string, DeletedDraftUnitRow>();
    for (const row of rows) {
        const key = unitKeyOfShape(row);
        if (!firstOfUnit.has(key)) firstOfUnit.set(key, row);
    }
    const prodevNames = new Map([...await loadProdevProjectionLabels(tx, rows.flatMap((row) => (row.prodev_projection_id ? [row.prodev_projection_id] : [])))]
        .map(([id, label]) => [id, label.name]));
    // The unit key order (scope, group, period) makes the order of the rows and the log lines stable.
    return [...firstOfUnit.entries()].sort(([left], [right]) => left.localeCompare(right))
        .map(([, signOff]) => ({ signOff, label: unitLabelOf(signOff, prodevNames) }));
};

export type RemoveDraftInput = {
    slug: string;
    expectedVersion: number;
    /** The delete reason as stored (control characters stripped, null when none). The merge option ignores it. */
    reason: string | null;
    actor: RequestUser;
    actorEmail: string;
};

/**
 * DELETE: the draft delete, with the Recommendation reason rule (BR17) and one `DRAFT_PO_DELETED` row per unit (BR22).
 * MERGE (README BR8, D7): the removal of a draft after a merge. The audit reason is "Digabung ke <main label>" and the snapshot
 * holds `merged_into`. It writes no event and needs no reason, because the merge releases no reservation. The caller owns the events
 * of the merge. `snapshot` is a snapshot that the caller collected before it moved the lines of the draft to the main draft.
 * RETURN (transaction-control BR9, T40): the removal of a draft whose last WO went back to PPIC. `input.reason` is the return reason
 * and is required. The audit reason and the `DRAFT_PO_DELETED` note are "Dikembalikan ke PPIC: <reason>", cut to 500. The caller keeps
 * the allocations on the draft until this call, so the units of the events are read here. The delete key of the category applies.
 * ADJUST (transaction-control BR16, T45): the removal of a draft that the approve of a revised unit left with no line. The reason is
 * `ADJUST_REASON`, whatever `input.reason` holds. No category permission applies: the approve key is the authority, and the approve already
 * holds the locks. The caller re-pointed the allocations to the new APPROVER row, so the units of the events are the units of that row.
 */
export type RemoveDraftOptions =
    | { mode: "DELETE" }
    | { mode: "RETURN" }
    | { mode: "ADJUST" }
    | { mode: "MERGE"; main: { po_id: string; slug: string; label: string }; snapshot?: DeletedDraftSnapshot };

export type RemoveDraftResult = { units: DeletedDraftUnit[]; reason: string | null };

/**
 * The body of the draft delete, inside the caller's transaction (N7). Lock order (recommendation-approval flow.md → Lock order, Draft PO
 * delete; PV4, PD2, S2-F16): the SUPPLIER_CATEGORY shared domain lock first, then the WO ids of the allocations without a lock, the
 * unit locks (SHARED), the supplier and PO rows, and the allocations again. A WO outside the locked units rolls back with 409. The merge
 * caller already holds these locks (`lockDraftActionResources`), so each lock here returns at once.
 */
export const removeDraftInTransaction = async (
    tx: Prisma.TransactionClient,
    input: RemoveDraftInput,
    options: RemoveDraftOptions,
): Promise<RemoveDraftResult> => {
    const { slug, actor, actorEmail } = input;
    const merging = options.mode === "MERGE";
    // ADJUST (T45): the Manager SC approve removes an emptied draft. The approver holds no purchase key, and the approve already holds the
    // locks of the global order, so the category permission checks do not apply; the approve key is the authority (route `requirePerm`).
    const adjusting = options.mode === "ADJUST";
    // First statement (BR18, PV4): the supplier category reads of the unit lock set stay stable, as in the draft create.
    await takeSharedDomainLock(tx, SUPPLIER_CATEGORY);
    // S05: the category permission comes before the allocation read and any unit lock (A3-R1-F4); it is checked again after the PO lock.
    // A merge needs the write key of the category, like the other two PU2 actions (BR6); the delete key stays for the delete.
    const permission = merging ? "write" : "delete";
    if (!adjusting) await assertCategoryPermissionBeforeLocks(tx, slug, actor, permission);
    // The first read has no lock. The unit locks come before the PO row lock (the order of `createDraft`).
    const firstWorkOrderIds = (await tx.pOWorkOrderAllocation.findMany({ where: { po_item: { po: { slug } } }, select: { work_order_id: true } }))
        .map((row) => row.work_order_id);
    const lockedUnits = await lockUnitsOfWorkOrderIds(tx, firstWorkOrderIds);
    // Route through the shared row-level lock helper like every other
    // lifecycle mutation (order/amend/cancel) instead of an unguarded
    // findUnique + delete, so a concurrent mutation on the same PO can't
    // race between the version check and the delete.
    const po = await lockPurchaseOrder(tx, slug);
    if (!adjusting) assertPurchaseOrderPermission(actor, supplierFromLockedPo(po), permission);
    if (po.status !== "DRAFT")
        throw new ValidationError("Hanya draft yang dapat dihapus");
    await assertDraftPaymentTermsMutable(tx, po.id);
    if (po.version !== input.expectedVersion) {
        stalePurchaseOrder();
    }
    // The second read, under the unit locks. An allocation of a WO outside the locked units came in after the first read.
    const allocations = await tx.pOWorkOrderAllocation.findMany({
        where: { po_item: { po_id: po.id } },
        select: { work_order_id: true, recommendation_sign_off_id: true },
    });
    const lockedWorkOrderIds = new Set((lockedUnits?.refs ?? []).flatMap((ref) => (ref.id === undefined ? [] : [ref.id])));
    if (allocations.some((allocation) => !lockedWorkOrderIds.has(allocation.work_order_id))) stalePurchaseOrder();
    const deletedUnits = await deletedDraftUnits(tx, allocations);
    // BR17: a draft that holds a Recommendation line is deleted with a reason. Other drafts keep the optional reason. A merge needs none (D7).
    if (!merging && deletedUnits.length > 0 && input.reason === null) {
        throw new ValidationError(DELETE_REASON_REQUIRED, [{ path: ["reason"], message: DELETE_REASON_REQUIRED }], 400);
    }
    // BR12: the delete releases reservations, so it holds the WO rows (PO → WO, D14).
    const lockedWorkOrders = await lockAllocatedWorkOrders(tx, po.id);
    // A WO that moved to another unit after the unit read leaves the lock set stale (409 STALE_RM_WORK_ORDER, the client retries).
    if (lockedUnits) await assertLockedWorkOrderUnits(tx, lockedUnits.refs, lockedUnits.units, lockedWorkOrders.map((row) => row.id));
    const collected = merging && options.snapshot ? options.snapshot : await collectDeletedDraftSnapshot(tx, po.id);
    // BR9: a return always has a reason; the caller validated it, so a null here is a defect.
    if (options.mode === "RETURN" && input.reason === null) throw new Error("A draft removal in mode RETURN needs the return reason");
    const reason = merging
        ? `${MERGE_REASON_PREFIX}${options.main.label}`.slice(0, MERGE_REASON_MAX)
        : options.mode === "RETURN" ? `${RETURN_REASON_PREFIX}${input.reason}`.slice(0, MERGE_REASON_MAX)
            : adjusting ? ADJUST_REASON : input.reason;
    const snapshot = merging ? { ...collected, merged_into: { po_id: options.main.po_id, slug: options.main.slug } } : collected;
    if (!merging && deletedUnits.length > 0) await writeDeletedEvents(tx, { po, units: deletedUnits, actorEmail, supplierName: collected.supplier_name, note: reason });
    await writeDeletionAudit(tx, { po, actor, actorEmail, reason, snapshot });
    await deleteDraftRows(tx, po.id);
    return { units: deletedUnits, reason };
};

/** One `DRAFT_PO_DELETED` row per unit of the deleted draft (BR22). */
const writeDeletedEvents = async (
    tx: Prisma.TransactionClient,
    input: { po: { slug: string; po_number: string | null }; units: readonly DeletedDraftUnit[]; actorEmail: string; supplierName: string; note: string | null },
): Promise<void> => {
    await tx.recommendationUnitEvent.createMany({
        data: input.units.map(({ signOff }) => ({
            scope: signOff.scope, planning_group: signOff.planning_group, prodev_projection_id: signOff.prodev_projection_id,
            month: signOff.month, year: signOff.year, event_type: "DRAFT_PO_DELETED" as const, actor_email: input.actorEmail,
            sign_off_id: signOff.id, po_slug: input.po.slug, po_number: input.po.po_number, supplier_name: input.supplierName.slice(0, 100),
            note: input.note,
        })),
    });
};

const writeDeletionAudit = async (
    tx: Prisma.TransactionClient,
    input: {
        po: { id: string; slug: string; po_number: string | null; supplier_id: number; version: number };
        actor: RequestUser;
        actorEmail: string;
        reason: string | null;
        snapshot: Prisma.InputJsonValue;
    },
): Promise<void> => {
    await tx.purchaseOrderDeletionAudit.create({
        data: {
            purchase_order_id: input.po.id,
            po_slug: input.po.slug,
            po_number: input.po.po_number,
            supplier_id: input.po.supplier_id,
            po_version: input.po.version,
            actor_id: input.actor.id,
            actor_email: input.actorEmail,
            reason: input.reason,
            snapshot: input.snapshot,
        },
    });
};

/** The draft and its dependent rows, children first, so P2025/P2003 are not reachable under the PO lock. */
const deleteDraftRows = async (tx: Prisma.TransactionClient, poId: string): Promise<void> => {
    await tx.purchaseApprovalCorrection.deleteMany({ where: { approval: { purchase_order_id: poId } } });
    await tx.purchaseApproval.deleteMany({ where: { purchase_order_id: poId } });
    await tx.purchaseOrderChange.deleteMany({ where: { po_id: poId } });
    await tx.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po_id: poId } } });
    await tx.purchaseOrderItem.deleteMany({ where: { po_id: poId } });
    await tx.purchaseOrder.delete({ where: { id: poId } });
};

/**
 * Deletes a Draft PO (the DELETE option of `removeDraftInTransaction`). A draft that holds a Recommendation line needs a reason
 * (BR17) and writes one `DRAFT_PO_DELETED` row per unit (BR22).
 */
export const deleteDraftWithUnits = async (
    slug: string,
    body: RequestPurchaseOrderDeleteDTO,
    actor: RequestUser,
    actorEmail: string,
): Promise<DeleteDraftResult> => {
    // BR17, AB6: the reason without its control characters, then checked. A reason of control characters only is no reason.
    const reason = withoutControlText(body.reason ?? "").trim() || null;
    const { units } = await prisma.$transaction(
        (tx) => removeDraftInTransaction(tx, { slug, expectedVersion: body.expected_version, reason, actor, actorEmail }, { mode: "DELETE" }),
    );
    return {
        data: { deleted_slug: slug, matched_version: Number(body.expected_version) },
        units,
        reason,
    };
};

/** The delete without its units: the response of the route. The controller calls `deleteDraftWithUnits` for the log rows. */
export const deleteDraft = async (
    slug: string,
    body: RequestPurchaseOrderDeleteDTO,
    actor: RequestUser,
    actorEmail: string,
): Promise<DeleteDraftResult["data"]> => (await deleteDraftWithUnits(slug, body, actor, actorEmail)).data;

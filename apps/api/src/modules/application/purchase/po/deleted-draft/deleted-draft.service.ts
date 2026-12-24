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
import { assertDraftPaymentTermsMutable } from "../po.service.js";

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
type DeletedDraftSnapshot = {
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
const collectDeletedDraftSnapshot = async (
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
export const deleteDraft = async (
    slug: string,
    body: RequestPurchaseOrderDeleteDTO,
    actor: RequestUser,
    actorEmail: string,
): Promise<{ deleted_slug: string; matched_version: number }> => {
    await prisma.$transaction(async (tx) => {
        // Route through the shared row-level lock helper like every other
        // lifecycle mutation (order/amend/cancel) instead of an unguarded
        // findUnique + delete, so a concurrent mutation on the same PO can't
        // race between the version check and the delete.
        const po = await lockPurchaseOrder(tx, slug);
        assertPurchaseOrderPermission(actor, supplierFromLockedPo(po), "delete");
        if (po.status !== "DRAFT")
            throw new ValidationError("Hanya draft yang dapat dihapus");
        await assertDraftPaymentTermsMutable(tx, po.id);
        if (po.version !== body.expected_version) {
            stalePurchaseOrder();
        }
        // BR12: the delete releases reservations, so it holds the WO rows (PO → WO, D14).
        await lockAllocatedWorkOrders(tx, po.id);
        const snapshot = await collectDeletedDraftSnapshot(tx, po.id);
        await tx.purchaseOrderDeletionAudit.create({
            data: {
                purchase_order_id: po.id,
                po_slug: po.slug,
                po_number: po.po_number,
                supplier_id: po.supplier_id,
                po_version: po.version,
                actor_id: actor.id,
                actor_email: actorEmail,
                reason: body.reason ?? null,
                snapshot,
            },
        });
        await tx.purchaseApprovalCorrection.deleteMany({ where: { approval: { purchase_order_id: po.id } } });
        await tx.purchaseApproval.deleteMany({ where: { purchase_order_id: po.id } });
        await tx.purchaseOrderChange.deleteMany({ where: { po_id: po.id } });
        await tx.pOWorkOrderAllocation.deleteMany({
            where: { po_item: { po_id: po.id } },
        });
        await tx.purchaseOrderItem.deleteMany({ where: { po_id: po.id } });
        // The locked PO exists for the duration of this transaction; its
        // dependent rows are removed first, so P2025/P2003 are not reachable.
        await tx.purchaseOrder.delete({ where: { id: po.id } });
    });
    return {
        deleted_slug: slug,
        matched_version: Number(body.expected_version),
    };
};

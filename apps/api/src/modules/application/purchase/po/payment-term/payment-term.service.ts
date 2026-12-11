import { prisma } from "../../../../../config/prisma.js";
import type { RequestPurchaseOrderPaymentTermUnpayDTO, ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { RequestUser } from "../../../../../types/index.js";
import { ConflictError, BadRequestError, NotFoundError, ValidationError } from "../../../../../lib/errors.js";
import { MUTABLE_ORDERED_PO_STATUSES, stalePurchaseOrder, recalculatePaymentStatus, assertPurchaseOrderPermission, supplierFromLockedPo, lockPurchaseOrderPaymentTerm, lockPurchaseOrder } from "../../internal/purchase-order.shared.js";
import { resolveDetail } from "../po.service.js";

export const payPurchaseOrderPaymentTerm = async (
    slug: string,
    termSlug: string,
    body: { expected_version: number },
    actor: RequestUser,
    actorEmail: string,
): Promise<ResponsePurchaseOrderDTO> => {
    await prisma.$transaction(async (tx) => {
        const po = await lockPurchaseOrder(tx, slug);
        assertPurchaseOrderPermission(actor, supplierFromLockedPo(po), "pay");
        if (!MUTABLE_ORDERED_PO_STATUSES.includes(po.status)) {
            throw new ValidationError("Termin Purchase Order tidak dapat dibayar pada status ini");
        }
        if (po.version !== body.expected_version) stalePurchaseOrder();
        const term = await lockPurchaseOrderPaymentTerm(tx, po.id, termSlug);
        if (!term) throw new NotFoundError("Termin pembayaran tidak ditemukan");
        if (term.status === "PAID") throw new BadRequestError("Termin pembayaran sudah dibayar", "PAYMENT_TERM_ALREADY_PAID");
        // lockPurchaseOrderPaymentTerm proves the term exists and remains
        // locked, so P2025 is not reachable for this update.
        await tx.purchaseOrderPaymentTerm.update({ where: { id: term.id }, data: { status: "PAID", paid_at: new Date(), paid_by: actorEmail, paid_amount: term.amount, paid_amount_idr: term.amount_idr } });
        const terms = await tx.purchaseOrderPaymentTerm.findMany({ where: { po_id: po.id }, select: { status: true } });
        const paidCount = terms.filter((row) => row.status === "PAID").length;
        const paymentStatus = recalculatePaymentStatus(paidCount, terms.length);
        const updated = await tx.purchaseOrder.updateMany({ where: { id: po.id, version: po.version }, data: { payment_status: paymentStatus, version: po.version + 1, updated_by: actorEmail } });
        if (updated.count !== 1) stalePurchaseOrder();
        await tx.purchaseOrderChange.create({ data: { po_id: po.id, type: "PAYMENT_TERM_PAID", reason: null, before: { version: po.version }, after: { version: po.version + 1, term_slug: term.slug, amount: Number(term.amount) }, created_by: actorEmail } });
    });
    return resolveDetail(slug, actor, false);
};
export const unpayPurchaseOrderPaymentTerm = async (
    slug: string,
    termSlug: string,
    body: RequestPurchaseOrderPaymentTermUnpayDTO,
    actor: RequestUser,
    actorEmail: string,
): Promise<ResponsePurchaseOrderDTO> => {
    await prisma.$transaction(async (tx) => {
        const po = await lockPurchaseOrder(tx, slug);
        assertPurchaseOrderPermission(actor, supplierFromLockedPo(po), "pay");
        if (!MUTABLE_ORDERED_PO_STATUSES.includes(po.status)) {
            throw new ValidationError(po.status === "DRAFT"
                ? "Termin Purchase Order DRAFT tidak dapat dibatalkan pembayarannya"
                : "Termin Purchase Order tidak dapat dibatalkan pembayarannya pada status ini");
        }
        if (po.version !== body.expected_version) {
            stalePurchaseOrder();
        }

        const term = await lockPurchaseOrderPaymentTerm(tx, po.id, termSlug);
        if (!term) throw new NotFoundError("Termin pembayaran tidak ditemukan");
        if (term.status !== "PAID") {
            throw new BadRequestError("Termin pembayaran belum dibayar", "PAYMENT_TERM_NOT_PAID");
        }
        if (!term.paid_at || !term.paid_by) {
            throw new ValidationError("Snapshot pembayaran termin tidak lengkap; pembatalan pembayaran ditolak");
        }

        const before = {
            version: po.version,
            term_slug: term.slug,
            amount: Number(term.amount),
            paid_at: term.paid_at.toISOString(),
            paid_by: term.paid_by,
        };
        const cleared = await tx.purchaseOrderPaymentTerm.updateMany({
            where: { id: term.id, status: "PAID" },
            data: { status: "UNPAID", paid_at: null, paid_by: null, paid_amount: 0, paid_amount_idr: 0 },
        });
        if (cleared.count !== 1) {
            throw new ConflictError(
                "Termin pembayaran telah berubah; muat ulang data terbaru",
                "STALE_PAYMENT_TERM",
            );
        }
        const terms = await tx.purchaseOrderPaymentTerm.findMany({
            where: { po_id: po.id },
            select: { status: true },
        });
        const paidCount = terms.filter((row) => row.status === "PAID").length;
        const updated = await tx.purchaseOrder.updateMany({
            where: { id: po.id, version: po.version },
            data: {
                payment_status: recalculatePaymentStatus(paidCount, terms.length),
                version: po.version + 1,
                updated_by: actorEmail,
            },
        });
        if (updated.count !== 1) {
            stalePurchaseOrder();
        }
        await tx.purchaseOrderChange.create({
            data: {
                po_id: po.id,
                type: "PAYMENT_TERM_UNPAID",
                reason: body.reason,
                before,
                after: { version: po.version + 1 },
                created_by: actorEmail,
            },
        });
    });
    return resolveDetail(slug, actor, false);
};

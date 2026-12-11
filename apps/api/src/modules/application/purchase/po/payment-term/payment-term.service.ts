import { Prisma } from "@prisma/client";
import { prisma } from "../../../../../config/prisma.js";
import type { RequestPurchaseOrderPaymentTermUnpayDTO, ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { RequestUser } from "../../../../../types/index.js";
import { ConflictError, BadRequestError, NotFoundError, ValidationError } from "../../../../../lib/errors.js";
import { assertSameRequest, hashRequest } from "../../../../../lib/idempotency.js";
import { MUTABLE_ORDERED_PO_STATUSES, jakartaDay, makeSlug, stalePurchaseOrder, recalculatePaymentStatus, reallocatePurchaseOrderTerms, round2, assertPurchaseOrderPermission, supplierFromLockedPo, lockPurchaseOrderPaymentTerm, lockPurchaseOrder } from "../../internal/purchase-order.shared.js";
import { resolveDetail } from "../po.service.js";
import { RequestPurchaseOrderPaymentCancelSchema, RequestPurchaseOrderPaymentCreateSchema } from "../po.schema.js";
import type { z } from "zod";

export type RecordPaymentInput = z.output<typeof RequestPurchaseOrderPaymentCreateSchema>;
export type CancelPaymentInput = z.output<typeof RequestPurchaseOrderPaymentCancelSchema>;

/** `3000` → `3.000,00`: the Indonesian money format of the UI messages. */
const formatIdMoney = (value: Prisma.Decimal): string => {
    const [whole = "0", fraction = "00"] = value.toFixed(2).split(".");
    return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ".")},${fraction}`;
};

const PAYMENT_TX = { maxWait: 10_000, timeout: 30_000 } as const;
const NOT_PAYABLE_MESSAGE = "Termin Purchase Order tidak dapat dibayar pada status ini";

/**
 * BR1–BR11: record one payment. One transaction under the PO row lock (N1, D14): replay check, guards, insert, allocation,
 * payment status, version, change row. The replay of a stored key returns the current detail and writes nothing (S11, AB2).
 */
export const recordPurchaseOrderPayment = async (
    slug: string,
    body: RecordPaymentInput,
    actor: RequestUser,
    actorEmail: string,
): Promise<ResponsePurchaseOrderDTO> => {
    await prisma.$transaction(async (tx) => {
        const po = await lockPurchaseOrder(tx, slug);
        assertPurchaseOrderPermission(actor, supplierFromLockedPo(po), "pay");
        const amount = new Prisma.Decimal(body.amount);
        const paidOn = new Date(`${body.paid_on.toISOString().slice(0, 10)}T00:00:00.000Z`);
        const note = body.note === undefined || body.note === "" ? null : body.note;
        const requestHash = hashRequest({ amount: amount.toFixed(2), paid_on: paidOn.toISOString().slice(0, 10), note });
        const existing = await tx.purchaseOrderPayment.findUnique({
            where: { po_id_created_by_idempotency_key: { po_id: po.id, created_by: actorEmail, idempotency_key: body.idempotency_key } },
            select: { request_hash: true },
        });
        if (existing) {
            assertSameRequest(existing.request_hash ?? "", requestHash, "IDEMPOTENCY_CONFLICT");
            return;
        }
        if (!MUTABLE_ORDERED_PO_STATUSES.includes(po.status)) throw new ValidationError(NOT_PAYABLE_MESSAGE);
        if (po.version !== body.expected_version) stalePurchaseOrder();
        if (paidOn.getTime() > jakartaDay(new Date()).getTime()) {
            const message = "Tanggal bayar tidak boleh setelah hari ini";
            throw new ValidationError(message, [{ path: ["paid_on"], message }]);
        }
        const terms = await tx.purchaseOrderPaymentTerm.findMany({ where: { po_id: po.id }, select: { amount: true } });
        const payments = await tx.purchaseOrderPayment.findMany({ where: { po_id: po.id, status: "ACTIVE" }, select: { amount: true } });
        const remaining = terms.reduce((sum, term) => sum.add(term.amount), new Prisma.Decimal(0))
            .sub(payments.reduce((sum, payment) => sum.add(payment.amount), new Prisma.Decimal(0)));
        if (amount.greaterThan(remaining)) {
            const message = `Nominal melebihi sisa pembayaran PO (${formatIdMoney(Prisma.Decimal.max(remaining, 0))})`;
            throw new ValidationError(message, [{ path: ["amount"], message }]);
        }
        const payment = await tx.purchaseOrderPayment.create({
            data: {
                slug: makeSlug("pay"), po_id: po.id, amount, amount_idr: round2(amount.mul(po.exchange_rate)), paid_on: paidOn, note,
                source: "MANUAL", idempotency_key: body.idempotency_key, request_hash: requestHash, created_by: actorEmail,
            },
        });
        const { paymentStatus, paidTotal, termTotal } = await reallocatePurchaseOrderTerms(tx, po);
        const updated = await tx.purchaseOrder.updateMany({
            where: { id: po.id, version: po.version },
            data: { payment_status: paymentStatus, version: po.version + 1, updated_by: actorEmail },
        });
        if (updated.count !== 1) stalePurchaseOrder();
        await tx.purchaseOrderChange.create({
            data: {
                po_id: po.id, type: "PAYMENT_RECORDED", reason: null, created_by: actorEmail,
                before: { version: po.version, payment_status: po.payment_status },
                after: {
                    version: po.version + 1, payment_slug: payment.slug, amount: amount.toFixed(2), paid_on: paidOn.toISOString().slice(0, 10),
                    payment_status: paymentStatus, paid_total: paidTotal.toFixed(2), term_total: termTotal.toFixed(2),
                },
            },
        });
    }, PAYMENT_TX);
    return resolveDetail(slug, actor, false);
};

/** BR10: cancel a payment with a note; the terms are recomputed from the remaining active payments. The row stays. */
export const cancelPurchaseOrderPayment = async (
    slug: string,
    paymentSlug: string,
    body: CancelPaymentInput,
    actor: RequestUser,
    actorEmail: string,
): Promise<ResponsePurchaseOrderDTO> => {
    await prisma.$transaction(async (tx) => {
        const po = await lockPurchaseOrder(tx, slug);
        assertPurchaseOrderPermission(actor, supplierFromLockedPo(po), "pay");
        if (!MUTABLE_ORDERED_PO_STATUSES.includes(po.status)) {
            throw new ValidationError("Pembayaran Purchase Order tidak dapat dibatalkan pada status ini");
        }
        if (po.version !== body.expected_version) stalePurchaseOrder();
        const payment = await tx.purchaseOrderPayment.findFirst({ where: { slug: paymentSlug, po_id: po.id } });
        if (!payment) throw new NotFoundError("Pembayaran tidak ditemukan");
        if (payment.status === "CANCELLED") {
            throw new ConflictError("Pembayaran sudah dibatalkan", "PAYMENT_ALREADY_CANCELLED");
        }
        // The status guard keeps the write single even if another writer reached the row without the PO lock.
        const cancelled = await tx.purchaseOrderPayment.updateMany({
            where: { id: payment.id, status: "ACTIVE" },
            data: { status: "CANCELLED", cancel_note: body.note, cancelled_by: actorEmail, cancelled_at: new Date() },
        });
        if (cancelled.count !== 1) throw new ConflictError("Pembayaran sudah dibatalkan", "PAYMENT_ALREADY_CANCELLED");
        const { paymentStatus, paidTotal, termTotal } = await reallocatePurchaseOrderTerms(tx, po);
        const updated = await tx.purchaseOrder.updateMany({
            where: { id: po.id, version: po.version },
            data: { payment_status: paymentStatus, version: po.version + 1, updated_by: actorEmail },
        });
        if (updated.count !== 1) stalePurchaseOrder();
        await tx.purchaseOrderChange.create({
            data: {
                po_id: po.id, type: "PAYMENT_CANCELLED", reason: body.note, created_by: actorEmail,
                before: { version: po.version, payment_status: po.payment_status },
                after: {
                    version: po.version + 1, payment_slug: payment.slug, amount: payment.amount.toFixed(2),
                    payment_status: paymentStatus, paid_total: paidTotal.toFixed(2), term_total: termTotal.toFixed(2),
                },
            },
        });
    }, PAYMENT_TX);
    return resolveDetail(slug, actor, false);
};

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

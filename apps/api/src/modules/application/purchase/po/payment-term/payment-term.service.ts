import { Prisma } from "@prisma/client";
import { prisma } from "../../../../../config/prisma.js";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { RequestUser } from "../../../../../types/index.js";
import { ConflictError, NotFoundError, ValidationError } from "../../../../../lib/errors.js";
import { assertSameRequest, hashRequest } from "../../../../../lib/idempotency.js";
import { MUTABLE_ORDERED_PO_STATUSES, jakartaDay, makeSlug, stalePurchaseOrder, reallocatePurchaseOrderTerms, round2, assertPurchaseOrderPermission, supplierFromLockedPo, lockPurchaseOrder } from "../../internal/purchase-order.shared.js";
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
): Promise<{ data: ResponsePurchaseOrderDTO; replayed: boolean }> => {
    let replayed = false;
    await prisma.$transaction(async (tx) => {
        const po = await lockPurchaseOrder(tx, slug);
        assertPurchaseOrderPermission(actor, supplierFromLockedPo(po), "pay");
        const amount = new Prisma.Decimal(body.amount);
        // The business day is the Asia/Jakarta day of the input (BE-SEC-02); a date-only input keeps its day.
        const paidOn = jakartaDay(body.paid_on);
        const note = body.note === undefined || body.note === "" ? null : body.note;
        const requestHash = hashRequest({ amount: amount.toFixed(2), paid_on: paidOn.toISOString().slice(0, 10), note });
        const existing = await tx.purchaseOrderPayment.findUnique({
            where: { po_id_created_by_idempotency_key: { po_id: po.id, created_by: actorEmail, idempotency_key: body.idempotency_key } },
            select: { request_hash: true },
        });
        if (existing) {
            assertSameRequest(existing.request_hash ?? "", requestHash, "IDEMPOTENCY_CONFLICT");
            replayed = true;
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
    return { data: await resolveDetail(slug, actor, false), replayed };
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

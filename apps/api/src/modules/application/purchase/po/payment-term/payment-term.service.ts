import { Prisma } from "@prisma/client";
import { prisma } from "../../../../../config/prisma.js";
import { PURCHASE_ORDER_PAYMENT_TERM_LIMIT, type ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { RequestUser } from "../../../../../types/index.js";
import { ConflictError, NotFoundError, ValidationError } from "../../../../../lib/errors.js";
import { assertSameRequest, hashRequest } from "../../../../../lib/idempotency.js";
import { allocatePurchaseOrderPayments, type AllocationPaymentInput, type AllocationTermInput } from "@erp/shared/purchase/po/payment/payment-allocation";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { notifyAccounts } from "../../../../../lib/notification.js";
import { MUTABLE_ORDERED_PO_STATUSES, PURCHASE_ORDER_PERMISSIONS, derivePurchaseOrderCategory, jakartaDay, makeSlug, stalePurchaseOrder, reallocatePurchaseOrderTerms, round2, assertPurchaseOrderPermission, supplierFromLockedPo, lockPurchaseOrder } from "../../internal/purchase-order.shared.js";
import { startProductionOnFirstPayment } from "../../internal/tracking-auto-start.shared.js";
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
const PAYMENT_TOTAL_GUARD_CODE = "PAYMENT_TOTAL_EXCEEDED";
const PAID_BEFORE_PO_CREATED_MESSAGE = "Tanggal bayar tidak boleh sebelum PO dibuat";

/**
 * BE-SEC-03: the deferred database guard (`purchase_order_payments_total_guard`) raises check_violation (23514) at commit.
 * adapter-pg keeps the SQLSTATE in `cause.originalCode` of the error or of `meta.driverAdapterError`.
 */
export const isPaymentTotalGuardError = (error: unknown): boolean => {
    const seen = new Set<unknown>();
    const visit = (value: unknown): boolean => {
        if (typeof value !== "object" || value === null || seen.has(value)) return false;
        seen.add(value);
        const record = value as Record<string, unknown>;
        const code = record["originalCode"] ?? record["code"];
        const message = record["originalMessage"] ?? record["message"];
        if (code === "23514" && typeof message === "string" && message.includes("exceed its term total")) return true;
        return visit(record["cause"]) || visit(record["meta"]) || visit(record["driverAdapterError"]);
    };
    return visit(error);
};

/** Pure: the guard error becomes 409 `PAYMENT_TOTAL_EXCEEDED`; any other error comes back unchanged. */
export const mapPaymentGuardError = (error: unknown): unknown =>
    isPaymentTotalGuardError(error)
        ? new ConflictError("Total pembayaran melebihi total termin Purchase Order. Muat ulang halaman dan coba lagi", PAYMENT_TOTAL_GUARD_CODE)
        : error;

const rethrowMapped = (error: unknown): never => {
    throw mapPaymentGuardError(error);
};

/**
 * BR3 (N9): a PO with an old `rm_id` line is not found, like a PO that does not exist. It runs after the PO row lock, inside
 * the transaction, so it sees the lines that the lock protects.
 */
const assertItemPo = async (tx: Prisma.TransactionClient, poId: string): Promise<void> => {
    if ((await tx.purchaseOrderItem.count({ where: { po_id: poId, item_id: null } })) > 0) throw new NotFoundError("Purchase Order tidak ditemukan");
};

const isoDay = (value: Date): string => value.toISOString().slice(0, 10);

type StoredTerm = Prisma.PurchaseOrderPaymentTermGetPayload<object>;
type StoredPayment = Prisma.PurchaseOrderPaymentGetPayload<object>;

/** The key of the payment that the record path runs before it exists. */
const PENDING_PAYMENT_KEY = "~new";

const toTermInput = (term: StoredTerm): AllocationTermInput => ({
    key: term.id, planned_amount: term.planned_amount.toFixed(2), planned_amount_idr: term.planned_amount_idr.toFixed(2),
    created_by_payment_key: term.created_by_payment_id,
});

const toPaymentInput = (payment: StoredPayment): AllocationPaymentInput => ({
    id: payment.id, source: payment.source, amount: payment.amount.toFixed(2), paid_on: isoDay(payment.paid_on),
    created_at: payment.created_at.toISOString(), legacy_term_key: payment.legacy_term_id, remainder_choice: payment.remainder_choice,
});

const refuseTerm = (message: string): never => {
    throw new ValidationError(message, undefined, 422, "PAYMENT_TERM_NOT_PAYABLE");
};

const refuseNewTermDue = (message: string): never => {
    throw new ValidationError(message, [{ path: ["new_term_due_date"], message }]);
};

const refuseTermLimit = (): never => {
    const message = `Maksimal ${PURCHASE_ORDER_PAYMENT_TERM_LIMIT} termin pembayaran; pilih Tetap di termin ini`;
    throw new ValidationError(message, [{ path: ["remainder_choice"], message }]);
};

/**
 * po-payment-term BR2, BR5, BR6 (flow.md → Record a payment, steps 2–4). The target is the earliest open term; another
 * `term_slug` is 422. An amount that reaches the target remainder stores `KEEP`. A run with the pending payment says
 * whether the choice needs a new term; that term needs a due date on or after `paidOn`, and the PO must be below the term
 * limit. `terms` are in `sort_order`.
 */
const planPayment = (
    po: { exchange_rate: Prisma.Decimal },
    terms: readonly StoredTerm[],
    payments: readonly StoredPayment[],
    request: { amount: Prisma.Decimal; paidOn: Date; termSlug: string; choice: "KEEP" | "MOVE"; newTermDue: Date | null },
): { choice: "KEEP" | "MOVE"; newTerm: { due: Date; amount: string } | null } => {
    const exchange_rate = po.exchange_rate.toFixed(6);
    const termInputs = terms.map(toTermInput);
    const paymentInputs = payments.map(toPaymentInput);
    const current = allocatePurchaseOrderPayments({ terms: termInputs, payments: paymentInputs, exchange_rate });
    const targetIndex = current.terms.findIndex((term) => !term.closed);
    const namedIndex = terms.findIndex((term) => term.slug === request.termSlug);
    if (namedIndex < 0) refuseTerm("Termin tidak ditemukan");
    if (current.terms[namedIndex]!.closed) refuseTerm(`Termin ${namedIndex + 1} sudah lunas`);
    if (namedIndex !== targetIndex) refuseTerm(`Lunasi Termin ${targetIndex + 1} dulu`);
    const target = current.terms[targetIndex]!;
    const remainder = new Prisma.Decimal(target.amount).sub(target.paid_amount);
    const choice = request.amount.greaterThanOrEqualTo(remainder) ? "KEEP" : request.choice;
    const planned = allocatePurchaseOrderPayments({
        terms: termInputs,
        payments: [...paymentInputs, {
            id: PENDING_PAYMENT_KEY, source: "MANUAL", amount: request.amount.toFixed(2), paid_on: isoDay(request.paidOn),
            legacy_term_key: null, remainder_choice: choice,
        }],
        exchange_rate,
        pending_payment_key: PENDING_PAYMENT_KEY,
    });
    if (planned.new_term === null) return { choice, newTerm: null };
    if (request.newTermDue === null) return refuseNewTermDue("Jatuh tempo termin baru wajib diisi");
    if (terms.length >= PURCHASE_ORDER_PAYMENT_TERM_LIMIT) return refuseTermLimit();
    if (request.newTermDue.getTime() < request.paidOn.getTime()) {
        return refuseNewTermDue("Jatuh tempo termin baru tidak boleh sebelum tanggal bayar");
    }
    return { choice, newTerm: { due: request.newTermDue, amount: planned.new_term.amount } };
};

const manualPaymentOrder = (left: AllocationPaymentInput, right: AllocationPaymentInput): number => {
    if (left.paid_on !== right.paid_on) return left.paid_on < right.paid_on ? -1 : 1;
    if (left.created_at !== right.created_at) return (left.created_at ?? "") < (right.created_at ?? "") ? -1 : 1;
    return left.id === right.id ? 0 : left.id < right.id ? -1 : 1;
};

/**
 * FE F3: the first term that one payment paid into. The allocation runs twice, without the payment and with it, over the
 * payments that sort before it (LEGACY rows and earlier MANUAL rows); the first term whose paid amount differs is the one.
 * A payment that is not active, or that moved no money, gives null.
 */
const firstTouchedTermSlug = async (
    tx: Prisma.TransactionClient,
    po: { id: string; exchange_rate: Prisma.Decimal },
    paymentId: string,
): Promise<string | null> => {
    const terms = await tx.purchaseOrderPaymentTerm.findMany({ where: { po_id: po.id }, orderBy: { sort_order: "asc" } });
    const payments = await tx.purchaseOrderPayment.findMany({ where: { po_id: po.id, status: "ACTIVE" } });
    const inputs = payments.map(toPaymentInput);
    const target = inputs.find((input) => input.id === paymentId);
    if (target === undefined) return null;
    const earlier = inputs.filter((input) => input.id !== paymentId && (input.source === "LEGACY" || manualPaymentOrder(input, target) < 0));
    const termInputs = terms.map(toTermInput);
    const exchange_rate = po.exchange_rate.toFixed(6);
    const without = allocatePurchaseOrderPayments({ terms: termInputs, payments: earlier, exchange_rate });
    const withPayment = allocatePurchaseOrderPayments({ terms: termInputs, payments: [...earlier, target], exchange_rate });
    const index = withPayment.terms.findIndex((term, position) => term.paid_amount !== without.terms[position]?.paid_amount);
    return index < 0 ? null : terms[index]?.slug ?? null;
};

/**
 * BR1–BR11: record one payment. One transaction under the PO row lock (N1, D14): replay check, guards, insert, allocation,
 * payment status, version, change row. The replay of a stored key returns the current detail and writes nothing (S11, AB2).
 */
export const recordPurchaseOrderPayment = async (
    slug: string,
    body: RecordPaymentInput,
    actor: RequestUser,
    actorEmail: string,
): Promise<{ data: ResponsePurchaseOrderDTO; replayed: boolean; started_production: number }> => {
    let replayed = false;
    let startedProduction = 0;
    let recorded: { slug: string; first_term_slug: string | null } | undefined;
    await prisma.$transaction(async (tx) => {
        const po = await lockPurchaseOrder(tx, slug);
        assertPurchaseOrderPermission(actor, supplierFromLockedPo(po), "pay");
        await assertItemPo(tx, po.id);
        const amount = new Prisma.Decimal(body.amount);
        // The business day is the Asia/Jakarta day of the input (BE-SEC-02); a date-only input keeps its day.
        const paidOn = jakartaDay(body.paid_on);
        const note = body.note === undefined || body.note === "" ? null : body.note;
        // BR5, BR6: an absent choice is KEEP; the three new fields are part of the request (S11).
        const requestedChoice = body.remainder_choice ?? "KEEP";
        const newTermDue = body.new_term_due_date === undefined ? null : jakartaDay(body.new_term_due_date);
        const requestHash = hashRequest({
            amount: amount.toFixed(2), paid_on: isoDay(paidOn), note,
            term_slug: body.term_slug, remainder_choice: requestedChoice, new_term_due_date: newTermDue === null ? null : isoDay(newTermDue),
        });
        const existing = await tx.purchaseOrderPayment.findUnique({
            where: { po_id_created_by_idempotency_key: { po_id: po.id, created_by: actorEmail, idempotency_key: body.idempotency_key } },
            select: { slug: true, first_term_slug: true, request_hash: true },
        });
        if (existing) {
            assertSameRequest(existing.request_hash ?? "", requestHash, "IDEMPOTENCY_CONFLICT");
            replayed = true;
            // S11: the stored value, so a replay after a cancel still answers like the first call.
            recorded = { slug: existing.slug, first_term_slug: existing.first_term_slug };
            return;
        }
        if (!MUTABLE_ORDERED_PO_STATUSES.includes(po.status)) throw new ValidationError(NOT_PAYABLE_MESSAGE);
        if (po.version !== body.expected_version) stalePurchaseOrder();
        if (paidOn.getTime() > jakartaDay(new Date()).getTime()) {
            const message = "Tanggal bayar tidak boleh setelah hari ini";
            throw new ValidationError(message, [{ path: ["paid_on"], message }]);
        }
        // A12: the lower bound is the Jakarta day the PO was created in ERP, not the PO date (the PO date can be in a later month).
        if (paidOn.getTime() < jakartaDay(po.created_at).getTime()) {
            throw new ValidationError(PAID_BEFORE_PO_CREATED_MESSAGE, [{ path: ["paid_on"], message: PAID_BEFORE_PO_CREATED_MESSAGE }]);
        }
        const terms = await tx.purchaseOrderPaymentTerm.findMany({ where: { po_id: po.id }, orderBy: { sort_order: "asc" } });
        const payments = await tx.purchaseOrderPayment.findMany({ where: { po_id: po.id, status: "ACTIVE" } });
        const remaining = terms.reduce((sum, term) => sum.add(term.amount), new Prisma.Decimal(0))
            .sub(payments.reduce((sum, payment) => sum.add(payment.amount), new Prisma.Decimal(0)));
        if (amount.greaterThan(remaining)) {
            const message = `Nominal melebihi sisa pembayaran PO (${formatIdMoney(Prisma.Decimal.max(remaining, 0))})`;
            throw new ValidationError(message, [{ path: ["amount"], message }]);
        }
        const plan = planPayment(po, terms, payments, { amount, paidOn, termSlug: body.term_slug, choice: requestedChoice, newTermDue });
        const payment = await tx.purchaseOrderPayment.create({
            data: {
                slug: makeSlug("pay"), po_id: po.id, amount, amount_idr: round2(amount.mul(po.exchange_rate)), paid_on: paidOn, note,
                source: "MANUAL", idempotency_key: body.idempotency_key, request_hash: requestHash, created_by: actorEmail,
                remainder_choice: plan.choice,
            },
        });
        let createdTerm: { slug: string; due_date: string; amount: string } | undefined;
        if (plan.newTerm !== null) {
            // BR6: the created term is outside the plan (planned 0); the reallocation below writes its amount. The PO row
            // lock makes `max + 1` free.
            const slug = makeSlug("pot");
            await tx.purchaseOrderPaymentTerm.create({
                data: {
                    slug, po_id: po.id, sort_order: terms.at(-1)!.sort_order + 1, due_date: plan.newTerm.due,
                    planned_amount: 0, planned_amount_idr: 0, amount: 0, amount_idr: 0, percent_of_total: 0.01,
                    created_by_payment_id: payment.id,
                },
            });
            createdTerm = { slug, due_date: isoDay(plan.newTerm.due), amount: plan.newTerm.amount };
        }
        const { paymentStatus, paidTotal, termTotal } = await reallocatePurchaseOrderTerms(tx, po);
        const updated = await tx.purchaseOrder.updateMany({
            where: { id: po.id, version: po.version },
            data: { payment_status: paymentStatus, version: po.version + 1, updated_by: actorEmail },
        });
        if (updated.count !== 1) stalePurchaseOrder();
        const firstTermSlug = await firstTouchedTermSlug(tx, po, payment.id);
        if (firstTermSlug !== null) await tx.purchaseOrderPayment.update({ where: { id: payment.id }, data: { first_term_slug: firstTermSlug } });
        recorded = { slug: payment.slug, first_term_slug: firstTermSlug };
        await tx.purchaseOrderChange.create({
            data: {
                po_id: po.id, type: "PAYMENT_RECORDED", reason: null, created_by: actorEmail,
                before: { version: po.version, payment_status: po.payment_status },
                after: {
                    version: po.version + 1, payment_slug: payment.slug, amount: amount.toFixed(2), paid_on: paidOn.toISOString().slice(0, 10),
                    payment_status: paymentStatus, paid_total: paidTotal.toFixed(2), term_total: termTotal.toFixed(2),
                    term_slug: body.term_slug, remainder_choice: plan.choice,
                    ...(createdTerm === undefined ? {} : { created_term: createdTerm }),
                },
            },
        });
        // BR15: the first active payment of the PO starts production (a replay returned above; a cancel never calls this).
        if (payments.length === 0) {
            startedProduction = await startProductionOnFirstPayment(tx, { po, payment: { slug: payment.slug, paid_on: paidOn }, actor: { id: actor.id, email: actorEmail } });
        }
        // BR31: one bell notification per eligible account, only for a new payment (a replay returned above). A16: not the actor, nor the act-as target.
        const category = derivePurchaseOrderCategory(supplierFromLockedPo(po));
        await notifyAccounts(tx, {
            type: "PO_PAYMENT_RECORDED", po_id: po.id, source: { payment_id: payment.id }, category,
            required_keys: [PERMISSIONS.purchase.trackingWrite, PERMISSIONS.purchase.trackingRead,PURCHASE_ORDER_PERMISSIONS[category].read],
            excluded_account_ids: actor.act === undefined ? [actor.id] : [actor.id, actor.act.id],
        });
    }, PAYMENT_TX).catch(rethrowMapped);
    const detail = await resolveDetail(slug, actor, false);
    return { data: recorded === undefined ? detail : { ...detail, recorded_payment: recorded }, replayed, started_production: startedProduction };
};

/**
 * BR10: cancel a payment with a note; the terms are recomputed from the remaining active payments. The row stays.
 * S11: the cancel stores its key and the hash of {note, expected_version}. A repeat of that key on the row cancelled with
 * it answers the current detail and writes nothing; another payload under the key is a 409.
 */
export const cancelPurchaseOrderPayment = async (
    slug: string,
    paymentSlug: string,
    body: CancelPaymentInput,
    actor: RequestUser,
    actorEmail: string,
): Promise<{ data: ResponsePurchaseOrderDTO; replayed: boolean }> => {
    let replayed = false;
    await prisma.$transaction(async (tx) => {
        const po = await lockPurchaseOrder(tx, slug);
        assertPurchaseOrderPermission(actor, supplierFromLockedPo(po), "pay");
        await assertItemPo(tx, po.id);
        const requestHash = hashRequest({ note: body.note, expected_version: body.expected_version });
        const payment = await tx.purchaseOrderPayment.findFirst({ where: { slug: paymentSlug, po_id: po.id } });
        // The replay is checked before the PO status and the version: the first cancel moved both (AB2).
        if (payment?.status === "CANCELLED" && payment.cancel_idempotency_key === body.idempotency_key) {
            assertSameRequest(payment.cancel_request_hash ?? "", requestHash, "IDEMPOTENCY_CONFLICT");
            replayed = true;
            return;
        }
        if (!MUTABLE_ORDERED_PO_STATUSES.includes(po.status)) {
            throw new ValidationError("Pembayaran Purchase Order tidak dapat dibatalkan pada status ini");
        }
        if (po.version !== body.expected_version) stalePurchaseOrder();
        if (!payment) throw new NotFoundError("Pembayaran tidak ditemukan");
        if (payment.status === "CANCELLED") {
            throw new ConflictError("Pembayaran sudah dibatalkan", "PAYMENT_ALREADY_CANCELLED");
        }
        // The status guard keeps the write single even if another writer reached the row without the PO lock.
        const cancelled = await tx.purchaseOrderPayment.updateMany({
            where: { id: payment.id, status: "ACTIVE" },
            data: {
                status: "CANCELLED", cancel_note: body.note, cancelled_by: actorEmail, cancelled_at: new Date(),
                cancel_idempotency_key: body.idempotency_key, cancel_request_hash: requestHash,
            },
        });
        if (cancelled.count !== 1) throw new ConflictError("Pembayaran sudah dibatalkan", "PAYMENT_ALREADY_CANCELLED");
        const { paymentStatus, paidTotal, termTotal, removedTerms } = await reallocatePurchaseOrderTerms(tx, po);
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
                    ...(removedTerms.length === 0 ? {} : { removed_terms: removedTerms }),
                },
            },
        });
    }, PAYMENT_TX).catch(rethrowMapped);
    return { data: await resolveDetail(slug, actor, false), replayed };
};

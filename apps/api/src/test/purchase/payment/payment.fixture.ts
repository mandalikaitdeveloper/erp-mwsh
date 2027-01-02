import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import type { PermissionKey } from "@erp/shared/rbac/permissions";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../config/prisma.js";
import type { RequestUser } from "../../../types/index.js";

// Fixture of the Purchase Payment read suites (docs/modules/purchase/payment, T10). It writes PO rows straight into the
// tables, so a test names its amounts, due dates, payments, and invoice documents exactly as the acceptance criteria do.
// Every row carries the prefix `pu5r`, so one cleanup removes it: documents, payments, PO (terms cascade), suppliers.

export const PAYMENT_PREFIX = "pu5r";
const ACTOR = "pu5r-fixture@test.local";

export type PaymentCategory = "FRAGRANCE" | "IMPORT" | "LOCAL";

export const READ_PERMS: PermissionKey[] = [
    PERMISSIONS.purchase.paymentRead,
    PERMISSIONS.purchase.fragranceRead,
    PERMISSIONS.purchase.importRead,
    PERMISSIONS.purchase.localRead,
];

/** A non-system actor with exactly the given permission keys. */
export const paymentActor = (perms: readonly string[], label = "reader"): RequestUser => ({
    id: `${PAYMENT_PREFIX}-${label}`,
    role: "purchasing",
    perms: [...perms],
    email: `${PAYMENT_PREFIX}-${label}@test.local`,
    is_system: false,
});

export const ALL_READER = paymentActor(READ_PERMS, "all");
export const SYSTEM_ACTOR: RequestUser = { id: `${PAYMENT_PREFIX}-system`, role: "system", perms: [], email: ACTOR, is_system: true };

/** A moment inside the given Asia/Jakarta calendar day (noon, so UTC and Jakarta show the same day). */
export const jakartaNoon = (day: string): Date => new Date(`${day}T05:00:00.000Z`);

const dayDate = (value: string): Date => new Date(`${value}T00:00:00.000Z`);

export type SeedTerm = { due: string; amount: number; paid?: number };
export type SeedPayment = { amount: number; paid_on: string; status?: "ACTIVE" | "CANCELLED" };

export type SeedPoOptions = {
    /** Short key: it becomes the PO number and slug (`pu5r-po-<key>`). */
    key: string;
    status?: "DRAFT" | "PENDING_APPROVAL" | "ORDERED" | "PARTIALLY_RECEIVED" | "RECEIVED" | "CANCELLED";
    category?: PaymentCategory;
    /** Supplier key; one supplier per key (default: one per category). */
    supplier?: string;
    supplierName?: string;
    currency?: "IDR" | "USD";
    /** Locked rate of a USD PO; the IDR columns are the amount × rate. */
    rate?: number;
    /** Supplier payable amount in the PO currency. */
    payable: number;
    terms?: readonly SeedTerm[];
    payments?: readonly SeedPayment[];
};

export type SeededPo = { id: string; slug: string; po_number: string; terms: Array<{ slug: string; sort_order: number }> };

const money = (value: number | Prisma.Decimal): Prisma.Decimal => new Prisma.Decimal(value).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

const ensureSupplier = async (key: string, name: string, category: PaymentCategory): Promise<number> => {
    const slug = `${PAYMENT_PREFIX}-sup-${key}`;
    const existing = await prisma.supplier.findUnique({ where: { slug }, select: { id: true } });
    if (existing) return existing.id;
    try {
        const created = await prisma.supplier.create({
            data: {
                code: `${PAYMENT_PREFIX.toUpperCase()}${key}`.slice(0, 15), slug, name,
                source: category === "IMPORT" ? "IMPORT" : "LOCAL", is_fragrance: category === "FRAGRANCE",
                currency: "IDR", updated_by: ACTOR,
            },
            select: { id: true },
        });
        return created.id;
    } catch (error) {
        // Two seeds of one supplier in parallel: the second one reads the row of the first.
        if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") throw error;
        return (await prisma.supplier.findUniqueOrThrow({ where: { slug }, select: { id: true } })).id;
    }
};

export async function seedPo(options: SeedPoOptions): Promise<SeededPo> {
    const category = options.category ?? "LOCAL";
    const supplierKey = options.supplier ?? category.toLowerCase();
    const supplierId = await ensureSupplier(supplierKey, options.supplierName ?? `Supplier ${supplierKey}`, category);
    const rate = new Prisma.Decimal(options.rate ?? 1);
    const currency = options.currency ?? "IDR";
    const payable = money(options.payable);
    const slug = `${PAYMENT_PREFIX}-po-${options.key}`;
    const poNumber = `${PAYMENT_PREFIX.toUpperCase()}-${options.key}`.slice(0, 20);
    const termRows = options.terms ?? [];
    const po = await prisma.purchaseOrder.create({
        data: {
            slug, po_number: poNumber, supplier_id: supplierId, source: "MANUAL", status: options.status ?? "ORDERED", currency,
            exchange_rate: rate, po_date: dayDate("2026-12-01"),
            total_amount: payable, total_amount_idr: money(payable.mul(rate)),
            subtotal_amount: payable, subtotal_amount_idr: money(payable.mul(rate)),
            supplier_payable_amount: payable, supplier_payable_amount_idr: money(payable.mul(rate)),
            created_by: ACTOR, updated_by: ACTOR,
        },
        select: { id: true },
    });
    await prisma.purchaseOrderPaymentTerm.createMany({
        data: termRows.map((term, index) => {
            const amount = money(term.amount);
            const paid = money(term.paid ?? 0);
            const closed = paid.gte(amount);
            return {
                slug: `${slug}-t${index + 1}`, po_id: po.id, sort_order: index + 1, due_date: dayDate(term.due),
                percent_of_total: payable.isZero() ? 0 : money(amount.div(payable).mul(100)),
                amount, amount_idr: money(amount.mul(rate)), planned_amount: amount, planned_amount_idr: money(amount.mul(rate)),
                paid_amount: paid, paid_amount_idr: money(paid.mul(rate)),
                status: closed ? "PAID" as const : "UNPAID" as const, ...(closed ? { paid_at: new Date(), paid_by: ACTOR } : {}),
            };
        }),
    });
    await prisma.purchaseOrderPayment.createMany({
        data: (options.payments ?? []).map((payment, index) => {
            const cancelled = payment.status === "CANCELLED";
            return {
                slug: `${slug}-pay${index + 1}`, po_id: po.id, amount: money(payment.amount), amount_idr: money(money(payment.amount).mul(rate)),
                paid_on: dayDate(payment.paid_on), status: cancelled ? "CANCELLED" as const : "ACTIVE" as const, source: "MANUAL" as const,
                idempotency_key: randomUUID(), created_by: ACTOR, created_at: new Date(`${payment.paid_on}T03:00:00.000Z`),
                ...(cancelled ? { cancelled_at: new Date(), cancelled_by: ACTOR, cancel_note: "Salah input" } : {}),
            };
        }),
    });
    const terms = await prisma.purchaseOrderPaymentTerm.findMany({ where: { po_id: po.id }, orderBy: { sort_order: "asc" }, select: { slug: true, sort_order: true } });
    return { id: po.id, slug, po_number: poNumber, terms };
}

export type SeedDocument = {
    type?: "SUPPLIER_INVOICE" | "PAYMENT_PROOF" | "OTHER";
    /** Invoice fields; omit both for a document saved before the release (A4). */
    invoice?: { number: string; date: string };
    deleted?: boolean;
};

/** One term document row. `termNumber` is the 1-based position of the term. */
export async function seedTermDocument(po: SeededPo, termNumber: number, document: SeedDocument = {}): Promise<string> {
    const term = po.terms.find((row) => row.sort_order === termNumber);
    if (!term) throw new Error(`PO ${po.slug} has no term ${termNumber}`);
    const slug = `${PAYMENT_PREFIX}-doc-${randomUUID()}`;
    const type = document.type ?? "SUPPLIER_INVOICE";
    await prisma.purchaseOrderPaymentTermDocument.create({
        data: {
            slug, po_id: po.id, term_slug: term.slug, document_type: type, title: `Dokumen ${type}`,
            file_key: `${PAYMENT_PREFIX}/${slug}.pdf`, original_name: "doc.pdf", mime_type: "application/pdf", size_bytes: 10,
            uploaded_by: ACTOR,
            ...(document.invoice ? { invoice_number: document.invoice.number, invoice_date: dayDate(document.invoice.date) } : {}),
            ...(document.deleted ? { deleted_at: new Date(), deleted_by: ACTOR, delete_reason: "Salah file" } : {}),
        },
    });
    return slug;
}

export async function cleanupPaymentFixtures(): Promise<void> {
    const suppliers = await prisma.supplier.findMany({ where: { slug: { startsWith: `${PAYMENT_PREFIX}-sup-` } }, select: { id: true } });
    const where = { po: { supplier_id: { in: suppliers.map((row) => row.id) } } };
    await prisma.purchaseOrderPaymentTermDocument.deleteMany({ where });
    // A term that a payment created restricts that payment (po-payment-term BR6, L290).
    await prisma.purchaseOrderPaymentTerm.updateMany({ where, data: { created_by_payment_id: null } });
    await prisma.purchaseOrderPayment.deleteMany({ where });
    await prisma.purchaseOrderSignedDocument.deleteMany({ where: { po: { supplier_id: { in: suppliers.map((row) => row.id) } } } });
    await prisma.purchaseOrder.deleteMany({ where: { supplier_id: { in: suppliers.map((row) => row.id) } } });
    await prisma.supplier.deleteMany({ where: { slug: { startsWith: `${PAYMENT_PREFIX}-sup-` } } });
}

/**
 * The base example of the acceptance criteria (README → Acceptance criteria): PO-A, IDR, payable Rp100.000.000, three terms of
 * 30 %, 40 %, 30 % due 5, 15, and 30 Jan 2027, one payment of Rp30.000.000 on 4 Jan 2027 (term 1 paid).
 */
export const seedPoA = (key = "A", extra: Partial<SeedPoOptions> = {}): Promise<SeededPo> => seedPo({
    key, payable: 100_000_000,
    terms: [
        { due: "2027-01-05", amount: 30_000_000, paid: 30_000_000 },
        { due: "2027-01-15", amount: 40_000_000 },
        { due: "2027-01-30", amount: 30_000_000 },
    ],
    payments: [{ amount: 30_000_000, paid_on: "2027-01-04" }],
    ...extra,
});

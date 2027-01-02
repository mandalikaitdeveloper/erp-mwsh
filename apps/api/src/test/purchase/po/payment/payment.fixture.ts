import { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { legacyRm, legacySupplierMaterial } from "../../../fixtures/legacy-rows.js";
import { approveAndClearChoices, submitCompleteDraft } from "../po-gate.fixture.js";
import { createDraft } from "../../../../modules/application/purchase/po/po.service.js";
import { poItemFixture } from "../po-item.fixture.js";
import type { RequestUser } from "../../../../types/index.js";

// Fixtures for terms that are already paid (termin tracking S1, N5). The term CHECK needs `paid_amount = amount` on a
// PAID term, and the allocation replays the payment rows, so a paid term without a payment row would turn UNPAID at the
// next allocation. These helpers keep both in step. Each one writes what the release migration writes for an old PAID
// term (BR12): a LEGACY payment pinned to the term.

const jakartaDay = (at: Date): Date => {
    const text = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
    return new Date(`${text}T00:00:00.000Z`);
};

/** Mark one term paid in full with its LEGACY payment row, set the PO payment status by amount, and bump the version (the old pay route did). */
export async function payTermFixture(
    poSlug: string,
    termSlug: string,
    actorEmail: string,
    options: { paidAt?: Date; bumpVersion?: boolean } = {},
): Promise<{ version: number; payment_status: "UNPAID" | "PARTIALLY_PAID" | "PAID" }> {
    const paidAt = options.paidAt ?? new Date();
    return prisma.$transaction(async (tx) => {
        const po = await tx.purchaseOrder.findUniqueOrThrow({ where: { slug: poSlug }, select: { id: true, version: true } });
        const term = await tx.purchaseOrderPaymentTerm.findFirstOrThrow({ where: { po_id: po.id, slug: termSlug } });
        await tx.purchaseOrderPaymentTerm.update({
            where: { id: term.id },
            data: { status: "PAID", paid_at: paidAt, paid_by: actorEmail, paid_amount: term.amount, paid_amount_idr: term.amount_idr },
        });
        await tx.purchaseOrderPayment.create({
            data: {
                slug: `pay-fx-${term.slug}`, po_id: po.id, amount: term.amount, amount_idr: term.amount_idr, paid_on: jakartaDay(paidAt),
                source: "LEGACY", legacy_term_id: term.id, created_by: actorEmail, created_at: paidAt,
            },
        });
        const terms = await tx.purchaseOrderPaymentTerm.findMany({ where: { po_id: po.id }, select: { amount: true, paid_amount: true } });
        const paid = terms.reduce((sum, row) => sum.add(row.paid_amount), new Prisma.Decimal(0));
        const total = terms.reduce((sum, row) => sum.add(row.amount), new Prisma.Decimal(0));
        const payment_status = paid.isZero() ? "UNPAID" : paid.gte(total) ? "PAID" : "PARTIALLY_PAID";
        const updated = await tx.purchaseOrder.update({ where: { id: po.id }, data: { payment_status, ...(options.bumpVersion === false ? {} : { version: { increment: 1 } }), updated_by: actorEmail }, select: { version: true } });
        return { version: updated.version, payment_status };
    });
}

/**
 * Mark every term of a PO paid by writing the term columns only, with no payment row and no version change. For a DRAFT
 * fixture that proves the "PAID term on a draft" rules: a draft never allocates, so no payment row is needed.
 */
export async function markTermsPaidFixture(poId: string, actorEmail: string, paidAt: Date = new Date()): Promise<void> {
    const terms = await prisma.purchaseOrderPaymentTerm.findMany({ where: { po_id: poId }, select: { id: true, amount: true, amount_idr: true } });
    await prisma.$transaction(terms.map((term) => prisma.purchaseOrderPaymentTerm.update({
        where: { id: term.id },
        data: { status: "PAID", paid_at: paidAt, paid_by: actorEmail, paid_amount: term.amount, paid_amount_idr: term.amount_idr },
    })));
}

// ---------------------------------------------------------------------------------------------------------------
// A full ORDERED PO whose terms hold chosen amounts, for the payment ledger tests. Everything is named by a prefix, so one
// cleanup removes it.

export const PAYMENT_FIXTURE_ACTOR = "po-payment@test.local";
export const paymentFixtureSystem: RequestUser = { id: "po-payment-system", role: "superadmin", perms: [], is_system: true, email: PAYMENT_FIXTURE_ACTOR };

export type PaymentPoFixture = {
    slug: string;
    id: string;
    version: number;
    terms: Array<{ id: string; slug: string; sort_order: number; due_date: Date }>;
};

const DEFAULT_PO_DATE = "2026-01-05";
const DEFAULT_DUE_DATES = ["2026-11-01", "2026-12-01", "2027-01-01", "2027-02-01"] as const;
export const dayOf = (value: string): Date => new Date(`${value}T00:00:00.000Z`);
/** Today in Jakarta, as a calendar day (the day a payment is recorded). */
export const todayFixture = (): Date => jakartaDay(new Date());

export async function cleanupPaymentFixtures(prefix: string): Promise<void> {
    const supplier = await prisma.supplier.findFirst({ where: { slug: `${prefix}-supplier` }, select: { id: true } });
    if (supplier) {
        const where = { po: { supplier_id: supplier.id } };
        // Notifications restrict their payment and PO: delete them first (L290).
        await prisma.notification.deleteMany({ where });
        // The first payment starts production (termin-tracking S2): its rows and change rows restrict the PO and item deletes.
        await prisma.purchaseTrackingChange.deleteMany({ where });
        await prisma.purchaseTrackingProductionBatch.deleteMany({ where });
        await prisma.purchaseTrackingProduction.deleteMany({ where });
        // A term that a payment created restricts that payment (po-payment-term BR6, L290).
        await prisma.purchaseOrderPaymentTerm.updateMany({ where, data: { created_by_payment_id: null } });
        await prisma.purchaseOrderPayment.deleteMany({ where });
        await prisma.purchaseOrderPaymentTermDocument.deleteMany({ where });
        await prisma.purchaseTrackingPoEta.deleteMany({ where });
        await prisma.purchaseOrderChange.deleteMany({ where });
        await prisma.purchaseOrderDecisionRequest.deleteMany({ where: { po_id: { in: (await prisma.purchaseOrder.findMany({ where: { supplier_id: supplier.id }, select: { id: true } })).map((row) => row.id) } } });
        await prisma.purchaseApprovalCorrection.deleteMany({ where: { approval: { purchase_order: { supplier_id: supplier.id } } } });
        await prisma.purchaseApproval.deleteMany({ where: { purchase_order: { supplier_id: supplier.id } } });
        await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po: { supplier_id: supplier.id } } } });
        await prisma.purchaseOrderItem.deleteMany({ where: { po: { supplier_id: supplier.id } } });
        await prisma.purchaseOrderSignedDocument.deleteMany({ where: { po: { supplier_id: supplier.id } } });
        await prisma.purchaseOrderRevision.deleteMany({ where: { po: { supplier_id: supplier.id } } });
        await prisma.purchaseOrder.deleteMany({ where: { supplier_id: supplier.id } });
        await legacySupplierMaterial.deleteMany({ where: { supplier_id: supplier.id } });
        await prisma.itemSupplier.deleteMany({ where: { supplier_id: supplier.id } });
        await prisma.supplier.delete({ where: { id: supplier.id } });
    }
    // The item of this prefix only: a suite runs several prefixes (`<prefix>-imp`, `<prefix>-b`), and a prefix cleanup of the item
    // fixture would delete the items of the others while their POs still exist. Its unit and category rows are shared and stay.
    await prisma.item.deleteMany({ where: { sku: `${prefix}-rm` } });
    await legacyRm.deleteMany({ where: { id: `rm-${prefix}` } });
    await prisma.warehouse.deleteMany({ where: { slug: `${prefix}-wh` } });
}

// ---------------------------------------------------------------------------------------------------------------
// Bell recipients (BR31): accounts whose role holds chosen permission keys. Each gets its own division, because a Role is
// unique per (division, position). Everything is named by the prefix, so one cleanup removes it.

export type RecipientOptions = {
    status?: "ACTIVE" | "SUSPENDED" | "PENDING";
    /** Create the user row; `deleted` soft-deletes it. Without it the account has no user row. */
    user?: "active" | "deleted";
    /** Use the first system Position instead of a plain one. */
    system?: boolean;
};

export async function seedRecipientAccount(prefix: string, name: string, permissions: readonly string[], options: RecipientOptions = {}): Promise<{ id: string; email: string }> {
    const position = options.system === true
        ? await prisma.position.findFirstOrThrow({ where: { is_system: true } })
        : await prisma.position.findUniqueOrThrow({ where: { slug: "staff" } });
    const division = await prisma.division.create({ data: { name: `${prefix} ${name}`, slug: `${prefix}-div-${name}` } });
    const role = await prisma.role.create({ data: { slug: `${prefix}-role-${name}`, division_id: division.id, position_id: position.id, permissions: [...permissions] } });
    const email = `${prefix}-${name}@test.local`;
    const account = await prisma.account.create({
        data: {
            email, password: "dummy-not-used-in-token-tests", status: options.status ?? "ACTIVE", role_id: role.id,
            ...(options.user === undefined ? {} : { user: { create: { first_name: name, ...(options.user === "deleted" ? { deleted_at: new Date() } : {}) } } }),
        },
        select: { id: true },
    });
    return { id: account.id, email };
}

export async function cleanupRecipientAccounts(prefix: string): Promise<void> {
    // Accounts cascade to their notifications and users.
    await prisma.account.deleteMany({ where: { email: { startsWith: `${prefix}-` } } });
    await prisma.role.deleteMany({ where: { slug: { startsWith: `${prefix}-role-` } } });
    await prisma.division.deleteMany({ where: { slug: { startsWith: `${prefix}-div-` } } });
}

/**
 * Seed one ORDERED PO. `amounts` are the term amounts (PO currency); the PO payable equals their sum. `rate` makes the PO a
 * USD PO with that locked rate (term IDR = round2(amount × rate)). `source` picks the PO category: LOCAL or IMPORT.
 */
export async function seedPaymentPo(
    prefix: string,
    options: { amounts?: readonly number[]; rate?: string; source?: "LOCAL" | "IMPORT"; dueDates?: readonly string[]; poDate?: string; createdOn?: string } = {},
): Promise<PaymentPoFixture> {
    await cleanupPaymentFixtures(prefix);
    const amounts = options.amounts ?? [1000, 1000, 1000];
    const total = amounts.reduce((sum, value) => sum.add(value), new Prisma.Decimal(0)).toNumber();
    // S4-1 (BR3, BR12): the PO line names an item; the master price is the `item_suppliers` row of the supplier (T9 fixture).
    const items = poItemFixture(prefix);
    const supplier = await prisma.supplier.create({ data: { code: prefix.toUpperCase().slice(0, 20), slug: `${prefix}-supplier`, name: `${prefix} supplier`, source: options.source ?? "LOCAL", currency: "IDR", updated_by: PAYMENT_FIXTURE_ACTOR } });
    const item = await items.createItem(`${prefix}-rm`);
    await items.linkSupplier(item.id, supplier.id, total);
    const warehouse = await prisma.warehouse.create({ data: { slug: `${prefix}-wh`, name: `${prefix} WH`, type: ["RAW_MATERIAL"], updated_by: PAYMENT_FIXTURE_ACTOR } });
    // A fixed past PO date and creation day, so tests can pay on today or on fixed past days.
    const poDate = dayOf(options.poDate ?? DEFAULT_PO_DATE);
    const percent = (index: number): number => (index === amounts.length - 1 ? Number((100 - Number((100 / amounts.length).toFixed(2)) * (amounts.length - 1)).toFixed(2)) : Number((100 / amounts.length).toFixed(2)));
    const draft = await createDraft({
        supplier_slug: `${prefix}-supplier`, po_date: poDate,
        items: [items.itemLine(item, { ordered_qty: 1, manual_qty: 1, unit_price: total, allocations: [] })],
        payment_terms: amounts.map((_, index) => ({ percent_of_total: percent(index), due_date: dayOf(options.dueDates?.[index] ?? DEFAULT_DUE_DATES[index] ?? "2027-06-01") })),
    }, paymentFixtureSystem, undefined, PAYMENT_FIXTURE_ACTOR);
    // A12: the payment date may not be before the Jakarta day the PO was created. Back-date `created_at` so tests can pay on fixed past days.
    const createdAt = new Date(`${options.createdOn ?? DEFAULT_PO_DATE}T10:00:00+07:00`);
    await prisma.purchaseOrder.update({ where: { slug: draft.slug }, data: { destination_warehouse_id: warehouse.id, created_at: createdAt } });
    const submitted = await submitCompleteDraft(draft.slug, { expected_version: draft.version }, paymentFixtureSystem, PAYMENT_FIXTURE_ACTOR);
    await approveAndClearChoices(draft.slug, { expected_version: submitted.version }, paymentFixtureSystem, `${PAYMENT_FIXTURE_ACTOR}.approver`);
    const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: draft.slug }, select: { id: true, version: true } });
    const rate = new Prisma.Decimal(options.rate ?? 1);
    if (options.rate !== undefined) await prisma.purchaseOrder.update({ where: { id: po.id }, data: { currency: "USD", exchange_rate: rate } });
    const terms = await prisma.purchaseOrderPaymentTerm.findMany({ where: { po_id: po.id }, orderBy: { sort_order: "asc" } });
    // Rewrite the term amounts to the chosen values (the planned and the current amount start equal, nothing paid).
    await prisma.$transaction(terms.map((term, index) => {
        const amount = new Prisma.Decimal(amounts[index]!);
        const idr = amount.mul(rate).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
        return prisma.purchaseOrderPaymentTerm.update({
            where: { id: term.id },
            data: { amount, amount_idr: idr, planned_amount: amount, planned_amount_idr: idr, percent_of_total: new Prisma.Decimal(percent(index)) },
        });
    }));
    return { slug: draft.slug, id: po.id, version: po.version, terms: terms.map((term) => ({ id: term.id, slug: term.slug, sort_order: term.sort_order, due_date: term.due_date })) };
}

/** The slug of the earliest open term of a PO: the target that a new payment names (po-payment-term BR2). */
export async function openTermSlug(poId: string): Promise<string> {
    const terms = await prisma.purchaseOrderPaymentTerm.findMany({ where: { po_id: poId }, orderBy: { sort_order: "asc" }, select: { slug: true, status: true } });
    // A fully paid PO has no open term: name the last one, so the request still reaches the server guards.
    return (terms.find((term) => term.status === "UNPAID") ?? terms.at(-1)!).slug;
}

export type TermRow ={ amount: string; paid: string; status: "PAID" | "UNPAID"; idr: string; paid_idr: string };

/** The term table of a PO as plain strings, in `sort_order`. */
export async function readTerms(poId: string): Promise<TermRow[]> {
    const rows = await prisma.purchaseOrderPaymentTerm.findMany({ where: { po_id: poId }, orderBy: { sort_order: "asc" } });
    return rows.map((row) => ({ amount: row.amount.toFixed(2), paid: row.paid_amount.toFixed(2), status: row.status, idr: row.amount_idr.toFixed(2), paid_idr: row.paid_amount_idr.toFixed(2) }));
}

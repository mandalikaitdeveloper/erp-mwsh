import prisma from "../../../../config/prisma.js";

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
        const paid = terms.reduce((sum, row) => sum + row.paid_amount.toNumber(), 0);
        const total = terms.reduce((sum, row) => sum + row.amount.toNumber(), 0);
        const payment_status = paid === 0 ? "UNPAID" : paid >= total ? "PAID" : "PARTIALLY_PAID";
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

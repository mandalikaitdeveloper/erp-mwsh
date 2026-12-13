import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { update as updateChargeCategory } from "../../../../modules/application/master/charge-category/charge-category.service.js";
import { detail } from "../../../../modules/application/purchase/po/po.service.js";
import { discountExceeds, makeDiscountFixture } from "../po-discount.fixture.js";
import { payTermFixture } from "../payment/payment.fixture.js";

// T7: amend with a discount. README AC5 (amend), AC11, AC12, AC29, AC30, AB5, BR8, BR9, BR11a.
const fx = makeDiscountFixture("pda");

beforeEach(fx.setup);
afterAll(fx.cleanup);

const money = (value: { toFixed: (digits: number) => string }) => value.toFixed(2);
const categoryId = async (slug: string) => (await prisma.purchaseChargeCategory.findUniqueOrThrow({ where: { slug }, select: { id: true } })).id;

/** An ORDERED PO whose "Diskon" row was saved while the master was LANDED_COST; the master is now DISCOUNT (AB5 path). */
async function legacyDiscountPo(extra: Record<string, unknown> = {}) {
    await fx.setMaster(fx.slugs.discount, "LANDED_COST", "SUPPLIER");
    const ordered = await fx.orderedPo({ charges: [fx.discount(100_000)], ...extra });
    await updateChargeCategory(await categoryId(fx.slugs.discount), { treatment: "DISCOUNT", billed_by: "SUPPLIER" }, "accounting@test.local");
    return ordered;
}

describe("AB5 / AC11: a master reclassification changes no ordered PO", () => {
    test("after the master edit the stored totals stay; an amend without charges keeps the LANDED_COST snapshot and the row still adds", async () => {
        const ordered = await legacyDiscountPo();
        const afterMasterEdit = await fx.stored(ordered.slug);
        expect([afterMasterEdit.version, money(afterMasterEdit.total_amount), afterMasterEdit.charges.map((charge) => charge.treatment)])
            .toEqual([ordered.version, "1100000.00", ["LANDED_COST"]]);
        const item = (await detail(ordered.slug, fx.system)).items?.[0];

        await fx.amend(ordered.slug, ordered.version, { items: [{ item_slug: item?.slug, unit_price: 1200 }], payment_terms: [] });
        const amended = await detail(ordered.slug, fx.system);

        expect(amended.charges?.map((charge) => [charge.treatment, charge.amount])).toEqual([["LANDED_COST", 100_000]]);
        expect([amended.subtotal_amount, amended.total_amount, amended.supplier_payable_amount]).toEqual([1_200_000, 1_300_000, 1_300_000]);
        expect(amended.charge_discount).toBeUndefined();
    });
});

describe("AC12: an amend that sends its charges takes the DISCOUNT pair", () => {
    test("the snapshot is DISCOUNT, the total goes down, and the AMENDED row holds the treatment before and after", async () => {
        const ordered = await legacyDiscountPo();

        await fx.amend(ordered.slug, ordered.version, { charges: [fx.discount(100_000)] });
        const amended = await detail(ordered.slug, fx.system);

        expect(amended.charges?.map((charge) => [charge.treatment, charge.billed_by, charge.amount])).toEqual([["DISCOUNT", "SUPPLIER", 100_000]]);
        expect([amended.total_amount, amended.supplier_payable_amount]).toEqual([900_000, 900_000]);
        expect(amended.charge_discount).toEqual({ amount: 100_000, amount_idr: 100_000 });
        const change = await prisma.purchaseOrderChange.findFirstOrThrow({ where: { po: { slug: ordered.slug }, type: "AMENDED" } });
        const side = (value: unknown) => (value as { charges?: Array<{ treatment: string }> }).charges?.map((charge) => charge.treatment);
        expect([side(change.before), side(change.after)]).toEqual([["LANDED_COST"], ["DISCOUNT"]]);
    });
});

describe("AC5: an amend with a discount above the subtotal", () => {
    test("is 422 PO_DISCOUNT_EXCEEDS_SUBTOTAL and nothing is written", async () => {
        const ordered = await fx.orderedPo({ charges: [fx.discount(100_000)] });

        await expect(fx.amend(ordered.slug, ordered.version, { charges: [fx.discount(1_000_000.01)] })).rejects.toMatchObject(discountExceeds);

        const po = await fx.stored(ordered.slug);
        expect([po.version, money(po.total_amount), po.charges.map((charge) => money(charge.amount))]).toEqual([ordered.version, "900000.00", ["100000.00"]]);
        expect(await prisma.purchaseOrderChange.count({ where: { po_id: po.id, type: "AMENDED" } })).toBe(0);
    });
});

describe("BR11a: paid terms on an amend that lowers the payable", () => {
    async function paidTermsPo(paidAmount: number) {
        const ordered = await legacyDiscountPo({ payment_terms: fx.terms(50, 50) });
        const terms = await prisma.purchaseOrderPaymentTerm.findMany({ where: { po: { slug: ordered.slug } }, orderBy: { sort_order: "asc" } });
        const [first, second] = terms;
        if (!first || !second) throw new Error("fixture: two terms expected");
        await prisma.purchaseOrderPaymentTerm.update({ where: { id: first.id }, data: { amount: paidAmount, amount_idr: paidAmount } });
        await payTermFixture(ordered.slug, first.slug, fx.actor, { bumpVersion: false });
        await prisma.purchaseOrderPaymentTerm.update({ where: { id: second.id }, data: { amount: 1_100_000 - paidAmount, amount_idr: 1_100_000 - paidAmount } });
        await prisma.purchaseOrder.update({ where: { slug: ordered.slug }, data: { payment_status: "PARTIALLY_PAID" } });
        const body = {
            charges: [fx.discount(100_000)],
            payment_terms: [
                { slug: first.slug, amount: paidAmount, due_date: first.due_date },
                { slug: second.slug, amount: 1_100_000 - paidAmount, due_date: second.due_date },
            ],
        };
        return { ordered, body };
    }

    test("AC29: the paid term stays 550,000 and the unpaid term takes 350,000", async () => {
        const { ordered, body } = await paidTermsPo(550_000);

        await fx.amend(ordered.slug, ordered.version, body);
        const amended = await detail(ordered.slug, fx.system);

        expect(amended.supplier_payable_amount).toBe(900_000);
        expect(amended.payment_terms?.map((term) => [term.status, term.amount])).toEqual([["PAID", 550_000], ["UNPAID", 350_000]]);
    });

    test("AC30: a paid term of 950,000 above the new payable is 400 AMEND_TOTAL_BELOW_PAID and nothing is written", async () => {
        const { ordered, body } = await paidTermsPo(950_000);

        await expect(fx.amend(ordered.slug, ordered.version, body)).rejects.toMatchObject({ statusCode: 400, code: "AMEND_TOTAL_BELOW_PAID" });

        const po = await fx.stored(ordered.slug);
        expect([po.version, money(po.supplier_payable_amount), po.charges.map((charge) => charge.treatment)]).toEqual([ordered.version, "1100000.00", ["LANDED_COST"]]);
        expect(po.payment_terms.map((term) => [term.status, money(term.amount)])).toEqual([["PAID", "950000.00"], ["UNPAID", "150000.00"]]);
    });
});

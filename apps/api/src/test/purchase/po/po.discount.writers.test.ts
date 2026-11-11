import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { discountExceeds, makeDiscountFixture } from "./po-discount.fixture.js";

// T5: the draft writers (create, replace, financials) with a discount charge.
// README AC5, AC8, AC10, AC23, AC24, AB3, BR8, BR10 (docs/modules/purchase/po-discount/README.md).
const fx = makeDiscountFixture("pdw");

beforeEach(fx.setup);
afterAll(fx.cleanup);

const money = (value: { toFixed: (digits: number) => string }) => value.toFixed(2);

describe("AC5 / AB3: discount above the subtotal", () => {
    test("draft create is 422 PO_DISCOUNT_EXCEEDS_SUBTOTAL and writes no PO", async () => {
        await expect(fx.create({ charges: [fx.discount(1_000_000.01)] })).rejects.toMatchObject(discountExceeds);

        expect(await prisma.purchaseOrder.count({ where: { supplier: { code: fx.code } } })).toBe(0);
    });

    test("draft replace is 422 and the stored PO is unchanged", async () => {
        const draft = await fx.create({ charges: [fx.discount(100_000)] });

        await expect(fx.replace(draft.slug, 1, { charges: [fx.discount(600_000)] }, 500)).rejects.toMatchObject(discountExceeds);

        const po = await fx.stored(draft.slug);
        expect([po.version, money(po.subtotal_amount), money(po.total_amount)]).toEqual([1, "1000000.00", "900000.00"]);
        expect(po.charges.map((charge) => money(charge.amount))).toEqual(["100000.00"]);
    });

    test("financials edit is 422 and the stored charges and totals are unchanged", async () => {
        const draft = await fx.create();

        await expect(fx.financials(draft.slug, 1, { charges: [fx.discount(700_000), fx.discount(300_000.01)] })).rejects.toMatchObject(discountExceeds);

        const po = await fx.stored(draft.slug);
        expect([po.version, money(po.total_amount), po.charges.length]).toEqual([1, "1000000.00", 0]);
    });

    test("AC6: a discount equal to the subtotal saves with net goods 0", async () => {
        const draft = await fx.create({ charges: [fx.discount(1_000_000)] });

        expect([draft.total_amount, draft.supplier_payable_amount]).toEqual([0, 0]);
    });
});

describe("AC1–AC4, AC8: stored totals", () => {
    test("create stores a positive DISCOUNT row and the BR5 totals", async () => {
        const draft = await fx.create({ charges: [fx.discount(100_000), fx.vat, fx.thirdParty(50_000)] });

        const po = await fx.stored(draft.slug);
        expect(po.charges.map((charge) => [charge.treatment, charge.billed_by, money(charge.amount), money(charge.amount_idr)])).toEqual([
            ["DISCOUNT", "SUPPLIER", "100000.00", "100000.00"],
            ["INPUT_VAT", "SUPPLIER", "99000.00", "99000.00"],
            ["LANDED_COST", "THIRD_PARTY", "50000.00", "50000.00"],
        ]);
        expect([money(po.total_amount), money(po.supplier_payable_amount)]).toEqual(["1049000.00", "999000.00"]);
    });

    test("AC8: two payment terms sum to the supplier payable", async () => {
        const draft = await fx.create({ charges: [fx.discountPercent(10)], payment_terms: fx.terms(40, 60) });

        const po = await fx.stored(draft.slug);
        expect(po.payment_terms.map((term) => money(term.amount))).toEqual(["360000.00", "540000.00"]);
        expect(money(po.supplier_payable_amount)).toBe("900000.00");
    });

    test("financials adds a discount and the terms follow the new payable", async () => {
        const draft = await fx.create({ payment_terms: fx.terms(100) });

        const saved = await fx.financials(draft.slug, 1, { charges: [fx.discount(250_000)] });

        expect([saved.total_amount, saved.supplier_payable_amount]).toEqual([750_000, 750_000]);
        expect(saved.payment_terms?.map((term) => term.amount)).toEqual([750_000]);
        expect(saved.charge_discount).toEqual({ amount: 250_000, amount_idr: 250_000 });
    });
});

describe("BR8: the snapshot pair on a charge write", () => {
    test("AC10: a LANDED_COST snapshot takes DISCOUNT when the master is now DISCOUNT, and the total goes down", async () => {
        await fx.setMaster(fx.slugs.discount, "LANDED_COST", "SUPPLIER");
        const draft = await fx.create({ charges: [fx.discount(100_000)] });
        expect(draft.total_amount).toBe(1_100_000);
        await fx.setMaster(fx.slugs.discount, "DISCOUNT", "SUPPLIER");

        const replaced = await fx.replace(draft.slug, 1, { charges: [fx.discount(100_000)] });

        expect(replaced.charges?.map((charge) => charge.treatment)).toEqual(["DISCOUNT"]);
        expect(replaced.total_amount).toBe(900_000);
    });

    test("AC23: a LANDED_COST + THIRD_PARTY snapshot takes DISCOUNT + SUPPLIER, and the supplier payable goes down", async () => {
        await fx.setMaster(fx.slugs.discount, "LANDED_COST", "THIRD_PARTY");
        const draft = await fx.create({ charges: [fx.discount(100_000)] });
        expect(draft.supplier_payable_amount).toBe(1_000_000);
        await fx.setMaster(fx.slugs.discount, "DISCOUNT", "SUPPLIER");

        const saved = await fx.financials(draft.slug, 1, { charges: [fx.discount(100_000)] });

        expect(saved.charges?.map((charge) => [charge.treatment, charge.billed_by])).toEqual([["DISCOUNT", "SUPPLIER"]]);
        expect([saved.supplier_payable_amount, saved.charge_breakdown?.third_party.amount, saved.total_amount]).toEqual([900_000, 0, 900_000]);
    });

    test("AC24: a DISCOUNT snapshot takes the master pair when the master is now LANDED_COST, and the row adds", async () => {
        const draft = await fx.create({ charges: [fx.discount(100_000)] });
        await fx.setMaster(fx.slugs.discount, "LANDED_COST", "THIRD_PARTY");

        const saved = await fx.financials(draft.slug, 1, { charges: [fx.discount(100_000)] });

        expect(saved.charges?.map((charge) => [charge.treatment, charge.billed_by])).toEqual([["LANDED_COST", "THIRD_PARTY"]]);
        expect([saved.total_amount, saved.supplier_payable_amount]).toEqual([1_100_000, 1_000_000]);
        expect(saved.charge_discount).toBeUndefined();
    });

    test("a snapshot pair that is not DISCOUNT on either side stays as it is", async () => {
        const draft = await fx.create({ charges: [fx.vat] });
        await fx.setMaster(fx.slugs.vat, "PERIOD_EXPENSE", "SUPPLIER");

        const saved = await fx.financials(draft.slug, 1, { charges: [fx.vat] });

        expect(saved.charges?.map((charge) => charge.treatment)).toEqual(["INPUT_VAT"]);
    });
});

describe("BR10: a discount row is a charge for the charge-choice rule", () => {
    const conflict = { statusCode: 422, code: "PO_CHARGE_CHOICE_CONFLICT" };

    test("draft save with no_additional_charges = true and a discount is 422", async () => {
        await expect(fx.create({ no_additional_charges: true, charges: [fx.discount(100_000)] })).rejects.toMatchObject(conflict);
    });

    test("financials edit of a no_additional_charges draft with a discount is 422", async () => {
        const draft = await fx.create({ no_additional_charges: true });

        await expect(fx.financials(draft.slug, 1, { charges: [fx.discount(100_000)] })).rejects.toMatchObject(conflict);

        expect((await fx.stored(draft.slug)).charges).toHaveLength(0);
    });
});

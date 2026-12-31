import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { previewSupplierChange } from "../../../../modules/application/purchase/po/supplier-change/supplier-change.service.js";
import { existing, moveLinesFixture, previewOf, type MoveLine, type SupplierRef, type Target } from "./supplier-change.lines.fixture.js";

// draft-move-panel T9 (N3; README BR4–BR13): the preview of a request with a quantity per line. The write runs the same plan (T10).

const f = moveLinesFixture("SPP-", "spp-actor");
beforeAll(f.cleanup);
afterEach(f.cleanup);
afterAll(f.cleanup);

const preview = (slug: string, supplier: SupplierRef, lines: MoveLine[], target?: Target) => previewSupplierChange(slug, previewOf(supplier, lines, target), f.actor);
const causes = (rows: ReadonlyArray<{ cause: string }>): string[] => rows.map((row) => row.cause);

describe("a part of a quantity (BR4, BR10)", () => {
    test("AC4: 3,000 Box UK S to supplier B: both totals, the moved quantity, and no write", async () => {
        const scene = await f.seedDraftA();
        const before = await f.snapshot();

        const result = await preview(scene.slug, scene.b, [{ line_slug: scene.lineS.slug, quantity: 3000 }]);

        expect(result.blockers).toEqual([]);
        expect(result.warnings).toEqual([]);
        expect(result.drafts).toMatchObject([
            { slug: scene.slug, total_before: 10_000_000, total_after: 7_000_000 },
            { slug: null, label: "Draft baru", total_before: null, total_after: 2_700_000, currency_after: "IDR" },
        ]);
        expect(result.lines).toEqual([{
            line_slug: scene.lineS.slug, item_name: "Box UK S", ordered_qty: 3000, unit_price_before: 1000, unit_price_after: 900, line_total_after: 2_700_000,
            work_order_ids: [scene.woS], priority: "PRIORITY",
        }]);
        expect(await f.snapshot()).toEqual(before);
    });

    test("AC5: more than the line quantity is the cause QUANTITY_MISMATCH with both quantities", async () => {
        const scene = await f.seedDraftA();

        const result = await preview(scene.slug, scene.b, [{ line_slug: scene.lineS.slug, quantity: 7500 }]);

        expect(result.blockers).toEqual([expect.objectContaining({
            cause: "QUANTITY_MISMATCH", item_slugs: [scene.lineS.slug], details: { item_name: "Box UK S", quantity: 7500, original_quantity: 7000, unit: expect.any(String) },
        })]);
        expect(result.drafts[0]).toMatchObject({ total_before: 10_000_000, total_after: 10_000_000 });
    });

    test("an unknown line answers 400 on its row", async () => {
        const scene = await f.seedDraftA();
        await expect(preview(scene.slug, scene.b, [{ line_slug: scene.lineS.slug, quantity: 1 }, { line_slug: "tidak-ada", quantity: 1 }]))
            .rejects.toMatchObject({ statusCode: 400, details: [{ path: ["lines", 1, "line_slug"] }] });
    });

    test("a quantity that the item unit does not allow answers 400 on its cell", async () => {
        const scene = await f.seedDraftA();
        // 1 line unit = 1/3 item unit: 1 has no exact value with 2 decimals.
        await prisma.purchaseOrderItem.update({ where: { id: scene.lineS.id }, data: { item_unit_ratio_n: 1, item_unit_ratio_d: 3 } });
        await expect(preview(scene.slug, scene.b, [{ line_slug: scene.lineS.slug, quantity: 1 }])).rejects.toMatchObject({ statusCode: 400, details: [{ path: ["lines", 0, "quantity"] }] });
    });
});

describe("the current supplier (BR5, BR6, BR7, BR10)", () => {
    test("AC7: the moved line keeps its price, without a supplier link and with an inactive supplier", async () => {
        const scene = await f.seedDraftA();
        await prisma.itemSupplier.deleteMany({ where: { item_id: scene.boxL.id } });
        await prisma.supplier.update({ where: { id: scene.a.id }, data: { deleted_at: new Date() } });

        const result = await preview(scene.slug, scene.a, [{ line_slug: scene.lineL.slug, quantity: 2000 }]);

        expect(result.blockers).toEqual([]);
        expect(result.warnings).toEqual([]);
        expect(result.drafts).toMatchObject([{ slug: scene.slug, total_after: 7_000_000 }, { slug: null, total_after: 3_000_000 }]);
        expect(result.lines).toMatchObject([{ unit_price_before: 1500, unit_price_after: 1500 }]);
    });

    test("the currency and the rate of the draft stay, also when the supplier currency changed", async () => {
        const scene = await f.seedDraftA("manual");
        await prisma.purchaseOrder.update({ where: { id: scene.draft.id }, data: { currency: "USD", exchange_rate: 16_000 } });
        const twin = await f.makeDraft(scene.a, "dpo-usd", { currency: "USD", rate: 15_000 });
        await f.makeDraft(scene.a, "dpo-idr");

        const result = await preview(scene.slug, scene.a, [{ line_slug: scene.lineL.slug, quantity: 500 }]);

        expect(result.drafts[1]).toMatchObject({ currency_after: "USD" });
        expect(result.targets.map((row) => row.slug)).toEqual([twin.slug]);
    });

    test("AC8: 500 Box UK L into DPO-B joins its line at the price of that line", async () => {
        const scene = await f.seedDraftA("manual");
        const draftB = await f.makeDraft(scene.a, "dpo-b");
        await f.addLine(draftB, scene.boxL, "Box UK L", 1000, 1600, null);
        await f.settle(draftB);

        const result = await preview(scene.slug, scene.a, [{ line_slug: scene.lineL.slug, quantity: 500 }], existing(draftB));

        expect(result.blockers).toEqual([]);
        expect(result.drafts).toMatchObject([{ slug: scene.slug, total_after: 9_250_000 }, { slug: draftB.slug, total_before: 1_600_000, total_after: 2_400_000 }]);
        expect(result.lines).toMatchObject([{ line_slug: scene.lineL.slug, ordered_qty: 500, unit_price_before: 1500, unit_price_after: 1600, line_total_after: 800_000 }]);
        // The origin is never a destination of its own lines.
        expect(result.targets).toEqual([{ slug: draftB.slug, label: draftB.slug, version: 1, blocked_cause: null }]);
    });

    test("AC9: a draft with the same item of another WO shows its cause", async () => {
        const scene = await f.seedDraftA();
        const other = await f.makeDraft(scene.a, "dpo-b");
        await f.addLine(other, scene.boxS, "Box UK S", 100, 1000, { woId: await f.makeWorkOrder(scene.boxS.id, 100, "DISCONTINUE"), signOffId: scene.signOffId });
        await f.settle(other);

        const result = await preview(scene.slug, scene.a, [{ line_slug: scene.lineS.slug, quantity: 3000 }]);

        expect(result.targets).toEqual([{ slug: other.slug, label: other.slug, version: 1, blocked_cause: "SAME_ITEM_OTHER_WO" }]);
        expect(result.blockers).toEqual([]);
    });

    test("AC10: every line in full is refused with NOTHING_LEFT_IN_ORIGIN; one unit less is not", async () => {
        const scene = await f.seedDraftA();
        const all = (quantity: number): MoveLine[] => [{ line_slug: scene.lineS.slug, quantity: 7000 }, { line_slug: scene.lineL.slug, quantity }];

        const refused = await preview(scene.slug, scene.a, all(2000));
        const allowed = await preview(scene.slug, scene.a, all(1999));

        expect(refused.blockers).toEqual([{ cause: "NOTHING_LEFT_IN_ORIGIN", owners: ["PURCHASE_STAFF"], action: "KEEP_QUANTITY_IN_ORIGIN", item_slugs: [], details: null }]);
        expect(allowed.blockers).toEqual([]);
        expect(allowed.drafts[0]).toMatchObject({ total_after: 1500 });
    });

    test("without lines the current supplier stays 400 on supplier_slug (PU2)", async () => {
        const scene = await f.seedDraftA();
        await expect(previewSupplierChange(scene.slug, { expected_version: 1, supplier_slug: scene.a.slug, line_slugs: [scene.lineS.slug] }, f.actor))
            .rejects.toMatchObject({ statusCode: 400, details: [{ path: ["supplier_slug"] }] });
    });
});

describe("every line in full with another supplier (BR8)", () => {
    test("AC11: the draft keeps its slug and shows one result; an EXISTING target answers 400", async () => {
        const scene = await f.seedDraftA();
        await f.linkSupplier(scene.boxL.id, scene.b.id, 1400);
        const other = await f.makeDraft(scene.b, "dpo-b");
        const lines = [{ line_slug: scene.lineS.slug, quantity: 7000 }, { line_slug: scene.lineL.slug, quantity: 2000 }];

        const result = await preview(scene.slug, scene.b, lines);

        expect(result.drafts).toMatchObject([{ slug: scene.slug, total_before: 10_000_000, total_after: 9_100_000 }]);
        expect(result.drafts).toHaveLength(1);
        expect(result.targets).toEqual([]);
        await expect(preview(scene.slug, scene.b, lines, existing(other))).rejects.toMatchObject({ statusCode: 400, details: [{ path: ["target"] }] });
    });
});

describe("the MOQ warning (BR9)", () => {
    test("AC12: 3,000 under the MOQ 5,000 of B warns with both quantities in the item unit and never refuses", async () => {
        const scene = await f.seedDraftA();
        await f.setMoq(scene.boxS, scene.b, 5000);

        const result = await preview(scene.slug, scene.b, [{ line_slug: scene.lineS.slug, quantity: 3000 }]);

        expect(result.blockers).toEqual([]);
        expect(result.warnings).toEqual([{
            cause: "BELOW_MIN_ORDER_QUANTITY", owners: ["PURCHASE_STAFF"], action: "CHECK_MIN_ORDER_QUANTITY", item_slugs: [scene.lineS.slug],
            details: { item_name: "Box UK S", quantity: 3000, min_quantity: 5000, unit: expect.any(String) },
        }]);
    });

    test("AC13: no MOQ, a zero MOQ, or a MOQ equal to the quantity gives no warning", async () => {
        const scene = await f.seedDraftA();
        for (const moq of [null, 0, 3000]) {
            await f.setMoq(scene.boxS, scene.b, moq);
            expect((await preview(scene.slug, scene.b, [{ line_slug: scene.lineS.slug, quantity: 3000 }])).warnings).toEqual([]);
        }
    });

    test("the total on the destination counts: 500 beside 1,000 under a MOQ of 1,500 is enough, of 1,600 is not", async () => {
        const scene = await f.seedDraftA("manual");
        const draftB = await f.makeDraft(scene.a, "dpo-b");
        await f.addLine(draftB, scene.boxL, "Box UK L", 1000, 1600, null);
        await f.settle(draftB);
        const move = () => preview(scene.slug, scene.a, [{ line_slug: scene.lineL.slug, quantity: 500 }], existing(draftB));

        await f.setMoq(scene.boxL, scene.a, 1500);
        expect((await move()).warnings).toEqual([]);
        await f.setMoq(scene.boxL, scene.a, 1600);
        expect((await move()).warnings).toMatchObject([{ cause: "BELOW_MIN_ORDER_QUANTITY", details: { quantity: 1500, min_quantity: 1600 } }]);
    });

    test("the MOQ compares the item unit: 100 boxes of 12 are 1,200 KG", async () => {
        const scene = await f.seedDraftA("manual");
        await prisma.purchaseOrderItem.update({ where: { id: scene.lineS.id }, data: { item_unit_ratio_n: 12, item_unit_ratio_d: 1 } });
        await f.setMoq(scene.boxS, scene.b, 1201);

        const result = await preview(scene.slug, scene.b, [{ line_slug: scene.lineS.slug, quantity: 100 }]);

        expect(result.warnings).toMatchObject([{ details: { quantity: 1200, min_quantity: 1201, unit: "SPP-KG" } }]);
    });
});

describe("an item of an old Work Order (BR13)", () => {
    test("AC15: a part of its quantity is refused and names the item; the whole line is not", async () => {
        const scene = await f.seedDraftA("legacy");

        const part = await preview(scene.slug, scene.b, [{ line_slug: scene.lineS.slug, quantity: 3000 }]);
        const whole = await preview(scene.slug, scene.b, [{ line_slug: scene.lineS.slug, quantity: 7000 }]);

        expect(causes(part.blockers)).toEqual(["ONE_ACTIVE_PO_PER_MONTH"]);
        expect(part.blockers[0]!.details).toMatchObject({ message: expect.stringContaining("Box UK S tidak bisa dibagi") });
        expect(whole.blockers).toEqual([]);
    });
});

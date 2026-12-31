import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { detail } from "../../../../modules/application/purchase/po/po.service.js";
import { changeSupplierLogged, previewSupplierChange } from "../../../../modules/application/purchase/po/supplier-change/supplier-change.service.js";
import { existing, moveLinesFixture, previewOf, writeOf, type MoveLine, type Ref, type SupplierRef, type Target } from "./supplier-change.lines.fixture.js";

// draft-move-panel T10 (N4; README BR4–BR13, AB1, AB7; flow.md → History rows and unit events): the write of a move with a quantity per line.

const PREFIX = "SPL2-";
const f = moveLinesFixture(PREFIX, "spl2-actor");
beforeAll(f.cleanup);
afterEach(f.cleanup);
afterAll(f.cleanup);

const NOTE = "Harga lebih murah";
const write = async (slug: string, supplier: SupplierRef, lines: MoveLine[], options: { target?: Target; note?: string } = {}) =>
    (await changeSupplierLogged(slug, writeOf(supplier, lines, options), f.actor, f.actorEmail)).result;
const draftOf = (slug: string) => prisma.purchaseOrder.findUniqueOrThrow({
    where: { slug }, include: { items: { orderBy: { rm_name_snapshot: "asc" }, include: { allocations: true } }, charges: { orderBy: { sort_order: "asc" } }, payment_terms: true },
});
const linesOf = async (slug: string) => (await draftOf(slug)).items.map((line) => [line.rm_name_snapshot, line.ordered_qty.toNumber(), line.unit_price.toNumber()]);
const historyOf = (draft: Ref | { slug: string }) => prisma.purchaseOrderChange.findMany({ where: { po: { slug: draft.slug } } });
const eventsOf = async () => (await prisma.recommendationUnitEvent.findMany({ where: { actor_email: f.actorEmail } }))
    .map((event) => [event.event_type, event.po_slug, event.supplier_name, event.note]).sort((left, right) => String(left[0]).localeCompare(String(right[0])));
const refusal = (call: Promise<unknown>) => call.then(() => { throw new Error("not refused"); }, (error: unknown) => error as { statusCode: number; code?: string; message: string; details: { blockers: Array<{ cause: string }> } });

describe("a part of a quantity to another supplier (BR4, BR10, BR12)", () => {
    test("AC4: DPO-A keeps 4,000; the new draft of B holds 3,000 at Rp900; the WO total, sign-off, and Priority stay", async () => {
        const scene = await f.seedDraftA();

        const result = await write(scene.slug, scene.b, [{ line_slug: scene.lineS.slug, quantity: 3000 }], { note: NOTE });

        expect(result).toMatchObject({ origin: { slug: scene.slug, version: 2, line_count: 2 }, target: { version: 1, created: true }, replayed: false });
        const [origin, target] = [await draftOf(scene.slug), await draftOf(result.target!.slug)];
        expect(await linesOf(scene.slug)).toEqual([["Box UK L", 2000, 1500], ["Box UK S", 4000, 1000]]);
        expect(await linesOf(target.slug)).toEqual([["Box UK S", 3000, 900]]);
        expect([origin.total_amount.toNumber(), target.total_amount.toNumber()]).toEqual([7_000_000, 2_700_000]);
        expect(target).toMatchObject({ supplier_id: scene.b.id, status: "DRAFT", notes: "Catatan asal", source: "FORECAST_WORK_ORDER", created_by: f.actorEmail });
        expect(target.items[0]!.slug).not.toBe(scene.lineS.slug);
        expect(target.items[0]!.allocations).toMatchObject([{ work_order_id: scene.woS, recommendation_sign_off_id: scene.signOffId, work_order_priority: "PRIORITY" }]);
        expect(await f.woTotal(scene.woS)).toBe("7000");
    });

    test("both drafts get a SUPPLIER_CHANGED row with the moved quantity, and the units get both events", async () => {
        const scene = await f.seedDraftA();

        const { target } = await write(scene.slug, scene.b, [{ line_slug: scene.lineS.slug, quantity: 3000 }], { note: NOTE });

        const [originRows, targetRows] = [await historyOf(scene.draft), await historyOf(target!)];
        const moved = [{ line_slug: scene.lineS.slug, item_name: "Box UK S", ordered_qty: "3000.00" }];
        expect(originRows).toMatchObject([{ type: "SUPPLIER_CHANGED", reason: NOTE, after: { version: 2, moved_to: target!.slug, moved_lines: moved } }]);
        expect(targetRows).toMatchObject([{ type: "SUPPLIER_CHANGED", reason: NOTE, after: { version: 1, moved_from: scene.slug, moved_lines: moved } }]);
        expect(await eventsOf()).toEqual([
            ["DRAFT_PO_CREATED", target!.slug, scene.b.name, null],
            ["DRAFT_PO_SUPPLIER_CHANGED", target!.slug, scene.b.name, `Dari ${scene.a.name}`],
        ]);
    });

    test("AB7: the approver reads the supplier change of a divided line on both drafts", async () => {
        const scene = await f.seedDraftA();

        const { target } = await write(scene.slug, scene.b, [{ line_slug: scene.lineS.slug, quantity: 3000 }], { note: NOTE });

        const [origin, created] = [await detail(scene.slug, f.actor), await detail(target!.slug, f.actor)];
        expect(origin.supplier_changes).toMatchObject([{ moved_to: target!.slug, note: NOTE, lines: [{ item_name: "Box UK S", unit_price_before: 1000, unit_price_after: null }] }]);
        expect(created.supplier_changes).toMatchObject([{ moved_from: scene.slug, note: NOTE, lines: [{ item_name: "Box UK S", unit_price_before: 1000, unit_price_after: 900 }] }]);
    });

    test("a whole line and a part of another line move in one save", async () => {
        const scene = await f.seedDraftA();
        await f.linkSupplier(scene.boxL.id, scene.b.id, 1400);

        const { origin, target } = await write(scene.slug, scene.b, [{ line_slug: scene.lineS.slug, quantity: 1000 }, { line_slug: scene.lineL.slug, quantity: 2000 }], { note: NOTE });

        expect(origin.line_count).toBe(1);
        expect(await linesOf(scene.slug)).toEqual([["Box UK S", 6000, 1000]]);
        expect(await linesOf(target!.slug)).toEqual([["Box UK L", 2000, 1400], ["Box UK S", 1000, 900]]);
        // The whole line keeps its identity; the part is a new line.
        expect((await draftOf(target!.slug)).items.map((line) => line.id === scene.lineL.id)).toEqual([true, false]);
    });

    test("an existing draft of B with the same WO takes the part into its line at its own price", async () => {
        const scene = await f.seedDraftA();
        const other = await f.makeDraft(scene.b, "dpo-b");
        const twin = await f.addLine(other, scene.boxS, "Box UK S", 500, 950, { woId: scene.woS, signOffId: scene.signOffId });
        await f.settle(other);

        const { target } = await write(scene.slug, scene.b, [{ line_slug: scene.lineS.slug, quantity: 3000 }], { note: NOTE, target: existing(other) });

        expect(target).toEqual({ slug: other.slug, version: 2, created: false });
        const after = await draftOf(other.slug);
        expect(after.items).toHaveLength(1);
        expect(after.items[0]).toMatchObject({ id: twin.id });
        expect([after.items[0]!.ordered_qty.toNumber(), after.items[0]!.unit_price.toNumber(), after.total_amount.toNumber()]).toEqual([3500, 950, 3_325_000]);
        expect(after.items[0]!.allocations.map((row) => row.allocated_qty.toNumber())).toEqual([3500]);
        expect(await f.woTotal(scene.woS)).toBe("7500");
        expect((await eventsOf()).map((event) => event[0])).toEqual(["DRAFT_PO_SUPPLIER_CHANGED"]);
        // The history row shows the price that the line really has.
        expect((await historyOf(other))[0]).toMatchObject({ after: { lines: { [scene.lineS.slug]: { unit_price: "950.0000" } } } });
    });

    test("AC12: a quantity under the MOQ saves", async () => {
        const scene = await f.seedDraftA();
        await f.setMoq(scene.boxS, scene.b, 5000);
        expect((await write(scene.slug, scene.b, [{ line_slug: scene.lineS.slug, quantity: 3000 }], { note: NOTE })).target).toMatchObject({ created: true });
    });
});

describe("the current supplier (BR5–BR7, BR10, BR11)", () => {
    test("AC7: Box UK L 2,000 moves to a new draft of A without a note, a link, or an active supplier", async () => {
        const scene = await f.seedDraftA();
        await prisma.itemSupplier.deleteMany({ where: { item_id: scene.boxL.id } });
        await prisma.supplier.update({ where: { id: scene.a.id }, data: { deleted_at: new Date() } });

        const { origin, target } = await write(scene.slug, scene.a, [{ line_slug: scene.lineL.slug, quantity: 2000 }]);

        const created = await draftOf(target!.slug);
        expect(created).toMatchObject({ supplier_id: scene.a.id, version: 1, notes: "Catatan asal" });
        expect(await linesOf(target!.slug)).toEqual([["Box UK L", 2000, 1500]]);
        expect([created.total_amount.toNumber(), origin.line_count]).toEqual([3_000_000, 1]);
        const label = scene.slug;
        expect(await historyOf(scene.draft)).toMatchObject([{ type: "DRAFT_SPLIT", reason: null, before: { version: 1, lines: { [scene.lineL.slug]: { ordered_qty: "2000.00" } } },
            after: { version: 2, lines: { [scene.lineL.slug]: { ordered_qty: "0.00" } }, split_to: [{ slug: target!.slug }] } }]);
        expect(await historyOf(target!)).toMatchObject([{ type: "DRAFT_SPLIT", reason: null, before: { version: 0 },
            after: { version: 1, split_from: { slug: scene.slug, po_label: label }, lines: { [scene.lineL.slug]: { ordered_qty: "2000.00", unit_price: "1500.0000", origin_slug: scene.lineL.slug } } } }]);
        expect(await eventsOf()).toEqual([["DRAFT_PO_CREATED", target!.slug, scene.a.name, null], ["DRAFT_PO_SPLIT", scene.slug, scene.a.name, "Dipisah ke 1 draft"]]);
        expect((await detail(target!.slug, f.actor)).supplier_changes).toEqual([]);
    });

    test("the new draft copies the charges, the terms, the currency, and the rate of the origin (flow.md → New destination draft)", async () => {
        const scene = await f.seedDraftA("manual");
        const slug = `${PREFIX}category`.toLowerCase();
        const category = await prisma.purchaseChargeCategory.create({ data: { slug, name: `${PREFIX}Category`, treatment: "PERIOD_EXPENSE", billed_by: "SUPPLIER" } });
        await prisma.purchaseOrder.update({ where: { id: scene.draft.id }, data: { currency: "USD", exchange_rate: 16_000, vat_exempt: true } });
        await prisma.purchaseOrderCharge.create({ data: { slug: `${slug}-c`, po_id: scene.draft.id, label: "Ongkir", charge_type: "PERCENT", percent_value: 10, amount: 0, amount_idr: 0, sort_order: 0, category_id: category.id, treatment: category.treatment, billed_by: category.billed_by } });
        await prisma.purchaseOrderPaymentTerm.create({ data: { slug: `${slug}-t`, po_id: scene.draft.id, percent_of_total: 100, due_date: new Date("2075-12-31"), amount: 0, amount_idr: 0, sort_order: 0 } });

        const preview = await previewSupplierChange(scene.slug, previewOf(scene.a, [{ line_slug: scene.lineS.slug, quantity: 1000 }]), f.actor);
        const { target } = await write(scene.slug, scene.a, [{ line_slug: scene.lineS.slug, quantity: 1000 }]);

        const created = await draftOf(target!.slug);
        expect(created).toMatchObject({ currency: "USD", vat_exempt: true });
        expect(created.exchange_rate.toNumber()).toBe(16_000);
        expect(created.charges.map((row) => [row.label, row.amount.toNumber()])).toEqual([["Ongkir", 100_000]]);
        expect(created.payment_terms.map((row) => row.amount.toNumber())).toEqual([1_100_000]);
        expect(preview.drafts.map((row) => row.total_after)).toEqual([(await draftOf(scene.slug)).total_amount.toNumber(), created.total_amount.toNumber()]);
    });

    test("AC8: 500 Box UK L joins the line of DPO-B at Rp1,600, with the DRAFT_SPLIT rows of an existing destination", async () => {
        const scene = await f.seedDraftA("manual");
        const draftB = await f.makeDraft(scene.a, "dpo-b");
        const twin = await f.addLine(draftB, scene.boxL, "Box UK L", 1000, 1600, null);
        await f.settle(draftB);

        const { target } = await write(scene.slug, scene.a, [{ line_slug: scene.lineL.slug, quantity: 500 }], { target: existing(draftB), note: "Gabung stok" });

        expect(target).toEqual({ slug: draftB.slug, version: 2, created: false });
        expect(await linesOf(scene.slug)).toEqual([["Box UK L", 1500, 1500], ["Box UK S", 7000, 1000]]);
        expect(await linesOf(draftB.slug)).toEqual([["Box UK L", 1500, 1600]]);
        expect(await historyOf(scene.draft)).toMatchObject([{ type: "DRAFT_SPLIT", reason: "Gabung stok", before: { lines: { [scene.lineL.slug]: { ordered_qty: "2000.00" } } },
            after: { moved_to: draftB.slug, lines: { [scene.lineL.slug]: { ordered_qty: "1500.00" } } } }]);
        expect(await historyOf(draftB)).toMatchObject([{ type: "DRAFT_SPLIT", before: { version: 1, lines: { [twin.slug]: { ordered_qty: "1000.00" } } },
            after: { version: 2, moved_from: scene.slug, lines: { [twin.slug]: { ordered_qty: "1500.00", unit_price: "1600.0000", origin_slug: scene.lineL.slug } } } }]);
        // A manual draft has no Recommendation unit.
        expect(await eventsOf()).toEqual([]);
    });

    test("a move into an existing draft writes the split event on the origin with the destination", async () => {
        const scene = await f.seedDraftA();
        const other = await f.makeDraft(scene.a, "dpo-b");
        await write(scene.slug, scene.a, [{ line_slug: scene.lineS.slug, quantity: 3000 }], { target: existing(other) });
        expect(await eventsOf()).toEqual([["DRAFT_PO_SPLIT", scene.slug, scene.a.name, `Dipindah ke ${other.slug}`]]);
    });

    test("AC10: every line in full is refused and nothing changes", async () => {
        const scene = await f.seedDraftA();
        const before = await f.snapshot();

        const error = await refusal(write(scene.slug, scene.a, [{ line_slug: scene.lineS.slug, quantity: 7000 }, { line_slug: scene.lineL.slug, quantity: 2000 }]));

        expect(error).toMatchObject({ statusCode: 422, code: "PO_ACTION_BLOCKED", details: { blockers: [{ cause: "NOTHING_LEFT_IN_ORIGIN" }] } });
        expect(error.message).toContain("Gabung Draft");
        expect(await f.snapshot()).toEqual(before);
    });
});

describe("the whole draft (BR8, BR11)", () => {
    const everything = (scene: Awaited<ReturnType<typeof f.seedDraftA>>): MoveLine[] => [{ line_slug: scene.lineS.slug, quantity: 7000 }, { line_slug: scene.lineL.slug, quantity: 2000 }];

    test("AC11: both full lines to B keep the draft, its lines, and one SUPPLIER_CHANGED row; the total is Rp9,100,000", async () => {
        const scene = await f.seedDraftA();
        await f.linkSupplier(scene.boxL.id, scene.b.id, 1400);

        const result = await write(scene.slug, scene.b, everything(scene), { note: NOTE });

        expect(result).toMatchObject({ origin: { slug: scene.slug, version: 2, line_count: 2 }, target: null });
        const after = await draftOf(scene.slug);
        expect([after.supplier_id, after.total_amount.toNumber()]).toEqual([scene.b.id, 9_100_000]);
        expect(after.items.map((line) => line.id).sort()).toEqual([scene.lineS.id, scene.lineL.id].sort());
        expect(await historyOf(scene.draft)).toMatchObject([{ type: "SUPPLIER_CHANGED", reason: NOTE }]);
        expect((await eventsOf()).map((event) => event[0])).toEqual(["DRAFT_PO_SUPPLIER_CHANGED"]);
    });

    test("another supplier without a note answers 400 on note, for a part and for the whole draft; nothing changes", async () => {
        const scene = await f.seedDraftA();
        await f.linkSupplier(scene.boxL.id, scene.b.id, 1400);
        const before = await f.snapshot();

        for (const lines of [everything(scene), [{ line_slug: scene.lineS.slug, quantity: 3000 }]]) {
            await expect(write(scene.slug, scene.b, lines)).rejects.toMatchObject({ statusCode: 400, details: [{ path: ["note"] }] });
        }
        expect(await f.snapshot()).toEqual(before);
    });
});

describe("refusals leave everything unchanged", () => {
    test("AB1: more than the line quantity answers 422 QUANTITY_MISMATCH; the WO total stays", async () => {
        const scene = await f.seedDraftA();
        const before = await f.snapshot();

        const error = await refusal(write(scene.slug, scene.b, [{ line_slug: scene.lineS.slug, quantity: 7500 }], { note: NOTE }));

        expect(error).toMatchObject({ statusCode: 422, code: "PO_ACTION_BLOCKED", details: { blockers: [{ cause: "QUANTITY_MISMATCH" }] } });
        expect(error.message).toBe("Quantity Mismatch: 7.500 dari 7.000 SPL2-KG (Box UK S)");
        expect(await f.snapshot()).toEqual(before);
        expect(await f.woTotal(scene.woS)).toBe("7000");
    });

    test("AC15: a part of an old Work Order line is refused by item name", async () => {
        const scene = await f.seedDraftA("legacy");
        const before = await f.snapshot();

        const error = await refusal(write(scene.slug, scene.b, [{ line_slug: scene.lineS.slug, quantity: 3000 }], { note: NOTE }));

        expect(error).toMatchObject({ statusCode: 422, details: { blockers: [{ cause: "ONE_ACTIVE_PO_PER_MONTH" }] } });
        expect(error.message).toContain("Box UK S tidak bisa dibagi");
        expect(await f.snapshot()).toEqual(before);
    });

    test("BR13: a manual destination that becomes a Work Order draft keeps the rule for its own lines", async () => {
        const scene = await f.seedDraftA("legacy");
        // A third draft, a Work Order draft of B, already holds Item X. DPO-C holds Item X as a manual line, which is allowed.
        const itemX = await f.createItem(`${PREFIX}item-x`);
        const third = await f.makeDraft(scene.b, "dpo-third");
        await f.addLine(third, itemX, "Item X", 10, 1, { woId: await f.makeWorkOrder(itemX.id, 10), signOffId: null });
        await f.settle(third);
        const draftC = await f.makeDraft(scene.a, "dpo-c");
        await f.addLine(draftC, itemX, "Item X", 5, 1, null);
        await f.settle(draftC);
        const before = await f.snapshot();

        const error = await refusal(write(scene.slug, scene.a, [{ line_slug: scene.lineS.slug, quantity: 7000 }], { target: existing(draftC) }));

        expect(error).toMatchObject({ statusCode: 422, details: { blockers: [{ cause: "ONE_ACTIVE_PO_PER_MONTH" }] } });
        expect(await f.snapshot()).toEqual(before);
    });
});

describe("the preview equals its write", () => {
    const cases: Array<[string, (scene: Awaited<ReturnType<typeof f.seedDraftA>>) => { supplier: SupplierRef; lines: MoveLine[]; note: string }]> = [
        ["a part to another supplier", (scene) => ({ supplier: scene.b, lines: [{ line_slug: scene.lineS.slug, quantity: 2500 }], note: NOTE })],
        ["a part to the current supplier", (scene) => ({ supplier: scene.a, lines: [{ line_slug: scene.lineS.slug, quantity: 2500 }, { line_slug: scene.lineL.slug, quantity: 2000 }], note: "" })],
    ];
    test.each(cases)("%s: the totals and the moved lines are the same", async (_name, build) => {
        const scene = await f.seedDraftA();
        const { supplier, lines, note } = build(scene);

        const preview = await previewSupplierChange(scene.slug, previewOf(supplier, lines), f.actor);
        const { target } = await write(scene.slug, supplier, lines, { note });

        const [origin, created] = [await draftOf(scene.slug), await draftOf(target!.slug)];
        expect(preview.drafts.map((row) => row.total_after)).toEqual([origin.total_amount.toNumber(), created.total_amount.toNumber()]);
        expect(preview.lines.map((row) => [row.item_name, row.ordered_qty, row.unit_price_after, row.line_total_after]).sort())
            .toEqual(created.items.map((row) => [row.rm_name_snapshot, row.ordered_qty.toNumber(), row.unit_price.toNumber(), row.line_total?.toNumber()]).sort() as never);
    });
});

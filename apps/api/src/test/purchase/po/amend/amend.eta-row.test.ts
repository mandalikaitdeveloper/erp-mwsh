import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { detail } from "../../../../modules/application/purchase/po/po.service.js";
import { makeDiscountFixture } from "../po-discount.fixture.js";

// PU4 T12: the PO ETA row written by the amend. README BR7, BR21, AC26 (row part).
const fx = makeDiscountFixture("pdetar");

const dayText = (value: Date): string => value.toISOString().slice(0, 10);
const etaRow = (slug: string) => prisma.purchaseTrackingPoEta.findFirst({ where: { po: { slug } } });
const dropEtaRows = () => prisma.purchaseTrackingPoEta.deleteMany({ where: { po: { supplier: { code: fx.code } } } });

// The PO ETA row restricts its PO: remove it before the fixture removes the PO.
beforeEach(async () => {
    await dropEtaRows();
    await fx.setup();
});
afterEach(dropEtaRows);
afterAll(async () => {
    await dropEtaRows();
    await fx.cleanup();
});

describe("BR21 / AC26: an amend that changes the PO ETA writes the ETA row", () => {
    test("moves eta_date, keeps initial_eta_date, adds one to the version, and sets the actor", async () => {
        const ordered = await fx.orderedPo({ expected_delivery_date: "2027-01-10" });
        expect(await etaRow(ordered.slug)).toMatchObject({ version: 1 });

        await fx.amend(ordered.slug, ordered.version, { expected_delivery_date: "2027-01-12", reason: "Supplier minta mundur" });

        const row = await etaRow(ordered.slug);
        expect([dayText(row!.initial_eta_date), dayText(row!.eta_date), row!.version, row!.updated_by]).toEqual(["2027-01-10", "2027-01-12", 2, fx.actor]);
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: ordered.slug } });
        expect(dayText(po.expected_delivery_date!)).toBe("2027-01-12");
    });

    test("a second ETA change adds one more to the version and still keeps the first ETA", async () => {
        const ordered = await fx.orderedPo({ expected_delivery_date: "2027-01-10" });
        const first = await fx.amend(ordered.slug, ordered.version, { expected_delivery_date: "2027-01-12" });

        await fx.amend(ordered.slug, first.data.version, { expected_delivery_date: "2027-01-15" });

        const row = await etaRow(ordered.slug);
        expect([dayText(row!.initial_eta_date), dayText(row!.eta_date), row!.version]).toEqual(["2027-01-10", "2027-01-15", 3]);
    });

    test("a PO ordered without an ETA gets a row whose first and latest ETA are the new value", async () => {
        // The completeness gate fills an ETA before approval, so a PO without ETA and without a row is a PO ordered before the release.
        const ordered = await fx.orderedPo();
        await dropEtaRows();
        await prisma.purchaseOrder.update({ where: { slug: ordered.slug }, data: { expected_delivery_date: null } });
        expect(await etaRow(ordered.slug)).toBeNull();

        await fx.amend(ordered.slug, ordered.version, { expected_delivery_date: "2027-02-01" });

        const row = await etaRow(ordered.slug);
        expect([dayText(row!.initial_eta_date), dayText(row!.eta_date), row!.version]).toEqual(["2027-02-01", "2027-02-01", 1]);
    });

    test("an amend to a null ETA writes nothing: the row keeps the last ETA and its version", async () => {
        const ordered = await fx.orderedPo({ expected_delivery_date: "2027-01-10" });

        await fx.amend(ordered.slug, ordered.version, { expected_delivery_date: null });

        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: ordered.slug } });
        const row = await etaRow(ordered.slug);
        expect(po.expected_delivery_date).toBeNull();
        expect([dayText(row!.initial_eta_date), dayText(row!.eta_date), row!.version]).toEqual(["2027-01-10", "2027-01-10", 1]);
    });

    test("an amend that leaves the ETA as it is writes no row and moves no version", async () => {
        const ordered = await fx.orderedPo({ expected_delivery_date: "2027-01-10" });
        const item = (await detail(ordered.slug, fx.system)).items?.[0];

        await fx.amend(ordered.slug, ordered.version, { items: [{ item_slug: item?.slug, unit_price: 1200 }], payment_terms: [] });

        const row = await etaRow(ordered.slug);
        expect([dayText(row!.eta_date), row!.version]).toEqual(["2027-01-10", 1]);
    });
});

import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { readTrackingMonitor, withCountFlagIssue, type MonitorFilter } from "../../../modules/application/purchase/tracking/tracking-monitor.shared.js";
import { cleanupTracking, day, seedItemTrackingPo, seedShipment, type ItemTrackingPoFixture } from "./tracking.fixture.js";

// bun test --serial src/test/purchase/tracking/tracking-monitor.shared.test.ts
// The monitor statement of PO Tracking (PU4 T14): the latest ETA, the indicators, and the day as a parameter (AC10, AC12).
const CATEGORIES = ["IMPORT", "LOCAL", "FRAGRANCE"] as const;

const cleanup = async (): Promise<void> => {
    // The ETA row restricts its PO (data.md → Delete strategy): a test removes its own rows before the shared cleanup.
    await prisma.purchaseTrackingPoEta.deleteMany({ where: { po: { po_number: { startsWith: "PIQC-" } } } });
    await cleanupTracking();
};
beforeEach(cleanup);
afterEach(cleanup);

const monitor = async (po: ItemTrackingPoFixture, today: string, over: Partial<MonitorFilter> = {}) => {
    const result = await readTrackingMonitor(prisma, { categories: CATEGORIES, tab: "active", search: po.po_number, today, ...over }, { skip: 0, take: 10 });
    return result.rows.find((row) => row.po_id === po.po_id);
};

const seedPoWithEta = async (eta: string | null) => {
    const po = await seedItemTrackingPo({ quantities: [10_000] });
    if (eta) await prisma.purchaseOrder.update({ where: { id: po.po_id }, data: { expected_delivery_date: day(eta) } });
    return po;
};

describe("AC10: indicators from the latest ETA, the day is a parameter", () => {
    test("latest ETA 2027-01-15 and no arrival: Upcoming ETA on 01-08, On Schedule on 01-07, Overdue 1 day on 01-16", async () => {
        const po = await seedPoWithEta("2027-01-15");

        expect(await monitor(po, "2027-01-08")).toMatchObject({ indicators: ["UPCOMING_ETA"], overdue_days: null });
        expect(await monitor(po, "2027-01-07")).toMatchObject({ indicators: ["ON_SCHEDULE"], overdue_days: null });
        expect(await monitor(po, "2027-01-16")).toMatchObject({ indicators: ["OVERDUE"], overdue_days: 1 });
        expect(await monitor(po, "2027-01-15")).toMatchObject({ indicators: ["UPCOMING_ETA"], overdue_days: null });
    });

    test("PO ETA 01-15 with S1 9,000 open to 01-20 and 1,000 not shipped: the latest ETA is 01-15, Overdue 1 day on 01-16", async () => {
        const po = await seedPoWithEta("2027-01-15");
        await seedShipment(po, { shipped_on: day("2027-01-05"), eta_date: day("2027-01-20"), items: [{ index: 0, qty: 9_000 }] });

        const found = await monitor(po, "2027-01-16");

        expect(found?.latest_eta_date).toEqual(day("2027-01-15"));
        // The seeded shipment has no incoming, so it also has no Packing List (BR6).
        expect(found).toMatchObject({ indicators: ["OVERDUE", "MISSING_PACKING_LIST"], overdue_days: 1 });
    });

    test("a PO without any ETA has no ETA indicator and no latest ETA", async () => {
        const po = await seedPoWithEta(null);

        expect(await monitor(po, "2027-01-16")).toMatchObject({ latest_eta_date: null, indicators: [], overdue_days: null });
    });

    test("ON_SCHEDULE never comes with OVERDUE or UPCOMING_ETA, on any day", async () => {
        const po = await seedPoWithEta("2027-01-15");
        for (let dayOfMonth = 1; dayOfMonth <= 28; dayOfMonth += 1) {
            const today = `2027-01-${String(dayOfMonth).padStart(2, "0")}`;
            const found = await monitor(po, today);
            const indicators = found?.indicators ?? [];
            if (indicators.includes("ON_SCHEDULE")) {
                expect(indicators).not.toContain("OVERDUE");
                expect(indicators).not.toContain("UPCOMING_ETA");
            }
            expect(indicators.filter((indicator) => ["ON_SCHEDULE", "OVERDUE", "UPCOMING_ETA"].includes(indicator))).toHaveLength(1);
        }
    });
});

describe("AC12: the latest ETA follows the PO ETA revision and the shipments", () => {
    test("revised PO ETA 01-18: Overdue 2 days on 01-20, still so after S1 of 9,000 (ETA 01-25); S2 of 1,000 (ETA 01-27) moves it to 01-25 and ends Overdue", async () => {
        const po = await seedPoWithEta("2027-01-10");
        await prisma.purchaseTrackingPoEta.create({
            data: { po_id: po.po_id, initial_eta_date: day("2027-01-10"), eta_date: day("2027-01-18"), version: 3, updated_by: "seed@test.local" },
        });

        expect(await monitor(po, "2027-01-20")).toMatchObject({ latest_eta_date: day("2027-01-18"), overdue_days: 2, indicators: ["OVERDUE"] });

        await seedShipment(po, { shipped_on: day("2027-01-12"), eta_date: day("2027-01-25"), items: [{ index: 0, qty: 9_000 }] });
        expect(await monitor(po, "2027-01-20")).toMatchObject({ latest_eta_date: day("2027-01-18"), overdue_days: 2 });

        await seedShipment(po, { shipped_on: day("2027-01-13"), eta_date: day("2027-01-27"), items: [{ index: 0, qty: 1_000 }] });
        const found = await monitor(po, "2027-01-20");
        expect(found?.latest_eta_date).toEqual(day("2027-01-25"));
        expect(found?.overdue_days).toBeNull();
        expect(found?.indicators).toContain("UPCOMING_ETA");
        expect(found?.indicators).not.toContain("OVERDUE");
    });

    test("a received shipment no longer counts as open: only the open shipments and the PO ETA give the latest ETA", async () => {
        const po = await seedPoWithEta("2027-01-30");
        await seedShipment(po, { shipped_on: day("2027-01-02"), eta_date: day("2027-01-05"), arrived_on: day("2027-01-05"), items: [{ index: 0, qty: 10_000 }] });

        // Nothing is left to ship, so the PO ETA stops counting (BR23); no open shipment is left either.
        expect((await monitor(po, "2027-01-20"))?.latest_eta_date).toBeNull();
    });
});

describe("the PO ETA of the quantity not shipped (shipment-eta-list BR3)", () => {
    test("an open PO with a quantity not shipped has it, with the PO ETA; with everything shipped it does not", async () => {
        const po = await seedPoWithEta("2027-01-15");
        expect(await monitor(po, "2027-01-01")).toMatchObject({ has_unshipped: true, po_eta_date: day("2027-01-15") });

        await seedShipment(po, { shipped_on: day("2027-01-02"), eta_date: day("2027-01-20"), items: [{ index: 0, qty: 10_000 }] });
        expect(await monitor(po, "2027-01-03")).toMatchObject({ has_unshipped: false });
    });

    test("a history PO never has it, even with a quantity not shipped", async () => {
        const po = await seedPoWithEta("2027-01-15");
        await prisma.purchaseOrder.update({ where: { id: po.po_id }, data: { status: "CANCELLED" } });

        expect(await monitor(po, "2027-01-03", { tab: "history" })).toMatchObject({ has_unshipped: false });
    });
});

describe("one statement", () => {
    test("the rows and the seven cards come from one $queryRaw call", async () => {
        await seedPoWithEta("2027-01-15");
        let calls = 0;
        const counting = { $queryRaw: ((...args: Parameters<typeof prisma.$queryRaw>) => { calls += 1; return prisma.$queryRaw(...args); }) as typeof prisma.$queryRaw };

        const result = await readTrackingMonitor(counting, { categories: CATEGORIES, tab: "active", today: "2027-01-16" }, { skip: 0, take: 10 });

        expect(calls).toBe(1);
        expect(result.rows).toHaveLength(1);
        expect(result.cards).toEqual({ open: 1, waiting_shipment: 0, in_transit: 0, upcoming_eta: 0, overdue: 1, partially_received: 0, completed: 0 });
    });

    test("cards still come back when the page is empty", async () => {
        await seedPoWithEta("2027-01-15");

        const result = await readTrackingMonitor(prisma, { categories: CATEGORIES, tab: "active", today: "2027-01-16" }, { skip: 50, take: 10 });

        expect(result.rows).toEqual([]);
        expect(result.total).toBe(1);
        expect(result.cards.open).toBe(1);
    });
});

describe("withCountFlagIssue (BR6 Delivery Issue)", () => {
    test("a SHORTAGE or SURPLUS_OVER_TOLERANCE flag adds DELIVERY_ISSUE in wire order; a plain SURPLUS and a history PO do not", () => {
        expect(withCountFlagIssue(["OVERDUE", "PENDING_QC"], ["SHORTAGE"], true)).toEqual(["OVERDUE", "PENDING_QC", "DELIVERY_ISSUE"]);
        expect(withCountFlagIssue(["ON_SCHEDULE"], ["SURPLUS_OVER_TOLERANCE"], true)).toEqual(["DELIVERY_ISSUE", "ON_SCHEDULE"]);
        expect(withCountFlagIssue(["ON_SCHEDULE"], ["SURPLUS"], true)).toEqual(["ON_SCHEDULE"]);
        expect(withCountFlagIssue([], ["SHORTAGE"], false)).toEqual([]);
    });
});

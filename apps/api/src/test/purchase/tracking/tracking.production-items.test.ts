import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { ResponsePurchaseTrackingProductionItemListSchema } from "../../../modules/application/purchase/tracking/tracking.schema.js";
import * as trackingService from "../../../modules/application/purchase/tracking/tracking.service.js";
import { TEST_STAFF_ID } from "../../setup.js";
import {
    ALL_CATEGORY_READ,
    TRACKING_PERMS,
    TRACKING_READER,
    TRACKING_WRITER,
    cleanupTracking,
    day,
    seedProduction,
    seedShipment,
    seedItemTrackingPo as seedTrackingPo,
    trackingActor,
} from "./tracking.fixture.js";

// bun test --serial src/test/purchase/tracking/tracking.production-items.test.ts
// Covers AC25–AC29, AB4 and BR21–BR24 (termin-tracking S3, GET /production-items).
const BASE = "/api/app/purchase/tracking";
const P = PERMISSIONS.purchase;
const NOW = new Date("2027-03-10T05:00:00.000Z"); // 2027-03-10 in Asia/Jakarta
const LOCAL_READER = trackingActor([TRACKING_PERMS.read, TRACKING_PERMS.localRead], "local-reader");

const tokens = { reader: "", writer: "", noTracking: "", noCategory: "" };
beforeAll(async () => {
    const token = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", is_system: false, email: "staff@test.local", perms });
    tokens.reader = await token([P.trackingRead, ...ALL_CATEGORY_READ]);
    tokens.writer = await token([P.trackingRead, P.trackingWrite, ...ALL_CATEGORY_READ]);
    tokens.noTracking = await token(ALL_CATEGORY_READ);
    tokens.noCategory = await token([P.trackingRead]);
});
beforeEach(cleanupTracking);
afterEach(cleanupTracking);

const query = (over: Partial<Parameters<typeof trackingService.listProductionItems>[0]> = {}) => ({ page: 1, take: 50, ...over });
const rowsOf = async (actor = TRACKING_READER, over = {}, now = NOW) => (await trackingService.listProductionItems(query(over), actor, now)).items;
const get = (t: string, path = "") => app.request(`${BASE}/production-items${path}`, { headers: { Authorization: `Bearer ${t}` } });

describe("401 and 403", () => {
    test("401 without a token", async () => {
        expect((await app.request(`${BASE}/production-items`)).status).toBe(401);
    });

    test("403 without the tracking read key, and 403 without any PO category read key", async () => {
        expect((await get(tokens.noTracking)).status).toBe(403);
        expect((await get(tokens.noCategory)).status).toBe(403);
    });

    test("the static path answers before /:poSlug and the body matches the shared schema", async () => {
        await seedTrackingPo({ quantities: [100] });

        const response = await get(tokens.reader);

        expect(response.status).toBe(200);
        const parsed = ResponsePurchaseTrackingProductionItemListSchema.parse((await response.json() as { data: unknown }).data);
        expect(parsed).toMatchObject({ total: 1, page: 1, take: 50 });
    });

    test("400 on an invalid query", async () => {
        expect((await get(tokens.reader, "?page=0")).status).toBe(400);
        expect((await get(tokens.reader, "?category=BOGUS")).status).toBe(400);
    });
});

describe("rows (BR22, BR23: AC26, AC27, AC28)", () => {
    test("AC26: ordered 1000, cancelled 100, shipped 600 lists 900 / 600 / -300", async () => {
        const po = await seedTrackingPo({ quantities: [1000], cancelled: [100], units: ["pcs"] });
        await seedShipment(po, { shipped_on: day("2027-03-01"), items: [{ index: 0, qty: 600 }] });

        const [row, ...rest] = await rowsOf();

        expect(rest).toHaveLength(0);
        expect(row).toMatchObject({
            po: { slug: po.po_slug, po_number: po.po_number, category: "LOCAL" },
            po_item_slug: po.po_item_slugs[0],
            unit: "pcs",
            net_ordered_qty: 900,
            shipped_qty: 600,
            outstanding_qty: -300,
            production: null,
            timeline_status: null,
            days_left: null,
        });
        // The list values equal the tracking detail values of the same fixture (N7).
        const detail = (await trackingService.detail(po.po_slug, TRACKING_READER, NOW)).items[0]!;
        expect([row!.net_ordered_qty, row!.shipped_qty, row!.outstanding_qty]).toEqual([detail.net_ordered_qty, detail.shipped_qty!, detail.shipped_qty! - detail.net_ordered_qty]);
    });

    test("N7: the shipped quantity equals the shipped quantity of the tracking detail", async () => {
        const po = await seedTrackingPo({ quantities: [1000] });
        await seedShipment(po, { shipped_on: day("2027-03-01"), items: [{ index: 0, qty: 250 }] });
        await seedShipment(po, { shipped_on: day("2027-03-02"), items: [{ index: 0, qty: 100 }] });
        // A planned shipment without a ship date is not shipped (BR22).
        await seedShipment(po, { items: [{ index: 0, qty: 300 }] });

        const [row] = await rowsOf();
        const detail = await trackingService.detail(po.po_slug, TRACKING_READER, NOW);

        expect(row!.shipped_qty).toBe(350);
        expect(row!.shipped_qty).toBe(detail.items[0]!.shipped_qty!);
    });

    test("AC27: an item shipped in full is not listed, and one with an excess is not listed", async () => {
        const full = await seedTrackingPo({ quantities: [1000] });
        await seedShipment(full, { shipped_on: day("2027-03-01"), items: [{ index: 0, qty: 1000 }] });
        const excess = await seedTrackingPo({ quantities: [100] });
        await seedShipment(excess, { shipped_on: day("2027-03-01"), items: [{ index: 0, qty: 120 }] });
        const open = await seedTrackingPo({ quantities: [100] });

        const rows = await rowsOf();

        expect(rows.map((row) => row.po.slug)).toEqual([open.po_slug]);
    });

    test("AC28: a cancelled, received, or unissued PO lists none of its items; a partly received PO does", async () => {
        for (const status of ["CANCELLED", "RECEIVED", "DRAFT", "PENDING_APPROVAL"] as const) await seedTrackingPo({ quantities: [100], status });
        const partly = await seedTrackingPo({ quantities: [100], status: "PARTIALLY_RECEIVED" });

        const response = await trackingService.listProductionItems(query(), TRACKING_READER, NOW);

        expect(response.items.map((row) => row.po.slug)).toEqual([partly.po_slug]);
        expect(response.total).toBe(1);
    });

    test("an item fully cancelled (net 0) is not outstanding", async () => {
        await seedTrackingPo({ quantities: [100], cancelled: [100] });

        expect(await rowsOf()).toHaveLength(0);
    });

    test("the rows are ordered by PO date ascending, then by item", async () => {
        const late = await seedTrackingPo({ quantities: [10], po_date: day("2027-02-20") });
        const early = await seedTrackingPo({ quantities: [10, 10], po_date: day("2027-01-05") });
        const middle = await seedTrackingPo({ quantities: [10], po_date: day("2027-02-01") });

        const rows = await rowsOf();

        const expectedEarly = [...early.po_item_slugs].sort();
        expect(rows.map((row) => row.po_item_slug)).toEqual([...expectedEarly, middle.po_item_slugs[0]!, late.po_item_slugs[0]!]);
    });

    test("search matches the RM code, the RM name, and the PO number, case-insensitive", async () => {
        const first = await seedTrackingPo({ quantities: [10] });
        const second = await seedTrackingPo({ quantities: [10] });
        const item = await prisma.purchaseOrderItem.findFirstOrThrow({ where: { id: first.po_item_ids[0]! } });

        const byCode = await rowsOf(TRACKING_READER, { search: item.rm_code_snapshot!.toLowerCase() });
        const byName = await rowsOf(TRACKING_READER, { search: item.rm_name_snapshot.toUpperCase() });
        const byNumber = await rowsOf(TRACKING_READER, { search: second.po_number });
        const none = await rowsOf(TRACKING_READER, { search: "tidak-ada-yang-cocok" });
        const wildcard = await rowsOf(TRACKING_READER, { search: "%" });

        expect(byCode.map((row) => row.po.slug)).toEqual([first.po_slug]);
        expect(byName.map((row) => row.po.slug)).toEqual([first.po_slug]);
        expect(byNumber.map((row) => row.po.slug)).toEqual([second.po_slug]);
        expect([none.length, wildcard.length]).toEqual([0, 0]);
    });

    test("can_edit_production follows the tracking write key", async () => {
        await seedTrackingPo({ quantities: [10] });

        expect((await rowsOf(TRACKING_WRITER))[0]!.can_edit_production).toBe(true);
        expect((await rowsOf(TRACKING_READER))[0]!.can_edit_production).toBe(false);
    });
});

describe("timeline status (BR21: AC25)", () => {
    // Start 2027-03-01, 30 days: ETA 2027-03-31.
    const seed = async (actual_finish_date: Date | null = null) => {
        const po = await seedTrackingPo({ quantities: [100] });
        await seedProduction(po, 0, {
            planned_start_date: day("2027-03-01"),
            planned_finish_date: day("2027-03-31"),
            production_days: 30,
            actual_start_date: day("2027-03-01"),
            actual_finish_date,
        });
        return po;
    };

    test.each([
        ["2027-03-10T05:00:00.000Z", "IN_PRODUCTION", 21],
        ["2027-03-16T05:00:00.000Z", "FOLLOW_UP", 15],
        ["2027-03-24T05:00:00.000Z", "NEAR_FINISH", 7],
        ["2027-04-01T05:00:00.000Z", "OVERDUE", -1],
        ["2027-02-20T05:00:00.000Z", "NOT_STARTED", 39],
    ])("AC25: on %s the status is %s with %d days left", async (now, status, daysLeft) => {
        await seed();

        const [row] = await rowsOf(TRACKING_READER, {}, new Date(now));

        expect(row).toMatchObject({ timeline_status: status, days_left: daysLeft });
        expect(row!.production).toMatchObject({ production_days: 30, check_required: false });
    });

    test("AC25: with an actual finish date the status is FINISHED and days left is empty", async () => {
        await seed(day("2027-03-29"));

        const [row] = await rowsOf(TRACKING_READER, {}, new Date("2027-04-01T05:00:00.000Z"));

        expect(row).toMatchObject({ timeline_status: "FINISHED", days_left: null });
    });

    test("without an ETA the status and days left are empty", async () => {
        const po = await seedTrackingPo({ quantities: [100] });
        await seedProduction(po, 0, { planned_start_date: day("2027-03-01") });

        expect((await rowsOf())[0]).toMatchObject({ timeline_status: null, days_left: null });
    });
});

describe("finish status (BR33: AC46)", () => {
    // ETA 2027-04-04 = start 2027-03-05 + 30 days.
    const seedWithAta = async (actual_finish_date: Date | null, withEta = true) => {
        const po = await seedTrackingPo({ quantities: [100] });
        await seedProduction(po, 0, {
            planned_start_date: day("2027-03-05"),
            ...(withEta && { planned_finish_date: day("2027-04-04"), production_days: 30 }),
            actual_start_date: day("2027-03-05"),
            actual_finish_date,
        });
        return po;
    };
    const finishOf = async (po: { po_slug: string }) => (await rowsOf()).find((row) => row.po.slug === po.po_slug)!;

    test("AC46: ATA 2027-04-07 is LATE 3, 2027-04-01 is EARLY -3, 2027-04-04 is ON_TIME", async () => {
        const late = await seedWithAta(day("2027-04-07"));
        const early = await seedWithAta(day("2027-04-01"));
        const onTime = await seedWithAta(day("2027-04-04"));

        expect(await finishOf(late)).toMatchObject({ finish_deviation_days: 3, finish_status: "LATE" });
        expect(await finishOf(early)).toMatchObject({ finish_deviation_days: -3, finish_status: "EARLY" });
        expect(await finishOf(onTime)).toMatchObject({ finish_deviation_days: 0, finish_status: "ON_TIME" });
    });

    test("AC46: without an ETA, or without an ATA, there is no finish status", async () => {
        const noEta = await seedWithAta(day("2027-04-07"), false);
        const noAta = await seedWithAta(null);

        expect(await finishOf(noEta)).toMatchObject({ finish_deviation_days: null, finish_status: null });
        expect(await finishOf(noAta)).toMatchObject({ finish_deviation_days: null, finish_status: null });
    });

    test("a PO item without a production row has no finish status", async () => {
        await seedTrackingPo({ quantities: [100] });

        expect((await rowsOf())[0]).toMatchObject({ finish_deviation_days: null, finish_status: null });
    });
});

describe("totals (BR24: AC29)", () => {
    test("AC29: 2 PO, 3 items, 350 pcs and 2 L, 2 suppliers", async () => {
        await seedTrackingPo({ quantities: [300, 2], units: ["pcs", "L"] });
        await seedTrackingPo({ quantities: [50], units: ["pcs"] });

        const response = await trackingService.listProductionItems(query(), TRACKING_READER, NOW);

        expect(response.items.map((row) => row.outstanding_qty).sort((a, b) => a - b)).toEqual([-300, -50, -2]);
        expect(response.summary).toMatchObject({ po_count: 2, item_count: 3, supplier_count: 2 });
        expect([...response.summary.outstanding_by_unit].sort((a, b) => String(a.unit).localeCompare(String(b.unit)))).toEqual([
            { unit: "L", qty: "2" },
            { unit: "pcs", qty: "350" },
        ]);
        expect(response.total).toBe(3);
    });

    test("the totals cover every filtered row, not only the page", async () => {
        const po = await seedTrackingPo({ quantities: [10, 20, 30], units: ["pcs", "pcs", "pcs"] });

        const response = await trackingService.listProductionItems(query({ take: 1 }), TRACKING_READER, NOW);

        expect(response.items).toHaveLength(1);
        expect(response.total).toBe(3);
        expect(response.summary).toMatchObject({ po_count: 1, item_count: 3, supplier_count: 1, outstanding_by_unit: [{ unit: "pcs", qty: "60" }] });
        expect(po.po_item_slugs).toHaveLength(3);
    });

    test("an empty result has zero totals", async () => {
        const response = await trackingService.listProductionItems(query(), TRACKING_READER, NOW);

        expect(response).toMatchObject({ items: [], total: 0, summary: { po_count: 0, item_count: 0, supplier_count: 0, outstanding_by_unit: [] } });
    });
});

describe("scope (AB4)", () => {
    test("AB4: a local-only reader sees no import rows, and the totals exclude them", async () => {
        const local = await seedTrackingPo({ quantities: [40], category: "LOCAL", units: ["pcs"] });
        await seedTrackingPo({ quantities: [500], category: "IMPORT", units: ["pcs"] });
        await seedTrackingPo({ quantities: [7], category: "FRAGRANCE", units: ["pcs"] });

        const scoped = await trackingService.listProductionItems(query(), LOCAL_READER, NOW);
        const filtered = await trackingService.listProductionItems(query({ category: "IMPORT" }), LOCAL_READER, NOW);
        const all = await trackingService.listProductionItems(query(), TRACKING_READER, NOW);
        const onlyImport = await trackingService.listProductionItems(query({ category: "IMPORT" }), TRACKING_READER, NOW);

        expect(scoped.items.map((row) => row.po.slug)).toEqual([local.po_slug]);
        expect(scoped.summary).toMatchObject({ po_count: 1, item_count: 1, supplier_count: 1, outstanding_by_unit: [{ unit: "pcs", qty: "40" }] });
        expect(filtered).toMatchObject({ items: [], total: 0, summary: { po_count: 0, item_count: 0, outstanding_by_unit: [] } });
        expect(all.total).toBe(3);
        expect(onlyImport.items.map((row) => row.po.category)).toEqual(["IMPORT"]);
    });

    test("AB4 through the route: a local-only token gets the same scoped list", async () => {
        await seedTrackingPo({ quantities: [40], category: "LOCAL" });
        await seedTrackingPo({ quantities: [500], category: "IMPORT" });
        const token = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", is_system: false, email: "staff@test.local", perms: [P.trackingRead, P.localRead] });

        const response = await get(token);

        const data = ResponsePurchaseTrackingProductionItemListSchema.parse((await response.json() as { data: unknown }).data);
        expect(data.items.map((row) => row.po.category)).toEqual(["LOCAL"]);
        expect(data.summary.item_count).toBe(1);
    });
});

describe("paging (ADR 0026)", () => {
    test("page 2 of 120 rows with take 50 returns rows 51 to 100 in order", async () => {
        const po = await seedTrackingPo({ quantities: Array.from({ length: 120 }, () => 10) });
        const expected = [...po.po_item_slugs].sort();

        const first = await trackingService.listProductionItems(query({ page: 1 }), TRACKING_READER, NOW);
        const second = await trackingService.listProductionItems(query({ page: 2 }), TRACKING_READER, NOW);
        const third = await trackingService.listProductionItems(query({ page: 3 }), TRACKING_READER, NOW);

        expect([first.total, second.total, second.page, second.take]).toEqual([120, 120, 2, 50]);
        expect(second.items.map((row) => row.po_item_slug)).toEqual(expected.slice(50, 100));
        expect([first.items.length, third.items.length]).toEqual([50, 20]);
        expect(first.summary.item_count).toBe(120);
    }, 60_000);
});

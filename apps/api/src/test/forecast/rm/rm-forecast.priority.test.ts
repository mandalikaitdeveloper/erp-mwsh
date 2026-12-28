import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import { QueryForecastRmSchema, ResponseForecastRmSchema, type QueryForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { getForecastRm } from "../../../modules/application/forecast/rm/internal/rm-forecast.read.shared.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { traceStatements } from "../../fixtures/statements.js";
import { SUPPLIER_PREFIX, createPoLine, createSupplier } from "../../purchase/po/candidates/prodev-source.fixture.js";
import { countByStatement } from "../recommendation/recommendation.fixtures.js";
import { itemPlanningFixture } from "./fixtures/item-planning.fixture.js";

// T29 (be-core): `work_order_priority`, `has_allocation`, and the `priority` filter of GET /api/app/forecast/rm (BR2, AC3,
// R22, D09, P2-R3-F2). The filter runs in the scope filter, before the page. A row with no WO in the read month matches
// neither Priority value.
const PREFIX = "RMPR-";
const fixture = itemPlanningFixture(PREFIX);
const ACTOR = "rm-priority@test.local";

const query = (extra: Record<string, string> = {}): QueryForecastRmDTO =>
    QueryForecastRmSchema.parse({ start_month: "1", start_year: "2027", horizon: "2", take: "500", sortBy: "sku", search: PREFIX, ...extra });
const skuList = async (extra: Record<string, string> = {}) => (await getForecastRm(prisma, query(extra))).items.map((row) => row.sku);

async function cleanupAll(): Promise<void> {
    const mine = { supplier: { slug: { startsWith: SUPPLIER_PREFIX } } };
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po: mine } } });
    await prisma.purchaseOrderItem.deleteMany({ where: { po: mine } });
    await prisma.purchaseOrder.deleteMany({ where: mine });
    await prisma.rMForecast.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await fixture.cleanup();
}
beforeEach(async () => {
    await cleanupAll();
    await fixture.pinSetting();
});
afterEach(async () => {
    await cleanupAll();
    await fixture.restoreSetting();
});

let counter = 0;
/** An RM item with a need in January 2027, and optionally its General WO of that month with a Priority. */
async function seedRm(suffix: string, wo?: { priority: "PRIORITY" | "NON_PRIORITY"; allocation?: { allocated: number; cancelled: number } }) {
    counter += 1;
    const rm = await fixture.createRm({ sku: `${PREFIX}${suffix}` });
    const fg = await fixture.createFg({ sku: `${PREFIX}F${suffix}` });
    await fixture.setRecipe(fg.id, [{ componentId: rm.id, quantity: 1 }]);
    await fixture.setForecast(fg.id, 1, 2027, { base: 100 });
    if (!wo) return { rm, order: null };
    const order = await prisma.rMWorkOrder.create({
        data: { item_id: rm.id, item_type: "RM", month: 1, year: 2027, quantity: new Prisma.Decimal(10), priority: wo.priority, created_by: ACTOR },
    });
    if (wo.allocation) {
        const supplier = await createSupplier(`rmpr${counter}`, "LOCAL");
        await createPoLine({
            key: `rmpr${counter}`, supplierId: supplier.id, currency: "IDR", itemId: rm.id,
            allocations: [{ workOrderId: order.id, qty: wo.allocation.allocated, cancelledQty: wo.allocation.cancelled }],
        });
    }
    return { rm, order };
}

describe("work_order_priority, has_allocation, and the priority filter of the list", () => {
    test("BR2: each row carries the Priority of its WO of the read month, null for a row with no WO", async () => {
        await seedRm("A", { priority: "NON_PRIORITY" });
        await seedRm("B", { priority: "PRIORITY" });
        await seedRm("C");

        const rows = (await getForecastRm(prisma, query())).items;

        expect(rows.map((row) => [row.sku, row.work_order_priority])).toEqual([[`${PREFIX}A`, "NON_PRIORITY"], [`${PREFIX}B`, "PRIORITY"], [`${PREFIX}C`, null]]);
        for (const row of rows) expect(ResponseForecastRmSchema.safeParse(row).success).toBe(true);
    });

    test("R22, AC52: has_allocation is true for any allocation row, also a fully cancelled one, and false for a WO without one and for a row with no WO", async () => {
        await seedRm("A", { priority: "NON_PRIORITY" });
        await seedRm("B", { priority: "PRIORITY", allocation: { allocated: 10, cancelled: 10 } });
        await seedRm("C", { priority: "PRIORITY", allocation: { allocated: 10, cancelled: 0 } });
        await seedRm("D");

        const rows = (await getForecastRm(prisma, query())).items;

        expect(rows.map((row) => [row.sku, row.has_allocation])).toEqual([[`${PREFIX}A`, false], [`${PREFIX}B`, true], [`${PREFIX}C`, true], [`${PREFIX}D`, false]]);
    });

    test("AC3: the priority filter keeps only the rows whose WO has that Priority; a row with no WO is in neither result", async () => {
        await seedRm("A", { priority: "NON_PRIORITY" });
        await seedRm("B", { priority: "PRIORITY" });
        await seedRm("C");

        expect(await skuList({ priority: "PRIORITY" })).toEqual([`${PREFIX}B`]);
        expect(await skuList({ priority: "NON_PRIORITY" })).toEqual([`${PREFIX}A`]);
        expect(await skuList()).toEqual([`${PREFIX}A`, `${PREFIX}B`, `${PREFIX}C`]);
    });

    test("the filter runs before the page: take 1 with PRIORITY returns the PRIORITY row on page 1 and total 1", async () => {
        await seedRm("A", { priority: "NON_PRIORITY" });
        await seedRm("B", { priority: "PRIORITY" });

        const page = await getForecastRm(prisma, query({ priority: "PRIORITY", take: "1", page: "1" }));

        expect(page.items.map((row) => row.sku)).toEqual([`${PREFIX}B`]);
        expect(page.total).toBe(1);
    });

    test("the filter reads the WO of the read month only: a PRIORITY WO of another month does not match", async () => {
        const { rm } = await seedRm("A");
        await prisma.rMWorkOrder.create({
            data: { item_id: rm.id, item_type: "RM", month: 2, year: 2027, quantity: new Prisma.Decimal(5), priority: "PRIORITY", created_by: ACTOR },
        });

        expect(await skuList({ priority: "PRIORITY" })).toEqual([]);
    });

    test("route: GET /api/app/forecast/rm?priority= returns the filtered rows with both fields", async () => {
        await seedRm("A", { priority: "NON_PRIORITY" });
        await seedRm("B", { priority: "PRIORITY" });
        const token = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:rm:read"], is_system: false, email: ACTOR });

        const res = await app.request(`/api/app/forecast/rm?start_month=1&start_year=2027&horizon=2&take=1&sortBy=sku&search=${PREFIX}&priority=PRIORITY`, {
            headers: { Authorization: `Bearer ${token}` },
        });

        expect(res.status).toBe(200);
        const data = ((await res.json()) as { data: { items: Array<{ sku: string; work_order_priority: string | null; has_allocation: boolean }>; total: number } }).data;
        expect(data.total).toBe(1);
        expect(data.items.map((row) => [row.sku, row.work_order_priority, row.has_allocation])).toEqual([[`${PREFIX}B`, "PRIORITY", false]]);
    });

    test("D09: the list runs the same statements for one row and for many rows", async () => {
        await seedRm("A", { priority: "PRIORITY", allocation: { allocated: 5, cancelled: 0 } });
        await seedRm("B", { priority: "NON_PRIORITY" });
        await seedRm("C", { priority: "PRIORITY" });
        await seedRm("D", { priority: "NON_PRIORITY", allocation: { allocated: 5, cancelled: 5 } });

        const one = await traceStatements(() => getForecastRm(prisma, query({ search: `${PREFIX}A` })));
        const many = await traceStatements(() => getForecastRm(prisma, query()));

        expect(one.result.items).toHaveLength(1);
        expect(many.result.items).toHaveLength(4);
        expect(countByStatement(many.statements)).toEqual(countByStatement(one.statements));
    });
});

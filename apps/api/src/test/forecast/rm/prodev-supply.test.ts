import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import { QueryForecastRmSchema } from "@erp/shared/forecast/rm/rm-forecast.schema";
import prisma from "../../../config/prisma.js";
import { getForecastRm, getForecastRmDetail } from "../../../modules/application/forecast/rm/internal/rm-forecast.read.shared.js";
import { fetchProdevSupplyMap, prodevSupplySql } from "../../../modules/application/forecast/rm/internal/rm-open-po.shared.js";
import { cleanupProdev } from "../../prodev/prodev.fixtures.js";
import { LAUNCH, createProdevWorkOrder, createRm, seedProjection } from "../../prodev/prodev.seed.js";
import { itemPlanningFixture } from "./fixtures/item-planning.fixture.js";

// Prodev supply on items (S3b-1 T10, BR9): the Prodev adjustment of an item is 0 until S9, so an old RM Prodev Work Order
// never changes an item row. Removed with the RM key (L234): the AC5 reservation, AC12/AC13 finished supply, N3 attribution,
// and anchor-member tests, which read the old RM through the list and the detail. The Prodev module keeps the legacy
// helper `fetchProdevSupplyMap`; its statement-count and EXPLAIN tests stay below.
const PREFIX = "PRDI-";
const fixture = itemPlanningFixture(PREFIX);
const ANCHOR = { month: LAUNCH.month, year: LAUNCH.year };

async function cleanupAll(): Promise<void> {
    await cleanupProdev();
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

describe("BR9: Prodev supply of an item is 0", () => {
    test("an old RM with a FINISHED Prodev Work Order does not change the item row; no reservation is shown", async () => {
        const oldRm = await createRm("sup", { barcode: `${PREFIX}R1` });
        const { projection } = await seedProjection("PrdI", [{ key: "PRDI1", bom: [{ rm: oldRm, quantity: 1 }] }]);
        await prisma.prodevProjection.update({ where: { id: projection.id }, data: { status: "FINISHED" } });
        await createProdevWorkOrder({ rmId: oldRm.id, projectionId: projection.id, quantity: 100, status: "APPROVED", ...ANCHOR });
        const r1 = await fixture.createRm({ sku: `${PREFIX}R1` });
        const a = await fixture.createFg({ sku: `${PREFIX}A` });
        await fixture.setRecipe(a.id, [{ componentId: r1.id, quantity: 1 }]);
        await fixture.setForecast(a.id, ANCHOR.month, ANCHOR.year, { base: 300 });
        const query = QueryForecastRmSchema.parse({ start_month: String(ANCHOR.month), start_year: String(ANCHOR.year), horizon: "1", take: "500" });

        const row = (await getForecastRm(prisma, query)).items.find((item) => item.sku === `${PREFIX}R1`);
        const detail = await getForecastRmDetail(prisma, r1.id, ANCHOR.month, ANCHOR.year, 1);

        expect(row?.recommendation_quantity).toBe(300);
        expect(row?.prodev_reservation).toBeUndefined();
        expect(row).toBeDefined();
        expect(detail).toEqual(row as typeof detail);
    });
});

describe("D09: one batched read per page", () => {
    const counting = () => {
        const state = { calls: 0 };
        const proxy = new Proxy(prisma, {
            get(target, prop, receiver) {
                if (prop === "$queryRaw") return (...args: Parameters<typeof prisma.$queryRaw>) => { state.calls += 1; return Reflect.get(target, prop, receiver).apply(target, args); };
                return Reflect.get(target, prop, receiver);
            },
        }) as typeof prisma;
        return { state, proxy };
    };

    test("fetchProdevSupplyMap (legacy helper) runs one statement for any number of RMs and none for no RM", async () => {
        const rms = [await createRm("b1"), await createRm("b2"), await createRm("b3")];
        const { state, proxy } = counting();

        const map = await fetchProdevSupplyMap(proxy, rms.map((rm) => rm.id));

        expect(state.calls).toBe(1);
        expect(map.size).toBe(0);
        expect((await fetchProdevSupplyMap(proxy, [])).size).toBe(0);
        expect(state.calls).toBe(1);
    });

    test("an item list page with 1 item and with 3 items runs the same number of raw statements", async () => {
        const r1 = await fixture.createRm({ sku: `${PREFIX}R1` });
        const r2 = await fixture.createRm({ sku: `${PREFIX}R2` });
        const r3 = await fixture.createRm({ sku: `${PREFIX}R3` });
        const a = await fixture.createFg({ sku: `${PREFIX}A` });
        await fixture.setRecipe(a.id, [{ componentId: r1.id, quantity: 1 }, { componentId: r2.id, quantity: 1 }, { componentId: r3.id, quantity: 1 }]);
        await fixture.setForecast(a.id, 1, 2027, { base: 10 });
        const count = async (search: string) => {
            const { state, proxy } = counting();
            const page = await getForecastRm(proxy, QueryForecastRmSchema.parse({ search, start_month: "1", start_year: "2027", horizon: "1", take: "500" }));
            return { calls: state.calls, rows: page.items.length };
        };

        const one = await count(`${PREFIX}R1`);
        const three = await count(`${PREFIX}R`);

        expect(one.rows).toBe(1);
        expect(three.rows).toBe(3);
        expect(three.calls).toBe(one.calls);
    });

    test("EXPLAIN of the legacy Prodev supply SQL runs on the test database", async () => {
        const rm = await createRm("e1");
        const rows = await prisma.$queryRaw<Array<{ "QUERY PLAN": string }>>(Prisma.sql`EXPLAIN ${prodevSupplySql([rm.id])}`);

        expect(rows.length).toBeGreaterThan(0);
    });
});

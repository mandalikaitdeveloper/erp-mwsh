import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { unitsOfWorkOrders } from "../../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import {
    approveWorkOrderWithClient,
    deleteCorrectionWithClient,
    saveCorrectionWithClient,
} from "../../../modules/application/forecast/rm/internal/rm-work-order.shared.js";
import { cleanupLegacyRows, createLegacyRm } from "../../production/legacy-rows.fixture.js";
import { itemPlanningFixture } from "./fixtures/item-planning.fixture.js";

// S12b (Q22, BR14): after the S12a script every old row has an item_id, so a Work Order or sign-off ref that still carries
// only an old `rm_id` is no longer served. A sign-off ref gets no unit (the Work Order can never be signed). A Work Order
// writer refuses an old owner with a 404 and writes no row. The item key of the same call is unchanged.
const ACTOR = "old-ref@test.local";
const itemFixture = itemPlanningFixture("ORFI-");
let counter = 0;
const next = () => (counter += 1);

async function cleanup(): Promise<void> {
    await cleanupLegacyRows();
    await itemFixture.cleanup();
}
beforeEach(cleanup);
afterEach(cleanup);

// Guards the S12b refusal of an old RM owner (BR14, Q22): every test seeds an old RM row through legacy-rows.fixture.ts.
const createRm = () => createLegacyRm(`orf-${next()}`);

const PERIOD = { month: 1, year: 2027 };

describe("the sign-off unit of an old rm_id Work Order ref (BR14, Q22)", () => {
    test("an old GENERAL ref gets no unit; an item ref keeps its unit", async () => {
        const member = await createRm();
        const plain = await createRm();
        const item = await itemFixture.createRm({ sku: "ORFI-RM" });
        await itemFixture.addSupplier(item.id, "A", { fragrance: true, source: "LOCAL" });
        const oldRef = (rmId: string) => ({ rm_id: rmId, item_id: null, ...PERIOD, source: "GENERAL" as const, prodev_projection_id: null });
        const itemRef = { rm_id: null, item_id: item.id, ...PERIOD, source: "GENERAL" as const, prodev_projection_id: null };

        const units = await unitsOfWorkOrders(prisma, [oldRef(member.id), oldRef(plain.id), itemRef]);

        expect(units[0]).toBeNull();
        expect(units[1]).toBeNull();
        expect(units[2]).toEqual({ scope: "RM_GROUP", group: "FFO", ...PERIOD });
    });

    test("a DISCONTINUE and a PRODEV ref keep their unit without a planning group", async () => {
        const rm = await createRm();
        const refs = [
            { rm_id: rm.id, item_id: null, ...PERIOD, source: "DISCONTINUE" as const, prodev_projection_id: null },
            { rm_id: rm.id, item_id: null, ...PERIOD, source: "PRODEV" as const, prodev_projection_id: "projection-1" },
        ];

        const units = await unitsOfWorkOrders(prisma, refs);

        expect(units[0]).toEqual({ scope: "DISCONTINUE", ...PERIOD });
        expect(units[1]).toEqual({ scope: "PRODEV", projectionId: "projection-1", ...PERIOD });
    });
});

describe("a Work Order writer refuses an old RM owner (BR14, Q22)", () => {
    const refusal = { statusCode: 404, message: "RM lama tidak didukung lagi: pakai item RM (SKU)" };

    test("approve answers 404 and changes no row", async () => {
        const rm = await createRm();
        const order = await prisma.rMWorkOrder.create({ data: { rm_id: rm.id, ...PERIOD, quantity: 5, created_by: ACTOR } });

        await expect(prisma.$transaction((tx) => approveWorkOrderWithClient(
            tx, { id: rm.id }, { ...PERIOD, work_order_id: order.id, expected_version: order.version }, ACTOR, null,
        ))).rejects.toMatchObject(refusal);

        expect(await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: order.id } })).toMatchObject({ status: "DRAFT", approved_by: null });
    });

    test("a correction save and a correction delete answer 404 and write no row", async () => {
        const rm = await createRm();

        await expect(prisma.$transaction((tx) => saveCorrectionWithClient(
            tx, { id: rm.id }, { ...PERIOD, quantity: 9, reason: null, expected_version: 0 }, ACTOR, null,
        ))).rejects.toMatchObject(refusal);
        await expect(prisma.$transaction((tx) => deleteCorrectionWithClient(
            tx, { id: rm.id }, { ...PERIOD, expected_version: 0 }, ACTOR, null,
        ))).rejects.toMatchObject(refusal);

        expect(await prisma.rMRecommendationCorrection.count({ where: { rm_id: rm.id } })).toBe(0);
        expect(await prisma.rMWorkOrderChange.count({ where: { rm_id: rm.id } })).toBe(0);
    });
});

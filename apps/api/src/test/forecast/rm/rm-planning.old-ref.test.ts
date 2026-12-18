import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { unitsOfWorkOrders } from "../../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import {
    approveWorkOrderWithClient,
    deleteCorrectionWithClient,
    saveCorrectionWithClient,
} from "../../../modules/application/forecast/rm/internal/rm-work-order.shared.js";
import { givePairUnit } from "../../fixtures/pair-unit.js";
import { itemPlanningFixture } from "./fixtures/item-planning.fixture.js";

// S12b (Q22, BR14): after the S12a script every old row has an item_id, so a Work Order or sign-off ref that still carries
// only an old `rm_id` is no longer served. A sign-off ref gets no unit (the Work Order can never be signed). A Work Order
// writer refuses an old owner with a 404 and writes no row. The item key of the same call is unchanged.
const ACTOR = "old-ref@test.local";
const RM_PREFIX = "ORF-";
const FG_PREFIX = "ORFFG-";
const GROUP_PREFIX = "ORF group";
const itemFixture = itemPlanningFixture("ORFI-");
let counter = 0;
const next = () => (counter += 1);

async function cleanup(): Promise<void> {
    await prisma.rMRecommendationCorrection.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
    await prisma.rMWorkOrderChange.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
    await prisma.rMWorkOrder.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
    await prisma.rmAnchorGroup.deleteMany({ where: { name: { startsWith: GROUP_PREFIX } } });
    await prisma.fGRecipeItem.deleteMany({ where: { recipe: { fg: { code: { startsWith: FG_PREFIX } } } } });
    await prisma.fGRecipeItem.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
    await prisma.fGRecipe.deleteMany({ where: { fg: { code: { startsWith: FG_PREFIX } } } });
    await prisma.rawMaterial.deleteMany({ where: { barcode: { startsWith: RM_PREFIX } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: FG_PREFIX } } });
    await itemFixture.cleanup();
}
beforeEach(cleanup);
afterEach(cleanup);

const createFg = () => {
    const n = next();
    return prisma.finishGood.create({ data: { code: `${FG_PREFIX}${n}`, slug: `${FG_PREFIX}${n}`.toLowerCase(), name: `ORF FG ${n}`, is_others: false, status: "ACTIVE", updated_by: ACTOR } });
};
const createRm = async (pairedFgId?: string) => {
    const n = next();
    return prisma.rawMaterial.create({
        data: { barcode: `${RM_PREFIX}${n}`, slug: `${RM_PREFIX}${n}`.toLowerCase(), name: `ORF RM ${n}`, is_others: false, unit_id: pairedFgId ? await givePairUnit(pairedFgId) : null, paired_fg_id: pairedFgId ?? null },
    });
};
const addLine = async (fgId: string, rmId: string) => {
    await prisma.fGRecipe.upsert({ where: { fg_id: fgId }, create: { fg_id: fgId, updated_by: ACTOR }, update: {} });
    await prisma.fGRecipeItem.create({ data: { fg_id: fgId, rm_id: rmId, quantity: new Prisma.Decimal(1) } });
};

/** The old TESTER case: an anchor group with a member whose paired FG recipe holds the member RM and the anchor RM. */
async function validGroup() {
    const anchor = await createRm();
    const fg = await createFg();
    const member = await createRm(fg.id);
    await addLine(fg.id, member.id);
    await addLine(fg.id, anchor.id);
    await prisma.rmAnchorGroup.create({
        data: {
            name: `${GROUP_PREFIX} ${next()}`, anchor_unit_label: "lembar", units_per_pack: 100, stock_per_anchor_unit: new Prisma.Decimal(1),
            items: { create: [{ rm_id: anchor.id, role: "ANCHOR" }, { rm_id: member.id, role: "MEMBER", yield_per_anchor_unit: new Prisma.Decimal(256) }] },
        },
    });
    return { anchor, member };
}

const PERIOD = { month: 1, year: 2027 };

describe("the sign-off unit of an old rm_id Work Order ref (BR14, Q22)", () => {
    test("an old GENERAL ref gets no unit, even for an RM of a valid anchor group; an item ref keeps its unit", async () => {
        const { member } = await validGroup();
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

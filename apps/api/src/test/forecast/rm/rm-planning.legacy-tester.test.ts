import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { fetchPlanningGroupMap } from "../../../modules/application/forecast/rm/internal/rm-planning.legacy.shared.js";
import { unitsOfWorkOrders } from "../../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import { givePairUnit } from "../../fixtures/pair-unit.js";
import { itemPlanningFixture } from "./fixtures/item-planning.fixture.js";

// BR21 regression (S3b-1 follow-up): the legacy `fetchPlanningGroupMap` keeps TESTER for an old RM that is the anchor or a
// member of a valid anchor group, until S4 and S9. The anchor group tables are read only. A group is valid as before
// (anchor-group BR5, BR5b, BR6, BR18): it has an anchor and a member; each member has a paired FG whose recipe holds only the
// member RM and the anchor RM; the member RM is in no other recipe.
const ACTOR = "legacy-tester@test.local";
const RM_PREFIX = "LTR-";
const FG_PREFIX = "LTRFG-";
const GROUP_PREFIX = "LTR group";
const itemFixture = itemPlanningFixture("LTRI-");
let counter = 0;
const next = () => (counter += 1);

async function cleanup(): Promise<void> {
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
    return prisma.finishGood.create({ data: { code: `${FG_PREFIX}${n}`, slug: `${FG_PREFIX}${n}`.toLowerCase(), name: `LTR FG ${n}`, is_others: false, status: "ACTIVE", updated_by: ACTOR } });
};
const createRm = async (pairedFgId?: string) => {
    const n = next();
    return prisma.rawMaterial.create({
        data: { barcode: `${RM_PREFIX}${n}`, slug: `${RM_PREFIX}${n}`.toLowerCase(), name: `LTR RM ${n}`, is_others: false, unit_id: pairedFgId ? await givePairUnit(pairedFgId) : null, paired_fg_id: pairedFgId ?? null },
    });
};
const addLine = async (fgId: string, rmId: string) => {
    await prisma.fGRecipe.upsert({ where: { fg_id: fgId }, create: { fg_id: fgId, updated_by: ACTOR }, update: {} });
    await prisma.fGRecipeItem.create({ data: { fg_id: fgId, rm_id: rmId, quantity: new Prisma.Decimal(1) } });
};

/** A valid group: anchor and one member with a paired FG whose recipe holds the member RM (and the anchor RM). */
async function validGroup() {
    const anchor = await createRm();
    const fg = await createFg();
    const member = await createRm(fg.id);
    await addLine(fg.id, member.id);
    await addLine(fg.id, anchor.id);
    const group = await prisma.rmAnchorGroup.create({
        data: {
            name: `${GROUP_PREFIX} ${next()}`, anchor_unit_label: "lembar", units_per_pack: 100, stock_per_anchor_unit: new Prisma.Decimal(1),
            items: { create: [{ rm_id: anchor.id, role: "ANCHOR" }, { rm_id: member.id, role: "MEMBER", yield_per_anchor_unit: new Prisma.Decimal(256) }] },
        },
    });
    return { anchor, member, fg, group };
}

describe("fetchPlanningGroupMap keeps TESTER for old RM in a valid anchor group (BR21)", () => {
    test("the anchor and the member of a valid group are TESTER; a plain RM is not", async () => {
        const { anchor, member } = await validGroup();
        const plain = await createRm();

        const map = await fetchPlanningGroupMap(prisma, [anchor.id, member.id, plain.id]);

        expect(map.get(anchor.id)?.group).toBe("TESTER");
        expect(map.get(member.id)?.group).toBe("TESTER");
        expect(map.get(plain.id)?.group).not.toBe("TESTER");
    });

    test("a group without a member is invalid, so its anchor is not TESTER (BR18)", async () => {
        const anchor = await createRm();
        await prisma.rmAnchorGroup.create({
            data: { name: `${GROUP_PREFIX} ${next()}`, anchor_unit_label: "lembar", units_per_pack: 100, stock_per_anchor_unit: new Prisma.Decimal(1), items: { create: [{ rm_id: anchor.id, role: "ANCHOR" }] } },
        });

        const map = await fetchPlanningGroupMap(prisma, [anchor.id]);

        expect(map.get(anchor.id)?.group).not.toBe("TESTER");
    });

    test("a group without an anchor is invalid, so its member is not TESTER (BR18)", async () => {
        const fg = await createFg();
        const member = await createRm(fg.id);
        await addLine(fg.id, member.id);
        await prisma.rmAnchorGroup.create({
            data: { name: `${GROUP_PREFIX} ${next()}`, anchor_unit_label: "lembar", units_per_pack: 100, stock_per_anchor_unit: new Prisma.Decimal(1), items: { create: [{ rm_id: member.id, role: "MEMBER", yield_per_anchor_unit: new Prisma.Decimal(256) }] } },
        });

        const map = await fetchPlanningGroupMap(prisma, [member.id]);

        expect(map.get(member.id)?.group).not.toBe("TESTER");
    });

    test("a member whose paired FG recipe holds a foreign RM makes the group invalid (BR5b)", async () => {
        const { anchor, member, fg } = await validGroup();
        const foreign = await createRm();
        await addLine(fg.id, foreign.id);

        const map = await fetchPlanningGroupMap(prisma, [anchor.id, member.id]);

        expect(map.get(anchor.id)?.group).not.toBe("TESTER");
        expect(map.get(member.id)?.group).not.toBe("TESTER");
    });
});

describe("fetchPlanningGroupMap reads old rows only (BR21)", () => {
    test("an RM item id sees no item supplier, and the old RM of the same call keeps its TESTER group", async () => {
        const { member } = await validGroup();
        const item = await itemFixture.createRm({ sku: "LTRI-RM" });
        await itemFixture.addSupplier(item.id, "A", { fragrance: true, source: "LOCAL" });

        const map = await fetchPlanningGroupMap(prisma, [member.id, item.id]);

        expect(map.get(member.id)?.group).toBe("TESTER");
        // The item supplier is fragrance and preferred, yet the old key sees no supplier: no FFO group, no valid priority.
        expect(map.get(item.id)?.group).not.toBe("FFO");
        expect(map.get(item.id)).toMatchObject({ supplierPriorityValid: false, purchaseCategory: null });
    });
});

describe("the sign-off unit of an old Work Order of a tester RM (candidates units)", () => {
    test("an old GENERAL Work Order of an RM in a valid anchor group is in the TESTER unit", async () => {
        const { member } = await validGroup();
        const plain = await createRm();
        const ref = (rmId: string) => ({ rm_id: rmId, item_id: null, month: 1, year: 2027, source: "GENERAL" as const, prodev_projection_id: null });

        const units = await unitsOfWorkOrders(prisma, [ref(member.id), ref(plain.id)]);

        expect(units[0]).toEqual({ scope: "RM_GROUP", group: "TESTER", month: 1, year: 2027 });
        expect(units[1]?.scope === "RM_GROUP" && units[1].group === "TESTER").toBe(false);
    });
});

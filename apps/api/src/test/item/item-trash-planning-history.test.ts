import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { createItem } from "../../modules/application/item/item.service.js";
import { cleanItemTrash, deleteTrashedItem } from "../../modules/application/item/item-trash.service.js";
import { PRDV, cleanupProdev, createFgItem, createRmItem, itemSku } from "../prodev/prodev.fixtures.js";
import { seedProjection } from "../prodev/prodev.seed.js";
import { TEST_STAFF_ID } from "../setup.js";

// S3b-1 T13 (BR2, data.md → Delete strategy): a permanent delete of an RM item checks the planning history tables of the
// item. A Work Order, a note, a revision, a forecast row, or a safety row keeps the item (409 ITEM_HAS_FORECAST, Restrict).
// An override row, a visibility row, or a parameter row is configuration: it goes with the item (Cascade, L514).

const PREFIX = "ITP-";
const UNIT = `${PREFIX}UNIT`;
const ACTOR = "item-trash-planning@test.local";

let token = "";
const headers = () => ({ Authorization: `Bearer ${token}`, "Content-Type": "application/json" });

const seedTrashedRm = async (sku: string) => {
    const item = await createItem({ type: "RM", data: { sku, name: `${PREFIX}Botol`, category: `${PREFIX}Botol`, unit: UNIT } }, ACTOR);
    await prisma.item.update({ where: { id: item.id }, data: { deleted_at: new Date() } });
    return item.id;
};

const permanent = (id: string) => app.request(`/api/app/item/rm/${id}/permanent`, { method: "DELETE", headers: headers() });

async function cleanup(): Promise<void> {
    const where = { item: { sku: { startsWith: PREFIX } } };
    await prisma.rMWorkOrderChange.deleteMany({ where });
    await prisma.rMWorkOrder.deleteMany({ where });
    await prisma.rMRecommendationCorrection.deleteMany({ where });
    await prisma.rmPlanningNoteRevision.deleteMany({ where });
    await prisma.rmPlanningNote.deleteMany({ where });
    await prisma.rMForecast.deleteMany({ where });
    await prisma.rMSafetyStock.deleteMany({ where });
    await prisma.rmForecastModelDecision.deleteMany({ where });
    await prisma.rMNeedOverride.deleteMany({ where });
    await prisma.rMPlanningVisibility.deleteMany({ where });
    await prisma.rawMaterialForecastParam.deleteMany({ where });
    await prisma.item.deleteMany({ where: { sku: { startsWith: PREFIX } } });
    await prisma.itemCategory.deleteMany({ where: { name: { startsWith: PREFIX } } });
    await prisma.unit.deleteMany({ where: { name: UNIT } });
    await prisma.loggingActivity.deleteMany({ where: { email: ACTOR } });
}

beforeAll(async () => {
    token = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["item:rm:read", "item:rm:delete"], is_system: false, email: ACTOR });
});
beforeEach(cleanup);
afterAll(cleanup);

describe("RM item permanent delete with planning history (AC16 sibling, BR2)", () => {
    test("an item with a Work Order stays: 409 ITEM_HAS_FORECAST", async () => {
        const id = await seedTrashedRm(`${PREFIX}WO`);
        await prisma.rMWorkOrder.create({ data: { item_id: id, item_type: "RM", month: 1, year: 2027, quantity: 10, created_by: ACTOR } });

        const response = await permanent(id);

        expect(response.status).toBe(409);
        expect(await response.json()).toMatchObject({ code: "ITEM_HAS_FORECAST" });
        expect(await prisma.item.count({ where: { id } })).toBe(1);
    });

    test("an item with a planning note stays: 409 ITEM_HAS_FORECAST", async () => {
        const id = await seedTrashedRm(`${PREFIX}NOTE`);
        await prisma.rmPlanningNote.create({ data: { item_id: id, item_type: "RM", month: 1, year: 2027, note: "catatan", created_by: ACTOR, updated_by: ACTOR } });

        const response = await permanent(id);

        expect(response.status).toBe(409);
        expect(await response.json()).toMatchObject({ code: "ITEM_HAS_FORECAST" });
        expect(await prisma.item.count({ where: { id } })).toBe(1);
    });

    test("an item with only an override row is deleted, and the row goes with it (Cascade)", async () => {
        const id = await seedTrashedRm(`${PREFIX}OV`);
        await prisma.rMNeedOverride.create({ data: { item_id: id, item_type: "RM", month: 1, year: 2027, quantity: 5, created_by: ACTOR } });

        const response = await permanent(id);

        expect(response.status).toBe(200);
        expect(await prisma.item.count({ where: { id } })).toBe(0);
        expect(await prisma.rMNeedOverride.count({ where: { item_id: id } })).toBe(0);
    });

    test("Clean Trash skips an item with a Work Order and deletes an item with only an override row", async () => {
        const kept = await seedTrashedRm(`${PREFIX}CK`);
        const plain = await seedTrashedRm(`${PREFIX}CP`);
        await prisma.rMWorkOrder.create({ data: { item_id: kept, item_type: "RM", month: 1, year: 2027, quantity: 10, created_by: ACTOR } });
        await prisma.rMNeedOverride.create({ data: { item_id: plain, item_type: "RM", month: 1, year: 2027, quantity: 5, created_by: ACTOR } });

        const response = await app.request("/api/app/item/rm/trash", { method: "DELETE", headers: headers() });

        expect(response.status).toBe(200);
        expect(await response.json()).toMatchObject({ data: { count: 1, skipped: 1 } });
        expect(await prisma.item.count({ where: { id: kept } })).toBe(1);
        expect(await prisma.item.count({ where: { id: plain } })).toBe(0);
    });
});

// S9a T12 and S9b (api.md → Item permanent delete): the Prodev member rows (`item_id` and `reference_item_id`), the Prodev
// corrections, and both Discontinue anchor columns are forecast history of an item (Restrict keys). The item stays in Trash.
describe("item permanent delete with Prodev and Discontinue history (S9a, S9b)", () => {
    const PRDV_SUFFIX = "ITPPRDV";
    const trashed = (id: string) => prisma.item.update({ where: { id }, data: { deleted_at: new Date() } });

    async function cleanupHistory(): Promise<void> {
        await prisma.discontinueAnchor.deleteMany({ where: { OR: [{ item: { sku: { contains: PRDV } } }, { anchor_item: { sku: { contains: PRDV } } }] } });
        await prisma.prodevRecommendationCorrection.deleteMany({ where: { item: { sku: { contains: PRDV } } } });
        await cleanupProdev();
    }
    beforeEach(cleanupHistory);
    afterAll(cleanupHistory);

    const expectKept = async (type: "FG" | "RM", id: string) => {
        await expect(deleteTrashedItem(type, id)).rejects.toMatchObject({ statusCode: 409, code: "ITEM_HAS_FORECAST" });
        expect(await prisma.item.count({ where: { id } })).toBe(1);
    };

    test("a Trash item that is a member of a Projection stays: 409 ITEM_HAS_FORECAST", async () => {
        const rm = await createRmItem(PRDV_SUFFIX);
        const { members } = await seedProjection("ItpMember", [{ key: PRDV_SUFFIX, bom: [{ component: rm, quantity: 1 }] }]);
        // The member recipe is another reason that comes first (ITEM_HAS_RECIPE): remove it, so the member row decides.
        await prisma.productionRecipe.deleteMany({ where: { item_id: members[0]!.id } });
        await trashed(members[0]!.id);

        await expectKept("FG", members[0]!.id);
    });

    test("a Trash item that is the reference of a member stays: 409 ITEM_HAS_FORECAST", async () => {
        const rm = await createRmItem(`${PRDV_SUFFIX}R`);
        const { projection } = await seedProjection("ItpRef", [{ key: `${PRDV_SUFFIX}R`, bom: [{ component: rm, quantity: 1 }] }]);
        const member = await prisma.prodevProjectionMember.findFirstOrThrow({ where: { projection_id: projection.id } });
        await trashed(member.reference_item_id!);

        await expectKept("FG", member.reference_item_id!);
    });

    test("a Trash RM item with a Prodev correction stays: 409 ITEM_HAS_FORECAST", async () => {
        const rm = await createRmItem(`${PRDV_SUFFIX}C`);
        const { projection } = await seedProjection("ItpCorr", [{ key: `${PRDV_SUFFIX}C`, bom: [{ component: rm, quantity: 1 }] }]);
        await prisma.prodevRecommendationCorrection.create({
            data: { projection_id: projection.id, item_id: rm.id, item_type: "RM", quantity: 3, created_by: ACTOR },
        });
        await trashed(rm.id);

        await expectKept("RM", rm.id);
    });

    test("a Trash FG item with a Discontinue anchor stays, and so does the anchor material item", async () => {
        const fg = await createFgItem({ sku: itemSku("ITPANCFG"), name: `${PRDV} Anchor FG`, status: "DISCONTINUE" });
        const material = await createRmItem(`${PRDV_SUFFIX}A`);
        await prisma.discontinueAnchor.create({
            data: { item_id: fg.id, item_type: "FG", anchor_item_id: material.id, anchor_item_type: "RM", month: 1, year: 2027, quantity: 5, created_by: ACTOR },
        });
        await trashed(fg.id);
        await trashed(material.id);

        await expectKept("FG", fg.id);
        await expectKept("RM", material.id);
    });

    test("Clean Trash skips the Prodev and anchor items and counts them as forecast skips", async () => {
        const rm = await createRmItem(`${PRDV_SUFFIX}K`);
        const { members } = await seedProjection("ItpClean", [{ key: `${PRDV_SUFFIX}K`, bom: [{ component: rm, quantity: 1 }] }]);
        await prisma.productionRecipe.deleteMany({ where: { item_id: members[0]!.id } });
        const anchorFg = await createFgItem({ sku: itemSku("ITPCLNFG"), name: `${PRDV} Clean FG`, status: "DISCONTINUE" });
        await prisma.discontinueAnchor.create({
            data: { item_id: anchorFg.id, item_type: "FG", anchor_item_id: rm.id, anchor_item_type: "RM", month: 1, year: 2027, quantity: 5, created_by: ACTOR },
        });
        await trashed(members[0]!.id);
        await trashed(anchorFg.id);

        const result = await cleanItemTrash("FG");

        expect(result.skips.forecast).toBeGreaterThanOrEqual(2);
        expect(await prisma.item.count({ where: { id: { in: [members[0]!.id, anchorFg.id] } } })).toBe(2);
    });
});

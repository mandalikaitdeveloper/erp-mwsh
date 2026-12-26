import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { bulkChangeItemPlanPurchase } from "../../modules/application/item/fg/fg-plan-purchase.service.js";
import { updateItem } from "../../modules/application/item/item.service.js";
import { restoreItem, trashItem, trashItemWithRecipe } from "../../modules/application/item/item-trash.service.js";
import { computeRecommendationState, lockUnits } from "../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import { loadUnitContent, type SignOffUnit } from "../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { discard } from "../../modules/application/prodev/work-order/work-order.service.js";
import { holdLock, waitForLockWaiters } from "../fixtures/race.js";
import { setRecommendationStage } from "../fixtures/recommendation-units.js";
import { itemPlanningFixture } from "../forecast/rm/fixtures/item-planning.fixture.js";
import { cleanupRecommendationFlow, createFlowWorkOrder, discontinueUnit, revisionRequiredUnit } from "../forecast/sign-off/recommendation-flow.fixtures.js";
import { OTHER_MONTH, PERIOD, createItemRm, createWorkOrder, releaseUnitsOf, submitUnitsOf } from "../forecast/sign-off/sign-off.fixtures.js";
import { createRmItem } from "../prodev/prodev.fixtures.js";
import { LAUNCH, createProdevWorkOrder, seedProjection } from "../prodev/prodev.seed.js";
import { SUPPLIER_PREFIX } from "../purchase/po/candidates/prodev-source.fixture.js";
import { TEST_STAFF_ID } from "../setup.js";

// Item Trash and restore against the unit stage (recommendation approval T25: BR3, BR14b, A14, AC40g, PX1, PY2, PI2, P2-R5-F1):
// the unit content of every scope reads only items that are not in Trash, so a Trash and a restore take the unit locks of
// every unit that holds a WO of the item before the item row lock, read the unit identity again after it, and follow the
// stage rule. A legacy unit keeps its old rule: the Trash had no WO gate.
const ACTOR = "item.trash.recommendation@wosg.test";
const LOCKED = { statusCode: 409, code: "RECOMMENDATION_LOCKED" };
const SET_CHANGED = { statusCode: 409, code: "RECOMMENDATION_LOCK_SET_CHANGED" };

const FFO: SignOffUnit = { scope: "RM_GROUP", group: "FFO", ...PERIOD };
const LOCAL: SignOffUnit = { scope: "RM_GROUP", group: "FP_LOCAL", ...PERIOD };
const IMPORT: SignOffUnit = { scope: "RM_GROUP", group: "FP_IMPORT", ...PERIOD };
const TESTER: SignOffUnit = { scope: "RM_GROUP", group: "TESTER", ...PERIOD };
const DISC = discontinueUnit(PERIOD.month, PERIOD.year);

// A plain FG item (the "WOSG-" prefix: `cleanupRecommendationFlow` removes it) and a KT FG item (TESTER with the flag).
const PLAIN = itemPlanningFixture("WOSG-");
const KT = itemPlanningFixture("KTT25T-");

async function cleanup() {
    const mine = { supplier: { slug: { startsWith: SUPPLIER_PREFIX } } };
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po: mine } } });
    await prisma.purchaseOrderItem.deleteMany({ where: { po: mine } });
    await prisma.purchaseOrder.deleteMany({ where: mine });
    await prisma.recommendationUnitEvent.deleteMany({ where: { event_type: { in: ["WO_MOVED_OUT", "WO_MOVED_IN"] }, year: PERIOD.year } });
    await cleanupRecommendationFlow();
    await KT.cleanup();
    await prisma.loggingActivity.deleteMany({ where: { email: ACTOR } });
}
const tokens: Record<string, string> = {};
beforeAll(async () => {
    for (const key of ["rm", "fg"]) {
        tokens[key] = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [`item:${key}:read`, `item:${key}:delete`], is_system: false, email: ACTOR });
    }
});
beforeEach(cleanup);
afterAll(cleanup);

let counter = 0;
const nextKey = () => { counter += 1; return `${counter}`; };

type Type = "RM" | "FG";
/** An item of the type with a General WO of `quantity` in the period. RM items are FFO; FG items fall back to FP_IMPORT. */
async function seedItem(type: Type, quantity = 10) {
    const item = type === "RM"
        ? await createItemRm(`T${nextKey()}`, "FFO")
        : await PLAIN.createFg({ sku: `WOSG-FG${nextKey()}`, planPurchase: false });
    const wo = await createWorkOrder(item.id, quantity);
    return { item, wo, unit: type === "RM" ? FFO : IMPORT };
}
/** A second item with a positive WO in the unit of the type, so the unit can be submitted. */
async function occupant(type: Type) {
    const { item, wo } = await seedItem(type, 5);
    return { item, wo };
}
const trashedAt = (id: string) => prisma.item.findUniqueOrThrow({ where: { id }, select: { deleted_at: true } }).then((row) => row.deleted_at);
const markTrashed = (id: string) => prisma.item.update({ where: { id }, data: { deleted_at: new Date() } });
const contentIds = async (unit: SignOffUnit) => (await loadUnitContent(prisma, unit)).workOrderIds;
const attempt = <T>(call: Promise<T>) => call.then((value) => ({ value }), (error: unknown) => ({ error }));

describe.each(["RM", "FG"] as const)("AC40g: the %s Trash and restore against the stage of the unit", (type) => {
    for (const stage of ["WAITING_APPROVAL", "APPROVED"] as const) {
        test(`the Trash of an item in a ${stage} unit answers 409 RECOMMENDATION_LOCKED and the item stays live`, async () => {
            const { item, unit } = await seedItem(type, 10);
            await setRecommendationStage(unit, stage);

            await expect(trashItem(type, item.id, ACTOR)).rejects.toMatchObject(LOCKED);

            expect(await trashedAt(item.id)).toBeNull();
        });

        test(`the restore into a unit that was ${stage} without the item answers 409 RECOMMENDATION_LOCKED and the item stays in Trash`, async () => {
            const { item, unit } = await seedItem(type, 10);
            await occupant(type);
            await markTrashed(item.id);
            await setRecommendationStage(unit, stage);

            await expect(restoreItem(type, item.id, ACTOR)).rejects.toMatchObject(LOCKED);

            expect(await trashedAt(item.id)).not.toBeNull();
        });
    }

    test("the restore into a CONFIRMED_EMPTY unit works and the confirmation of the unit ends with EMPTY_ENDED", async () => {
        const { item, wo, unit } = await seedItem(type, 10);
        await markTrashed(item.id);
        const { approver } = await setRecommendationStage(unit, "CONFIRMED_EMPTY");
        expect(await contentIds(unit)).not.toContain(wo.id);

        await restoreItem(type, item.id, ACTOR);

        expect(await trashedAt(item.id)).toBeNull();
        expect(await prisma.recommendationSignOff.findUniqueOrThrow({ where: { id: approver!.id } })).toMatchObject({ end_reason: "EMPTY_ENDED", ended_by: ACTOR });
        expect((await computeRecommendationState(prisma, unit)).approvalStage).toBe("DRAFT");
    });

    test("the restore of an item whose WO is 0 into a CONFIRMED_EMPTY unit keeps the confirmation", async () => {
        const { item, unit } = await seedItem(type, 0);
        await markTrashed(item.id);
        const { approver } = await setRecommendationStage(unit, "CONFIRMED_EMPTY");

        await restoreItem(type, item.id, ACTOR);

        expect(await trashedAt(item.id)).toBeNull();
        expect((await prisma.recommendationSignOff.findUniqueOrThrow({ where: { id: approver!.id } })).ended_at).toBeNull();
    });

    test("a DRAFT unit lets the Trash and the restore work", async () => {
        const { item, wo, unit } = await seedItem(type, 10);

        await trashItem(type, item.id, ACTOR);
        expect(await contentIds(unit)).not.toContain(wo.id);
        await restoreItem(type, item.id, ACTOR);

        expect(await trashedAt(item.id)).toBeNull();
        expect(await contentIds(unit)).toContain(wo.id);
    });

    test("a legacy unit keeps its old rule: a submitted legacy unit does not refuse the Trash", async () => {
        const { item, wo } = await seedItem(type, 10);
        await submitUnitsOf([wo.id]);

        await trashItem(type, item.id, ACTOR);

        expect(await trashedAt(item.id)).not.toBeNull();
    });

    test("a released legacy unit does not refuse the restore either", async () => {
        const { item, wo } = await seedItem(type, 10);
        await releaseUnitsOf([wo.id]);
        await markTrashed(item.id);

        await restoreItem(type, item.id, ACTOR);

        expect(await trashedAt(item.id)).toBeNull();
    });
});

describe("AC40g: the FG Trash with the recipe delete", () => {
    async function seedFgWithRecipe(unitStage?: "WAITING_APPROVAL" | "APPROVED") {
        const { item, unit } = await seedItem("FG", 10);
        const component = await createItemRm(`C${nextKey()}`, "FFO");
        await PLAIN.setRecipe(item.id, [{ componentId: component.id, quantity: 1 }]);
        if (unitStage) await setRecommendationStage(unit, unitStage);
        const row = await prisma.item.findUniqueOrThrow({ where: { id: item.id } });
        return { item, version: row.version, unit };
    }

    for (const stage of ["WAITING_APPROVAL", "APPROVED"] as const) {
        test(`a ${stage} unit answers 409 RECOMMENDATION_LOCKED: the item stays live and the recipe stays`, async () => {
            const { item, version } = await seedFgWithRecipe(stage);

            await expect(trashItemWithRecipe(item.id, ACTOR, version)).rejects.toMatchObject(LOCKED);

            expect(await trashedAt(item.id)).toBeNull();
            expect(await prisma.productionRecipeLine.count({ where: { recipe_item_id: item.id } })).toBe(1);
        });
    }

    test("a DRAFT unit lets it work: the item goes to Trash and the recipe goes", async () => {
        const { item, version } = await seedFgWithRecipe();

        const result = await trashItemWithRecipe(item.id, ACTOR, version);

        expect(result.removedLines).toBe(1);
        expect(await trashedAt(item.id)).not.toBeNull();
    });
});

describe("PX1, PY2: the Prodev and Discontinue scopes", () => {
    let counterPd = 0;
    /** A Projection with one component item that holds the only WO above 0 of the Projection unit. */
    async function seedProdevUnit(quantity = 20) {
        counterPd += 1;
        const item = await createRmItem(`t25${counterPd}`);
        const { projection } = await seedProjection(`T25${counterPd}`, [{ key: `TF${counterPd}`, bom: [{ component: item, quantity: 1 }] }]);
        const wo = await createProdevWorkOrder({ itemId: item.id, projectionId: projection.id, quantity, ...LAUNCH });
        const unit: SignOffUnit = { scope: "PRODEV", projectionId: projection.id, ...LAUNCH };
        return { item, projection, wo, unit };
    }
    async function seedDiscontinueUnit(quantity = 20) {
        const item = await createItemRm(`D${nextKey()}`, "FFO");
        const wo = await createFlowWorkOrder({ itemId: item.id, quantity, month: DISC.month, year: DISC.year, source: "DISCONTINUE" });
        return { item, wo, unit: DISC };
    }
    const seeders = { Prodev: seedProdevUnit, Discontinue: seedDiscontinueUnit };

    for (const [label, seed] of Object.entries(seeders)) {
        test(`${label}: the Trash of the item that holds the only WO above 0 of a DRAFT unit leaves the unit empty, and the restore brings the WO back`, async () => {
            const { item, wo, unit } = await seed();

            await trashItem("RM", item.id, ACTOR);

            expect(await contentIds(unit)).toEqual([]);
            expect((await computeRecommendationState(prisma, unit)).approvalStage).toBe("DRAFT");
            await restoreItem("RM", item.id, ACTOR);
            expect(await contentIds(unit)).toEqual([wo.id]);
        });

        test(`${label}: the restore into a CONFIRMED_EMPTY unit ends the confirmation`, async () => {
            const { item, unit } = await seed();
            await markTrashed(item.id);
            const { approver } = await setRecommendationStage(unit, "CONFIRMED_EMPTY");

            await restoreItem("RM", item.id, ACTOR);

            expect(await prisma.recommendationSignOff.findUniqueOrThrow({ where: { id: approver!.id } })).toMatchObject({ end_reason: "EMPTY_ENDED", ended_by: ACTOR });
            expect((await computeRecommendationState(prisma, unit)).approvalStage).toBe("DRAFT");
        });

        test(`${label}: the Trash and the restore against a WAITING_APPROVAL unit answer 409 RECOMMENDATION_LOCKED`, async () => {
            const { item, unit } = await seed();
            await setRecommendationStage(unit, "WAITING_APPROVAL");

            await expect(trashItem("RM", item.id, ACTOR)).rejects.toMatchObject(LOCKED);
            expect(await trashedAt(item.id)).toBeNull();
        });
    }

    test("Discontinue: the restore into a unit that was WAITING_APPROVAL without the item answers 409 and the item stays in Trash", async () => {
        const { item, unit } = await seedDiscontinueUnit();
        const other = await seedDiscontinueUnit(5);
        await markTrashed(item.id);
        await setRecommendationStage(unit, "WAITING_APPROVAL");
        expect(other.unit).toEqual(unit);

        await expect(restoreItem("RM", item.id, ACTOR)).rejects.toMatchObject(LOCKED);
        expect(await trashedAt(item.id)).not.toBeNull();
    });

    test("Prodev: the restore into a unit that was WAITING_APPROVAL without the item answers 409 and the item stays in Trash", async () => {
        const { item, unit, projection } = await seedProdevUnit();
        const second = await createRmItem(`t25b${nextKey()}`);
        await createProdevWorkOrder({ itemId: second.id, projectionId: projection.id, quantity: 5, ...LAUNCH });
        await markTrashed(item.id);
        await setRecommendationStage(unit, "WAITING_APPROVAL");

        await expect(restoreItem("RM", item.id, ACTOR)).rejects.toMatchObject(LOCKED);
        expect(await trashedAt(item.id)).not.toBeNull();
    });

    test("PY2: Trash, a CONFIRMED_EMPTY unit, the Prodev discard with the old WO version (404, the WO stays), then the restore: the WO is back and the confirmation ends", async () => {
        const { item, projection, wo, unit } = await seedProdevUnit();
        await trashItem("RM", item.id, ACTOR);
        const { approver } = await setRecommendationStage(unit, "CONFIRMED_EMPTY");

        await expect(discard(projection.id, { rows: [{ work_order_id: wo.id, expected_version: wo.version }] }, ACTOR))
            .rejects.toMatchObject({ statusCode: 404 });
        expect(await prisma.rMWorkOrder.findUnique({ where: { id: wo.id } })).not.toBeNull();

        await restoreItem("RM", item.id, ACTOR);

        expect(await contentIds(unit)).toEqual([wo.id]);
        expect(await prisma.recommendationSignOff.findUniqueOrThrow({ where: { id: approver!.id } })).toMatchObject({ end_reason: "EMPTY_ENDED" });
    });

    test("a REVISION_REQUIRED unit lets the Trash and the restore work", async () => {
        const { item, wo } = await revisionRequiredUnit(DISC, `rr${nextKey()}`);

        await trashItem("RM", item.id, ACTOR);
        expect(await contentIds(DISC)).not.toContain(wo.id);
        await restoreItem("RM", item.id, ACTOR);

        expect(await trashedAt(item.id)).toBeNull();
        expect(await contentIds(DISC)).toContain(wo.id);
    });
});

describe("the unit lock comes before the item row lock, and the stage is read after it", () => {
    /** True when another connection can take the row lock now: the waiter holds none. */
    const rowIsFree = async (id: string) => (await prisma.$queryRaw<Array<{ id: string }>>`SELECT id FROM items WHERE id = ${id} FOR UPDATE NOWAIT`).length === 1;

    test("the plain Trash waits for the unit lock without the item row lock, then reads the stage: 409 after the unit became WAITING_APPROVAL", async () => {
        const { item } = await seedItem("RM", 10);
        const hold = await holdLock((tx) => lockUnits(tx, [FFO], "EXCLUSIVE"));
        const waiting = attempt(trashItem("RM", item.id, ACTOR));
        await waitForLockWaiters(1);

        expect(await rowIsFree(item.id)).toBe(true);
        await setRecommendationStage(FFO, "WAITING_APPROVAL");
        await hold.release();

        expect(await waiting).toMatchObject({ error: LOCKED });
        expect(await trashedAt(item.id)).toBeNull();
    });

    test("the FG Trash with the recipe delete waits for the unit lock without the item row lock, then reads the stage", async () => {
        const { item } = await seedItem("FG", 10);
        const component = await createItemRm(`C${nextKey()}`, "FFO");
        await PLAIN.setRecipe(item.id, [{ componentId: component.id, quantity: 1 }]);
        const version = (await prisma.item.findUniqueOrThrow({ where: { id: item.id } })).version;
        const hold = await holdLock((tx) => lockUnits(tx, [IMPORT], "EXCLUSIVE"));
        const waiting = attempt(trashItemWithRecipe(item.id, ACTOR, version));
        await waitForLockWaiters(1);

        expect(await rowIsFree(item.id)).toBe(true);
        await setRecommendationStage(IMPORT, "WAITING_APPROVAL");
        await hold.release();

        expect(await waiting).toMatchObject({ error: LOCKED });
        expect(await trashedAt(item.id)).toBeNull();
        expect(await prisma.productionRecipeLine.count({ where: { recipe_item_id: item.id } })).toBe(1);
    });

    test("the restore waits for the unit lock without the item row lock, then reads the stage", async () => {
        const { item } = await seedItem("RM", 10);
        await occupant("RM");
        await markTrashed(item.id);
        const hold = await holdLock((tx) => lockUnits(tx, [FFO], "EXCLUSIVE"));
        const waiting = attempt(restoreItem("RM", item.id, ACTOR));
        await waitForLockWaiters(1);

        expect(await rowIsFree(item.id)).toBe(true);
        await setRecommendationStage(FFO, "WAITING_APPROVAL");
        await hold.release();

        expect(await waiting).toMatchObject({ error: LOCKED });
        expect(await trashedAt(item.id)).not.toBeNull();
    });
});

describe("P2-R5-F1: the unit identity is read again after the item lock", () => {
    test("the plain Trash: a planning group move of the live item (T25) that commits between the first read and the locks answers 409 RECOMMENDATION_LOCK_SET_CHANGED", async () => {
        const { item, wo } = await seedItem("RM", 10);
        const target = await prisma.supplier.create({
            data: { code: `WOSG-T25M${nextKey()}`, name: `WOSG T25 move ${counter}`, slug: `wosg-t25-move-${counter}`, is_fragrance: false, source: "LOCAL" },
            select: { slug: true },
        });
        const row = await prisma.item.findUniqueOrThrow({ where: { id: item.id }, include: { category: true, unit: true } });
        const hold = await holdLock((tx) => lockUnits(tx, [FFO], "EXCLUSIVE"));
        // The mover queues on the unit lock first, so it runs first when the lock is released.
        const mover = attempt(updateItem({
            type: "RM", id: item.id,
            data: { name: row.name, category: row.category.name, unit: row.unit.name, version: row.version,
                suppliers: [{ supplier_slug: target.slug, unit_price: 1, currency: "IDR", is_preferred: true }] },
        }, ACTOR));
        await waitForLockWaiters(1);
        const waiting = attempt(trashItem("RM", item.id, ACTOR));
        await waitForLockWaiters(2);
        await hold.release();

        expect(await mover).toMatchObject({ value: expect.anything() });
        expect(await waiting).toMatchObject({ error: SET_CHANGED });
        expect(await trashedAt(item.id)).toBeNull();
        expect(await contentIds(LOCAL)).toContain(wo.id);
    });

    test("the Trash with the recipe delete: a group move (the bulk plan_purchase change of a KT item) before the locks answers 409 RECOMMENDATION_LOCK_SET_CHANGED", async () => {
        const kt = await KT.createFg({ sku: `KTT25T-${nextKey()}`, planPurchase: true });
        const component = await KT.createRm({ sku: `KTT25T-RM${nextKey()}` });
        await KT.setRecipe(kt.id, [{ componentId: component.id, quantity: 1 }]);
        const wo = await createWorkOrder(kt.id, 10);
        const version = (await prisma.item.findUniqueOrThrow({ where: { id: kt.id } })).version;
        const hold = await holdLock((tx) => lockUnits(tx, [TESTER], "EXCLUSIVE"));
        const mover = attempt(bulkChangeItemPlanPurchase("FG", { ids: [kt.id], plan_purchase: false }, ACTOR));
        await waitForLockWaiters(1);
        const waiting = attempt(trashItemWithRecipe(kt.id, ACTOR, version));
        await waitForLockWaiters(2);
        await hold.release();

        expect(await mover).toMatchObject({ value: expect.anything() });
        expect(await waiting).toMatchObject({ error: SET_CHANGED });
        expect(await trashedAt(kt.id)).toBeNull();
        expect(await prisma.productionRecipeLine.count({ where: { recipe_item_id: kt.id } })).toBe(1);
        expect(await contentIds(IMPORT)).toContain(wo.id);
    });

    test("the restore (PI2): a source change of the preferred supplier by a direct update on a second connection moves the unit; the restore answers 409 RECOMMENDATION_LOCK_SET_CHANGED", async () => {
        const rm = await createItemRm(`R${nextKey()}`, "FP_LOCAL");
        const wo = await createWorkOrder(rm.id, 10);
        await markTrashed(rm.id);
        const hold = await holdLock((tx) => lockUnits(tx, [LOCAL], "EXCLUSIVE"));
        const waiting = attempt(restoreItem("RM", rm.id, ACTOR));
        await waitForLockWaiters(1);
        await prisma.supplier.updateMany({ where: { item_suppliers: { some: { item_id: rm.id } } }, data: { source: "IMPORT" } });
        await hold.release();

        expect(await waiting).toMatchObject({ error: SET_CHANGED });
        expect(await trashedAt(rm.id)).not.toBeNull();
        expect(await prisma.rMWorkOrder.findUnique({ where: { id: wo.id } })).not.toBeNull();
    });

    test("a WO of another month that is created while the Trash waits (a month the first read did not see) answers 409 RECOMMENDATION_LOCK_SET_CHANGED", async () => {
        const { item } = await seedItem("RM", 10);
        const hold = await holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM items WHERE id = ${item.id} FOR NO KEY UPDATE`; });
        const waiting = attempt(trashItem("RM", item.id, ACTOR));
        await waitForLockWaiters(1);
        await createWorkOrder(item.id, 10, { period: OTHER_MONTH });
        await hold.release();

        expect(await waiting).toMatchObject({ error: SET_CHANGED });
        expect(await trashedAt(item.id)).toBeNull();
    });
});

describe("the RM and FG Trash and restore routes", () => {
    const call = (type: Type, method: "DELETE" | "PATCH", path: string) =>
        app.request(`/api/app/item/${type.toLowerCase()}/${path}`, {
            method, headers: { Authorization: `Bearer ${tokens[type.toLowerCase()]}`, "Content-Type": "application/json" },
        });
    const code = async (response: Response) => ((await response.json()) as { code?: string }).code;

    for (const type of ["RM", "FG"] as const) {
        test(`${type}: DELETE answers 409 RECOMMENDATION_LOCKED for a WAITING_APPROVAL unit and the item stays live`, async () => {
            const { item, unit } = await seedItem(type, 10);
            await setRecommendationStage(unit, "WAITING_APPROVAL");

            const response = await call(type, "DELETE", item.id);

            expect(response.status).toBe(409);
            expect(await code(response)).toBe("RECOMMENDATION_LOCKED");
            expect(await trashedAt(item.id)).toBeNull();
            expect(await prisma.loggingActivity.count({ where: { email: ACTOR } })).toBe(0);
        });

        test(`${type}: PATCH restore answers 409 RECOMMENDATION_LOCKED for an APPROVED unit and the item stays in Trash`, async () => {
            const { item, unit } = await seedItem(type, 10);
            await occupant(type);
            await markTrashed(item.id);
            await setRecommendationStage(unit, "APPROVED");

            const response = await call(type, "PATCH", `${item.id}/restore`);

            expect(response.status).toBe(409);
            expect(await code(response)).toBe("RECOMMENDATION_LOCKED");
            expect(await trashedAt(item.id)).not.toBeNull();
        });

        test(`${type}: DELETE then PATCH restore answer 200 on a DRAFT unit`, async () => {
            const { item } = await seedItem(type, 10);

            expect((await call(type, "DELETE", item.id)).status).toBe(200);
            expect((await call(type, "PATCH", `${item.id}/restore`)).status).toBe(200);
            expect(await trashedAt(item.id)).toBeNull();
        });
    }
});

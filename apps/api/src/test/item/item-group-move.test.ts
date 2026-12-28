import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import { SUPPLIER_CATEGORY, takeDomainLock } from "../../lib/locks.js";
import { bulkChangeItemPlanPurchase } from "../../modules/application/item/fg/fg-plan-purchase.service.js";
import { updateItem } from "../../modules/application/item/item.service.js";
import { computeRecommendationState, lockUnits } from "../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import { loadUnitContent, type SignOffUnit } from "../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { holdLock, waitForLockWaiters } from "../fixtures/race.js";
import { markLegacyUnits, setRecommendationStage } from "../fixtures/recommendation-units.js";
import { itemPlanningFixture } from "../forecast/rm/fixtures/item-planning.fixture.js";
import { cleanupRecommendationFlow } from "../forecast/sign-off/recommendation-flow.fixtures.js";
import { OTHER_MONTH, PERIOD, createItemRm, createWorkOrder, setPreferred } from "../forecast/sign-off/sign-off.fixtures.js";
import { SUPPLIER_PREFIX, createPoLine, createSupplier } from "../purchase/po/candidates/prodev-source.fixture.js";

// Planning group move of an item (recommendation approval T25: BR3, BR14b, A14, A28, AB15, AC40, AC40b, AC40c, AC40d, AC40e,
// AC48, PF6, PV1, PQ2): the item save and the bulk `plan_purchase` change of FG items take the unit locks of every origin and
// destination unit before the item row lock, read the group and the months again after it, and follow the stage rule.
const ACTOR = "item.group.move@wosg.test";
const LOCKED = { statusCode: 409, code: "RECOMMENDATION_LOCKED" };
const SET_CHANGED = { statusCode: 409, code: "RECOMMENDATION_LOCK_SET_CHANGED" };

const unitOf = (group: "FFO" | "FP_LOCAL" | "FP_IMPORT" | "TESTER", period: { month: number; year: number } = PERIOD): SignOffUnit => ({ scope: "RM_GROUP", group, ...period });
const FFO = unitOf("FFO");
const LOCAL = unitOf("FP_LOCAL");
const IMPORT = unitOf("FP_IMPORT");
const TESTER = unitOf("TESTER");

// KT items are TESTER when they are flagged for purchase. The fixture prefix starts with "KT", so cleanup stays scoped.
const KT = itemPlanningFixture("KTT25-");
// A plain FG item: its SKU never starts with "KT", so the flag does not change its group. `cleanupRecommendationFlow` removes it.
const PLAIN = itemPlanningFixture("WOSG-");

async function cleanup() {
    await prisma.recommendationUnitEvent.deleteMany({ where: { event_type: { in: ["WO_MOVED_OUT", "WO_MOVED_IN"] }, year: PERIOD.year } });
    const mine = { supplier: { slug: { startsWith: SUPPLIER_PREFIX } } };
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po: mine } } });
    await prisma.purchaseOrderItem.deleteMany({ where: { po: mine } });
    await prisma.purchaseOrder.deleteMany({ where: mine });
    await cleanupRecommendationFlow();
    await KT.cleanup();
}
beforeEach(cleanup);
afterAll(cleanup);

let counter = 0;
const nextKey = () => { counter += 1; return `${counter}`; };

type Kind = "FFO" | "FP_LOCAL" | "FP_IMPORT";
const SHAPE: Record<Kind, { is_fragrance: boolean; source: "LOCAL" | "IMPORT" }> = {
    FFO: { is_fragrance: true, source: "IMPORT" },
    FP_LOCAL: { is_fragrance: false, source: "LOCAL" },
    FP_IMPORT: { is_fragrance: false, source: "IMPORT" },
};
/** A supplier of the kind that no item links yet (the target of a preferred supplier change). */
async function supplierOfKind(kind: Kind) {
    const key = nextKey();
    return prisma.supplier.create({ data: { code: `WOSG-T25${key}`, name: `WOSG T25 ${key}`, slug: `wosg-t25-${key}`, ...SHAPE[kind] }, select: { id: true, slug: true } });
}

/** An RM item of the group with a WO in each given period. */
async function seedRm(kind: Kind | "NONE", quantity = 10, periods: Array<{ month: number; year: number }> = [PERIOD]) {
    const rm = await createItemRm(`G${nextKey()}`, kind);
    const orders = [];
    for (const period of periods) orders.push(await createWorkOrder(rm.id, quantity, { period }));
    return { rm, orders, wo: orders[0]! };
}
/** An item of the group with a WO of 5 in the period: the unit has a positive WO, so a stage fixture can submit it. */
const occupy = (kind: Kind, period = PERIOD) => seedRm(kind, 5, [period]);

/** The item save that makes `supplierSlug` the preferred supplier. */
async function saveWithSupplier(itemId: string, supplierSlug: string, extra: Record<string, unknown> = {}) {
    const row = await prisma.item.findUniqueOrThrow({ where: { id: itemId }, include: { category: true, unit: true } });
    return updateItem({
        type: "RM", id: itemId,
        data: {
            name: row.name, category: row.category.name, unit: row.unit.name, version: row.version,
            suppliers: [{ supplier_slug: supplierSlug, unit_price: 1, currency: "IDR", is_preferred: true }],
            ...extra,
        },
    }, ACTOR);
}
const preferredSlugOf = async (itemId: string) =>
    (await prisma.itemSupplier.findFirstOrThrow({ where: { item_id: itemId, is_preferred: true }, select: { supplier: { select: { slug: true } } } })).supplier.slug;
const contentIds = async (unit: SignOffUnit) => (await loadUnitContent(prisma, unit)).workOrderIds;
const movedEvents = (workOrderIds: number[]) => prisma.recommendationUnitEvent.findMany({
    where: { work_order_id: { in: workOrderIds } }, orderBy: [{ work_order_id: "asc" }, { event_type: "asc" }],
});

describe("AC40: the stage of the origin and the destination unit (BR3)", () => {
    const cases: Array<[string, "origin" | "destination", "WAITING_APPROVAL" | "APPROVED"]> = [
        ["the origin unit is WAITING_APPROVAL", "origin", "WAITING_APPROVAL"],
        ["the destination unit is WAITING_APPROVAL", "destination", "WAITING_APPROVAL"],
        ["the destination unit is APPROVED", "destination", "APPROVED"],
    ];
    for (const [label, side, stage] of cases) {
        test(`${label}: the item save answers 409 RECOMMENDATION_LOCKED and nothing moves`, async () => {
            const { rm, wo } = await seedRm("FFO");
            const target = await supplierOfKind("FP_LOCAL");
            const oldSlug = await preferredSlugOf(rm.id);
            if (side === "origin") await setRecommendationStage(FFO, stage);
            else {
                await occupy("FP_LOCAL");
                await setRecommendationStage(LOCAL, stage);
            }

            await expect(saveWithSupplier(rm.id, target.slug)).rejects.toMatchObject(LOCKED);

            expect(await preferredSlugOf(rm.id)).toBe(oldSlug);
            expect(await contentIds(FFO)).toContain(wo.id);
            expect(await movedEvents([wo.id])).toEqual([]);
        });
    }

    test("the destination is CONFIRMED_EMPTY and the moved WO has quantity above 0: the move works and the confirmation ends with EMPTY_ENDED", async () => {
        const { rm, wo } = await seedRm("FFO", 10);
        const target = await supplierOfKind("FP_LOCAL");
        const { approver } = await setRecommendationStage(LOCAL, "CONFIRMED_EMPTY");

        await saveWithSupplier(rm.id, target.slug);

        expect(await contentIds(LOCAL)).toContain(wo.id);
        expect(await prisma.recommendationSignOff.findUniqueOrThrow({ where: { id: approver!.id } })).toMatchObject({ end_reason: "EMPTY_ENDED", ended_by: ACTOR });
        expect((await computeRecommendationState(prisma, LOCAL)).approvalStage).toBe("DRAFT");
    });

    test("the destination is CONFIRMED_EMPTY and the moved WO has quantity 0: the move works and the confirmation stays", async () => {
        const { rm, wo } = await seedRm("FFO", 0);
        const target = await supplierOfKind("FP_LOCAL");
        const { approver } = await setRecommendationStage(LOCAL, "CONFIRMED_EMPTY");

        await saveWithSupplier(rm.id, target.slug);

        expect(await contentIds(LOCAL)).toContain(wo.id);
        expect((await prisma.recommendationSignOff.findUniqueOrThrow({ where: { id: approver!.id } })).ended_at).toBeNull();
        expect((await computeRecommendationState(prisma, LOCAL)).approvalStage).toBe("CONFIRMED_EMPTY");
    });

    test("a DRAFT origin and a DRAFT destination: the move works with no refusal", async () => {
        const { rm, wo } = await seedRm("FFO", 10);
        const target = await supplierOfKind("FP_LOCAL");

        await saveWithSupplier(rm.id, target.slug);

        expect(await preferredSlugOf(rm.id)).toBe(target.slug);
        expect(await contentIds(LOCAL)).toContain(wo.id);
        expect(await contentIds(FFO)).not.toContain(wo.id);
    });
});

describe("AC48: the move rows", () => {
    test("each moved WO writes WO_MOVED_OUT for the origin unit and WO_MOVED_IN for the destination unit, in every month", async () => {
        const { rm, orders } = await seedRm("FFO", 10, [PERIOD, OTHER_MONTH]);
        const target = await supplierOfKind("FP_LOCAL");

        await saveWithSupplier(rm.id, target.slug);

        const events = await movedEvents(orders.map((order) => order.id));
        expect(events).toHaveLength(4);
        for (const order of orders) {
            const own = events.filter((event) => event.work_order_id === order.id);
            const out = own.find((event) => event.event_type === "WO_MOVED_OUT");
            const into = own.find((event) => event.event_type === "WO_MOVED_IN");
            expect(out).toMatchObject({ scope: "RM_GROUP", planning_group: "FFO", month: order.month, year: order.year, actor_email: ACTOR });
            expect(into).toMatchObject({ scope: "RM_GROUP", planning_group: "FP_LOCAL", month: order.month, year: order.year, actor_email: ACTOR });
            expect(out?.occurred_at).toBeInstanceOf(Date);
        }
    });

    test("a save that keeps the group writes no move row", async () => {
        const { rm, wo } = await seedRm("FFO", 10);
        const sameGroup = await supplierOfKind("FFO");

        await saveWithSupplier(rm.id, sameGroup.slug);

        expect(await preferredSlugOf(rm.id)).toBe(sameGroup.slug);
        expect(await movedEvents([wo.id])).toEqual([]);
    });
});

describe("AC40d: a WO that cannot enter a new-flow unit (A28)", () => {
    test("a legacy unit that is not finished holds the WO: 409 RECOMMENDATION_LOCKED and nothing moves", async () => {
        const { rm, wo } = await seedRm("FFO", 10);
        const target = await supplierOfKind("FP_LOCAL");
        await markLegacyUnits([FFO]);

        await expect(saveWithSupplier(rm.id, target.slug)).rejects.toMatchObject(LOCKED);

        expect(await contentIds(FFO)).toContain(wo.id);
        expect(await movedEvents([wo.id])).toEqual([]);
    });

    test("an APPROVED WO in a legacy unit (the maker was revoked): 409 and nothing moves", async () => {
        const { rm, wo } = await seedRm("FFO", 10);
        await prisma.rMWorkOrder.update({
            where: { id: wo.id },
            data: { status: "APPROVED", approved_by: ACTOR, approved_at: new Date(), approved_by_name: "Approver" },
        });
        const target = await supplierOfKind("FP_LOCAL");
        await markLegacyUnits([FFO]);

        await expect(saveWithSupplier(rm.id, target.slug)).rejects.toMatchObject(LOCKED);
        expect(await contentIds(FFO)).toContain(wo.id);
    });

    test("a WO that holds an allocation row, in a new-flow unit: 409 and nothing moves", async () => {
        const { rm, wo } = await seedRm("FFO", 10);
        const target = await supplierOfKind("FP_LOCAL");
        const poSupplier = await createSupplier(`mv${nextKey()}`, "LOCAL");
        await createPoLine({ key: `mv${nextKey()}`, supplierId: poSupplier.id, currency: "IDR", itemId: rm.id, allocations: [{ workOrderId: wo.id, qty: 10, cancelledQty: 10 }] });

        await expect(saveWithSupplier(rm.id, target.slug)).rejects.toMatchObject(LOCKED);

        expect(await contentIds(FFO)).toContain(wo.id);
        expect(await movedEvents([wo.id])).toEqual([]);
    });

    test("a new-flow unit holds a WO with no allocation: the move works", async () => {
        const { rm, wo } = await seedRm("FFO", 10);
        const target = await supplierOfKind("FP_LOCAL");

        await saveWithSupplier(rm.id, target.slug);

        expect(await contentIds(LOCAL)).toContain(wo.id);
    });
});

describe("planning field changes other than the supplier", () => {
    test("a category change of an RM item with no supplier moves it from FP_IMPORT to FFO and follows the stage rule", async () => {
        const { rm, wo } = await seedRm("NONE", 10);
        await occupy("FFO");
        await setRecommendationStage(FFO, "WAITING_APPROVAL");
        const row = await prisma.item.findUniqueOrThrow({ where: { id: rm.id }, include: { category: true, unit: true } });
        const existed = await prisma.itemCategory.findUnique({ where: { slug: "fragrance-oil" } });

        try {
            await expect(updateItem({
                type: "RM", id: rm.id, data: { name: row.name, category: "Fragrance Oil", unit: row.unit.name, version: row.version },
            }, ACTOR)).rejects.toMatchObject(LOCKED);
            expect(await contentIds(IMPORT)).toContain(wo.id);
            expect((await prisma.item.findUniqueOrThrow({ where: { id: rm.id } })).category_id).toBe(row.category_id);
        } finally {
            if (!existed) await prisma.itemCategory.deleteMany({ where: { slug: "fragrance-oil" } });
        }
    });
});

describe("AC40c, AB15: the months are read again after the item lock", () => {
    test("a WO of a new month is created and submitted before the mover gets the item lock: 409 RECOMMENDATION_LOCK_SET_CHANGED and nothing moves", async () => {
        const { rm, orders } = await seedRm("FFO", 10, [PERIOD, OTHER_MONTH]);
        const target = await supplierOfKind("FP_LOCAL");
        const march = { month: 9, year: PERIOD.year };
        // FOR NO KEY UPDATE blocks the mover's FOR UPDATE but not the supplier rows that point at the item.
        const hold = await holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM items WHERE id = ${rm.id} FOR NO KEY UPDATE`; });
        const waiting = saveWithSupplier(rm.id, target.slug).then((value) => ({ value }), (error: unknown) => ({ error }));
        await waitForLockWaiters(1);
        const created = await createWorkOrder(rm.id, 10, { period: march });
        await occupy("FFO", march);
        await setRecommendationStage(unitOf("FFO", march), "WAITING_APPROVAL");
        await hold.release();

        expect(await waiting).toMatchObject({ error: SET_CHANGED });
        expect(await preferredSlugOf(rm.id)).not.toBe(target.slug);
        for (const order of orders) expect(await contentIds(unitOf("FFO", order))).toContain(order.id);
        expect(await contentIds(unitOf("FFO", march))).toContain(created.id);
        expect(await movedEvents([...orders.map((order) => order.id), created.id])).toEqual([]);
    });

    test("AC40b: two saves move the item from FFO to FP_LOCAL and to FP_IMPORT at the same time; one wins, the other re-reads the group and answers 409", async () => {
        const { rm, wo } = await seedRm("FFO", 10);
        const toLocal = await supplierOfKind("FP_LOCAL");
        const toImport = await supplierOfKind("FP_IMPORT");
        const hold = await holdLock((tx) => lockUnits(tx, [FFO], "EXCLUSIVE"));
        const first = saveWithSupplier(rm.id, toLocal.slug).then((value) => ({ value }), (error: unknown) => ({ error }));
        const second = saveWithSupplier(rm.id, toImport.slug).then((value) => ({ value }), (error: unknown) => ({ error }));
        await waitForLockWaiters(2);
        await hold.release();
        const results = await Promise.all([first, second]);

        const failed = results.filter((result) => "error" in result);
        const won = results.filter((result) => "value" in result);
        expect(won).toHaveLength(1);
        expect(failed).toHaveLength(1);
        expect(failed[0]).toMatchObject({ error: SET_CHANGED });
        const finalSlug = await preferredSlugOf(rm.id);
        expect([toLocal.slug, toImport.slug]).toContain(finalSlug);
        const winnerUnit = finalSlug === toLocal.slug ? LOCAL : IMPORT;
        expect(await contentIds(winnerUnit)).toContain(wo.id);
        expect((await movedEvents([wo.id])).map((event) => event.event_type).sort()).toEqual(["WO_MOVED_IN", "WO_MOVED_OUT"]);
    });
});

describe("B1-R1-F1: the item save reads the candidate supplier only under the SUPPLIER_CATEGORY lock", () => {
    test("the candidate supplier turns IMPORT and a General WO appears while the save waits for the lock, and FP_IMPORT is APPROVED: 409 RECOMMENDATION_LOCKED and nothing moves", async () => {
        const { rm } = await seedRm("FP_LOCAL", 10, []);
        const candidate = await supplierOfKind("FP_LOCAL");
        await occupy("FP_IMPORT");
        await setRecommendationStage(IMPORT, "APPROVED");
        const oldSlug = await preferredSlugOf(rm.id);
        // A supplier write holds the exclusive lock, so the save waits at its first statement.
        const hold = await holdLock((tx) => takeDomainLock(tx, SUPPLIER_CATEGORY));
        const waiting = saveWithSupplier(rm.id, candidate.slug).then((value) => ({ value }), (error: unknown) => ({ error }));
        await waitForLockWaiters(1);
        await prisma.supplier.update({ where: { id: candidate.id }, data: { source: "IMPORT" } });
        const created = await createWorkOrder(rm.id, 10);
        await hold.release();

        expect(await waiting).toMatchObject({ error: LOCKED });

        expect(await preferredSlugOf(rm.id)).toBe(oldSlug);
        expect(await contentIds(LOCAL)).toContain(created.id);
        expect(await contentIds(IMPORT)).not.toContain(created.id);
        expect(await movedEvents([created.id])).toEqual([]);
    });

    test("the same interleave with FP_IMPORT in DRAFT: the save sees the new source, moves the WO, and writes the move rows", async () => {
        const { rm } = await seedRm("FP_LOCAL", 10, []);
        const candidate = await supplierOfKind("FP_LOCAL");
        const hold = await holdLock((tx) => takeDomainLock(tx, SUPPLIER_CATEGORY));
        const waiting = saveWithSupplier(rm.id, candidate.slug).then((value) => ({ value }), (error: unknown) => ({ error }));
        await waitForLockWaiters(1);
        await prisma.supplier.update({ where: { id: candidate.id }, data: { source: "IMPORT" } });
        const created = await createWorkOrder(rm.id, 10);
        await hold.release();

        expect(await waiting).toMatchObject({ value: expect.anything() });

        expect(await preferredSlugOf(rm.id)).toBe(candidate.slug);
        expect(await contentIds(IMPORT)).toContain(created.id);
        expect((await movedEvents([created.id])).map((event) => event.event_type).sort()).toEqual(["WO_MOVED_IN", "WO_MOVED_OUT"]);
    });
});

describe("PV1: a save that keeps the group takes no unit lock", () => {
    const advisoryWaiters = async () => {
        const [row] = await prisma.$queryRaw<Array<{ waiting: number }>>`
            SELECT COUNT(*)::int AS waiting FROM pg_locks l JOIN pg_stat_activity a ON a.pid = l.pid
            WHERE NOT l.granted AND l.locktype = 'advisory' AND a.datname = current_database()`;
        return row?.waiting ?? 0;
    };

    test("a preferred supplier change inside the group commits while another connection holds the unit lock", async () => {
        const { rm } = await seedRm("FFO", 10);
        const sameGroup = await supplierOfKind("FFO");
        const hold = await holdLock((tx) => lockUnits(tx, [FFO], "EXCLUSIVE"));

        const outcome = await Promise.race([
            saveWithSupplier(rm.id, sameGroup.slug).then(() => "saved" as const),
            Bun.sleep(4000).then(() => "blocked" as const),
        ]);
        await hold.release();

        expect(outcome).toBe("saved");
        expect(await preferredSlugOf(rm.id)).toBe(sameGroup.slug);
    });

    test("the re-read after the item lock still runs: a group change in the wait answers 409 RECOMMENDATION_LOCK_SET_CHANGED", async () => {
        const { rm } = await seedRm("FFO", 10);
        const sameGroup = await supplierOfKind("FFO");
        const hold = await holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM items WHERE id = ${rm.id} FOR NO KEY UPDATE`; });
        const waiting = saveWithSupplier(rm.id, sameGroup.slug).then((value) => ({ value }), (error: unknown) => ({ error }));
        await waitForLockWaiters(1);
        await setPreferred(rm.id, "FP_LOCAL");
        await hold.release();

        expect(await waiting).toMatchObject({ error: SET_CHANGED });
    });

    test("a save that moves the group waits on the held unit lock (pg_locks shows the waiter) and commits after the release", async () => {
        const { rm, wo } = await seedRm("FFO", 10);
        const target = await supplierOfKind("FP_LOCAL");
        const hold = await holdLock((tx) => lockUnits(tx, [FFO], "EXCLUSIVE"));
        const waiting = saveWithSupplier(rm.id, target.slug).then((value) => ({ value }), (error: unknown) => ({ error }));
        await waitForLockWaiters(1);

        expect(await advisoryWaiters()).toBeGreaterThanOrEqual(1);
        // The unit lock comes before the item row lock: the waiter holds no row lock yet.
        expect(await prisma.$queryRaw`SELECT id FROM items WHERE id = ${rm.id} FOR UPDATE NOWAIT`).toHaveLength(1);
        await hold.release();

        expect(await waiting).toMatchObject({ value: expect.anything() });
        expect(await contentIds(LOCAL)).toContain(wo.id);
    });
});

describe("AC40e (PF6): the bulk plan_purchase change of FG items", () => {
    /** A KT FG item. With plan_purchase true it is TESTER; without it, the category fallback (FP_IMPORT) holds it. */
    async function seedKt(planPurchase: boolean, quantity = 10, sku = `KTT25-${nextKey()}`) {
        const fg = await KT.createFg({ sku, planPurchase });
        const wo = await createWorkOrder(fg.id, quantity);
        return { fg, wo };
    }
    const bulk = (ids: string[], planPurchase: boolean) => bulkChangeItemPlanPurchase("FG", { ids, plan_purchase: planPurchase }, ACTOR);
    const flagOf = async (id: string) => (await prisma.item.findUniqueOrThrow({ where: { id } })).plan_purchase;

    test("a move out of TESTER with a locked origin answers 409 and nothing changes", async () => {
        const { fg, wo } = await seedKt(true);
        await setRecommendationStage(TESTER, "WAITING_APPROVAL");

        await expect(bulk([fg.id], false)).rejects.toMatchObject(LOCKED);

        expect(await flagOf(fg.id)).toBe(true);
        expect(await contentIds(TESTER)).toContain(wo.id);
    });

    test("a move out of TESTER with a locked destination (FP_IMPORT) answers 409 and nothing changes", async () => {
        const { fg } = await seedKt(true);
        await occupy("FP_IMPORT");
        await setRecommendationStage(IMPORT, "WAITING_APPROVAL");

        await expect(bulk([fg.id], false)).rejects.toMatchObject(LOCKED);
        expect(await flagOf(fg.id)).toBe(true);
    });

    test("a move into TESTER with a locked origin answers 409 and nothing changes", async () => {
        const { fg, wo } = await seedKt(false);
        await setRecommendationStage(IMPORT, "APPROVED");

        await expect(bulk([fg.id], true)).rejects.toMatchObject(LOCKED);

        expect(await flagOf(fg.id)).toBe(false);
        expect(await contentIds(IMPORT)).toContain(wo.id);
    });

    test("a move into TESTER with a locked destination answers 409 and nothing changes", async () => {
        const { fg } = await seedKt(false);
        await seedKt(true, 5);
        await setRecommendationStage(TESTER, "WAITING_APPROVAL");

        await expect(bulk([fg.id], true)).rejects.toMatchObject(LOCKED);
        expect(await flagOf(fg.id)).toBe(false);
    });

    test("a change that moves no WO is never refused: a non-KT item keeps its group and its unit is WAITING_APPROVAL", async () => {
        const fg = await PLAIN.createFg({ sku: `WOSG-FG${nextKey()}`, planPurchase: false });
        await createWorkOrder(fg.id, 10);
        await setRecommendationStage(IMPORT, "WAITING_APPROVAL");

        const result = await bulk([fg.id], true);

        expect(result.count).toBe(1);
        expect(await flagOf(fg.id)).toBe(true);
    });

    test("a change that moves no WO is never refused: a KT item with no WO moves into TESTER while both units are locked", async () => {
        const kt = await KT.createFg({ sku: `KTT25-${nextKey()}`, planPurchase: false });
        await occupy("FP_IMPORT");
        await setRecommendationStage(IMPORT, "WAITING_APPROVAL");
        await seedKt(true, 5);
        await setRecommendationStage(TESTER, "WAITING_APPROVAL");

        const result = await bulk([kt.id], true);

        expect(result.count).toBe(1);
        expect(await flagOf(kt.id)).toBe(true);
    });

    test("PQ2: the origin is DRAFT and the destination is CONFIRMED_EMPTY: the move works, the origin gets WO_MOVED_OUT and the destination WO_MOVED_IN, the WO above 0 ends the confirmation", async () => {
        const { fg, wo } = await seedKt(true, 10);
        const { approver } = await setRecommendationStage(IMPORT, "CONFIRMED_EMPTY");

        await bulk([fg.id], false);

        expect(await flagOf(fg.id)).toBe(false);
        expect(await contentIds(IMPORT)).toContain(wo.id);
        const events = await movedEvents([wo.id]);
        expect(events.find((event) => event.event_type === "WO_MOVED_OUT")).toMatchObject({ scope: "RM_GROUP", planning_group: "TESTER" });
        expect(events.find((event) => event.event_type === "WO_MOVED_IN")).toMatchObject({ scope: "RM_GROUP", planning_group: "FP_IMPORT" });
        expect(await prisma.recommendationSignOff.findUniqueOrThrow({ where: { id: approver!.id } })).toMatchObject({ end_reason: "EMPTY_ENDED", ended_by: ACTOR });
    });

    test("PQ2: a move of an item whose only WO is 0 keeps the confirmation", async () => {
        const { fg, wo } = await seedKt(true, 0);
        const { approver } = await setRecommendationStage(IMPORT, "CONFIRMED_EMPTY");

        await bulk([fg.id], false);

        expect(await contentIds(IMPORT)).toContain(wo.id);
        expect((await prisma.recommendationSignOff.findUniqueOrThrow({ where: { id: approver!.id } })).ended_at).toBeNull();
    });

    test("a bulk change of several items takes the locks of all of them and refuses the whole batch when one unit is locked", async () => {
        const first = await seedKt(true, 10);
        const second = await seedKt(true, 10);
        await occupy("FP_IMPORT");
        await setRecommendationStage(IMPORT, "WAITING_APPROVAL");

        await expect(bulk([first.fg.id, second.fg.id], false)).rejects.toMatchObject(LOCKED);

        expect(await flagOf(first.fg.id)).toBe(true);
        expect(await flagOf(second.fg.id)).toBe(true);
    });

    test("AC40c: a WO of a new month that is created before the bulk change gets the item lock answers 409 RECOMMENDATION_LOCK_SET_CHANGED", async () => {
        const { fg } = await seedKt(true, 10);
        const hold = await holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM items WHERE id = ${fg.id} FOR NO KEY UPDATE`; });
        const waiting = bulk([fg.id], false).then((value) => ({ value }), (error: unknown) => ({ error }));
        await waitForLockWaiters(1);
        await createWorkOrder(fg.id, 10, { period: OTHER_MONTH });
        await hold.release();

        expect(await waiting).toMatchObject({ error: SET_CHANGED });
        expect(await flagOf(fg.id)).toBe(true);
    });
});

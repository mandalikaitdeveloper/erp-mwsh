import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { ResponseRecommendationApproveSchema, type RecommendationApproveEntryDTO } from "@erp/shared/forecast/recommendation/recommendation-approval.schema";
import prisma from "../../../../config/prisma.js";
import type { SignOffUnit } from "../../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { useApprovalRelease } from "../../../fixtures/recommendation-release.js";
import { discontinueUnit } from "../../../forecast/sign-off/recommendation-flow.fixtures.js";
import { dataOf, postJson, tokenFor } from "../../../forecast/sign-off/sign-off.route-helpers.js";
import { createSigner, type SignerFixture } from "../../../forecast/sign-off/sign-off.fixtures.js";
import { SUPPLIER_PREFIX, createPoLine, createSupplier } from "../../../fixtures/legacy-move.fixture.js";
import { cleanupApproveFlow, holdUnit, only, waitingUnit, whileHeld } from "./recommendation-approval.fixtures.js";

// PU2 T9 (N11, PLAN r1 p1-s2-F1; BR12, BR17): the migration 20261231060100 dropped the old key (work_order_id, recommendation_sign_off_id)
// of po_work_order_allocations. The approve guards a repeat with the unit lock and the APPROVER row, not with an index. These cases
// run the real approve route on the database after both PU2 migrations. Units are Discontinue units of 2087, far from the other files.
const URL = "/api/app/purchase/po/recommendation-approval/approve";
const YEAR = 2087;

let manager: SignerFixture;
let token: string;

beforeEach(async () => {
    await cleanupApproveFlow();
    manager = await createSigner("ra-keydrop");
    token = await tokenFor(manager, ["forecast:rm:approve"]);
});
afterAll(cleanupApproveFlow);
useApprovalRelease();

const bodyOf = (entry: RecommendationApproveEntryDTO) => ({ idempotency_key: crypto.randomUUID(), units: [entry] });
const approve = (entry: RecommendationApproveEntryDTO) => postJson(URL, bodyOf(entry), token);
const approved = async (res: Response) => {
    expect(res.status).toBe(200);
    return ResponseRecommendationApproveSchema.parse(await dataOf(res));
};

/** The rows that an approve writes; a repeat must leave all of them as they were. */
const writtenRows = async () => ({
    approvers: await prisma.recommendationSignOff.count({ where: { role: "APPROVER" } }),
    allocations: await prisma.pOWorkOrderAllocation.count({ where: { recommendation_sign_off_id: { not: null } } }),
    purchaseOrders: await prisma.purchaseOrder.count(),
    events: await prisma.recommendationUnitEvent.count(),
});

/** Allocation count per (work order, APPROVER row) of the given WOs: the shape that the dropped key once bounded. */
async function countsPerWorkOrder(workOrderIds: number[]): Promise<Array<{ wo: number; signOff: string | null; count: number }>> {
    const groups = await prisma.pOWorkOrderAllocation.groupBy({
        by: ["work_order_id", "recommendation_sign_off_id"], where: { work_order_id: { in: workOrderIds } }, _count: { _all: true },
    });
    return groups.map((group) => ({ wo: group.work_order_id, signOff: group.recommendation_sign_off_id, count: group._count._all }))
        .sort((a, b) => a.wo - b.wo);
}

/** A ready unit of two items (two WOs) of one supplier. */
async function readyUnit(month: number, suffix: string) {
    const supplier = await createSupplier(suffix, "LOCAL");
    const unit: SignOffUnit = discontinueUnit(month, YEAR);
    const ready = await waitingUnit(unit, [
        { suffix: `${suffix}1`, quantity: 5, supplierId: supplier.id },
        { suffix: `${suffix}2`, quantity: 7, supplierId: supplier.id },
    ]);
    return { supplier, unit, workOrderIds: ready.items.map((row) => row.workOrder.id), entry: ready.entry };
}

describe("approve guard without the old allocation key (N11)", () => {
    test("(a) one ready unit approved twice in sequence: the second request answers ALREADY_APPROVED, writes nothing, and each WO holds one APPROVER allocation", async () => {
        const { workOrderIds, entry } = await readyUnit(1, "kd-a");
        await approved(await approve(entry));
        const before = await writtenRows();

        const second = await approved(await approve(entry));

        expect(second.results[0]).toMatchObject({ result: "ALREADY_APPROVED", cause: null });
        expect(await writtenRows()).toEqual(before);
        const counts = await countsPerWorkOrder(workOrderIds);
        expect(counts.map((row) => row.wo)).toEqual([...workOrderIds].sort((a, b) => a - b));
        for (const row of counts) expect([row.wo, row.signOff !== null, row.count]).toEqual([row.wo, true, 1]);
    });

    test("(b) two approves of one unit in parallel with two keys: one commits, the other answers ALREADY_APPROVED with no write, and each WO keeps one allocation", async () => {
        const { workOrderIds, entry } = await readyUnit(2, "kd-b");

        const [first, second] = await Promise.all([approve(entry), approve(entry)]);

        const results = [(await approved(first)).results[0]!.result, (await approved(second)).results[0]!.result].sort();
        expect(results).toEqual(["ALREADY_APPROVED", "APPROVED"]);
        const counts = await countsPerWorkOrder(workOrderIds);
        expect(counts).toHaveLength(workOrderIds.length);
        for (const row of counts) expect(row.count).toBe(1);
        expect(await prisma.recommendationSignOff.count({ where: { role: "APPROVER" } })).toBe(1);
    });

    test("(c) held lock: a second session holds the unit lock while the approve starts; the approve waits, and after the release it writes one allocation per WO", async () => {
        const { supplier, unit, workOrderIds, entry } = await readyUnit(3, "kd-c");
        // EXCLUSIVE: `lockUnitsOfWorkOrderIds` takes SHARED on a new-flow unit, and the approve would not wait on it.
        // `change` runs after `whileHeld` saw the approve wait and called `release()`, but before the holder commits: the lock is
        // still held, so this read shows what the waiting approve wrote. One poller only (whileHeld): a second poller in `start`
        // can miss the short blocked window under load and time out.
        let allocationsWhileHeld = -1;
        const holder = await holdUnit(unit, async () => {
            allocationsWhileHeld = await prisma.pOWorkOrderAllocation.count({ where: { work_order_id: { in: workOrderIds } } });
        });

        const { result, held } = await whileHeld(holder, async () => approve(entry));

        expect(allocationsWhileHeld).toBe(0);
        expect(held.status).toBe("fulfilled");
        expect(result.status).toBe("fulfilled");
        if (result.status !== "fulfilled") return;
        expect((await approved(result.value)).results[0]).toMatchObject({ result: "APPROVED" });
        const counts = await countsPerWorkOrder(workOrderIds);
        expect(counts).toHaveLength(workOrderIds.length);
        for (const row of counts) expect(row.count).toBe(1);
        expect(only(await prisma.purchaseOrder.findMany({ where: { supplier_id: supplier.id } })).status).toBe("DRAFT");
    }, 20000);

    test("(d) two lines of one WO with one sign-off in two drafts (the state of a PU2 split): a repeat approve answers ALREADY_APPROVED, writes nothing, and both lines keep their allocation", async () => {
        const { supplier, workOrderIds, entry } = await readyUnit(4, "kd-d");
        await approved(await approve(entry));
        const target = await prisma.pOWorkOrderAllocation.findFirstOrThrow({
            where: { work_order_id: { in: workOrderIds }, recommendation_sign_off_id: { not: null } },
            include: { po_item: { select: { item_id: true } } },
        });
        // The split: a second Draft PO line of the same item holds a second allocation of the same WO with the same APPROVER row.
        const item = target.po_item.item_id;
        if (item === null) throw new Error("The approve line has no item");
        const other = await createPoLine({ key: "kd-d-split", supplierId: supplier.id, currency: "IDR", itemId: item, allocations: [], orderedQty: 1 });
        await prisma.pOWorkOrderAllocation.create({
            data: {
                work_order_id: target.work_order_id, po_item_id: other.item.id, allocated_qty: 1, created_by: "keydrop@test.local",
                recommendation_sign_off_id: target.recommendation_sign_off_id, work_order_priority: target.work_order_priority,
            },
        });
        const before = await writtenRows();

        const repeat = await approved(await approve(entry));

        expect(repeat.results[0]).toMatchObject({ result: "ALREADY_APPROVED", cause: null });
        expect(await writtenRows()).toEqual(before);
        const lines = await prisma.pOWorkOrderAllocation.findMany({ where: { work_order_id: target.work_order_id, recommendation_sign_off_id: target.recommendation_sign_off_id } });
        expect(lines.map((row) => row.po_item_id).sort()).toEqual([target.po_item_id, other.item.id].sort());
    });

    test("(e) each line that the approve writes holds exactly one Recommendation allocation: the new key never fires on the approve path", async () => {
        const { entry } = await readyUnit(5, "kd-e");

        await approved(await approve(entry));

        const perLine = await prisma.pOWorkOrderAllocation.groupBy({
            by: ["po_item_id"], where: { recommendation_sign_off_id: { not: null }, po_item: { po: { supplier: { slug: { startsWith: SUPPLIER_PREFIX } } } } }, _count: { _all: true },
        });
        expect(perLine.length).toBeGreaterThan(0);
        for (const row of perLine) expect([row.po_item_id, row._count._all]).toEqual([row.po_item_id, 1]);
    });
});

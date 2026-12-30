import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { approveRecommendation } from "../../../../modules/application/purchase/po/recommendation-approval/recommendation-approval.service.js";
import { deleteSignOffRows } from "../../../fixtures/recommendation-units.js";
import { discontinueUnit } from "../../../forecast/sign-off/recommendation-flow.fixtures.js";
import { createSupplier } from "../../../fixtures/legacy-move.fixture.js";
import { cleanupApproveFlow, holdRows, valueOf, whileHeld } from "./recommendation-approval.fixtures.js";
import { allocationsOf, seedRevisedUnit } from "./recommendation-approval.draft-adjust.fixtures.js";

// bun run --cwd apps/api test ./src/test/purchase/po/recommendation-approval/recommendation-approval.draft-adjust.races.test.ts
// T45 (be-return-revise; BR17; AC25; flow.md → Draft adjustment at the approve, lock order). Two approves in parallel, and a held lock
// on the draft row (lock 4): the approve waits, a draft edit commits, and the approve reads the new line (L679, L381).
// Every unit sits in 2097, far from the other files.
const YEAR = 2097;
const MANAGER = { id: "wosg-t45r-manager", email: "t45.races@wosg.test" };
const EARLY = "2027-01-05T00:00:00.000Z";
const LATE = "2027-01-08T00:00:00.000Z";

const cleanup = async () => {
    await prisma.recommendationUnitEvent.deleteMany({ where: { year: YEAR } });
    await prisma.purchaseOrderDeletionAudit.deleteMany({ where: { actor_email: MANAGER.email } });
    await deleteSignOffRows({ signer_email: MANAGER.email });
    await cleanupApproveFlow();
};
beforeEach(cleanup);
afterAll(cleanup);

describe("AC25: two approves in parallel", () => {
    test("WO-002 with 50 on draft L2 and approved 50 still has exactly one line of 50, and one request wins", async () => {
        const supplier = await createSupplier("a", "LOCAL");
        const seeded = await seedRevisedUnit(discontinueUnit(1, YEAR), supplier.id, [{ key: "R25", approved: 50, drafts: [{ key: "L2", qty: 50, createdAt: EARLY }] }]);
        const wo = seeded.workOrders[0]!;

        const settled = await Promise.allSettled([
            approveRecommendation({ entries: [seeded.entry], actor: MANAGER }),
            approveRecommendation({ entries: [seeded.entry], actor: MANAGER }),
        ]);

        const results = settled.map((one) => (one.status === "fulfilled" ? one.value.results[0]?.result : `error:${String(one.reason)}`)).sort();
        expect(results).toEqual(["ALREADY_APPROVED", "APPROVED"]);
        const rows = await allocationsOf(wo.id);
        expect(rows.map((row) => row.allocated_qty.toString())).toEqual(["50"]);
        expect(await prisma.purchaseOrderItem.count({ where: { item_id: wo.itemId } })).toBe(1);
    });
});

describe("held lock: the approve waits on the draft row lock while a draft edit commits (L679)", () => {
    test("the approve reads the quantity that the edit committed: it raises the oldest line by 20, not by the 10 of the stale read", async () => {
        const supplier = await createSupplier("a", "LOCAL");
        // Approved 160 over L1 100 and L5 50. A read before the edit raises L1 by 10; a read after it (L5 lowered to 40) raises L1 by 20.
        const seeded = await seedRevisedUnit(discontinueUnit(2, YEAR), supplier.id, [{ key: "RHL", approved: 160, drafts: [{ key: "L1", qty: 100, createdAt: EARLY }, { key: "L5", qty: 50, createdAt: LATE }] }]);
        const wo = seeded.workOrders[0]!;
        const [, l5] = wo.lines as [typeof wo.lines[number], typeof wo.lines[number]];
        // The holder takes the draft row (lock 4) and, inside its step, lowers the line of L5 to 40 as a draft edit does. L679: the edit is in the holder step.
        const holder = await holdRows(
            async (tx) => { await tx.$queryRaw`SELECT id FROM "purchase_orders" WHERE id = ${l5.poId} FOR UPDATE`; },
            async (tx) => {
                await tx.pOWorkOrderAllocation.update({ where: { id: l5.allocationId }, data: { allocated_qty: 40 } });
                await tx.purchaseOrderItem.update({ where: { id: l5.lineId }, data: { ordered_qty: 40 } });
            },
        );

        const { result, held } = await whileHeld(holder, () => approveRecommendation({ entries: [seeded.entry], actor: MANAGER }));

        valueOf(held);
        expect(valueOf(result).results[0]).toMatchObject({ result: "APPROVED" });
        expect((await allocationsOf(wo.id)).map((row) => `${row.po_item.slug}:${row.allocated_qty.toString()}`)).toEqual([`${wo.lines[0]!.lineSlug}:120`, `${l5.lineSlug}:40`]);
        expect((await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: wo.lines[0]!.lineId } })).ordered_qty.toString()).toBe("120");
    });
});
